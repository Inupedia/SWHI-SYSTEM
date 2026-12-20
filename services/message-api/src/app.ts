import { randomUUID } from 'node:crypto';
import cookie from '@fastify/cookie';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { sendError } from './auth/session.js';
import type { MessageApiConfig } from './config/env.js';
import { MessageEventBus } from './events/bus.js';
import { registerMessageRoutes } from './routes/messages.js';

export interface BuildMessageAppOptions {
  pool: Pool;
  config: MessageApiConfig;
  logger?: FastifyServerOptions['logger'];
}

export async function buildApp(options: BuildMessageAppOptions): Promise<FastifyInstance> {
  const { pool, config } = options;
  const app = Fastify({
    logger: options.logger ?? config.nodeEnv !== 'test',
    genReqId: () => randomUUID(),
    bodyLimit: 256 * 1024,
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  await app.register(cookie);

  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Cache-Control', 'no-store');
    reply.header('X-Request-Id', request.id);
    return payload;
  });

  app.setNotFoundHandler((request, reply) => {
    sendError(reply, 404, 'NOT_FOUND', 'Route not found', request.id);
  });

  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  typedApp.get('/health/live', async () => ({
    status: 'ok' as const,
    service: 'message-api' as const,
    timestamp: new Date().toISOString(),
  }));

  typedApp.get('/health/ready', async (_req, reply) => {
    try {
      await pool.query('SELECT 1');
      return reply.code(200).send({
        status: 'ok',
        service: 'message-api',
        timestamp: new Date().toISOString(),
      });
    } catch {
      return reply.code(503).send({ status: 'degraded', service: 'message-api' });
    }
  });

  const eventBus = new MessageEventBus();
  registerMessageRoutes(app, pool, config, eventBus);

  return app;
}
