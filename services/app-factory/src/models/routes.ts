import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  DiscoverModelsResponseSchema,
  FACTORY_MODEL_PROVIDERS,
  ModelIdSchema,
  type DiscoveredModel,
  type DiscoverModelsResponse,
  type ModelProvider,
  type ModelSettingsResponse,
} from '@swhi/app-factory-contracts';
import { isAdmin, requireFactorySession, sendError } from '../auth/session.js';
import { recordFactoryAudit } from '../audit/audit.js';
import type { RouteDeps } from '../routes/factory-routes.js';
import {
  ApiErrorEnvelopeSchema,
  DiscoverModelsRequestSchema,
  ModelSettingsResponseSchema,
  SaveModelSettingsSchema,
} from '../schemas.js';
import {
  ModelKeyDecryptionError,
  readDecryptedStoredSettings,
  readModelSettings,
  saveModelSettings,
  type ResolvedModelSettingsInput,
} from './settings.js';
import {
  assertSafeOutboundModelUrl,
  ModelEndpointPolicyError,
  resolveModelBaseUrl,
} from './url-policy.js';

const ROUTE = '/api/v1/app-factory/model-settings';
const DISCOVER_ROUTE = '/api/v1/app-factory/model-settings/models';
const MAX_MODELS_RESPONSE_BYTES = 2 * 1024 * 1024;
// A generated 64 × 64 black PNG, large enough for multimodal endpoint minimums.
const TEST_IMAGE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAAAAACPAi4CAAAAG0lEQVR4nO3BgQAAAADDoPlT3+AEVQEAAAB8AxBAAAFGOA0dAAAAAElFTkSuQmCC';

const VISION_MODEL_RE =
  /(?:^|[-_/:.])(vl|vision|omni|4o|4v|4\.5v|4\.6v|qvq|pixtral|llava|internvl|minicpm-v|step-1v|gpt-4o|gpt-4\.1|gpt-5|claude-3|claude-4|gemini|kimi-k2\.[56]|glm-4v|glm-4\.\dv)(?:$|[-_/:.])/i;
const REASONING_MODEL_RE = /(?:^|[-_/:.])(reasoner|thinking|qwq|qvq|r1|o1|o3|o4)(?:$|[-_/:.])/i;

export function inferModelCapabilities(
  provider: ModelProvider,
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

function fallbackModelsForProvider(provider: ModelProvider): DiscoveredModel[] {
  if (provider === 'custom') return [];
  const meta = FACTORY_MODEL_PROVIDERS[provider];
  const ids = Array.from(new Set([meta.model, meta.visualModel].filter(Boolean)));
  return ids.map((id) => ({
    id,
    ...inferModelCapabilities(provider, id),
  }));
}

function sanitizeUpstreamError(rawBody: string): string {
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

async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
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

export function parseDiscoveredModelsPayload(provider: ModelProvider, payload: unknown): DiscoveredModel[] {
  const rawList: unknown[] = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object'
      ? Array.isArray((payload as { data?: unknown }).data)
        ? ((payload as { data: unknown[] }).data)
        : Array.isArray((payload as { models?: unknown }).models)
          ? ((payload as { models: unknown[] }).models)
          : []
      : [];

  const seen = new Set<string>();
  const models: DiscoveredModel[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const record = item as { id?: unknown; name?: unknown; owned_by?: unknown; ownedBy?: unknown };
    const candidateId = typeof record.id === 'string' ? record.id.trim() : typeof record.name === 'string' ? record.name.trim() : '';
    if (!candidateId || seen.has(candidateId)) continue;
    if (!ModelIdSchema.safeParse(candidateId).success) continue;
    seen.add(candidateId);
    const ownedByRaw = typeof record.owned_by === 'string' ? record.owned_by : typeof record.ownedBy === 'string' ? record.ownedBy : undefined;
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

async function discoverProviderModels(
  provider: ModelProvider,
  baseUrl: string,
  apiKey: string,
  allowedOrigins: readonly string[]
): Promise<{ response?: DiscoverModelsResponse; error?: { statusCode: number; code: string; message: string } }> {
  await assertSafeOutboundModelUrl(baseUrl, allowedOrigins);
  let res: Response;
  try {
    res = await fetch(`${baseUrl}/models`, {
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
        response: DiscoverModelsResponseSchema.parse({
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
        response: DiscoverModelsResponseSchema.parse({
          provider,
          baseUrl,
          models: fallbackModelsForProvider(provider),
          source: 'fallback',
          warning: '服务商返回的模型列表为空，已显示默认候选，也可以直接手动输入模型 ID。',
        }),
      };
    }
    return {
      response: DiscoverModelsResponseSchema.parse({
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
        message: tooLarge ? '模型列表响应体过大（超过 2 MiB），请手动填写模型 ID。' : '无法解析服务商返回的模型列表 JSON。',
      },
    };
  }
}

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
      .map((part) => (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string' ? (part as { text: string }).text : ''))
      .join(' ')
      .trim();
    if (joined) return joined;
  }
  if (typeof message.reasoning_content === 'string' && message.reasoning_content.trim()) {
    return message.reasoning_content.trim();
  }
  return '';
}

async function probeModel(options: {
  provider: ModelProvider;
  baseUrl: string;
  apiKey: string;
  model: string;
  vision: boolean;
  label: string;
  allowedOrigins: readonly string[];
  hasSeparateVisualConnection?: boolean;
}): Promise<string | null> {
  const { provider, baseUrl, apiKey, model, vision, label, allowedOrigins, hasSeparateVisualConnection } = options;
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
    return fetch(`${baseUrl}/chat/completions`, {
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

export function registerModelSettingsRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { pool, config, platform, runner } = deps;
  const secret = () => config.modelSettingsSecret ?? config.internalToken;
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  const requireAdminPreValidation = async (
    request: import('fastify').FastifyRequest,
    reply: import('fastify').FastifyReply
  ) => {
    const session = await requireFactorySession(request, reply, pool, config, platform);
    if (!session) return reply;
    if (!isAdmin(session)) {
      sendError(reply, 403, 'ADMIN_REQUIRED', '只有平台管理员可以管理模型 API。', request.id);
      return reply;
    }
    request.factorySession = session;
  };

  typedApp.get(
    ROUTE,
    {
      schema: {
        tags: ['ModelSettings'],
        summary: 'Get configured model provider settings and Runner readiness',
        operationId: 'getModelSettings',
        security: [{ sessionCookie: [] }],
        response: {
          200: ModelSettingsResponseSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireAdminPreValidation,
    },
    async (_request, reply) => {
      const [settings, health] = await Promise.all([readModelSettings(pool), runner.health()]);
      return reply.code(200).send({
        settings,
        runnerReady: health?.status === 'ok',
        customBaseUrlAllowed: true,
        allowedCustomOrigins: config.allowedModelOrigins,
      } satisfies ModelSettingsResponse);
    }
  );

  typedApp.post(
    DISCOVER_ROUTE,
    {
      schema: {
        tags: ['ModelSettings'],
        summary: 'Discover available models from a configured or candidate provider endpoint',
        operationId: 'discoverProviderModels',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: DiscoverModelsRequestSchema,
        response: {
          200: DiscoverModelsResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          422: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireAdminPreValidation,
    },
    async (request, reply) => {
      const data = request.body;

      let baseUrl: string;
      try {
        baseUrl = resolveModelBaseUrl(data.provider, data.baseUrl, config.allowedModelOrigins);
      } catch (error) {
        if (error instanceof ModelEndpointPolicyError) {
          return sendError(reply, error.statusCode, error.code, error.message, request.id);
        }
        throw error;
      }

      let apiKey = data.apiKey;
      if (!apiKey && data.useSavedKey) {
        try {
          const stored = await readDecryptedStoredSettings(pool, secret());
          if (data.target === 'visual') {
            if (
              stored?.visualConnection &&
              stored.visualConnection.provider === data.provider &&
              stored.visualConnection.baseUrl === baseUrl
            ) {
              apiKey = stored.visualConnection.apiKey;
            } else if (stored && stored.provider === data.provider && stored.baseUrl === baseUrl) {
              apiKey = stored.apiKey;
            }
          } else if (stored && stored.provider === data.provider && stored.baseUrl === baseUrl) {
            apiKey = stored.apiKey;
          }
        } catch (error) {
          if (error instanceof ModelKeyDecryptionError) {
            return sendError(reply, 422, error.code, error.message, request.id);
          }
          throw error;
        }
        if (!apiKey) {
          return sendError(
            reply,
            400,
            'API_KEY_REQUIRED',
            '切换服务商或自定义地址后，请重新输入对应的 API Key 以拉取模型列表。',
            request.id
          );
        }
      }
      if (!apiKey) {
        return sendError(reply, 400, 'API_KEY_REQUIRED', '请先输入 API Key。', request.id);
      }

      try {
        const outcome = await discoverProviderModels(
          data.provider,
          baseUrl,
          apiKey,
          config.allowedModelOrigins
        );
        if (outcome.error) {
          return sendError(
            reply,
            outcome.error.statusCode,
            outcome.error.code,
            outcome.error.message,
            request.id
          );
        }
        return reply.code(200).send(outcome.response!);
      } catch (error) {
        if (error instanceof ModelEndpointPolicyError) {
          return sendError(reply, error.statusCode, error.code, error.message, request.id);
        }
        throw error;
      }
    }
  );

  typedApp.post(
    ROUTE,
    {
      schema: {
        tags: ['ModelSettings'],
        summary: 'Probe and persist model provider credentials and model selections',
        operationId: 'saveModelSettings',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: SaveModelSettingsSchema,
        response: {
          200: ModelSettingsResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          422: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireAdminPreValidation,
    },
    async (request, reply) => {
      const session = request.factorySession!;
      const data = request.body;

      let primaryBaseUrl: string;
      let visualBaseUrl: string | null = null;
      try {
        primaryBaseUrl = resolveModelBaseUrl(data.provider, data.baseUrl, config.allowedModelOrigins);
        if (data.visualConnection) {
          visualBaseUrl = resolveModelBaseUrl(
            data.visualConnection.provider,
            data.visualConnection.baseUrl,
            config.allowedModelOrigins
          );
        }
      } catch (error) {
        if (error instanceof ModelEndpointPolicyError) {
          return sendError(reply, error.statusCode, error.code, error.message, request.id);
        }
        throw error;
      }

      let stored = null;
      if (!data.apiKey || (data.visualConnection && !data.visualConnection.apiKey)) {
        try {
          stored = await readDecryptedStoredSettings(pool, secret());
        } catch (error) {
          if (error instanceof ModelKeyDecryptionError) {
            return sendError(reply, 422, error.code, error.message, request.id);
          }
          throw error;
        }
      }

      let primaryApiKey = data.apiKey;
      if (!primaryApiKey) {
        if (stored && stored.provider === data.provider && stored.baseUrl === primaryBaseUrl) {
          primaryApiKey = stored.apiKey;
        } else {
          return sendError(
            reply,
            400,
            'API_KEY_REQUIRED',
            '首次配置或更换服务商/接口地址时必须填写 API Key。',
            request.id
          );
        }
      }

      let resolvedVisual: ResolvedModelSettingsInput['visualConnection'] = null;
      if (data.visualConnection && visualBaseUrl) {
        let visualApiKey = data.visualConnection.apiKey;
        if (!visualApiKey) {
          if (
            stored?.visualConnection &&
            stored.visualConnection.provider === data.visualConnection.provider &&
            stored.visualConnection.baseUrl === visualBaseUrl
          ) {
            visualApiKey = stored.visualConnection.apiKey;
          } else if (
            data.visualConnection.provider === data.provider &&
            visualBaseUrl === primaryBaseUrl
          ) {
            visualApiKey = primaryApiKey;
          } else {
            return sendError(
              reply,
              400,
              'VISUAL_API_KEY_REQUIRED',
              '启用独立视觉服务商或更换视觉接口地址时，请填写视觉服务商的 API Key。',
              request.id
            );
          }
        }
        resolvedVisual = {
          provider: data.visualConnection.provider,
          baseUrl: visualBaseUrl,
          apiKey: visualApiKey,
        };
      }

      const reasoningModel = data.reasoningModel?.trim() || null;

      try {
        const probes: Array<Promise<string | null>> = [
          probeModel({
            provider: data.provider,
            baseUrl: primaryBaseUrl,
            apiKey: primaryApiKey,
            model: data.model,
            vision: false,
            label: '开发模型',
            allowedOrigins: config.allowedModelOrigins,
          }),
          probeModel({
            provider: resolvedVisual?.provider ?? data.provider,
            baseUrl: resolvedVisual?.baseUrl ?? primaryBaseUrl,
            apiKey: resolvedVisual?.apiKey ?? primaryApiKey,
            model: data.visualModel,
            vision: true,
            label: '视觉验收模型',
            allowedOrigins: config.allowedModelOrigins,
            hasSeparateVisualConnection: Boolean(resolvedVisual),
          }),
        ];
        if (reasoningModel && reasoningModel !== data.model) {
          probes.push(
            probeModel({
              provider: data.provider,
              baseUrl: primaryBaseUrl,
              apiKey: primaryApiKey,
              model: reasoningModel,
              vision: false,
              label: '推理模型',
              allowedOrigins: config.allowedModelOrigins,
            })
          );
        }
        const results = await Promise.all(probes);
        const firstError = results.find(Boolean);
        if (firstError) {
          return sendError(reply, 422, 'MODEL_CONNECTION_FAILED', firstError, request.id);
        }
      } catch (error) {
        if (error instanceof ModelEndpointPolicyError) {
          return sendError(reply, error.statusCode, error.code, error.message, request.id);
        }
        throw error;
      }

      let settings;
      try {
        settings = await saveModelSettings(pool, secret(), {
          provider: data.provider,
          baseUrl: primaryBaseUrl,
          model: data.model,
          visualModel: data.visualModel,
          reasoningModel,
          apiKey: primaryApiKey,
          visualConnection: resolvedVisual,
        });
      } catch (error) {
        const coded = error as { statusCode?: number; code?: string; message?: string };
        if (coded?.statusCode && coded?.code) {
          return sendError(
            reply,
            coded.statusCode,
            coded.code,
            coded.message ?? '保存失败',
            request.id
          );
        }
        throw error;
      }

      await recordFactoryAudit(pool, {
        actorUserId: session.user.id,
        actorLogin: session.user.login,
        action: 'factory.model_settings.update',
        targetType: 'model_settings',
        targetId: data.provider,
        outcome: 'success',
        requestId: request.id,
        metadata: {
          provider: data.provider,
          baseUrl: primaryBaseUrl,
          model: data.model,
          visualModel: data.visualModel,
          reasoningModel,
          visualProvider: resolvedVisual?.provider ?? null,
        },
      });

      const health = await runner.health();
      return reply.code(200).send({
        settings,
        runnerReady: health?.status === 'ok',
        customBaseUrlAllowed: true,
        allowedCustomOrigins: config.allowedModelOrigins,
      } satisfies ModelSettingsResponse);
    }
  );
}
