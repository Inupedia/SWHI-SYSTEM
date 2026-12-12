import type { FastifyInstance } from 'fastify';
import { SaveBudgetSettingsSchema } from '@swhi/app-factory-contracts';
import { isAdmin, requireFactorySession, sendError } from '../auth/session.js';
import { recordFactoryAudit } from '../audit/audit.js';
import type { RouteDeps } from '../routes/factory-routes.js';
import { readBudgetSettings, saveBudgetSettings } from './settings.js';

const ROUTE = '/api/v1/app-factory/budget-settings';

export function registerBudgetSettingsRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { pool, config, platform } = deps;

  app.get(ROUTE, async (request, reply) => {
    const session = await requireFactorySession(request, reply, pool, config, platform);
    if (!session) return;
    if (!isAdmin(session)) {
      return sendError(reply, 403, 'ADMIN_REQUIRED', '只有平台管理员可以查看与调整生成预算策略。', request.id);
    }
    const settings = await readBudgetSettings(pool, config);
    return reply.send(settings);
  });

  app.post(ROUTE, async (request, reply) => {
    const session = await requireFactorySession(request, reply, pool, config, platform);
    if (!session) return;
    if (!isAdmin(session)) {
      return sendError(reply, 403, 'ADMIN_REQUIRED', '只有平台管理员可以调整生成预算策略。', request.id);
    }
    const parsed = SaveBudgetSettingsSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(
        reply,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? '请填写有效的预算参数。',
        request.id
      );
    }
    try {
      const saved = await saveBudgetSettings(pool, parsed.data);
      await recordFactoryAudit(pool, {
        actorUserId: session.user.id,
        actorLogin: session.user.login,
        action: 'factory.budget_settings.update',
        targetType: 'budget_settings',
        targetId: 'singleton',
        outcome: 'success',
        requestId: request.id,
        metadata: {
          maxModelCalls: saved.policy.maxModelCalls,
          maxTokens: saved.policy.maxTokens,
          softTokens: saved.policy.softTokens,
          deadlineMinutes: saved.policy.deadlineMinutes,
          onBudgetExceeded: saved.policy.onBudgetExceeded,
        },
      });
      return reply.send(saved);
    } catch (error) {
      const coded = error as { statusCode?: number; code?: string; message?: string };
      if (coded?.statusCode && coded?.code) {
        return sendError(reply, coded.statusCode, coded.code, coded.message ?? '保存失败', request.id);
      }
      throw error;
    }
  });
}
