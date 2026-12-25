import {
  AI_MODEL_PROVIDERS,
  AiDiscoverModelsResponseSchema,
  AiModelIdSchema,
  type AiDiscoveredModel,
  type AiDiscoverModelsResponse,
  type AiModelProvider,
} from '@swhi/system-contracts';
import { assertSafeOutboundModelUrl } from './url-policy.js';

const MAX_MODELS_RESPONSE_BYTES = 2 * 1024 * 1024;

const VISION_MODEL_RE =
  /(?:^|[-_/:.])(vl|vision|omni|4o|4v|4\.5v|4\.6v|qvq|pixtral|llava|internvl|minicpm-v|step-1v|gpt-4o|gpt-4\.1|gpt-5|claude-3|claude-4|gemini|kimi-k2\.[56]|glm-4v|glm-4\.\dv)(?:$|[-_/:.])/i;
const REASONING_MODEL_RE = /(?:^|[-_/:.])(reasoner|thinking|qwq|qvq|r1|o1|o3|o4)(?:$|[-_/:.])/i;

export function inferModelCapabilities(
  provider: AiModelProvider,
  id: string
): { supportsVisionHint: boolean; supportsReasoningHint: boolean } {
  const visionByPattern =
    VISION_MODEL_RE.test(id) ||
    /vision/i.test(id) ||
    (provider === 'kimi' && /^kimi-k2\.[56]/i.test(id)) ||
    (provider === 'glm' && /^glm-\d+(\.\d+)?v/i.test(id));
  const reasoningByPattern = REASONING_MODEL_RE.test(id) || /reasoner|thinking/i.test(id);
  return {
    supportsVisionHint: provider === 'deepseek' ? false : visionByPattern,
    supportsReasoningHint: reasoningByPattern,
  };
}

export function fallbackModelsForProvider(provider: AiModelProvider): AiDiscoveredModel[] {
  if (provider === 'custom') return [];
  const meta = AI_MODEL_PROVIDERS[provider];
  const ids = Array.from(new Set([meta.model, meta.visualModel].filter(Boolean)));
  return ids.map((id) => ({
    id,
    ...inferModelCapabilities(provider, id),
  }));
}

export function sanitizeUpstreamError(rawBody: string): string {
  let message = rawBody;
  try {
    const parsed = JSON.parse(rawBody) as {
      error?: { message?: unknown; code?: unknown } | string;
      message?: unknown;
      msg?: unknown;
    };
    if (typeof parsed.error === 'string') {
      message = parsed.error;
    } else if (parsed.error && typeof parsed.error.message === 'string') {
      message = parsed.error.message;
    } else if (typeof parsed.message === 'string') {
      message = parsed.message;
    } else if (typeof parsed.msg === 'string') {
      message = parsed.msg;
    }
  } catch {
    // Keep raw text snippet if not JSON.
  }
  return message
    .replace(/sk-[a-zA-Z0-9_-]{8,}/g, '[REDACTED]')
    .replace(/Bearer\s+[!-~]+/gi, 'Bearer [REDACTED]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

export async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error('RESPONSE_TOO_LARGE');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString('utf8');
}

export function parseDiscoveredModelsPayload(
  provider: AiModelProvider,
  payload: unknown
): AiDiscoveredModel[] {
  const rawList: unknown[] = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object'
      ? Array.isArray((payload as { data?: unknown }).data)
        ? (payload as { data: unknown[] }).data
        : Array.isArray((payload as { models?: unknown }).models)
          ? (payload as { models: unknown[] }).models
          : []
      : [];

  const seen = new Set<string>();
  const models: AiDiscoveredModel[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const record = item as { id?: unknown; name?: unknown; owned_by?: unknown; ownedBy?: unknown };
    const candidateId =
      typeof record.id === 'string'
        ? record.id.trim()
        : typeof record.name === 'string'
          ? record.name.trim()
          : '';
    if (!candidateId || seen.has(candidateId)) continue;
    if (!AiModelIdSchema.safeParse(candidateId).success) continue;
    seen.add(candidateId);
    const ownedByRaw =
      typeof record.owned_by === 'string'
        ? record.owned_by
        : typeof record.ownedBy === 'string'
          ? record.ownedBy
          : undefined;
    models.push({
      id: candidateId,
      ownedBy: ownedByRaw ? ownedByRaw.trim().slice(0, 120) : undefined,
      ...inferModelCapabilities(provider, candidateId),
    });
    if (models.length >= 500) break;
  }

  models.sort((a, b) => a.id.localeCompare(b.id));
  return models;
}

export async function discoverProviderModels(options: {
  provider: AiModelProvider;
  baseUrl: string;
  apiKey: string;
  allowedOrigins: readonly string[];
  fetchImpl?: typeof fetch;
}): Promise<{
  response?: AiDiscoverModelsResponse;
  error?: { statusCode: number; code: string; message: string };
}> {
  const { provider, baseUrl, apiKey, allowedOrigins } = options;
  const fetchFn = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  await assertSafeOutboundModelUrl(baseUrl, allowedOrigins);

  let res: Response;
  try {
    res = await fetchFn(`${baseUrl}/models`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(12_000),
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : '网络异常';
    return {
      error: {
        statusCode: 422,
        code: 'MODEL_CONNECTION_FAILED',
        message: `无法拉取模型列表：${detail.slice(0, 120)}`,
      },
    };
  }

  if (res.status === 401 || res.status === 403) {
    const errText = sanitizeUpstreamError(await readBoundedText(res, 4096).catch(() => ''));
    return {
      error: {
        statusCode: 422,
        code: 'MODEL_CONNECTION_FAILED',
        message: `API Key 认证失败（HTTP ${res.status}）${errText ? `：${errText}` : '，请检查密钥与权限'}`,
      },
    };
  }

  if (!res.ok) {
    const errText = sanitizeUpstreamError(await readBoundedText(res, 4096).catch(() => ''));
    const fallback = fallbackModelsForProvider(provider);
    if (res.status === 404 || res.status === 405 || res.status === 501) {
      return {
        response: AiDiscoverModelsResponseSchema.parse({
          provider,
          baseUrl,
          models: fallback,
          source: 'fallback',
          warning: '该服务端点未开放 /models 列表接口，已回退默认候选，你也可以直接手动输入模型 ID。',
        }),
      };
    }
    return {
      error: {
        statusCode: 422,
        code: 'MODEL_CONNECTION_FAILED',
        message: `拉取模型列表失败（HTTP ${res.status}）${errText ? `：${errText}` : ''}`,
      },
    };
  }

  try {
    const text = await readBoundedText(res, MAX_MODELS_RESPONSE_BYTES);
    const json = JSON.parse(text) as unknown;
    const models = parseDiscoveredModelsPayload(provider, json);
    if (models.length === 0) {
      return {
        response: AiDiscoverModelsResponseSchema.parse({
          provider,
          baseUrl,
          models: fallbackModelsForProvider(provider),
          source: 'fallback',
          warning: '服务商返回的模型列表为空，已显示默认候选，也可以直接手动输入模型 ID。',
        }),
      };
    }
    return {
      response: AiDiscoverModelsResponseSchema.parse({
        provider,
        baseUrl,
        models,
        source: 'remote',
      }),
    };
  } catch (error) {
    const tooLarge = error instanceof Error && error.message === 'RESPONSE_TOO_LARGE';
    return {
      error: {
        statusCode: 422,
        code: 'MODEL_CONNECTION_FAILED',
        message: tooLarge
          ? '模型列表响应体过大（超过 2 MiB），请手动填写模型 ID。'
          : '无法解析服务商返回的模型列表 JSON。',
      },
    };
  }
}
