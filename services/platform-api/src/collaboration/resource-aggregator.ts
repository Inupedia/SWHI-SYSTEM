import type {
  BusinessResourceRef,
  BusinessResourceSearchQuery,
  ResolvedBusinessResource,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import type { PlatformApiConfig } from '../config/env.js';
import {
  CollaborationProviderRegistry,
  type ProviderContext,
  type ProviderSearchOutcome,
  type RemoteCollaborationService,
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
import { createRemoteCollaborationProvider } from './providers/domain-providers.js';
import { departmentResourceProvider } from './providers/departments.js';

export type {
  CollaborationResourceProvider,
  ProviderContext,
  ProviderSearchOutcome,
  RemoteCollaborationService,
  ResourceSearchActor,
} from './provider-registry.js';
export { CollaborationProviderRegistry } from './provider-registry.js';

export function createDefaultCollaborationRegistry(
  config?: Pick<PlatformApiConfig, 'remoteProviders'>
): CollaborationProviderRegistry {
  const registry = new CollaborationProviderRegistry()
    .register(userResourceProvider)
    .register(appResourceProvider)
    .register(taskResourceProvider)
    .register(departmentResourceProvider)
    .register(projectResourceProvider)
    .register(fileResourceProvider)
    .register(messageResourceProvider);

  for (const entry of config?.remoteProviders ?? []) {
    if (entry.kind === 'collaboration') {
      registry.register(
        createRemoteCollaborationProvider({
          id: entry.id,
          supportedTypes: entry.supportedTypes,
          icon: entry.icon ?? 'icon:link',
          actionLabel: entry.actionLabel ?? '打开',
        })
      );
    }
  }
  return registry;
}

export const defaultCollaborationRegistry = createDefaultCollaborationRegistry();

export async function searchUnifiedResourcesWithStatus(
  pool: Pool,
  query: BusinessResourceSearchQuery,
  actor: ResourceSearchActor,
  options?: {
    registry?: CollaborationProviderRegistry;
    fileService?: ProviderContext['fileService'];
    remoteServices?: Readonly<Record<string, RemoteCollaborationService>>;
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
      remoteServices: options?.remoteServices,
    },
    query
  );
}

export async function resolveUnifiedResources(
  pool: Pool,
  refs: readonly BusinessResourceRef[],
  actor: ResourceSearchActor,
  options?: {
    registry?: CollaborationProviderRegistry;
    fileService?: ProviderContext['fileService'];
    remoteServices?: Readonly<Record<string, RemoteCollaborationService>>;
    authorizedTaskIds?: readonly string[];
    onProviderError?: (providerId: string, operation: 'search' | 'resolve', error: unknown) => void;
  }
): Promise<ResolvedBusinessResource[]> {
  const registry = options?.registry ?? defaultCollaborationRegistry;
  return registry.resolve(
    {
      pool,
      actor,
      isAdmin: actor.roles.includes('platform_admin'),
      authorizedTaskIds:
        options?.authorizedTaskIds && options.authorizedTaskIds.length > 0
          ? new Set(options.authorizedTaskIds)
          : undefined,
      onProviderError: options?.onProviderError,
      fileService: options?.fileService,
      remoteServices: options?.remoteServices,
    },
    refs
  );
}
