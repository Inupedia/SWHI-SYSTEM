import crypto from 'node:crypto';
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
import type { Pool } from 'pg';
import { MAX_WIDGET_ID_LENGTH } from '@swhi/system-contracts';
import { registerAppFactoryPublisherRoutes } from './app-factory/publisher-routes.js';
import { registerAppFactoryUserRoutes } from './app-factory/user-routes.js';
import { IdentityUnavailable } from './auth/enterprise-client.js';
import { EnterpriseAuthProvider } from './auth/enterprise-provider.js';
import { LocalAuthProvider, type AuthProvider } from './auth/auth-provider.js';
import { registerLaunchTicketRoutes } from './auth/launch-ticket-routes.js';
import { registerUserUpstreamTokenRoutes } from './auth/user-upstream-token-routes.js';
import { registerAuthRoutes } from './auth/routes.js';
import { registerCatalogRoutes } from './catalog/routes.js';
import { registerInternalCollaborationRoutes } from './collaboration/internal-routes.js';
import { registerCollaborationRoutes } from './collaboration/routes.js';
import { createCollaborationTaskTodoProvider } from './collaboration/collab-todo-provider.js';
import type { PlatformApiConfig } from './config/env.js';
import { createDbPool } from './db/pool.js';
import { registerDiagnosticsRoutes } from './diagnostics/routes.js';
import { registerSystemFilesRoutes } from './files/system-files-routes.js';
import { getDiagnosticsCookieName } from './diagnostics/session.js';
import {
  applySecurityHeaders,
  sendApiError,
  SlidingWindowRateLimiter,
} from './middleware/security.js';
import { resolveActiveSession } from './middleware/session.js';
import { registerNotificationRoutes } from './notifications/routes.js';
import { registerPreferencesRoutes } from './preferences/routes.js';
import { ProviderRunner } from './providers/provider-runner.js';
import { registerRemoteProviders } from './providers/remote-providers.js';
import { HealthResponseSchema } from './schemas.js';
import { registerTodoRoutes, TodoAggregatorService } from './todos/todo-routes.js';
import { registerMeProfileRoutes } from './users/me-routes.js';
import { registerUserAdminRoutes } from './users/routes.js';
import { registerStorageAdminRoutes } from './users/storage-admin-routes.js';
import {
  createDefaultWidgetProviderRegistry,
  registerWidgetRoutes,
  type ServerWidgetProviderRegistry,
} from './widgets/widget-routes.js';

export interface BuildPlatformApiOptions {
  config: PlatformApiConfig;
  pool?: Pool;
  authProvider?: AuthProvider;
  widgetProviders?: ServerWidgetProviderRegistry;
  todoAggregator?: TodoAggregatorService;
  logger?: FastifyServerOptions['logger'];
}

const PLATFORM_LOGGER_REDACT = [
  'req.headers.cookie',
  'req.headers.authorization',
  'req.headers["x-csrf-token"]',
  'req.headers["x-swhi-service-secret"]',
  'res.headers.authorization',
  'res.headers["set-cookie"]',
  'body.password',
  'accessToken',
  '*.accessToken',
  '*.*.accessToken',
  'upstreamToken',
  '*.upstreamToken',
  'upstream_token_enc',
  '*.upstream_token_enc',
  'authorization',
  '*.authorization',
  'err.headers.authorization',
  'err.config.headers.authorization',
];

function buildPlatformLoggerOption(
  loggerOption: FastifyServerOptions['logger']
): FastifyServerOptions['logger'] {
  if (!loggerOption) return false;
  if (loggerOption === true) {
    return { redact: PLATFORM_LOGGER_REDACT };
  }
  const existingRedact =
    typeof loggerOption === 'object' && 'redact' in loggerOption && Array.isArray(loggerOption.redact)
      ? loggerOption.redact
      : [];
  return {
    ...loggerOption,
    redact: [...new Set([...PLATFORM_LOGGER_REDACT, ...existingRedact])],
  };
}

export interface PlatformApiInstance {
  app: FastifyInstance;
  pool: Pool;
  close(): Promise<void>;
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

export function registerPlatformApiErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((err, request, reply) => {
    if (err instanceof IdentityUnavailable) {
      return sendApiError(
        reply,
        503,
        'IDENTITY_UNAVAILABLE',
        '企业认证服务暂时不可用，请稍后重试',
        request.id
      );
    }

    const fastifyErr = err as FastifyError & {
      validationContext?: string;
    };

    if (
      hasZodFastifySchemaValidationErrors(err) ||
      (Array.isArray(fastifyErr.validation) && fastifyErr.validation.length > 0)
    ) {
      const validationList = hasZodFastifySchemaValidationErrors(err)
        ? err.validation
        : (fastifyErr.validation ?? []);
      const fieldErrors = buildFieldErrors(validationList, fastifyErr.validationContext);
      const firstMessage = validationList[0]?.message?.trim();
      return sendApiError(
        reply,
        400,
        'VALIDATION_ERROR',
        firstMessage ? firstMessage.slice(0, 400) : 'Request validation failed',
        request.id,
        fieldErrors
      );
    }

    const statusCode =
      typeof fastifyErr.statusCode === 'number' ? fastifyErr.statusCode : 500;
    if (
      (err !== null && typeof err === 'object' && isResponseSerializationError(err)) ||
      statusCode >= 500
    ) {
      request.log.error({ err, reqId: request.id }, 'Unhandled server error');
      return sendApiError(reply, 500, 'INTERNAL_ERROR', '服务器内部错误', request.id);
    }

    const safeMessage =
      err instanceof Error && err.message.trim()
        ? err.message.trim().slice(0, 400)
        : 'Bad request';
    return sendApiError(reply, statusCode, 'BAD_REQUEST', safeMessage, request.id);
  });
}

export function isTrustedSingleHopProxy(address: string, hop: number): boolean {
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

export function buildPlatformApiApp(options: BuildPlatformApiOptions): PlatformApiInstance {
  const { config } = options;
  const ownsPool = !options.pool;
  const pool = options.pool ?? createDbPool(config.databaseUrl);
  const authProvider = options.authProvider ?? (config.enterprise
    ? new EnterpriseAuthProvider(pool, config.enterprise, config.csrfSecret)
    : new LocalAuthProvider(pool));
  const authRateLimiter = new SlidingWindowRateLimiter(
    config.loginRateLimitMax,
    config.loginRateLimitWindowMs
  );

  const app = Fastify({
    logger: buildPlatformLoggerOption(options.logger),
    bodyLimit: 128 * 1024, // 128 KiB JSON body limit (plan.md §9.4)
    routerOptions: { maxParamLength: MAX_WIDGET_ID_LENGTH },
    genReqId: () => crypto.randomUUID(),
    trustProxy: isTrustedSingleHopProxy,
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.register(cookie);

  app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'SWHI Platform API',
        version: '1.0.0',
        description:
          'SWHI System desktop platform BFF API for authentication, catalog, preferences, notifications, widgets, todos, user administration, and App Factory user access.',
      },
      tags: [
        { name: 'Health', description: 'Service liveness and readiness probes' },
        {
          name: 'Auth',
          description:
            'Session authentication, lock/unlock, password management, and app launch tickets',
        },
        { name: 'Catalog', description: 'User-scoped granted application catalog' },
        {
          name: 'Preferences',
          description: 'User desktop workspace preferences with optimistic concurrency',
        },
        { name: 'Notifications', description: 'User-scoped persistent notifications' },
        {
          name: 'Widgets',
          description: 'Authorized desktop widget catalog and controlled data endpoints',
        },
        {
          name: 'Todos',
          description: 'Aggregated business todo projection across granted applications',
        },
        {
          name: 'Collaboration',
          description:
            'Unified cross-app resource search/resolution, directed resource relations, and collaboration tasks',
        },
        {
          name: 'AppFactory',
          description:
            'User-scoped App Factory preview descriptors and generated app access tickets',
        },
        {
          name: 'Admin',
          description: 'Platform administrator user, app catalog, and grant management',
        },
        {
          name: 'Diagnostics',
          description:
            'Opt-in gateway, enterprise auth bridge, and BFF forwarding diagnostics control plane (disabled with 404 unless DIAGNOSTICS_ENABLED=true)',
        },
      ],
      components: {
        securitySchemes: {
          sessionCookie: {
            type: 'apiKey',
            in: 'cookie',
            name: config.sessionCookieName,
            description:
              'HttpOnly platform session cookie established via POST /api/v1/auth/login',
          },
          diagnosticsSessionCookie: {
            type: 'apiKey',
            in: 'cookie',
            name: getDiagnosticsCookieName(config),
            description:
              'HttpOnly diagnostics app session cookie established via POST /api/v1/diagnostics/auth/redeem-ticket',
          },
          csrfToken: {
            type: 'apiKey',
            in: 'header',
            name: 'X-CSRF-Token',
            description:
              'Session-bound HMAC CSRF token returned by /api/v1/auth/login, /api/v1/auth/session, /api/v1/auth/lock, /api/v1/auth/unlock, and /api/v1/diagnostics/auth/redeem-ticket; required on state-changing requests',
          },
        },
      },
    },
    transform: jsonSchemaTransform,
  });

  app.decorateRequest('activeSession', null);

  app.addHook('onRequest', async (request, reply) => {
    applySecurityHeaders(reply, config);
    reply.header('X-Request-Id', request.id);
    if (request.url.startsWith('/api/')) {
      reply.header('Cache-Control', 'no-store');
      if (
        !request.url.startsWith('/api/v1/internal/') &&
        !request.url.startsWith('/api/v1/diagnostics/')
      ) {
        request.activeSession = await resolveActiveSession(pool, config, request);
      }
    }
  });

  registerPlatformApiErrorHandler(app);

  const widgetProviders = options.widgetProviders ?? createDefaultWidgetProviderRegistry(pool);
  const providerRunner = new ProviderRunner();
  const todoAggregator = options.todoAggregator ?? new TodoAggregatorService(providerRunner);
  if (!options.todoAggregator) {
    todoAggregator.registerProvider(createCollaborationTaskTodoProvider(pool));
  }
  registerRemoteProviders(config.remoteProviders, widgetProviders, todoAggregator);

  // Register routes in a child plugin queued after @fastify/swagger so swagger's
  // onRoute hook captures every route while keeping buildPlatformApiApp synchronous.
  app.register(async (scopedApp) => {
    const typedApp = scopedApp.withTypeProvider<ZodTypeProvider>();

    typedApp.get(
      '/health/live',
      {
        schema: {
          tags: ['Health'],
          summary: 'Liveness probe',
          operationId: 'getHealthLive',
          security: [],
          response: {
            200: HealthResponseSchema,
          },
        },
      },
      async (_request, reply) => {
        return reply.code(200).send({
          status: 'ok',
          timestamp: new Date().toISOString(),
        });
      }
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
            200: HealthResponseSchema,
            503: HealthResponseSchema,
          },
        },
      },
      async (_request, reply) => {
        try {
          await pool.query('SELECT 1');
          return reply.code(200).send({
            status: 'ok',
            timestamp: new Date().toISOString(),
          });
        } catch {
          return reply.code(503).send({
            status: 'error',
            timestamp: new Date().toISOString(),
          });
        }
      }
    );

    // Layer 1: Platform Core (identity, sessions, catalog, preferences, notifications, admin)
    registerAuthRoutes(scopedApp, { pool, config, authProvider, authRateLimiter });
    registerLaunchTicketRoutes(scopedApp, pool, config);
    registerUserUpstreamTokenRoutes(scopedApp, pool, config);
    registerCatalogRoutes(scopedApp, pool, config, authProvider);
    registerPreferencesRoutes(scopedApp, pool, config);
    registerMeProfileRoutes(scopedApp, pool, config);
    registerNotificationRoutes(scopedApp, pool, config);
    registerUserAdminRoutes(scopedApp, pool, config);
    registerStorageAdminRoutes(scopedApp, pool, config);
    registerDiagnosticsRoutes(scopedApp, pool, config);
    registerSystemFilesRoutes(scopedApp, config);

    // Layer 2: Collaboration Foundation (unified resources, relations, tasks, outbox)
    registerCollaborationRoutes(scopedApp, pool, config);
    registerInternalCollaborationRoutes(scopedApp, pool, config);

    // Layer 3: App Federation (widgets, todos, App Factory publishing)
    registerWidgetRoutes(scopedApp, pool, config, widgetProviders, providerRunner);
    registerTodoRoutes(scopedApp, pool, config, todoAggregator);
    registerAppFactoryPublisherRoutes(scopedApp, pool, config);
    registerAppFactoryUserRoutes(scopedApp, pool, config);
  });

  return {
    app,
    pool,
    async close() {
      await app.close();
      if (ownsPool) {
        await pool.end();
      }
    },
  };
}
