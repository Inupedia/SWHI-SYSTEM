import type {
  BusinessResourceRef,
  BusinessResourceSearchQuery,
  ResolvedBusinessResource,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import {
  CollaborationProviderRegistry,
  type ProviderSearchOutcome,
  type ProviderContext,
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

import { departmentResourceProvider } from './providers/departments.js';

export type {
  CollaborationResourceProvider,
  ProviderContext,
  ProviderSearchOutcome,
  ResourceSearchActor,
} from './provider-registry.js';
export { CollaborationProviderRegistry } from './provider-registry.js';

export function createDefaultCollaborationRegistry(): CollaborationProviderRegistry {
  return new CollaborationProviderRegistry()
    .register(userResourceProvider)
    .register(appResourceProvider)
    .register(taskResourceProvider)
    .register(departmentResourceProvider)
    .register(projectResourceProvider)
    .register(fileResourceProvider)
    .register(messageResourceProvider);
}

export const defaultCollaborationRegistry = createDefaultCollaborationRegistry();

export async function searchUnifiedResourcesWithStatus(
  pool: Pool,
  query: BusinessResourceSearchQuery,
  actor: ResourceSearchActor,
  options?: {
    registry?: CollaborationProviderRegistry;
    fileService?: ProviderContext['fileService'];
    onProviderError?: (providerId: string, operation: 'search' | 'resolve', error: unknown) => void;
  }
): Promise<ProviderSearchOutcome> {
  const registry = options?.registry ?? defaultCollaborationRegistry;
  return registry.searchWithStatus(
    {
      pool,
      actor,
      isAdmin: actor.roles.includes('platform_admin'),
      onProviderError: options?.onProviderError,
      fileService: options?.fileService,
    },
    query
  );
}

export async function searchUnifiedResources(
  pool: Pool,
  query: BusinessResourceSearchQuery,
  actor: ResourceSearchActor,
  registry: CollaborationProviderRegistry = defaultCollaborationRegistry,
  fileService?: ProviderContext['fileService']
): Promise<ResolvedBusinessResource[]> {
  const outcome = await searchUnifiedResourcesWithStatus(pool, query, actor, { registry, fileService });
  return outcome.items;
}

export async function resolveUnifiedResources(
  pool: Pool,
  refs: readonly BusinessResourceRef[],
  actor: ResourceSearchActor,
  options?: {
    registry?: CollaborationProviderRegistry;
    fileService?: ProviderContext['fileService'];
    onProviderError?: (providerId: string, operation: 'search' | 'resolve', error: unknown) => void;
  }
): Promise<ResolvedBusinessResource[]> {
  const registry = options?.registry ?? defaultCollaborationRegistry;
  return registry.resolve(
    {
      pool,
      actor,
      isAdmin: actor.roles.includes('platform_admin'),
      onProviderError: options?.onProviderError,
      fileService: options?.fileService,
    },
    refs
  );
}
