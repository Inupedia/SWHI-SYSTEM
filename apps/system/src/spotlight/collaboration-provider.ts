import type {
  AppId,
  BusinessResourceRef,
  BusinessResourceType,
  ResolvedBusinessResource,
} from '@swhi/system-contracts';
import { createCollaborationClient } from '@swhi/system-sdk';
import type { SpotlightProviderId, SpotlightQueryHit } from './providers';

export function resolveAllowedSpotlightResourceTypes(
  enabledAppIds: readonly AppId[]
): BusinessResourceType[] {
  const appSet = new Set<string>(enabledAppIds);
  const types: BusinessResourceType[] = ['app'];
  if (appSet.has('files.workspace')) {
    types.push('file', 'drawing', 'submission');
  }
  if (appSet.has('system.message')) {
    types.push('user', 'message', 'conversation');
  }
  if (appSet.has('production.management')) {
    types.push('project', 'task', 'department', 'engineering_object', 'discipline');
  }
  return types;
}

export function mapResourceTypeToSpotlightProvider(type: string): SpotlightProviderId {
  switch (type) {
    case 'user':
    case 'department':
      return 'people';
    case 'file':
    case 'drawing':
    case 'submission':
      return 'files';
    case 'message':
    case 'conversation':
      return 'messages';
    case 'app':
      return 'apps';
    case 'project':
    case 'task':
    case 'engineering_object':
    case 'discipline':
    default:
      return 'projects';
  }
}

export function resolvedResourceToSpotlightHit(
  item: ResolvedBusinessResource,
  onOpenResource: (ref: BusinessResourceRef) => void
): SpotlightQueryHit {
  const providerId = mapResourceTypeToSpotlightProvider(item.ref.type);
  return {
    id: `collab:${item.ref.provider}:${item.ref.type}:${item.ref.id}`,
    providerId,
    title: item.title,
    subtitle: item.subtitle ?? `${item.ref.type} · ${item.ref.provider}`,
    keywords: [item.ref.type, item.ref.provider, item.ref.id, ...(item.ref.projectId ? [item.ref.projectId] : [])],
    execute: () => onOpenResource(item.ref),
  };
}

export async function searchCollaborationSpotlightHits(options: {
  query: string;
  onOpenResource: (ref: BusinessResourceRef) => void;
  types?: readonly BusinessResourceType[];
  enabledAppIds?: readonly AppId[];
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  limit?: number;
}): Promise<SpotlightQueryHit[]> {
  const q = options.query.trim();
  if (!q) return [];
  const effectiveTypes =
    options.types ??
    (options.enabledAppIds ? resolveAllowedSpotlightResourceTypes(options.enabledAppIds) : undefined);
  const enabledSet = options.enabledAppIds ? new Set<string>(options.enabledAppIds) : null;
  const client = createCollaborationClient({
    baseUrl: options.baseUrl,
    fetchImpl: options.fetchImpl,
  });
  const result = await client.searchResources({
    query: q,
    ...(effectiveTypes ? { types: [...effectiveTypes] } : {}),
    limit: options.limit ?? 12,
  });
  const allowedTypeSet = effectiveTypes ? new Set<string>(effectiveTypes) : null;
  return result.items
    .filter((item) => {
      if (allowedTypeSet && !allowedTypeSet.has(item.ref.type)) return false;
      if (enabledSet && item.ref.type === 'app' && !enabledSet.has(item.ref.id)) return false;
      return true;
    })
    .map((item) => resolvedResourceToSpotlightHit(item, options.onOpenResource));
}
