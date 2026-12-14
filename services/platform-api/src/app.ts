import crypto from 'node:crypto';
import cookie from '@fastify/cookie';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { HealthResponseSchema, MAX_WIDGET_ID_LENGTH } from '@swhi/system-contracts';
import { registerAppFactoryPublisherRoutes } from './app-factory/publisher-routes.js';
import { registerAppFactoryUserRoutes } from './app-factory/user-routes.js';
import { IdentityUnavailable } from './auth/enterprise-client.js';
import { EnterpriseAuthProvider } from './auth/enterprise-provider.js';
import { LocalAuthProvider, type AuthProvider } from './auth/auth-provider.js';
import { registerLaunchTicketRoutes } from './auth/launch-ticket-routes.js';
import { registerAuthRoutes } from './auth/routes.js';
import { registerCatalogRoutes } from './catalog/routes.js';
import type { PlatformApiConfig } from './config/env.js';
import { createDbPool } from './db/pool.js';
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
import { registerTodoRoutes, TodoAggregatorService } from './todos/todo-routes.js';
import { registerUserAdminRoutes } from './users/routes.js';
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
  logger?: boolean;
}

export interface PlatformApiInstance {
  app: FastifyInstance;
  pool: Pool;
  close(): Promise<void>;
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
    logger: options.logger
      ? {
          redact: [
            'req.headers.cookie',
            'req.headers.authorization',
            'req.headers["x-csrf-token"]',
            'req.headers["x-swhi-service-secret"]',
            'body.password',
          ],
        }
      : false,
    bodyLimit: 128 * 1024, // 128 KiB JSON body limit (plan.md §9.4)
    routerOptions: { maxParamLength: MAX_WIDGET_ID_LENGTH },
    genReqId: () => crypto.randomUUID(),
  });

  app.register(cookie);

  app.decorateRequest('activeSession', null);

  app.addHook('onRequest', async (request, reply) => {
    applySecurityHeaders(reply, config);
    reply.header('X-Request-Id', request.id);
    if (request.url.startsWith('/api/')) {
      reply.header('Cache-Control', 'no-store');
      if (!request.url.startsWith('/api/v1/internal/')) {
        request.activeSession = await resolveActiveSession(pool, config, request);
      }
    }
  });

  app.setErrorHandler((err, request, reply) => {
    if (err instanceof IdentityUnavailable) {
      return sendApiError(reply, 503, 'IDENTITY_UNAVAILABLE', '企业认证服务暂时不可用，请稍后重试', request.id);
    }
    const statusCode =
      typeof (err as { statusCode?: number }).statusCode === 'number'
        ? (err as { statusCode: number }).statusCode
        : 500;
    if (statusCode >= 500) {
      request.log.error({ err, reqId: request.id }, 'Unhandled server error');
      return sendApiError(reply, 500, 'INTERNAL_ERROR', '服务器内部错误', request.id);
    }
    return sendApiError(
      reply,
      statusCode,
      'BAD_REQUEST',
      err instanceof Error ? err.message : 'Bad request',
      request.id
    );
  });

  app.get('/health/live', async (_request, reply) => {
    return reply.code(200).send(
      HealthResponseSchema.parse({
        status: 'ok',
        timestamp: new Date().toISOString(),
      })
    );
  });

  app.get('/health/ready', async (_request, reply) => {
    try {
      await pool.query('SELECT 1');
      return reply.code(200).send(
        HealthResponseSchema.parse({
          status: 'ok',
          timestamp: new Date().toISOString(),
        })
      );
    } catch {
      return reply.code(503).send(
        HealthResponseSchema.parse({
          status: 'error',
          timestamp: new Date().toISOString(),
        })
      );
    }
  });

  const widgetProviders = options.widgetProviders ?? createDefaultWidgetProviderRegistry(pool);
  const providerRunner = new ProviderRunner();
  const todoAggregator = options.todoAggregator ?? new TodoAggregatorService(providerRunner);
  registerRemoteProviders(config.remoteProviders, widgetProviders, todoAggregator);

  registerAuthRoutes(app, { pool, config, authProvider, authRateLimiter });
  registerLaunchTicketRoutes(app, pool, config);
  registerAppFactoryPublisherRoutes(app, pool, config);
  registerAppFactoryUserRoutes(app, pool, config);
  registerCatalogRoutes(app, pool, config, authProvider);
  registerPreferencesRoutes(app, pool, config);
  registerNotificationRoutes(app, pool, config);
  registerWidgetRoutes(app, pool, config, widgetProviders, providerRunner);
  registerTodoRoutes(app, pool, config, todoAggregator);
  registerUserAdminRoutes(app, pool, config);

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
