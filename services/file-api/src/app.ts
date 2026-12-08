import { randomUUID } from 'node:crypto';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import type { FileApiConfig } from './config/env.js';
import { createHttpPlatformAuthClient, type PlatformAuthClient } from './auth/platform-client.js';
import { registerAuthRoutes } from './auth/routes.js';
import { registerFileRoutes, type FileRouteAdapters } from './routes/files.js';
import { registerProviderRoutes } from './routes/providers.js';
import { ManagedPosixStorageAdapter, MountedDirectoryAdapter } from './storage/adapter.js';

export interface BuildFileAppOptions {
  pool: Pool;
  config: FileApiConfig;
  platformClient?: PlatformAuthClient;
  adapters?: FileRouteAdapters;
  logger?: boolean;
}

export async function buildApp(options: BuildFileAppOptions): Promise<FastifyInstance> {
  const { pool, config } = options;
  const platformClient = options.platformClient ?? createHttpPlatformAuthClient(config);
  const adapters: FileRouteAdapters = options.adapters ?? {
    managed: new ManagedPosixStorageAdapter(config.managedStorageRoot),
    externalNas: new MountedDirectoryAdapter(config.externalNasRoot),
  };

  await adapters.managed.ensureReady();
  await adapters.externalNas.ensureReady();

  const app = Fastify({
    logger: options.logger ?? config.nodeEnv !== 'test',
    genReqId: () => randomUUID(),
    bodyLimit: 2 * 1024 * 1024,
  });

  await app.register(cookie);
  await app.register(multipart, {
    limits: {
      files: 1,
      fileSize: config.maxUploadBytes,
    },
  });

  app.addHook('onSend', async (_req, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    return payload;
  });

  app.get('/health/live', async () => ({
    status: 'ok',
    service: '@swhi/file-api',
    timestamp: new Date().toISOString(),
  }));

  app.get('/health/ready', async (_req, reply) => {
    try {
      await pool.query('SELECT 1');
      return { status: 'ok', service: '@swhi/file-api', timestamp: new Date().toISOString() };
    } catch {
      return reply.code(503).send({ status: 'degraded', error: 'database_unavailable' });
    }
  });

  registerAuthRoutes(app, pool, config, platformClient);
  registerFileRoutes(app, pool, config, platformClient, adapters);
  registerProviderRoutes(app, pool, config);

  return app;
}
