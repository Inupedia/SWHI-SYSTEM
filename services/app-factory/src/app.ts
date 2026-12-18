import { randomUUID } from 'node:crypto';
import cookie from '@fastify/cookie';
import swagger from '@fastify/swagger';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  isResponseSerializationError,
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { AppFactoryConfig } from './config/env.js';
import { createHttpPlatformClient, type PlatformAuthClient } from './auth/platform-client.js';
import { registerAuthRoutes } from './auth/routes.js';
import { registerFactoryRoutes } from './routes/factory-routes.js';
import { registerInternalRoutes } from './routes/internal-routes.js';
import { createRunnerClient, type RunnerClient } from './runner/client.js';
import { sendError } from './auth/session.js';
import { registerModelSettingsRoutes } from './models/routes.js';
import { registerBudgetSettingsRoutes } from './budget/routes.js';
import {
  HealthLiveResponseSchema,
  HealthReadyResponseSchema,
  HealthUnavailableResponseSchema,
} from './schemas.js';

export interface BuildFactoryAppOptions {
  pool: Pool;
  config: AppFactoryConfig;
  platformClient?: PlatformAuthClient;
  runnerClient?: RunnerClient;
  logger?: boolean;
}

function buildFieldErrors(
  validation: ReadonlyArray<{ instancePath?: string; message?: string }>,
  validationContext?: string
): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of validation) {
    const normalizedPath = (issue.instancePath ?? '')
      .replace(/^\/+/, '')
      .replaceAll('/', '.');
    const key = normalizedPath || validationContext || '_root';
    const message = issue.message?.trim() || 'Invalid value';
    const bucket = fieldErrors[key];
    if (bucket) {
      bucket.push(message);
    } else {
      fieldErrors[key] = [message];
    }
  }
  return fieldErrors;
}

function isTrustedSingleHopProxy(address: string, hop: number): boolean {
  if (hop !== 0) return false;
  const normalized = address.toLowerCase();
  if (
    normalized === '::1' ||
    normalized.startsWith('127.') ||
    normalized.startsWith('::ffff:127.') ||
    normalized.startsWith('10.') ||
    normalized.startsWith('::ffff:10.') ||
    normalized.startsWith('192.168.') ||
    normalized.startsWith('::ffff:192.168.')
  ) {
    return true;
  }
  const v4 = normalized.startsWith('::ffff:') ? normalized.slice(7) : normalized;
  const match = /^172\.(\d{1,3})\./.exec(v4);
  if (match) {
    const secondOctet = Number(match[1]);
    return secondOctet >= 16 && secondOctet <= 31;
  }
  return false;
}

export async function buildFactoryApp(options: BuildFactoryAppOptions): Promise<FastifyInstance> {
  const { pool, config } = options;
  const platform = options.platformClient ?? createHttpPlatformClient(config);
  const runner = options.runnerClient ?? createRunnerClient(config);
  const enableLogger = options.logger ?? config.nodeEnv !== 'test';

  const app = Fastify({
    logger: enableLogger ? { level: config.logLevel } : false,
    genReqId: () => randomUUID(),
    bodyLimit: 512 * 1024,
    trustProxy: isTrustedSingleHopProxy,
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(cookie);

  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'SWHI App Factory API',
        version: '1.0.0',
        description:
          'SWHI App Factory BFF API for factory session authentication, creations, build jobs, preview and release lifecycle operations, model settings, and budget settings.',
      },
      tags: [
        { name: 'Health', description: 'Service liveness and readiness probes' },
        {
          name: 'Auth',
          description: 'Launch ticket exchange, Factory business session introspection, and logout',
        },
        {
          name: 'BudgetSettings',
          description: 'Platform administrator generation budget policy settings',
        },
        {
          name: 'ModelSettings',
          description: 'Platform administrator model provider connection and discovery settings',
        },
        {
          name: 'Creations',
          description: 'User-scoped generated application creations, refinements, and acceptance evidence',
        },
        {
          name: 'Jobs',
          description: 'Generation job snapshots, event streams, cancellation, resumption, and preview requests',
        },
        {
          name: 'Releases',
          description: 'Generated application install, rollback, uninstall, and release operation status',
        },
      ],
      components: {
        securitySchemes: {
          sessionCookie: {
            type: 'apiKey',
            in: 'cookie',
            name: config.sessionCookieName,
            description:
              'HttpOnly Factory business session cookie established via POST /api/v1/app-factory/auth/exchange',
          },
          csrfToken: {
            type: 'apiKey',
            in: 'header',
            name: 'X-CSRF-Token',
            description:
              'Session-bound CSRF token returned by /api/v1/app-factory/auth/exchange and /api/v1/app-factory/session; required on state-changing requests',
          },
        },
      },
    },
    transform: jsonSchemaTransform,
  });

  app.decorateRequest('factorySession', null);

  app.addHook('onSend', async (request, reply, payload) => {
    if (request.url.startsWith('/api/') || request.url.startsWith('/internal/')) {
      reply.header('Cache-Control', 'private, no-store');
    }
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    return payload;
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
      const fieldErrors = buildFieldErrors(validationList, fastifyErr.validationContext);
      const firstMessage = validationList[0]?.message?.trim();
      return sendError(
        reply,
        400,
        'VALIDATION_ERROR',
        firstMessage ? firstMessage.slice(0, 400) : 'Invalid request payload',
        request.id,
        fieldErrors
      );
    }

    const statusCode =
      typeof fastifyErr.statusCode === 'number' ? fastifyErr.statusCode : 500;

    if (statusCode === 413 || fastifyErr.code === 'FST_ERR_CTP_BODY_TOO_LARGE') {
      return sendError(reply, 413, 'PAYLOAD_TOO_LARGE', 'Request payload too large', request.id);
    }

    if (statusCode === 400) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid request payload', request.id);
    }

    if (
      (error !== null && typeof error === 'object' && isResponseSerializationError(error)) ||
      statusCode >= 500
    ) {
      request.log.error({ err: error }, 'app factory request failed');
      return sendError(reply, 500, 'INTERNAL_ERROR', 'App Factory 暂时不可用', request.id);
    }

    const safeMessage =
      error instanceof Error && error.message.trim()
        ? error.message.trim().slice(0, 400)
        : 'Bad request';
    return sendError(reply, statusCode, 'BAD_REQUEST', safeMessage, request.id);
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
      service: '@swhi/app-factory-service' as const,
      timestamp: new Date().toISOString(),
    })
  );

  typedApp.get(
    '/health/ready',
    {
      schema: {
        tags: ['Health'],
        summary: 'Readiness probe verifying PostgreSQL and Runner connectivity',
        operationId: 'getHealthReady',
        security: [],
        response: {
          200: HealthReadyResponseSchema,
          503: HealthUnavailableResponseSchema,
        },
      },
    },
    async (_request, reply) => {
      try {
        await pool.query('SELECT 1');
        const runnerHealth = await runner.health();
        return reply.code(200).send({
          status: runnerHealth ? ('ok' as const) : ('degraded' as const),
          service: '@swhi/app-factory-service' as const,
          runner: runnerHealth ? runnerHealth.status : 'unavailable',
          enabled: config.enabled,
          timestamp: new Date().toISOString(),
        });
      } catch {
        return reply.code(503).send({
          status: 'degraded' as const,
          error: 'database_unavailable' as const,
        });
      }
    }
  );

  registerAuthRoutes(app, pool, config, platform);
  registerFactoryRoutes(app, { pool, config, platform, runner });
  registerModelSettingsRoutes(app, { pool, config, platform, runner });
  registerBudgetSettingsRoutes(app, { pool, config, platform, runner });
  registerInternalRoutes(app, pool, config);

  return app;
}
