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
import {
  buildRedactedLoggerOption,
  buildValidationFieldErrors,
  isTrustedSingleHopProxy,
} from '@swhi/service-kit';
import { MAX_WIDGET_ID_LENGTH } from '@swhi/system-contracts';
import { registerAppFactoryPublisherRoutes } from './app-factory/publisher-routes.js';
import { registerAppFactoryUserRoutes } from './app-factory/user-routes.js';
import { IdentityUnavailable } from './auth/enterprise-client.js';
import { EnterpriseAuthProvider } from './auth/enterprise-provider.js';
import { LocalAuthProvider, type AuthProvider } from './auth/auth-provider.js';
import { registerLaunchTicketRoutes } from './auth/launch-ticket-routes.js';
import { registerUserUpstreamTokenRoutes } from './auth/user-upstream-token-routes.js';
import { registerAvatarLookupRoute } from './auth/avatar-lookup-route.js';
import { registerAuthRoutes } from './auth/routes.js';
import { registerCatalogRoutes } from './catalog/routes.js';
import { registerClipboardRoutes } from './clipboard/routes.js';
import { registerInternalCollaborationRoutes } from './collaboration/internal-routes.js';
import { registerCollaborationRoutes } from './collaboration/routes.js';
import { createCollaborationTaskTodoProvider } from './collaboration/collab-todo-provider.js';
import type { PlatformApiConfig } from './config/env.js';
import { createDbPool } from './db/pool.js';
import { PlatformEventBus } from './events/bus.js';
import { enrichPlatformEventsOpenApi, registerPlatformEventRoutes } from './events/routes.js';
import { registerDiagnosticsRoutes } from './diagnostics/routes.js';
import { registerDirectoryPrincipalSyncRoutes } from './files/directory-principal-sync.js';
import { registerSystemFilesRoutes } from './files/system-files-routes.js';
import { getDiagnosticsCookieName } from './diagnostics/session.js';
import {
  applySecurityHeaders,
  sendApiError,
  SlidingWindowRateLimiter,
} from './middleware/security.js';
import { resolveActiveSession } from './middleware/session.js';
import { registerNotificationRoutes } from './notifications/routes.js';
import { registerInternalNotificationRoutes } from './notifications/internal-routes.js';
import { registerPreferencesRoutes } from './preferences/routes.js';
import { ProviderRunner } from './providers/provider-runner.js';
import { registerRemoteProviders } from './providers/remote-providers.js';
import { HealthResponseSchema } from './schemas.js';
import { registerSpotlightAiRoutes } from './spotlight/ai-routes.js';
import { registerAiToolBrokerRoutes } from './spotlight/ai-tool-broker.js';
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
  eventBus?: PlatformEventBus;
  widgetProviders?: ServerWidgetProviderRegistry;
  todoAggregator?: TodoAggregatorService;
  fetchImpl?: typeof fetch;
  logger?: FastifyServerOptions['logger'];
}

export { isTrustedSingleHopProxy };

const PLATFORM_EXTRA_REDACT = [
  'upstreamToken',
  '*.upstreamToken',
  'upstream_token_enc',
  '*.upstream_token_enc',
  'err.headers.authorization',
  'err.config.headers.authorization',
];

export interface PlatformApiInstance {
  app: FastifyInstance;
  pool: Pool;
  eventBus: PlatformEventBus;
  close(): Promise<void>;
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
      const fieldErrors = buildValidationFieldErrors(validationList, fastifyErr.validationContext);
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

export function buildPlatformApiApp(options: BuildPlatformApiOptions): PlatformApiInstance {
  const { config } = options;
  const ownsPool = !options.pool;
  const pool = options.pool ?? createDbPool(config.databaseUrl);
  const eventBus = options.eventBus ?? new PlatformEventBus(pool);
  const authProvider = options.authProvider ?? (config.enterprise
    ? new EnterpriseAuthProvider(pool, config.enterprise, config.csrfSecret)
    : new LocalAuthProvider(pool));
  const authRateLimiter = new SlidingWindowRateLimiter(
    config.loginRateLimitMax,
    config.loginRateLimitWindowMs
  );

  const app = Fastify({
    logger: buildRedactedLoggerOption(options.logger, {
      defaultEnabled: false,
      extraRedactPaths: PLATFORM_EXTRA_REDACT,
    }),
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
          name: 'Clipboard',
          description: 'User-scoped clipboard pinboards and permanent pinned snippets',
        },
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
    transformObject: (documentObject) => {
      if ('openapiObject' in documentObject) {
        enrichPlatformEventsOpenApi(
          documentObject.openapiObject as Parameters<typeof enrichPlatformEventsOpenApi>[0]
        );
        return documentObject.openapiObject;
      }
      return documentObject.swaggerObject;
    },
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

  const providerRunner = new ProviderRunner();
  const todoAggregator = options.todoAggregator ?? new TodoAggregatorService(providerRunner);
  if (!options.todoAggregator) {
    todoAggregator.registerProvider(createCollaborationTaskTodoProvider(pool));
  }
  const widgetProviders =
    options.widgetProviders ??
    createDefaultWidgetProviderRegistry(pool, {
      todoAggregator,
      timeZone: config.businessTimezone,
    });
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

    // Layer 1: Platform Core (identity, sessions, catalog, preferences, notifications, admin, events)
    registerAuthRoutes(scopedApp, { pool, config, authProvider, authRateLimiter, eventBus });
    registerAvatarLookupRoute(scopedApp, { pool, config });
    registerLaunchTicketRoutes(scopedApp, pool, config);
    registerUserUpstreamTokenRoutes(scopedApp, pool, config);
    registerCatalogRoutes(scopedApp, pool, config, authProvider, eventBus);
    registerPreferencesRoutes(scopedApp, pool, config);
    registerClipboardRoutes(scopedApp, pool, config);
    registerMeProfileRoutes(scopedApp, pool, config, eventBus);
    registerNotificationRoutes(scopedApp, pool, config, eventBus);
    registerInternalNotificationRoutes(scopedApp, pool, config, eventBus);
    registerPlatformEventRoutes(scopedApp, pool, config, eventBus);
    registerUserAdminRoutes(scopedApp, pool, config, eventBus);
    registerStorageAdminRoutes(scopedApp, pool, config);
    registerDiagnosticsRoutes(scopedApp, pool, config);
    registerSystemFilesRoutes(scopedApp, config, pool);
    registerDirectoryPrincipalSyncRoutes(scopedApp, pool, config);

    // Layer 2: Collaboration Foundation (unified resources, relations, tasks, outbox, Spotlight AI & App Tool Broker)
    registerCollaborationRoutes(scopedApp, pool, config, eventBus);
    registerInternalCollaborationRoutes(scopedApp, pool, config, eventBus);
    registerSpotlightAiRoutes(scopedApp, pool, config);
    registerAiToolBrokerRoutes(scopedApp, pool, config, todoAggregator, options.fetchImpl);

    // Layer 3: App Federation (widgets, todos, App Factory publishing)
    registerWidgetRoutes(scopedApp, pool, config, widgetProviders, providerRunner);
    registerTodoRoutes(scopedApp, pool, config, todoAggregator);
    registerAppFactoryPublisherRoutes(scopedApp, pool, config, eventBus);
    registerAppFactoryUserRoutes(scopedApp, pool, config);
  });

  return {
    app,
    pool,
    eventBus,
    async close() {
      await eventBus.close();
      await app.close();
      if (ownsPool) {
        await pool.end();
      }
    },
  };
}
