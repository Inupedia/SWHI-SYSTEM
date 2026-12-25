import type { AiModelProvider } from '@swhi/system-contracts';
import { readBoundedText, sanitizeUpstreamError } from './discovery.js';
import { assertSafeOutboundModelUrl } from './url-policy.js';

// Generated 64 × 64 black PNG, large enough for multimodal endpoint minimums.
const TEST_IMAGE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAAAAACPAi4CAAAAG0lEQVR4nO3BgQAAAADDoPlT3+AEVQEAAAB8AxBAAAFGOA0dAAAAAElFTkSuQmCC';

function extractCompletionContent(result: {
  choices?: Array<{
    message?: {
      content?: unknown;
      reasoning_content?: unknown;
    };
  }>;
}): string {
  const message = result.choices?.[0]?.message;
  if (!message) return '';
  if (typeof message.content === 'string' && message.content.trim()) return message.content.trim();
  if (Array.isArray(message.content)) {
    const joined = message.content
      .map((part) =>
        part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string'
          ? (part as { text: string }).text
          : ''
      )
      .join(' ')
      .trim();
    if (joined) return joined;
  }
  if (typeof message.reasoning_content === 'string' && message.reasoning_content.trim()) {
    return message.reasoning_content.trim();
  }
  return '';
}

export async function probeProviderModel(options: {
  provider: AiModelProvider;
  baseUrl: string;
  apiKey: string;
  model: string;
  vision: boolean;
  label: string;
  allowedOrigins: readonly string[];
  hasSeparateVisualConnection?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<string | null> {
  const {
    provider,
    baseUrl,
    apiKey,
    model,
    vision,
    label,
    allowedOrigins,
    hasSeparateVisualConnection,
  } = options;
  const fetchFn = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  await assertSafeOutboundModelUrl(baseUrl, allowedOrigins);

  const content = vision
    ? [
        { type: 'text', text: 'Describe the image in one word.' },
        { type: 'image_url', image_url: { url: TEST_IMAGE } },
      ]
    : 'Reply with OK.';

  const baseBody = {
    model,
    messages: [{ role: 'user', content }],
    max_tokens: 64,
    stream: false,
  };
  const extraParams = provider === 'qwen' ? { enable_thinking: false } : null;

  async function attempt(body: Record<string, unknown>): Promise<Response> {
    return fetchFn(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(25_000),
    });
  }

  try {
    let response = await attempt(extraParams ? { ...baseBody, ...extraParams } : baseBody);
    if (response.status === 400 && extraParams) {
      await response.body?.cancel().catch(() => {});
      response = await attempt(baseBody);
    }
    if (!response.ok) {
      const detail = sanitizeUpstreamError(await readBoundedText(response, 4096).catch(() => ''));
      if (vision && provider === 'deepseek' && !hasSeparateVisualConnection) {
        return `${label}（${model}）不支持图片输入（HTTP ${response.status}）。DeepSeek 官方接口为纯文本模型，请开启「独立视觉模型服务商」并配置通义千问 / 智谱 / Kimi 等多模态视觉模型。`;
      }
      return `${label}（${model}）连接失败（HTTP ${response.status}）${detail ? `：${detail}` : '，请检查密钥、模型名称及账户权限。'}`;
    }
    const result = (await response.json()) as {
      choices?: Array<{ message?: { content?: unknown; reasoning_content?: unknown } }>;
    };
    const answer = extractCompletionContent(result);
    return answer ? null : `${label}（${model}）未返回有效内容，请检查模型能力或更换模型。`;
  } catch (error) {
    const detail = error instanceof Error ? error.message.slice(0, 100) : '';
    return `${label}（${model}）连接失败${detail ? `：${detail}` : '，请检查网络或稍后重试。'}`;
  }
}
