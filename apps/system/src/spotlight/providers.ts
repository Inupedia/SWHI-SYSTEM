export {
  mapResourceTypeToSpotlightProvider,
  resolvedResourceToSpotlightHit,
  searchCollaborationSpotlightHits,
} from './collaboration-provider';

export type SpotlightProviderId =
  | 'apps'
  | 'commands'
  | 'files'
  | 'messages'
  | 'projects'
  | 'knowledge'
  | 'people';

export interface SpotlightQueryHit {
  id: string;
  providerId: SpotlightProviderId;
  title: string;
  subtitle: string;
  keywords: string[];
  execute: () => void;
}

export interface SpotlightProvider {
  id: SpotlightProviderId;
  search: (query: string) => SpotlightQueryHit[];
}

const providers: SpotlightProvider[] = [];

/** Apps register a search provider here. Spotlight never reads an app's internal store. */
export function registerSpotlightProvider(provider: SpotlightProvider): () => void {
  providers.push(provider);
  return () => {
    const index = providers.indexOf(provider);
    if (index >= 0) providers.splice(index, 1);
  };
}

export function resetSpotlightProviders(): void {
  providers.length = 0;
}

export function collectSpotlightHits(query: string, limit = 24): SpotlightQueryHit[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hits: SpotlightQueryHit[] = [];
  for (const provider of providers) {
    for (const hit of provider.search(query)) {
      if (hit.providerId !== provider.id) continue;
      const matched =
        tokens.length === 0 ||
        tokens.every((token) =>
          [hit.title, hit.subtitle, ...hit.keywords].some((value) => value.toLowerCase().includes(token))
        );
      if (matched) hits.push(hit);
      if (hits.length >= limit) return hits;
    }
  }
  return hits;
}
