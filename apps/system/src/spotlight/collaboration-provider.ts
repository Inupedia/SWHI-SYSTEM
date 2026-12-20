import type {
  BusinessResourceRef,
  ResolvedBusinessResource,
} from '@swhi/system-contracts';
import { createCollaborationClient } from '@swhi/system-sdk';
import type { SpotlightProviderId, SpotlightQueryHit } from './providers';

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
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  limit?: number;
}): Promise<SpotlightQueryHit[]> {
  const q = options.query.trim();
  if (!q) return [];
  const client = createCollaborationClient({
    baseUrl: options.baseUrl,
    fetchImpl: options.fetchImpl,
  });
  const result = await client.searchResources({
    query: q,
    limit: options.limit ?? 12,
  });
  return result.items.map((item) =>
    resolvedResourceToSpotlightHit(item, options.onOpenResource)
  );
}
