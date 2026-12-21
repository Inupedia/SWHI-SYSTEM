import {
  buildBusinessResourceKey,
  type BusinessResourceRef,
  type BusinessResourceSearchQuery,
  type ResolvedBusinessResource,
} from '@swhi/system-contracts';
import type { CollaborationResourceProvider, ProviderContext } from '../provider-registry.js';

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

async function fetchRemoteProviderItems(
  envUrlKey: string,
  envTokenKeys: string | readonly string[],
  path: string,
  payload: unknown,
  service?: ProviderContext['fileService']
): Promise<ResolvedBusinessResource[] | null> {
  const baseUrl = service?.baseUrl ?? process.env[envUrlKey]?.trim().replace(/\/+$/, '');
  if (!baseUrl) return null;
  const keyList = Array.isArray(envTokenKeys) ? envTokenKeys : [envTokenKeys];
  const token = service?.token ?? keyList.map((k) => process.env[k]?.trim()).find(Boolean);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), service ? 5000 : 1500);
  try {
    const res = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { items?: ResolvedBusinessResource[] };
    return Array.isArray(data.items) ? data.items : null;
  } catch {
    return null;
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
    updatedAt: (row.created_at instanceof Date ? row.created_at : new Date(row.created_at)).toISOString(),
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

export const projectResourceProvider: CollaborationResourceProvider = {
  id: 'production.management.projects',
  supportedTypes: ['project', 'department'],
  async search(ctx, query, limit) {
    const remote = await fetchRemoteProviderItems(
      'PRODUCTION_API_INTERNAL_URL',
      'PRODUCTION_PROVIDER_TOKEN',
      '/api/v1/internal/collaboration/search',
      { actor: ctx.actor, query: query.query, types: query.types ?? ['project', 'department'], limit }
    );
    if (remote && remote.length > 0) return remote.slice(0, limit);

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
      ['project', 'department'],
      query,
      limit,
      'icon:folder',
      '打开项目'
    );
    return [...projects, ...linked].slice(0, limit);
  },
  async resolve(ctx, refs) {
    const remote = await fetchRemoteProviderItems(
      'PRODUCTION_API_INTERNAL_URL',
      'PRODUCTION_PROVIDER_TOKEN',
      '/api/v1/internal/collaboration/resolve',
      { actor: ctx.actor, refs }
    );
    if (remote) {
      return new Map(remote.map((item) => [buildBusinessResourceKey(item.ref), item]));
    }
    return resolveRelationsByRefs(ctx, refs, 'icon:folder', '打开项目');
  },
};

export const fileResourceProvider: CollaborationResourceProvider = {
  id: 'files.workspace.resources',
  supportedTypes: ['file', 'drawing', 'submission'],
  async search(ctx, query, limit) {
    const remote = await fetchRemoteProviderItems(
      'FILE_API_INTERNAL_URL',
      ['FILE_API_PROVIDER_TOKEN', 'FILES_PROVIDER_TOKEN'],
      '/api/v1/internal/collaboration/search',
      { actor: ctx.actor, query: query.query, projectId: query.projectId, limit }, ctx.fileService
    );
    if (remote) return remote.slice(0, limit);
    return searchRelationsByTypes(
      ctx,
      ['file', 'drawing', 'submission'],
      query,
      limit,
      'icon:file',
      '预览文件'
    );
  },
  async resolve(ctx, refs) {
    const remote = await fetchRemoteProviderItems(
      'FILE_API_INTERNAL_URL',
      ['FILE_API_PROVIDER_TOKEN', 'FILES_PROVIDER_TOKEN'],
      '/api/v1/internal/collaboration/resolve',
      { actor: ctx.actor, refs }, ctx.fileService
    );
    if (remote) {
      return new Map(remote.map((item) => [buildBusinessResourceKey(item.ref), item]));
    }
    return resolveRelationsByRefs(ctx, refs, 'icon:file', '预览文件');
  },
};

export const messageResourceProvider: CollaborationResourceProvider = {
  id: 'system.message.resources',
  supportedTypes: ['message', 'conversation'],
  async search(ctx, query, limit) {
    const remote = await fetchRemoteProviderItems(
      'MESSAGE_API_INTERNAL_URL',
      'MESSAGE_PROVIDER_TOKEN',
      '/api/v1/internal/collaboration/search',
      { actor: ctx.actor, query: query.query, projectId: query.projectId, limit }
    );
    if (remote && remote.length > 0) return remote.slice(0, limit);
    return searchRelationsByTypes(
      ctx,
      ['message', 'conversation'],
      query,
      limit,
      'icon:message',
      '定位消息'
    );
  },
  async resolve(ctx, refs) {
    const remote = await fetchRemoteProviderItems(
      'MESSAGE_API_INTERNAL_URL',
      'MESSAGE_PROVIDER_TOKEN',
      '/api/v1/internal/collaboration/resolve',
      { actor: ctx.actor, refs }
    );
    if (remote) {
      return new Map(remote.map((item) => [buildBusinessResourceKey(item.ref), item]));
    }
    return resolveRelationsByRefs(ctx, refs, 'icon:message', '定位消息');
  },
};
