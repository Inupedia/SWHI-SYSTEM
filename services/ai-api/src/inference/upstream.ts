import { randomUUID } from 'node:crypto';
import type {
  AiChatMessage,
  AiCompletionResponse,
  AiRole,
  AiStreamEvent,
  AiToolCall,
  AiToolDefinition,
} from '@swhi/system-contracts';
import { readBoundedText, sanitizeUpstreamError } from '../models/discovery.js';
import { resolveRouteForRole, type DecryptedAiModelSettings } from '../models/settings.js';
import { assertSafeOutboundModelUrl } from '../models/url-policy.js';

export class UpstreamInferenceError extends Error {
  readonly statusCode: number;
  readonly code: string;
  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

function toOpenAiMessages(messages: readonly AiChatMessage[]): Array<Record<string, unknown>> {
  return messages.map((m) => {
    const out: Record<string, unknown> = {
      role: m.role,
      content: m.content,
    };
    if (m.name) out.name = m.name;
    if (m.toolCallId) out.tool_call_id = m.toolCallId;
    if (m.toolCalls && m.toolCalls.length > 0) {
      out.tool_calls = m.toolCalls.map((tc) => ({
        id: tc.id,
        type: 'function',
        function: {
          name: tc.name,
          arguments: tc.argumentsJson,
        },
      }));
    }
    return out;
  });
}

function toOpenAiTools(tools?: readonly AiToolDefinition[]): Array<Record<string, unknown>> | undefined {
  if (!tools || tools.length === 0) return undefined;
  return tools.map((t) => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));
}

export async function executeChatCompletion(options: {
  settings: DecryptedAiModelSettings;
  role: AiRole;
  messages: readonly AiChatMessage[];
  tools?: readonly AiToolDefinition[];
  temperature?: number;
  maxTokens?: number;
  responseFormat?: 'text' | 'json_object';
  allowedOrigins: readonly string[];
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<AiCompletionResponse> {
  const fetchFn = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const route = resolveRouteForRole(options.settings, options.role);
  await assertSafeOutboundModelUrl(route.baseUrl, options.allowedOrigins);

  const body: Record<string, unknown> = {
    model: route.model,
    messages: toOpenAiMessages(options.messages),
    stream: false,
  };
  const openAiTools = toOpenAiTools(options.tools);
  if (openAiTools) body.tools = openAiTools;
  if (options.temperature !== undefined) body.temperature = options.temperature;
  if (options.maxTokens !== undefined) body.max_tokens = options.maxTokens;
  if (options.responseFormat === 'json_object') {
    body.response_format = { type: 'json_object' };
  }

  let res: Response;
  try {
    res = await fetchFn(`${route.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${route.apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: options.signal ?? AbortSignal.timeout(90_000),
    });
  } catch (error) {
    throw new UpstreamInferenceError(
      502,
      'AI_UPSTREAM_UNAVAILABLE',
      `模型服务连接失败：${error instanceof Error ? error.message.slice(0, 120) : '网络异常'}`
    );
  }

  if (!res.ok) {
    const detail = sanitizeUpstreamError(await readBoundedText(res, 8192).catch(() => ''));
    const isAuth = res.status === 401 || res.status === 403;
    throw new UpstreamInferenceError(
      isAuth ? 502 : res.status >= 500 ? 502 : 422,
      isAuth ? 'AI_UPSTREAM_AUTH_FAILED' : 'AI_UPSTREAM_UNAVAILABLE',
      `上游模型服务返回 HTTP ${res.status}${detail ? `：${detail}` : ''}`
    );
  }

  const data = (await res.json()) as {
    id?: unknown;
    model?: unknown;
    choices?: Array<{
      finish_reason?: unknown;
      message?: {
        content?: unknown;
        reasoning_content?: unknown;
        tool_calls?: Array<{
          id?: unknown;
          function?: { name?: unknown; arguments?: unknown };
        }>;
      };
    }>;
    usage?: {
      prompt_tokens?: unknown;
      completion_tokens?: unknown;
      total_tokens?: unknown;
    };
  };

  const choice = data.choices?.[0];
  const msg = choice?.message;
  const content = typeof msg?.content === 'string' ? msg.content : '';
  const reasoningContent =
    typeof msg?.reasoning_content === 'string' && msg.reasoning_content
      ? msg.reasoning_content
      : undefined;

  const toolCalls: AiToolCall[] = (msg?.tool_calls ?? [])
    .map((tc, index) => {
      const name = typeof tc.function?.name === 'string' ? tc.function.name.trim() : '';
      if (!name) return null;
      return {
        id: typeof tc.id === 'string' && tc.id ? tc.id : `call_${index + 1}`,
        name,
        argumentsJson:
          typeof tc.function?.arguments === 'string' ? tc.function.arguments.slice(0, 16_384) : '{}',
      };
    })
    .filter((tc): tc is AiToolCall => Boolean(tc));

  const inputTokens = Math.max(0, Number(data.usage?.prompt_tokens ?? 0) || 0);
  const outputTokens = Math.max(0, Number(data.usage?.completion_tokens ?? 0) || 0);
  const totalTokens = Math.max(0, Number(data.usage?.total_tokens ?? 0) || inputTokens + outputTokens);

  return {
    requestId: typeof data.id === 'string' && data.id ? data.id : randomUUID(),
    model: typeof data.model === 'string' && data.model ? data.model : route.model,
    content,
    ...(reasoningContent ? { reasoningContent } : {}),
    toolCalls,
    finishReason: typeof choice?.finish_reason === 'string' ? choice.finish_reason : 'stop',
    usage: {
      modelCalls: 1,
      inputTokens,
      outputTokens,
      totalTokens,
    },
  };
}

export async function executeChatCompletionStream(
  options: Parameters<typeof executeChatCompletion>[0] & {
    onEvent: (event: AiStreamEvent) => void;
  }
): Promise<AiCompletionResponse> {
  const fetchFn = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const route = resolveRouteForRole(options.settings, options.role);
  await assertSafeOutboundModelUrl(route.baseUrl, options.allowedOrigins);

  const body: Record<string, unknown> = {
    model: route.model,
    messages: toOpenAiMessages(options.messages),
    stream: true,
    ...(options.settings.provider !== 'custom'
      ? { stream_options: { include_usage: true } }
      : {}),
  };
  const openAiTools = toOpenAiTools(options.tools);
  if (openAiTools) body.tools = openAiTools;
  if (options.temperature !== undefined) body.temperature = options.temperature;
  if (options.maxTokens !== undefined) body.max_tokens = options.maxTokens;

  const timeoutSignal = AbortSignal.timeout(120_000);
  const effectiveSignal = options.signal
    ? AbortSignal.any([options.signal, timeoutSignal])
    : timeoutSignal;

  let res: Response;
  try {
    res = await fetchFn(`${route.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${route.apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: effectiveSignal,
    });
  } catch (error) {
    if (options.signal?.aborted) {
      throw error instanceof Error
        ? error
        : Object.assign(new Error('Upstream stream aborted'), { name: 'AbortError' });
    }
    if (timeoutSignal.aborted) {
      throw new UpstreamInferenceError(504, 'AI_UPSTREAM_TIMEOUT', '模型流式服务响应超时');
    }
    throw new UpstreamInferenceError(
      502,
      'AI_UPSTREAM_UNAVAILABLE',
      `模型流式服务连接失败：${error instanceof Error ? error.message.slice(0, 120) : '网络异常'}`
    );
  }

  if (!res.ok || !res.body) {
    const detail = sanitizeUpstreamError(await readBoundedText(res, 8192).catch(() => ''));
    throw new UpstreamInferenceError(
      502,
      res.status === 401 || res.status === 403
        ? 'AI_UPSTREAM_AUTH_FAILED'
        : 'AI_UPSTREAM_UNAVAILABLE',
      `上游流式模型服务返回 HTTP ${res.status}${detail ? `：${detail}` : ''}`
    );
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let lineBuf = '';
  let fullContent = '';
  let fullReasoning = '';
  let finishReason = 'stop';
  let requestId: string = randomUUID();
  let resolvedModel = route.model;
  let inputTokens = 0;
  let outputTokens = 0;
  let totalTokens = 0;
  const toolAcc = new Map<number, { id: string; name: string; args: string }>();

  const processLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return;
    const raw = trimmed.slice(5).trim();
    if (!raw || raw === '[DONE]') return;
    let obj: Record<string, unknown>;
    try {
      obj = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }
    if (typeof obj.id === 'string' && obj.id) requestId = obj.id;
    if (typeof obj.model === 'string' && obj.model) resolvedModel = obj.model;

    const usage = obj.usage as Record<string, unknown> | undefined;
    if (usage && typeof usage === 'object') {
      inputTokens = Math.max(inputTokens, Number(usage.prompt_tokens ?? 0) || 0);
      outputTokens = Math.max(outputTokens, Number(usage.completion_tokens ?? 0) || 0);
      totalTokens = Math.max(totalTokens, Number(usage.total_tokens ?? 0) || 0);
    }

    const choices = Array.isArray(obj.choices) ? obj.choices : [];
    const choice = choices[0] as
      | {
          finish_reason?: unknown;
          delta?: {
            content?: unknown;
            reasoning_content?: unknown;
            tool_calls?: Array<{
              index?: unknown;
              id?: unknown;
              function?: { name?: unknown; arguments?: unknown };
            }>;
          };
        }
      | undefined;
    if (!choice) return;
    if (typeof choice.finish_reason === 'string' && choice.finish_reason) {
      finishReason = choice.finish_reason;
    }
    const delta = choice.delta;
    if (!delta) return;

    if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) {
      fullReasoning += delta.reasoning_content;
      options.onEvent({ type: 'reasoning.delta', delta: delta.reasoning_content });
    }
    if (typeof delta.content === 'string' && delta.content) {
      fullContent += delta.content;
      options.onEvent({ type: 'text.delta', delta: delta.content });
    }
    if (Array.isArray(delta.tool_calls)) {
      for (const tc of delta.tool_calls) {
        const idx = typeof tc.index === 'number' ? tc.index : 0;
        const cur = toolAcc.get(idx) ?? { id: `call_${idx + 1}`, name: '', args: '' };
        if (typeof tc.id === 'string' && tc.id) cur.id = tc.id;
        if (typeof tc.function?.name === 'string' && tc.function.name) {
          cur.name += tc.function.name;
        }
        if (typeof tc.function?.arguments === 'string' && tc.function.arguments) {
          cur.args += tc.function.arguments;
        }
        toolAcc.set(idx, cur);
      }
    }
  };

  try {
    while (true) {
      if (options.signal?.aborted) {
        await reader.cancel().catch(() => {});
        throw Object.assign(new Error('Upstream stream aborted'), { name: 'AbortError' });
      }
      const { value, done } = await reader.read();
      if (done) break;
      if (!value) continue;
      lineBuf += decoder.decode(value, { stream: true });
      const lines = lineBuf.split('\n');
      lineBuf = lines.pop() ?? '';
      for (const line of lines) processLine(line);
    }
    lineBuf += decoder.decode();
    if (lineBuf.trim()) processLine(lineBuf);
  } catch (error) {
    if (options.signal?.aborted) {
      await reader.cancel().catch(() => {});
      throw error instanceof Error
        ? error
        : Object.assign(new Error('Upstream stream aborted'), { name: 'AbortError' });
    }
    if (timeoutSignal.aborted) {
      await reader.cancel().catch(() => {});
      throw new UpstreamInferenceError(504, 'AI_UPSTREAM_TIMEOUT', '模型流式服务响应超时');
    }
    throw error;
  } finally {
    reader.releaseLock();
  }

  const toolCalls: AiToolCall[] = [];
  for (const [, entry] of Array.from(toolAcc.entries()).sort(([a], [b]) => a - b)) {
    if (!entry.name) continue;
    const tc: AiToolCall = {
      id: entry.id,
      name: entry.name,
      argumentsJson: entry.args.slice(0, 16_384) || '{}',
    };
    toolCalls.push(tc);
    options.onEvent({ type: 'tool_call', toolCall: tc });
  }

  if (totalTokens <= 0) {
    outputTokens = Math.max(outputTokens, Math.ceil((fullContent.length + fullReasoning.length) / 3));
    totalTokens = inputTokens + outputTokens;
  }

  const response: AiCompletionResponse = {
    requestId,
    model: resolvedModel,
    content: fullContent,
    ...(fullReasoning ? { reasoningContent: fullReasoning } : {}),
    toolCalls,
    finishReason,
    usage: {
      modelCalls: 1,
      inputTokens,
      outputTokens,
      totalTokens,
    },
  };
  options.onEvent({ type: 'usage', usage: response.usage });
  options.onEvent({ type: 'done', response });
  return response;
}
