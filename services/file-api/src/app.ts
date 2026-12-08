import { randomUUID } from 'node:crypto';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import type { FileApiConfig } from './config/env.js';
import { createHttpPlatformAuthClient, type PlatformAuthClient } from './auth/platform-client.js';
import { registerAuthRoutes } from './auth/routes.js';
import { registerFileRoutes } from './routes/files.js';
import { registerAttributeRoutes } from './routes/attributes.js';
import { registerResumableUploads } from './routes/resumable.js';
import { registerOfficePreview } from './routes/previews.js';
import { registerMoveRoutes } from './routes/moves.js';
import { registerFolderShortcuts } from './routes/shortcuts.js';
import { registerArchiveRoutes } from './routes/archives.js';
import { registerZipExtraction } from './routes/unzip.js';
import { registerDownloads } from './routes/downloads.js';
import { registerCopyRoutes } from './routes/copies.js';
import { registerShareRoutes } from './routes/shares.js';
import { registerProviderRoutes } from './routes/providers.js';
import { registerRemoteLocationRoutes } from './routes/remote-locations.js';
import { registerMountWorker } from './storage/mount-jobs.js';
import { registerAbandonedUploadCleanup } from './storage/uploads.js';
import { createStorageRegistry, type FileRouteAdapters } from './storage/registry.js';
import { RemoteStorageService } from './storage/remote/remote-service.js';
import type { RemoteStorageConnector } from './storage/remote/types.js';

export interface BuildFileAppOptions {
  pool: Pool;
  config: FileApiConfig;
  platformClient?: PlatformAuthClient;
  adapters?: FileRouteAdapters;
  remoteConnectors?: Map<string, RemoteStorageConnector>;
  logger?: boolean;
}

export async function buildApp(options: BuildFileAppOptions): Promise<FastifyInstance> {
  const { pool, config } = options;
  const platformClient = options.platformClient ?? createHttpPlatformAuthClient(config);
  const adapters = options.adapters ?? createStorageRegistry(config);
  const remoteStorage = new RemoteStorageService(pool, config, options.remoteConnectors);
  await adapters.managed.ensureReady();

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

  app.addHook('onSend', async (request, reply, payload) => {
    if (request.url.startsWith('/api/v1/')) reply.header('Cache-Control', 'private, no-store');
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

  registerAuthRoutes(app, pool, config, platformClient, (sessionId) => remoteStorage.clearSession(sessionId));
  const trackDownload = registerDownloads(app, pool, config, platformClient, remoteStorage);
  registerFileRoutes(app, pool, config, platformClient, adapters, trackDownload, remoteStorage);
  registerRemoteLocationRoutes(app, pool, config, platformClient, remoteStorage);
  registerProviderRoutes(app, pool, config);
  registerShareRoutes(app, pool, config, platformClient);
  registerCopyRoutes(app, pool, config, platformClient);
  registerMoveRoutes(app, pool, config, platformClient);
  registerAttributeRoutes(app, pool, config, platformClient);
  registerArchiveRoutes(app, pool, config, platformClient, adapters, trackDownload);
  registerZipExtraction(app, pool, config, platformClient, adapters);
  registerFolderShortcuts(app, pool, config, platformClient);
  registerOfficePreview(app, pool, config, platformClient, adapters, remoteStorage);
  registerResumableUploads(app, pool, config, platformClient, adapters.managed);
  registerAbandonedUploadCleanup(app, pool, adapters.managed);
  registerMountWorker(app, pool, adapters);
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof Error && 'constraint' in error && error.constraint === 'fs_nodes_active_sibling_name') {
      return reply.code(409).send({
        error: { code: 'DUPLICATE_NAME', message: 'An item with this name already exists', requestId: request.id },
      });
    }
    return reply.send(error);
  });

  return app;
}
