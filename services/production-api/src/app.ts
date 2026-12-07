import cookie from '@fastify/cookie';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { createPlatformAuthClient, type PlatformAuthClient } from './auth/platform-client.js';
import { registerAuthRoutes } from './auth/routes.js';
import type { ProductionApiConfig } from './config/env.js';
import { registerProjectRoutes } from './routes/projects.js';
import { registerProviderRoutes } from './routes/providers.js';

export interface BuildAppOptions {
  pool: Pool;
  config: ProductionApiConfig;
  platformClient?: PlatformAuthClient;
  logger?: boolean;
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const { pool, config } = options;
  const platformClient = options.platformClient ?? createPlatformAuthClient(config);

  const app = Fastify({
    logger: options.logger ?? config.nodeEnv !== 'test',
    bodyLimit: 256 * 1024,
  });

  await app.register(cookie);

  app.addHook('onSend', async (_req, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Cache-Control', 'no-store');
    return payload;
  });

  app.get('/health/live', async () => ({
    status: 'ok',
    service: 'production-api',
    timestamp: new Date().toISOString(),
  }));

  app.get('/health/ready', async (_req, reply) => {
    try {
      await pool.query('SELECT 1');
      return { status: 'ok', service: 'production-api', timestamp: new Date().toISOString() };
    } catch {
      return reply.code(503).send({ status: 'degraded', service: 'production-api' });
    }
  });

  registerAuthRoutes(app, pool, config, platformClient);
  registerProjectRoutes(app, pool, config, platformClient);
  registerProviderRoutes(app, pool, config);

  return app;
}
