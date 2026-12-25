import type { AiInternalClient } from '@swhi/service-kit';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { requireFactorySession } from '../auth/session.js';
import type { AppFactoryConfig } from '../config/env.js';
import type { RunnerClient } from '../runner/client.js';
import { ApiErrorEnvelopeSchema, FactoryAiStatusResponseSchema } from '../schemas.js';

export interface AiStatusRouteDeps {
  pool: Pool;
  config: AppFactoryConfig;
  platform: PlatformAuthClient;
  runner: RunnerClient;
  aiClient: AiInternalClient;
}

export function registerAiStatusRoutes(app: FastifyInstance, deps: AiStatusRouteDeps): void {
  const { pool, config, platform, runner, aiClient } = deps;
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  const requireSessionPreValidation = async (request: FastifyRequest, reply: FastifyReply) => {
    const session = await requireFactorySession(request, reply, pool, config, platform);
    if (!session) return reply;
    request.factorySession = session;
  };

  typedApp.get(
    '/api/v1/app-factory/ai-status',
    {
      schema: {
        tags: ['AiStatus'],
        summary: 'Get centralized AI Center readiness, app policy status, and Runner availability for App Factory',
        operationId: 'getFactoryAiStatus',
        security: [{ sessionCookie: [] }],
        response: {
          200: FactoryAiStatusResponseSchema,
          401: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireSessionPreValidation,
    },
    async (_request, reply) => {
      const [aiStatus, runnerHealth] = await Promise.all([
        aiClient.getStatus().catch(() => null),
        runner.health().catch(() => null),
      ]);

      return reply.code(200).send({
        configured: Boolean(aiStatus?.configured),
        appEnabled: Boolean(aiStatus?.appEnabled),
        runnerReady: Boolean(runnerHealth && runnerHealth.status === 'ok'),
        supportsVision: Boolean(aiStatus?.supportsVision),
        supportsReasoning: Boolean(aiStatus?.supportsReasoning),
        providerLabel: aiStatus?.providerLabel ?? null,
        defaultModel: aiStatus?.defaultModel ?? null,
        aiHubAppId: 'ai.workspace' as const,
      });
    }
  );
}
