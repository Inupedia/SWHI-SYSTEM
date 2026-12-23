import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import type { FileApiConfig } from '../config/env.js';
import type { FileEventBus } from '../events/node-events.js';
import type { FileRouteAdapters } from '../storage/registry.js';
import type { RemoteStorageService } from '../storage/remote/remote-service.js';
import type { TrackDownload } from './downloads.js';
import { registerNodeBrowseRoutes } from './files/browse.js';
import { registerFileContentRoutes } from './files/content.js';
import { registerLocationRoutes } from './files/locations.js';
import { registerNodeMutationRoutes } from './files/mutations.js';
import { encodeContentDisposition } from './files/shared.js';
import { registerNodeSourcesRoutes } from './files/sources.js';
import { registerTrashRoutes } from './files/trash.js';

export { encodeContentDisposition };

/**
 * Modular file-domain route registrar (split cleanly by responsibility):
 * - locations: storage spaces & external mount sync
 * - browse: directory listings, smart views, search, single-node metadata
 * - mutations: folder creation, rename, move, favorite
 * - content: streaming multipart upload & Range 206 download/preview
 * - trash: soft-delete, retention-guarded purge, restore
 */
export function registerFileRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient,
  adapters: FileRouteAdapters,
  trackDownload: TrackDownload,
  remoteStorage?: RemoteStorageService,
  eventBus?: FileEventBus
): void {
  registerLocationRoutes(app, pool, config, platformClient, adapters, remoteStorage);
  registerNodeBrowseRoutes(app, pool, config, platformClient, remoteStorage);
  registerNodeSourcesRoutes(app, pool, config, platformClient);
  registerNodeMutationRoutes(app, pool, config, platformClient, eventBus);
  registerFileContentRoutes(app, pool, config, platformClient, adapters, trackDownload, remoteStorage, eventBus);
  registerTrashRoutes(app, pool, config, platformClient, adapters, eventBus);
}
