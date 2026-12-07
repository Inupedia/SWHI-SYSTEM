import Fastify, { type FastifyInstance } from 'fastify';
import { HealthResponseSchema } from '@swhi/system-contracts';

export function buildPlatformApiApp(): FastifyInstance {
  const app = Fastify({ logger: false });

  app.get('/health/live', async () => {
    return HealthResponseSchema.parse({
      status: 'ok',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/health/ready', async () => {
    return HealthResponseSchema.parse({
      status: 'ok',
      timestamp: new Date().toISOString(),
    });
  });

  return app;
}
