import type { FastifyInstance } from 'fastify';
import {
  FACTORY_MODEL_PROVIDERS,
  SaveModelSettingsSchema,
  type ModelSettingsResponse,
  type SaveModelSettings,
} from '@swhi/app-factory-contracts';
import { requireFactorySession, sendError } from '../auth/session.js';
import type { RouteDeps } from '../routes/factory-routes.js';
import { readModelSettings, saveModelSettings } from './settings.js';

const ROUTE = '/api/v1/app-factory/model-settings';
// A generated 64 × 64 black PNG, large enough for multimodal endpoint minimums.
const TEST_IMAGE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAAAAACPAi4CAAAAG0lEQVR4nO3BgQAAAADDoPlT3+AEVQEAAAB8AxBAAAFGOA0dAAAAAElFTkSuQmCC';

async function probeModel(settings: SaveModelSettings, vision: boolean): Promise<string | null> {
  const base = FACTORY_MODEL_PROVIDERS[settings.provider].baseUrl;
  const content = vision
    ? [{ type: 'text', text: 'Describe the image in one word.' }, { type: 'image_url', image_url: { url: TEST_IMAGE } }]
    : 'Reply with OK.';
  const model = vision ? settings.visualModel : settings.model;
  const label = vision ? '视觉模型' : '开发模型';
  const thinking = settings.provider === 'qwen'
    ? { enable_thinking: false }
    : { thinking: { type: 'disabled' } };
  try {
    const response = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${settings.apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model, messages: [{ role: 'user', content }], max_tokens: 256, stream: false, ...thinking }),
      redirect: 'error',
      signal: AbortSignal.timeout(25_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return `${label}连接失败（HTTP ${response.status}），请检查密钥、模型名称及账户权限。`;
    }
    const result = await response.json() as { choices?: Array<{ message?: { content?: unknown } }> };
    const answer = result.choices?.[0]?.message?.content;
    return typeof answer === 'string' && answer.trim()
      ? null
      : `${label}未返回有效内容，请检查模型能力或更换模型。`;
  } catch {
    return `${label}连接失败，请检查网络或稍后重试。`;
  }
}

export function registerModelSettingsRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { pool, config, platform, runner } = deps;

  app.get(ROUTE, async (request, reply) => {
    const session = await requireFactorySession(request, reply, pool, config, platform);
    if (!session) return;
    if (!session.user.roles.includes('platform_admin')) {
      return sendError(reply, 403, 'ADMIN_REQUIRED', '只有平台管理员可以管理模型 API。', request.id);
    }
    const [settings, health] = await Promise.all([readModelSettings(pool), runner.health()]);
    return reply.send({ settings, runnerReady: health?.status === 'ok' } satisfies ModelSettingsResponse);
  });

  app.post(ROUTE, async (request, reply) => {
    const session = await requireFactorySession(request, reply, pool, config, platform);
    if (!session) return;
    if (!session.user.roles.includes('platform_admin')) {
      return sendError(reply, 403, 'ADMIN_REQUIRED', '只有平台管理员可以管理模型 API。', request.id);
    }
    const parsed = SaveModelSettingsSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', '请填写受支持的服务商、模型名称及 API Key。', request.id);
    }
    const [developmentError, visualError] = await Promise.all([
      probeModel(parsed.data, false),
      probeModel(parsed.data, true),
    ]);
    const error = developmentError ?? visualError;
    if (error) return sendError(reply, 422, 'MODEL_CONNECTION_FAILED', error, request.id);
    const settings = await saveModelSettings(pool, config.modelSettingsSecret ?? config.internalToken, parsed.data);
    const health = await runner.health();
    return reply.send({ settings, runnerReady: health?.status === 'ok' } satisfies ModelSettingsResponse);
  });
}
