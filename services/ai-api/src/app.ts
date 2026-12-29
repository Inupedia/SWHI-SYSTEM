import { randomUUID } from 'node:crypto';
import cookie from '@fastify/cookie';
import swagger from '@fastify/swagger';
import {
  buildRedactedLoggerOption,
  buildValidationFieldErrors,
  createBasePlatformAuthClient,
  createPlatformEventPublisher,
  isTrustedSingleHopProxy,
  NOOP_PLATFORM_EVENT_PUBLISHER,
  type BasePlatformAuthClient,
  type PlatformEventPublisher,
  type QueryableDb,
} from '@swhi/service-kit';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  isResponseSerializationError,
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { z } from 'zod';
import { registerAiPersonalAgentRoutes } from './agents/personal-routes.js';
import { registerAiWorkspaceRoutes } from './agents/routes.js';
import { registerAiAuthRoutes } from './auth/routes.js';
import { sendAiError } from './auth/session.js';
import type { AiApiConfig } from './config/env.js';
import { registerAiInternalInferenceRoutes } from './inference/routes.js';
import { registerAiLeaseProxyRoutes } from './leases/proxy-routes.js';
import { registerAiInternalLeaseRoutes } from './leases/routes.js';
import { registerAiInternalMcpRoutes } from './mcp/routes.js';
import { registerAiModelSettingsRoutes } from './models/routes.js';
import { probeAgentRunnerReady } from './orchestrator/agent-runner-client.js';
import { registerAiOrchestratorRoutes } from './orchestrator/routes.js';
import type { AiToolBrokerAdapter } from './orchestrator/tool-broker-client.js';
import { registerAiPolicyRoutes } from './policies/routes.js';
import { registerAiGovernanceRoutes } from './skills/governance-routes.js';
import { registerAiSkillRoutes } from './skills/routes.js';
import { registerAiInternalTeamRoutes } from './team/routes.js';

export interface BuildAiAppOptions {
  pool: QueryableDb;
  config: AiApiConfig;
  platformClient?: BasePlatformAuthClient;
  eventPublisher?: PlatformEventPublisher;
  toolBroker?: AiToolBrokerAdapter;
  fetchImpl?: typeof fetch;
  logger?: boolean;
}

const HealthLiveSchema = z.object({
  status: z.literal('ok'),
  service: z.literal('@swhi/ai-api'),
  timestamp: z.string(),
});

const HealthReadySchema = z.object({
  status: z.literal('ok'),
  service: z.literal('@swhi/ai-api'),
  timestamp: z.string(),
});

const HealthDegradedSchema = z.object({
  status: z.literal('degraded'),
  error: z.string(),
});

export async function buildAiApp(options: BuildAiAppOptions): Promise<FastifyInstance> {
  const { pool, config, fetchImpl } = options;
  const platformClient =
    options.platformClient ??
    createBasePlatformAuthClient({
      platformApiInternalUrl: config.platformApiInternalUrl,
      serviceId: config.serviceId,
      serviceSecret: config.serviceSecret,
      appId: config.appId,
      audienceOrigin: config.audienceOrigin,
    });
  const eventPublisher =
    options.eventPublisher ??
    (options.platformClient && !fetchImpl
      ? NOOP_PLATFORM_EVENT_PUBLISHER
      : createPlatformEventPublisher({
          platformApiInternalUrl: config.platformApiInternalUrl,
          serviceId: config.serviceId,
          serviceSecret: config.serviceSecret,
          fetchImpl,
        }));

  const app = Fastify({
    logger: buildRedactedLoggerOption(options.logger, {
      defaultEnabled: config.nodeEnv !== 'test',
      level: config.logLevel,
    }),
    genReqId: () => randomUUID(),
    bodyLimit: 1024 * 1024,
    trustProxy: isTrustedSingleHopProxy,
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(cookie);

  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'SWHI AI Platform API',
        version: '1.0.0',
        description:
          'Centralized SWHI AI Hub API for model provider vaults, per-application access and quota governance, enterprise agent catalog, playground sandbox, and usage observability.',
      },
      tags: [
        { name: 'Health', description: 'Service liveness and readiness probes' },
        { name: 'Auth', description: 'Launch ticket exchange and business session management' },
        { name: 'Workspace', description: 'AI platform availability and runtime summary' },
        { name: 'Agents', description: 'Enterprise AI agent catalog and administration' },
        { name: 'Skills', description: 'Reusable native SKILL.md procedures, version snapshots, and promotion governance' },
        { name: 'Playground', description: 'User-private prompt testing and debugging sandbox' },
        { name: 'ModelSettings', description: 'Administrator model connection vault and live probes' },
        { name: 'Policies', description: 'Administrator per-application AI access and quota matrix' },
        { name: 'Observability', description: 'Token usage ledger and sanitized audit trail' },
      ],
      components: {
        securitySchemes: {
          sessionCookie: {
            type: 'apiKey',
            in: 'cookie',
            name: config.sessionCookieName,
            description: 'HttpOnly AI Hub session cookie established via POST /api/v1/ai/auth/exchange',
          },
          csrfToken: {
            type: 'apiKey',
            in: 'header',
            name: 'X-CSRF-Token',
            description: 'Session-bound CSRF token required on mutating requests',
          },
        },
      },
    },
    transform: jsonSchemaTransform,
  });

  app.decorateRequest('aiSession', null);

  app.addHook('onSend', async (request, reply, payload) => {
    if (request.url.startsWith('/api/')) {
      reply.header('Cache-Control', 'private, no-store');
    }
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    return payload;
  });

  app.setErrorHandler((error, request, reply) => {
    const fastifyErr = error as FastifyError & { validationContext?: string };

    if (
      hasZodFastifySchemaValidationErrors(error) ||
      (Array.isArray(fastifyErr.validation) && fastifyErr.validation.length > 0)
    ) {
      const validationList = hasZodFastifySchemaValidationErrors(error)
        ? error.validation
        : (fastifyErr.validation ?? []);
      const fieldErrors = buildValidationFieldErrors(validationList, fastifyErr.validationContext);
      const firstMessage = validationList[0]?.message?.trim();
      return sendAiError(
        reply,
        400,
        'VALIDATION_ERROR',
        firstMessage ? firstMessage.slice(0, 400) : '请求参数不符合校验规则',
        request.id,
        fieldErrors
      );
    }

    const statusCode = typeof fastifyErr.statusCode === 'number' ? fastifyErr.statusCode : 500;
    if (statusCode === 413 || fastifyErr.code === 'FST_ERR_CTP_BODY_TOO_LARGE') {
      return sendAiError(reply, 413, 'PAYLOAD_TOO_LARGE', '请求载荷超出限制', request.id);
    }
    if (
      (error !== null && typeof error === 'object' && isResponseSerializationError(error)) ||
      statusCode >= 500
    ) {
      request.log.error({ err: error }, 'ai-api request failed');
      return sendAiError(reply, 500, 'INTERNAL_ERROR', 'AI 中心服务暂时不可用', request.id);
    }
    const safeMessage =
      error instanceof Error && error.message.trim()
        ? error.message.trim().slice(0, 400)
        : '请求无效';
    return sendAiError(reply, statusCode, 'BAD_REQUEST', safeMessage, request.id);
  });

  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    '/health/live',
    {
      schema: {
        tags: ['Health'],
        summary: 'Liveness probe',
        operationId: 'getAiHealthLive',
        security: [],
        response: { 200: HealthLiveSchema },
      },
    },
    async () => ({
      status: 'ok' as const,
      service: '@swhi/ai-api' as const,
      timestamp: new Date().toISOString(),
    })
  );

  typedApp.get(
    '/health/ready',
    {
      schema: {
        tags: ['Health'],
        summary: 'Readiness probe verifying PostgreSQL connectivity',
        operationId: 'getAiHealthReady',
        security: [],
        response: {
          200: HealthReadySchema,
          503: HealthDegradedSchema,
        },
      },
    },
    async (_request, reply) => {
      try {
        await pool.query('SELECT 1');
      } catch {
        return reply.code(503).send({
          status: 'degraded' as const,
          error: 'database_unavailable',
        });
      }
      if (config.agentRunnerUrl) {
        const runnerOk = await probeAgentRunnerReady({
          runnerUrl: config.agentRunnerUrl,
          fetchImpl,
        });
        if (!runnerOk) {
          return reply.code(503).send({
            status: 'degraded' as const,
            error: 'agent_runner_unavailable',
          });
        }
      }
      return reply.code(200).send({
        status: 'ok' as const,
        service: '@swhi/ai-api' as const,
        timestamp: new Date().toISOString(),
      });
    }
  );

  registerAiAuthRoutes(app, pool, config, platformClient);
  registerAiModelSettingsRoutes(app, {
    db: pool,
    config,
    platformClient,
    eventPublisher,
    fetchImpl,
  });
  registerAiPolicyRoutes(app, { db: pool, config, platformClient, eventPublisher });
  registerAiWorkspaceRoutes(app, {
    db: pool,
    config,
    platformClient,
    eventPublisher,
    toolBroker: options.toolBroker,
    fetchImpl,
  });
  registerAiPersonalAgentRoutes(app, {
    db: pool,
    config,
    platformClient,
    eventPublisher,
  });
  registerAiSkillRoutes(app, {
    db: pool,
    config,
    platformClient,
    eventPublisher,
    toolBroker: options.toolBroker,
    fetchImpl,
  });
  registerAiGovernanceRoutes(app, {
    db: pool,
    config,
    platformClient,
    eventPublisher,
    toolBroker: options.toolBroker,
    fetchImpl,
  });
  registerAiInternalLeaseRoutes(app, { db: pool, config });
  registerAiLeaseProxyRoutes(app, { db: pool, config, fetchImpl });
  registerAiInternalInferenceRoutes(app, { db: pool, config, fetchImpl });
  registerAiInternalMcpRoutes(app, {
    db: pool,
    config,
    toolBroker: options.toolBroker,
    fetchImpl,
  });
  registerAiOrchestratorRoutes(app, { db: pool, config, toolBroker: options.toolBroker, fetchImpl });
  registerAiInternalTeamRoutes(app, { db: pool, config, toolBroker: options.toolBroker, fetchImpl });

  return app;
}
