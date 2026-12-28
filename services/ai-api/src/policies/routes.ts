import type {
  BasePlatformAuthClient,
  PlatformEventPublisher,
  QueryableDb,
  VerifiedBusinessSession,
} from '@swhi/service-kit';
import {
  AiAppPoliciesResponseSchema,
  AiAppPolicySchema,
  AiCallerIdSchema,
  AiUpdateAppPolicySchema,
  ApiErrorEnvelopeSchema,
} from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { recordAiAudit } from '../audit/audit.js';
import { requireAiAdminSession } from '../auth/session.js';
import type { AiApiConfig } from '../config/env.js';
import { listAiAppPolicies, updateAiAppPolicy } from './store.js';

export function registerAiPolicyRoutes(
  app: FastifyInstance,
  deps: {
    db: QueryableDb;
    config: AiApiConfig;
    platformClient?: BasePlatformAuthClient;
    eventPublisher?: PlatformEventPublisher;
  }
): void {
  const { db, config, platformClient, eventPublisher } = deps;
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  const requireAdmin = async (
    request: FastifyRequest & { aiSession?: VerifiedBusinessSession },
    reply: FastifyReply
  ) => {
    const session = await requireAiAdminSession(request, reply, db, config, platformClient);
    if (!session) return reply;
    request.aiSession = session;
  };

  typedApp.get(
    '/api/v1/ai/admin/app-policies',
    {
      schema: {
        tags: ['Policies'],
        summary: 'List per-application AI access and quota policies',
        operationId: 'listAiAppPolicies',
        security: [{ sessionCookie: [] }],
        response: {
          200: AiAppPoliciesResponseSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireAdmin,
    },
    async (_request, reply) => {
      const items = await listAiAppPolicies(db);
      return reply.code(200).send({ items });
    }
  );

  typedApp.put(
    '/api/v1/ai/admin/app-policies/:appId',
    {
      schema: {
        tags: ['Policies'],
        summary: 'Update AI enablement and token quota policy for a consumer application',
        operationId: 'updateAiAppPolicy',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: z.object({ appId: AiCallerIdSchema }),
        body: AiUpdateAppPolicySchema,
        response: {
          200: AiAppPolicySchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireAdmin,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const updated = await updateAiAppPolicy(db, request.params.appId, request.body);
      await recordAiAudit(db, {
        actorUserId: session.user.id,
        actorLogin: session.user.login,
        action: 'ai.app_policy.update',
        targetType: 'app_policy',
        targetId: request.params.appId,
        outcome: 'success',
        requestId: request.id,
        metadata: {
          enabled: updated.enabled,
          maxTokensPerTask: updated.maxTokensPerTask,
          maxModelCallsPerTask: updated.maxModelCallsPerTask,
          dailyTokenLimit: updated.dailyTokenLimit,
        },
      });
      eventPublisher?.publishFireAndForget({
        topic: 'ai.policies.changed',
        scope: { kind: 'broadcast' },
      });
      return reply.code(200).send(updated);
    }
  );
}
