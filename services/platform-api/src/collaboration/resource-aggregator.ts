import type {
  BusinessResourceRef,
  BusinessResourceSearchQuery,
  ResolvedBusinessResource,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import {
  CollaborationProviderRegistry,
  type ResourceSearchActor,
} from './provider-registry.js';
import {
  appResourceProvider,
  fileResourceProvider,
  messageResourceProvider,
  projectResourceProvider,
  taskResourceProvider,
  userResourceProvider,
} from './providers/core-providers.js';

export type { CollaborationResourceProvider, ProviderContext, ResourceSearchActor } from './provider-registry.js';
export { CollaborationProviderRegistry } from './provider-registry.js';

export function createDefaultCollaborationRegistry(): CollaborationProviderRegistry {
  return new CollaborationProviderRegistry()
    .register(userResourceProvider)
    .register(appResourceProvider)
    .register(taskResourceProvider)
    .register(projectResourceProvider)
    .register(fileResourceProvider)
    .register(messageResourceProvider);
}

export const defaultCollaborationRegistry = createDefaultCollaborationRegistry();

export async function searchUnifiedResources(
  pool: Pool,
  query: BusinessResourceSearchQuery,
  actor: ResourceSearchActor,
  registry: CollaborationProviderRegistry = defaultCollaborationRegistry
): Promise<ResolvedBusinessResource[]> {
  return registry.search(
    { pool, actor, isAdmin: actor.roles.includes('platform_admin') },
    query
  );
}

export async function resolveUnifiedResources(
  pool: Pool,
  refs: readonly BusinessResourceRef[],
  actor: ResourceSearchActor,
  registry: CollaborationProviderRegistry = defaultCollaborationRegistry
): Promise<ResolvedBusinessResource[]> {
  return registry.resolve(
    { pool, actor, isAdmin: actor.roles.includes('platform_admin') },
    refs
  );
}
