import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import type { FileApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { createFileSessionGuard } from '../auth/session.js';
import type { FileEventBus } from '../events/node-events.js';
import type { FileRouteAdapters } from '../storage/registry.js';
import { registerCreateReferenceRoute } from './references/create-route.js';
import { registerHoldAndResolveRoutes } from './references/hold-resolve-routes.js';
import { registerInternalLinkRoutes } from './references/internal-link-routes.js';
import { registerListReferenceLinksRoute } from './references/list-links-route.js';
import { registerVersionContentRoute } from './references/version-content-route.js';
import { createZodTypedApp, type ReferenceRouteContext } from './references/shared.js';

export function registerReferenceRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient,
  adapters: FileRouteAdapters,
  eventBus?: FileEventBus
): void {
  const ctx: ReferenceRouteContext = {
    typedApp: createZodTypedApp(app),
    pool,
    config,
    platformClient,
    adapters,
    eventBus,
    requireReadSession: createFileSessionGuard(pool, config, platformClient),
    requireMutationSession: createFileSessionGuard(pool, config, platformClient, {
      requireTrustedOrigin: true,
    }),
  };

  registerCreateReferenceRoute(ctx);
  registerHoldAndResolveRoutes(ctx);
  registerVersionContentRoute(ctx);
  registerInternalLinkRoutes(ctx);
  registerListReferenceLinksRoute(ctx);
}
