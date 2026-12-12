import { randomUUID } from 'node:crypto';
import cookie from '@fastify/cookie';
import Fastify, { type FastifyInstance } from 'fastify';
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

export interface BuildFactoryAppOptions {
  pool: Pool;
  config: AppFactoryConfig;
  platformClient?: PlatformAuthClient;
  runnerClient?: RunnerClient;
  logger?: boolean;
}

export async function buildFactoryApp(options: BuildFactoryAppOptions): Promise<FastifyInstance> {
  const { pool, config } = options;
  const platform = options.platformClient ?? createHttpPlatformClient(config);
  const runner = options.runnerClient ?? createRunnerClient(config);

  const app = Fastify({
    logger: options.logger ?? config.nodeEnv !== 'test' ? { level: config.logLevel } : false,
    genReqId: () => randomUUID(),
    bodyLimit: 512 * 1024,
    trustProxy: false,
  });

  await app.register(cookie);

  app.addHook('onSend', async (request, reply, payload) => {
    if (request.url.startsWith('/api/') || request.url.startsWith('/internal/')) {
      reply.header('Cache-Control', 'private, no-store');
    }
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    return payload;
  });

  app.get('/health/live', async () => ({
    status: 'ok',
    service: '@swhi/app-factory-service',
    timestamp: new Date().toISOString(),
  }));

  app.get('/health/ready', async (_request, reply) => {
    try {
      await pool.query('SELECT 1');
      const runnerHealth = await runner.health();
      return {
        status: runnerHealth ? 'ok' : 'degraded',
        service: '@swhi/app-factory-service',
        runner: runnerHealth ? runnerHealth.status : 'unavailable',
        enabled: config.enabled,
        timestamp: new Date().toISOString(),
      };
    } catch {
      return reply.code(503).send({ status: 'degraded', error: 'database_unavailable' });
    }
  });

  registerAuthRoutes(app, pool, config, platform);
  registerFactoryRoutes(app, { pool, config, platform, runner });
  registerModelSettingsRoutes(app, { pool, config, platform, runner });
  registerBudgetSettingsRoutes(app, { pool, config, platform, runner });
  registerInternalRoutes(app, pool, config);

  app.setErrorHandler((error, request, reply) => {
    if ((error as { statusCode?: number }).statusCode === 400) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid request payload', request.id);
    }
    if ((error as { statusCode?: number }).statusCode === 413) {
      return sendError(reply, 413, 'PAYLOAD_TOO_LARGE', 'Request payload too large', request.id);
    }
    request.log.error({ err: error }, 'app factory request failed');
    return sendError(reply, 500, 'INTERNAL_ERROR', 'App Factory 暂时不可用', request.id);
  });

  return app;
}
