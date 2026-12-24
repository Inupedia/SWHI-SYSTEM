import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import type { FileApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { createFileSessionGuard } from '../auth/session.js';
import type { FileEventBus } from '../events/node-events.js';
import type { FileRouteAdapters } from '../storage/registry.js';
import { registerResumableCompleteRoute } from './resumable/complete-route.js';
import { registerResumableSessionRoutes } from './resumable/session-routes.js';
import { registerResumableTransferRoutes } from './resumable/transfer-routes.js';
import { createZodTypedApp, type ResumableRouteContext } from './resumable/shared.js';

export function registerResumableUploads(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient,
  adapters: FileRouteAdapters,
  eventBus?: FileEventBus
): void {
  // Pass raw Readable stream through with zero RAM buffering so PUT /parts/:partIndex streams directly to disk/S3.
  app.addContentTypeParser('application/octet-stream', (_request, payload, done) => {
    done(null, payload);
  });

  const ctx: ResumableRouteContext = {
    typedApp: createZodTypedApp(app),
    pool,
    config,
    platformClient,
    adapter: adapters.managed,
    adapters,
    eventBus,
    requireReadSession: createFileSessionGuard(pool, config, platformClient),
    requireMutationSession: createFileSessionGuard(pool, config, platformClient, {
      requireTrustedOrigin: true,
    }),
  };

  registerResumableSessionRoutes(ctx);
  registerResumableTransferRoutes(ctx);
  registerResumableCompleteRoute(ctx);
}
