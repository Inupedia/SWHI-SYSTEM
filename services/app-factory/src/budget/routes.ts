import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { isAdmin, requireFactorySession, sendError } from '../auth/session.js';
import { recordFactoryAudit } from '../audit/audit.js';
import type { RouteDeps } from '../routes/factory-routes.js';
import {
  ApiErrorEnvelopeSchema,
  BudgetSettingsResponseSchema,
  SaveBudgetSettingsSchema,
} from '../schemas.js';
import { readBudgetSettings, saveBudgetSettings } from './settings.js';

const ROUTE = '/api/v1/app-factory/budget-settings';

export function registerBudgetSettingsRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { pool, config, platform } = deps;
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    ROUTE,
    {
      schema: {
        tags: ['BudgetSettings'],
        summary: 'Get the active generation budget policy and its configuration source',
        operationId: 'getBudgetSettings',
        security: [{ sessionCookie: [] }],
        response: {
          200: BudgetSettingsResponseSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        const session = await requireFactorySession(request, reply, pool, config, platform);
        if (!session) return reply;
        if (!isAdmin(session)) {
          sendError(
            reply,
            403,
            'ADMIN_REQUIRED',
            '只有平台管理员可以查看与调整生成预算策略。',
            request.id
          );
          return reply;
        }
        request.factorySession = session;
      },
    },
    async (_request, reply) => {
      const settings = await readBudgetSettings(pool, config);
      return reply.code(200).send(settings);
    }
  );

  typedApp.post(
    ROUTE,
    {
      schema: {
        tags: ['BudgetSettings'],
        summary: 'Update the persistent generation budget policy',
        operationId: 'saveBudgetSettings',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: SaveBudgetSettingsSchema,
        response: {
          200: BudgetSettingsResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        const session = await requireFactorySession(request, reply, pool, config, platform);
        if (!session) return reply;
        if (!isAdmin(session)) {
          sendError(
            reply,
            403,
            'ADMIN_REQUIRED',
            '只有平台管理员可以调整生成预算策略。',
            request.id
          );
          return reply;
        }
        request.factorySession = session;
      },
    },
    async (request, reply) => {
      const session = request.factorySession!;
      try {
        const saved = await saveBudgetSettings(pool, request.body);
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
        return reply.code(200).send(saved);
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
    }
  );
}
