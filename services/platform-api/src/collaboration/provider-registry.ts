import {
  buildBusinessResourceKey,
  type BusinessResourceRef,
  type BusinessResourceSearchQuery,
  type BusinessResourceType,
  type ResolvedBusinessResource,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';

export interface ResourceSearchActor {
  userId: string;
  authRealm: string;
  roles: readonly string[];
}

export interface ProviderContext {
  pool: Pool;
  actor: ResourceSearchActor;
  isAdmin: boolean;
}

export interface CollaborationResourceProvider {
  readonly id: string;
  readonly supportedTypes: readonly BusinessResourceType[];
  search(
    ctx: ProviderContext,
    query: BusinessResourceSearchQuery,
    limit: number
  ): Promise<ResolvedBusinessResource[]>;
  resolve(
    ctx: ProviderContext,
    refs: readonly BusinessResourceRef[]
  ): Promise<Map<string, ResolvedBusinessResource>>;
}

export class CollaborationProviderRegistry {
  private readonly providers: CollaborationResourceProvider[] = [];

  register(provider: CollaborationResourceProvider): this {
    const idx = this.providers.findIndex((p) => p.id === provider.id);
    if (idx >= 0) {
      this.providers[idx] = provider;
    } else {
      this.providers.push(provider);
    }
    return this;
  }

  listProviders(): readonly CollaborationResourceProvider[] {
    return this.providers;
  }

  async search(
    ctx: ProviderContext,
    query: BusinessResourceSearchQuery
  ): Promise<ResolvedBusinessResource[]> {
    const limit = Math.min(50, Math.max(1, query.limit ?? 20));
    const requestedTypes = query.types && query.types.length > 0 ? new Set(query.types) : null;
    const matching = this.providers.filter((p) =>
      !requestedTypes || p.supportedTypes.some((t) => requestedTypes.has(t))
    );

    const perProviderResults = await Promise.all(
      matching.map(async (provider) => {
        try {
          return await provider.search(ctx, query, limit);
        } catch {
          return [] as ResolvedBusinessResource[];
        }
      })
    );

    const seen = new Set<string>();
    const merged: ResolvedBusinessResource[] = [];
    for (const batch of perProviderResults) {
      for (const item of batch) {
        const key = buildBusinessResourceKey(item.ref);
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(item);
        if (merged.length >= limit) return merged;
      }
    }
    return merged;
  }

  async resolve(
    ctx: ProviderContext,
    refs: readonly BusinessResourceRef[]
  ): Promise<ResolvedBusinessResource[]> {
    if (refs.length === 0) return [];

    const byProvider = new Map<CollaborationResourceProvider, BusinessResourceRef[]>();
    for (const ref of refs) {
      const provider = this.providers.find((p) => p.supportedTypes.includes(ref.type));
      if (!provider) continue;
      const bucket = byProvider.get(provider) ?? [];
      bucket.push(ref);
      byProvider.set(provider, bucket);
    }

    const resolvedMap = new Map<string, ResolvedBusinessResource>();
    await Promise.all(
      Array.from(byProvider.entries()).map(async ([provider, providerRefs]) => {
        try {
          const map = await provider.resolve(ctx, providerRefs);
          for (const [k, v] of map.entries()) {
            resolvedMap.set(k, v);
          }
        } catch {
          // Per-provider isolation: leave unresolved refs to graceful fallback below
        }
      })
    );

    return refs.map((ref): ResolvedBusinessResource => {
      const found = resolvedMap.get(buildBusinessResourceKey(ref));
      if (found) return found;
      return {
        ref,
        title: ref.label || `${ref.type}:${ref.id}`,
        subtitle: ref.provider,
        status: 'not_found',
        actions: [],
      };
    });
  }
}
