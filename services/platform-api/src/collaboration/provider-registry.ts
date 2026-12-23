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
  login?: string;
  roles: readonly string[];
}

export interface RemoteCollaborationService {
  baseUrl: string;
  token?: string;
  timeoutMs?: number;
}

export interface ProviderContext {
  pool: Pool;
  fileService?: { baseUrl: string; token: string };
  remoteServices?: Readonly<Record<string, RemoteCollaborationService>>;
  actor: ResourceSearchActor;
  isAdmin: boolean;
  /** Task IDs already access-verified by a trusted service BFF (e.g. message-api conversation membership). */
  authorizedTaskIds?: ReadonlySet<string>;
  onProviderError?: (providerId: string, operation: 'search' | 'resolve', error: unknown) => void;
  /** Called by a provider when its remote upstream fails and it falls back to local relations. */
  reportDegraded?: (providerId: string, operation: 'search' | 'resolve', error: unknown) => void;
}

export interface ProviderSearchOutcome {
  items: ResolvedBusinessResource[];
  partial: boolean;
  failedProviders: string[];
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

  async searchWithStatus(
    ctx: ProviderContext,
    query: BusinessResourceSearchQuery
  ): Promise<ProviderSearchOutcome> {
    const limit = Math.min(50, Math.max(1, query.limit ?? 20));
    const requestedTypes = query.types && query.types.length > 0 ? new Set(query.types) : null;
    const matching = this.providers.filter((p) =>
      !requestedTypes || p.supportedTypes.some((t) => requestedTypes.has(t))
    );

    const failedSet = new Set<string>();
    const markFailed = (providerId: string, err: unknown) => {
      if (!failedSet.has(providerId)) {
        failedSet.add(providerId);
        ctx.onProviderError?.(providerId, 'search', err);
      }
    };
    const searchCtx: ProviderContext = {
      ...ctx,
      reportDegraded: (providerId, _op, err) => {
        markFailed(providerId, err);
      },
    };
    const perProviderResults = await Promise.all(
      matching.map(async (provider) => {
        try {
          return await provider.search(searchCtx, query, limit);
        } catch (err) {
          markFailed(provider.id, err);
          return [] as ResolvedBusinessResource[];
        }
      })
    );
    const failedProviders = Array.from(failedSet);

    const seen = new Set<string>();
    const merged: ResolvedBusinessResource[] = [];
    for (const batch of perProviderResults) {
      for (const item of batch) {
        const key = buildBusinessResourceKey(item.ref);
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(item);
        if (merged.length >= limit) {
          return {
            items: merged,
            partial: failedProviders.length > 0,
            failedProviders,
          };
        }
      }
    }
    return {
      items: merged,
      partial: failedProviders.length > 0,
      failedProviders,
    };
  }

  async search(
    ctx: ProviderContext,
    query: BusinessResourceSearchQuery
  ): Promise<ResolvedBusinessResource[]> {
    const outcome = await this.searchWithStatus(ctx, query);
    return outcome.items;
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
    const resolveCtx: ProviderContext = {
      ...ctx,
      reportDegraded: (providerId, _op, err) => {
        ctx.onProviderError?.(providerId, 'resolve', err);
      },
    };
    await Promise.all(
      Array.from(byProvider.entries()).map(async ([provider, providerRefs]) => {
        try {
          const map = await provider.resolve(resolveCtx, providerRefs);
          for (const [k, v] of map.entries()) {
            resolvedMap.set(k, v);
          }
        } catch (err) {
          ctx.onProviderError?.(provider.id, 'resolve', err);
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
