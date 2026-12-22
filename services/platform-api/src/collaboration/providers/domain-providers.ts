import {
  buildBusinessResourceKey,
  type BusinessResourceRef,
  type BusinessResourceSearchQuery,
  type BusinessResourceType,
  type ResolvedBusinessResource,
} from '@swhi/system-contracts';
import type {
  CollaborationResourceProvider,
  ProviderContext,
  RemoteCollaborationService,
} from '../provider-registry.js';

interface RelationTargetRow {
  target_type: string;
  target_id: string;
  target_provider: string;
  target_version_id: string | null;
  target_label: string | null;
  project_id: string | null;
  created_at: Date;
}

function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

type RemoteFetchOutcome =
  | { status: 'unconfigured' }
  | { status: 'ok'; items: ResolvedBusinessResource[] }
  | { status: 'error'; error: Error };

function resolveEndpoint(
  ctx: ProviderContext,
  providerId: string,
  legacyService?: RemoteCollaborationService
): RemoteCollaborationService | null {
  const configured = ctx.remoteServices?.[providerId] ?? legacyService;
  if (!configured?.baseUrl?.trim()) return null;
  return {
    baseUrl: configured.baseUrl.trim().replace(/\/+$/, ''),
    token: configured.token?.trim() || undefined,
    timeoutMs: configured.timeoutMs ?? 2_500,
  };
}

async function fetchRemoteProviderItems(
  endpoint: RemoteCollaborationService | null,
  path: string,
  payload: unknown
): Promise<RemoteFetchOutcome> {
  if (!endpoint) return { status: 'unconfigured' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), endpoint.timeoutMs ?? 2_500);
  try {
    const res = await fetch(`${endpoint.baseUrl}${path}`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(endpoint.token ? { Authorization: `Bearer ${endpoint.token}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      return {
        status: 'error',
        error: new Error(`Remote collaboration provider HTTP ${res.status}`),
      };
    }
    const data = (await res.json()) as { items?: ResolvedBusinessResource[] };
    if (!Array.isArray(data.items)) {
      return {
        status: 'error',
        error: new Error('Remote collaboration provider returned non-array items'),
      };
    }
    return { status: 'ok', items: data.items };
  } catch (err) {
    return {
      status: 'error',
      error: err instanceof Error ? err : new Error(String(err)),
    };
  } finally {
    clearTimeout(timer);
  }
}

function relationRowToResolved(
  row: RelationTargetRow,
  icon: string,
  actionLabel: string
): ResolvedBusinessResource {
  const ref: BusinessResourceRef = {
    v: 1,
    type: row.target_type as BusinessResourceRef['type'],
    id: row.target_id,
    provider: row.target_provider,
    ...(row.target_version_id ? { versionId: row.target_version_id } : {}),
    ...(row.project_id ? { projectId: row.project_id } : {}),
    ...(row.target_label ? { label: row.target_label } : {}),
  };
  return {
    ref,
    title: row.target_label || `${row.target_type}:${row.target_id}`,
    subtitle: `${row.target_provider}${row.project_id ? ` · 项目 ${row.project_id}` : ''}`,
    status: 'available',
    icon,
    updatedAt: (
      row.created_at instanceof Date ? row.created_at : new Date(row.created_at)
    ).toISOString(),
    actions: [{ id: 'open', label: actionLabel, kind: 'open' }],
  };
}

async function searchRelationsByTypes(
  ctx: ProviderContext,
  types: readonly string[],
  query: BusinessResourceSearchQuery,
  limit: number,
  icon: string,
  actionLabel: string
): Promise<ResolvedBusinessResource[]> {
  const q = query.query.trim();
  const likePattern = q ? `%${escapeLike(q)}%` : '%';
  const params: unknown[] = [types, likePattern];
  const where = [
    `r.target_type = ANY($1::text[])`,
    `(r.target_id ILIKE $2 ESCAPE '\\' OR COALESCE(r.target_label, '') ILIKE $2 ESCAPE '\\')`,
  ];
  if (query.projectId) {
    params.push(query.projectId);
    where.push(`r.project_id = $${params.length}`);
  }
  if (!ctx.isAdmin) {
    params.push(ctx.actor.userId);
    where.push(
      `(r.created_by_user_id = $${params.length} OR EXISTS (SELECT 1 FROM collab_tasks t WHERE t.id::text = r.source_id AND (t.creator_user_id = $${params.length} OR t.assignee_user_id = $${params.length})))`
    );
  }
  params.push(limit);
  const res = await ctx.pool.query<RelationTargetRow>(
    `SELECT DISTINCT ON (r.target_type, r.target_id)
            r.target_type, r.target_id, r.target_provider, r.target_version_id,
            r.target_label, r.project_id, r.created_at
     FROM collab_resource_relations r
     WHERE ${where.join(' AND ')}
     ORDER BY r.target_type, r.target_id, r.created_at DESC
     LIMIT $${params.length}`,
    params
  );
  return res.rows.map((row) => relationRowToResolved(row, icon, actionLabel));
}

async function resolveRelationsByRefs(
  ctx: ProviderContext,
  refs: readonly BusinessResourceRef[],
  icon: string,
  actionLabel: string
): Promise<Map<string, ResolvedBusinessResource>> {
  const map = new Map<string, ResolvedBusinessResource>();
  if (refs.length === 0) return map;
  const ids = refs.map((r) => r.id);
  const types = Array.from(new Set(refs.map((r) => r.type)));
  const params: unknown[] = [types, ids];
  let scopeClause = '';
  if (!ctx.isAdmin) {
    params.push(ctx.actor.userId);
    scopeClause = `AND (r.created_by_user_id = $${params.length} OR EXISTS (SELECT 1 FROM collab_tasks t WHERE t.id::text = r.source_id AND (t.creator_user_id = $${params.length} OR t.assignee_user_id = $${params.length})))`;
  }
  const res = await ctx.pool.query<RelationTargetRow>(
    `SELECT DISTINCT ON (r.target_type, r.target_id)
            r.target_type, r.target_id, r.target_provider, r.target_version_id,
            r.target_label, r.project_id, r.created_at
     FROM collab_resource_relations r
     WHERE r.target_type = ANY($1::text[]) AND r.target_id = ANY($2::text[])
       ${scopeClause}
     ORDER BY r.target_type, r.target_id, r.created_at DESC`,
    params
  );
  const byTypeId = new Map(res.rows.map((r) => [`${r.target_type}:${r.target_id}`, r]));
  for (const ref of refs) {
    const row = byTypeId.get(`${ref.type}:${ref.id}`);
    map.set(
      buildBusinessResourceKey(ref),
      row
        ? relationRowToResolved(row, icon, actionLabel)
        : {
            ref,
            title: ref.label || `${ref.type}:${ref.id}`,
            subtitle: ref.provider,
            status: 'not_found',
            actions: [],
          }
    );
  }
  return map;
}

export interface RemoteCollaborationProviderDescriptor {
  id: string;
  supportedTypes: readonly BusinessResourceType[];
  icon: string;
  actionLabel: string;
  legacyFileServiceFallback?: boolean;
  /** When true, return empty remote results immediately without local fallback. */
  authoritativeRemoteSearch?: boolean;
  buildSearchPayload?: (
    ctx: ProviderContext,
    query: BusinessResourceSearchQuery,
    limit: number
  ) => Record<string, unknown>;
  fallbackSearch?: (
    ctx: ProviderContext,
    query: BusinessResourceSearchQuery,
    limit: number
  ) => Promise<ResolvedBusinessResource[]>;
}

/**
 * Config-driven factory for domain collaboration providers.
 * Endpoints are injected via `ctx.remoteServices[id]` (validated in `config/env.ts`)
 * instead of reading `process.env` ad hoc, and upstream failures always report
 * degradation so callers receive `partial: true` + `failedProviders`.
 */
export function createRemoteCollaborationProvider(
  descriptor: RemoteCollaborationProviderDescriptor
): CollaborationResourceProvider {
  return {
    id: descriptor.id,
    supportedTypes: descriptor.supportedTypes,
    async search(ctx, query, limit) {
      const legacy = descriptor.legacyFileServiceFallback && ctx.fileService
        ? { ...ctx.fileService, timeoutMs: 5_000 }
        : undefined;
      const endpoint = resolveEndpoint(ctx, descriptor.id, legacy);
      const payload = descriptor.buildSearchPayload
        ? descriptor.buildSearchPayload(ctx, query, limit)
        : { actor: ctx.actor, query: query.query, projectId: query.projectId, limit };

      const remote = await fetchRemoteProviderItems(
        endpoint,
        '/api/v1/internal/collaboration/search',
        payload
      );
      if (remote.status === 'ok') {
        if (descriptor.authoritativeRemoteSearch || remote.items.length > 0) {
          return remote.items.slice(0, limit);
        }
      } else if (remote.status === 'error') {
        ctx.reportDegraded?.(descriptor.id, 'search', remote.error);
      }

      if (descriptor.fallbackSearch) {
        return descriptor.fallbackSearch(ctx, query, limit);
      }
      return searchRelationsByTypes(
        ctx,
        descriptor.supportedTypes,
        query,
        limit,
        descriptor.icon,
        descriptor.actionLabel
      );
    },

    async resolve(ctx, refs) {
      const legacy = descriptor.legacyFileServiceFallback && ctx.fileService
        ? { ...ctx.fileService, timeoutMs: 5_000 }
        : undefined;
      const endpoint = resolveEndpoint(ctx, descriptor.id, legacy);
      const remote = await fetchRemoteProviderItems(
        endpoint,
        '/api/v1/internal/collaboration/resolve',
        { actor: ctx.actor, refs }
      );
      if (remote.status === 'ok') {
        return new Map(remote.items.map((item) => [buildBusinessResourceKey(item.ref), item]));
      }
      if (remote.status === 'error') {
        ctx.reportDegraded?.(descriptor.id, 'resolve', remote.error);
      }
      return resolveRelationsByRefs(ctx, refs, descriptor.icon, descriptor.actionLabel);
    },
  };
}

export const projectResourceProvider = createRemoteCollaborationProvider({
  id: 'production.management.projects',
  supportedTypes: ['project'],
  icon: 'icon:folder',
  actionLabel: '打开项目',
  buildSearchPayload: (ctx, query, limit) => ({
    actor: ctx.actor,
    query: query.query,
    types: query.types ?? ['project'],
    limit,
  }),
  async fallbackSearch(ctx, query, limit) {
    const q = query.query.trim();
    const likePattern = q ? `%${escapeLike(q)}%` : '%';
    const params: unknown[] = [likePattern];
    const where = [`project_id IS NOT NULL`, `project_id ILIKE $1 ESCAPE '\\'`];
    if (!ctx.isAdmin) {
      params.push(ctx.actor.userId);
      where.push(`(creator_user_id = $${params.length} OR assignee_user_id = $${params.length})`);
    }
    params.push(limit);
    const res = await ctx.pool.query<{ project_id: string; task_count: string }>(
      `SELECT project_id, count(*)::text AS task_count
       FROM collab_tasks
       WHERE ${where.join(' AND ')}
       GROUP BY project_id
       ORDER BY max(updated_at) DESC
       LIMIT $${params.length}`,
      params
    );
    const projects: ResolvedBusinessResource[] = res.rows.map((row) => ({
      ref: {
        v: 1,
        type: 'project',
        id: row.project_id,
        provider: 'production.management',
        projectId: row.project_id,
        label: `项目 ${row.project_id}`,
      },
      title: `项目 ${row.project_id}`,
      subtitle: `关联协作任务 ${row.task_count} 项`,
      status: 'available',
      icon: 'icon:folder',
      actions: [{ id: 'open', label: '打开项目', kind: 'open' }],
    }));
    const linked = await searchRelationsByTypes(
      ctx,
      ['project'],
      query,
      limit,
      'icon:folder',
      '打开项目'
    );
    return [...projects, ...linked].slice(0, limit);
  },
});

export const fileResourceProvider = createRemoteCollaborationProvider({
  id: 'files.workspace.resources',
  supportedTypes: ['file', 'drawing', 'submission'],
  icon: 'icon:file',
  actionLabel: '预览文件',
  legacyFileServiceFallback: true,
  authoritativeRemoteSearch: true,
});

export const messageResourceProvider = createRemoteCollaborationProvider({
  id: 'system.message.resources',
  supportedTypes: ['message', 'conversation'],
  icon: 'icon:message',
  actionLabel: '定位消息',
});
