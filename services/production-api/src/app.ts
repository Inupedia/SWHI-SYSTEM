import { randomUUID } from 'node:crypto';
import cookie from '@fastify/cookie';
import swagger from '@fastify/swagger';
import Fastify, {
  type FastifyError,
  type FastifyInstance,
  type FastifyServerOptions,
} from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  isResponseSerializationError,
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import {
  buildRedactedLoggerOption,
  buildValidationFieldErrors,
  createPlatformEventPublisher,
  isTrustedSingleHopProxy,
  NOOP_PLATFORM_EVENT_PUBLISHER,
  type PlatformEventPublisher,
} from '@swhi/service-kit';
import type { Pool } from 'pg';
import { createPlatformAuthClient, type PlatformAuthClient } from './auth/platform-client.js';
import { registerAuthRoutes } from './auth/routes.js';
import { sendError } from './auth/session.js';
import type { ProductionApiConfig } from './config/env.js';
import { registerEnterpriseProxyRoutes } from './ext/routes.js';
import { UpstreamTokenCache } from './ext/token-cache.js';
import { EnterpriseProxyTraceBuffer } from './ext/trace-buffer.js';
import { registerDiagnosticsRoutes } from './routes/diagnostics.js';
import { registerFilesBridgeRoutes } from './routes/files-bridge.js';
import { registerInternalCollaborationRoutes } from './routes/internal-collaboration.js';
import { registerInternalFilesBridgeRoutes } from './routes/internal-files-bridge.js';
import { registerProjectRoutes } from './routes/projects.js';
import { registerProviderRoutes } from './routes/providers.js';
import { registerProductionAiToolRoutes } from './routes/ai-tools.js';
import { registerWorkflowRoutes } from './routes/workflow.js';
import { HealthDegradedResponseSchema, HealthLiveResponseSchema } from './schemas.js';

export interface BuildAppOptions {
  pool: Pool;
  config: ProductionApiConfig;
  platformClient?: PlatformAuthClient;
  eventPublisher?: PlatformEventPublisher;
  logger?: FastifyServerOptions['logger'];
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const { pool, config } = options;
  const platformClient = options.platformClient ?? createPlatformAuthClient(config);
  const eventPublisher =
    options.eventPublisher ??
    (options.platformClient
      ? NOOP_PLATFORM_EVENT_PUBLISHER
      : createPlatformEventPublisher({
          platformApiInternalUrl: config.platformApiInternalUrl,
          serviceId: config.serviceId,
          serviceSecret: config.serviceSecret,
        }));

  const app = Fastify({
    logger: buildRedactedLoggerOption(options.logger, {
      defaultEnabled: config.nodeEnv !== 'test',
    }),
    genReqId: () => randomUUID(),
    bodyLimit: 256 * 1024,
    trustProxy: isTrustedSingleHopProxy,
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(cookie);

  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'SWHI Production API',
        version: '1.0.0',
        description: 'Independent Production Management business backend API.',
      },
      tags: [
        { name: 'Health', description: 'Service liveness and readiness probes' },
        {
          name: 'Auth',
          description: 'Production Management Launch Ticket redemption, business session introspection, and logout',
        },
        {
          name: 'Projects',
          description: 'User-scoped project directory, export, and detail endpoints',
        },
        {
          name: 'Workbench',
          description: 'User-scoped workbench summary metrics, tasks, and milestones',
        },
        {
          name: 'Rules',
          description: 'Authoritative Production Management domain rule validation endpoints',
        },
      ],
      components: {
        securitySchemes: {
          sessionCookie: {
            type: 'apiKey',
            in: 'cookie',
            name: config.sessionCookieName,
            description:
              'HttpOnly Production Management business session cookie established via POST /api/v1/auth/redeem-ticket',
          },
          csrfToken: {
            type: 'apiKey',
            in: 'header',
            name: 'X-CSRF-Token',
            description:
              'Session-bound CSRF token returned by /api/v1/auth/redeem-ticket and /api/v1/auth/me; required on state-changing requests',
          },
        },
      },
    },
    transform: jsonSchemaTransform,
  });

  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Cache-Control', 'no-store');
    reply.header('X-Request-Id', request.id);
    return payload;
  });

  app.setNotFoundHandler((request, reply) => {
    sendError(reply, 404, 'NOT_FOUND', 'Route not found', request.id);
  });

  app.setErrorHandler((error, request, reply) => {
    const fastifyErr = error as FastifyError & {
      validationContext?: string;
    };

    if (
      hasZodFastifySchemaValidationErrors(error) ||
      (Array.isArray(fastifyErr.validation) && fastifyErr.validation.length > 0)
    ) {
      const validationList = hasZodFastifySchemaValidationErrors(error)
        ? error.validation
        : (fastifyErr.validation ?? []);
      const fieldErrors = buildValidationFieldErrors(validationList, fastifyErr.validationContext);
      sendError(
        reply,
        400,
        'VALIDATION_ERROR',
        'Request validation failed',
        request.id,
        fieldErrors
      );
      return;
    }

    const statusCode =
      typeof fastifyErr.statusCode === 'number' ? fastifyErr.statusCode : 500;

    if (statusCode === 413 || fastifyErr.code === 'FST_ERR_CTP_BODY_TOO_LARGE') {
      sendError(reply, 413, 'PAYLOAD_TOO_LARGE', 'Request payload too large', request.id);
      return;
    }

    if (
      fastifyErr.code === 'FST_ERR_CTP_INVALID_JSON_BODY' ||
      fastifyErr.code === 'FST_ERR_CTP_EMPTY_JSON_BODY' ||
      (error instanceof SyntaxError && statusCode === 400)
    ) {
      sendError(reply, 400, 'INVALID_JSON', 'Malformed JSON request body', request.id);
      return;
    }

    if (
      (error !== null && typeof error === 'object' && isResponseSerializationError(error)) ||
      statusCode >= 500
    ) {
      request.log.error({ err: error, reqId: request.id }, 'Unhandled production-api server error');
      sendError(reply, 500, 'INTERNAL_ERROR', 'Internal server error', request.id);
      return;
    }

    if (statusCode === 415) {
      sendError(reply, 415, 'UNSUPPORTED_MEDIA_TYPE', 'Unsupported media type', request.id);
      return;
    }

    if (statusCode === 404) {
      sendError(reply, 404, 'NOT_FOUND', 'Route not found', request.id);
      return;
    }

    const safeMessage =
      error instanceof Error && error.message.trim()
        ? error.message.trim().slice(0, 400)
        : 'Bad request';
    sendError(reply, statusCode, 'BAD_REQUEST', safeMessage, request.id);
  });

  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    '/health/live',
    {
      schema: {
        tags: ['Health'],
        summary: 'Liveness probe',
        operationId: 'getHealthLive',
        security: [],
        response: {
          200: HealthLiveResponseSchema,
        },
      },
    },
    async () => ({
      status: 'ok' as const,
      service: 'production-api' as const,
      timestamp: new Date().toISOString(),
    })
  );

  typedApp.get(
    '/health/ready',
    {
      schema: {
        tags: ['Health'],
        summary: 'Readiness probe verifying PostgreSQL connectivity',
        operationId: 'getHealthReady',
        security: [],
        response: {
          200: HealthLiveResponseSchema,
          503: HealthDegradedResponseSchema,
        },
      },
    },
    async (_req, reply) => {
      try {
        await pool.query('SELECT 1');
        return reply.code(200).send({
          status: 'ok',
          service: 'production-api',
          timestamp: new Date().toISOString(),
        });
      } catch {
        return reply.code(503).send({ status: 'degraded', service: 'production-api' });
      }
    }
  );

  const tokenCache = new UpstreamTokenCache({
    ttlMs: config.enterprise?.tokenCacheTtlMs,
    maxEntries: config.enterprise?.tokenCacheMaxEntries,
  });
  const traceBuffer = new EnterpriseProxyTraceBuffer();

  registerAuthRoutes(app, pool, config, platformClient, {
    onSessionInvalidated: (platformSessionId) => {
      tokenCache.deleteBySession(platformSessionId);
    },
    onLogout: (sessionTokenHash, platformSessionId) => {
      tokenCache.deleteByTokenHash(sessionTokenHash);
      if (platformSessionId) {
        tokenCache.deleteBySession(platformSessionId);
      }
    },
  });
  registerProjectRoutes(app, pool, config, platformClient);
  registerWorkflowRoutes(app, pool, config, platformClient, tokenCache, eventPublisher);
  registerInternalCollaborationRoutes(app, pool, config);
  registerProviderRoutes(app, pool, config);
  registerProductionAiToolRoutes(app, pool, config);
  registerDiagnosticsRoutes(app, config, platformClient, tokenCache, traceBuffer);
  registerInternalFilesBridgeRoutes(app, pool, config);
  await registerFilesBridgeRoutes(app, pool, config, platformClient, tokenCache);
  await registerEnterpriseProxyRoutes(app, pool, config, platformClient, tokenCache, traceBuffer);

  return app;
}
