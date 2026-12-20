import {
  AppManifestSchema,
  buildBusinessResourceKey,
  type BusinessResourceRef,
  type BusinessResourceSearchQuery,
  type ResolvedBusinessResource,
} from '@swhi/system-contracts';
import type { CollaborationResourceProvider, ProviderContext } from '../provider-registry.js';

interface UserRow {
  id: string;
  login: string;
  display_name: string;
  external_login: string | null;
}

interface GrantedAppRow {
  id: string;
  manifest: unknown;
}

interface TaskRow {
  id: string;
  title: string;
  status: string;
  priority: string;
  project_id: string | null;
  updated_at: Date;
}

interface LinkTargetRow {
  target_type: string;
  target_id: string;
  target_provider: string;
  target_ref: BusinessResourceRef | null;
  created_at: Date;
}

function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export const userResourceProvider: CollaborationResourceProvider = {
  id: 'system.platform.users',
  supportedTypes: ['user'],
  async search(ctx, query, limit) {
    const q = query.query.trim();
    const likePattern = q ? `%${escapeLike(q)}%` : '%';
    const res = await ctx.pool.query<UserRow>(
      `SELECT id, login, display_name, external_login
       FROM users
       WHERE status = 'active' AND auth_realm = $1
         AND (display_name ILIKE $2 ESCAPE '\\' OR login ILIKE $2 ESCAPE '\\' OR COALESCE(external_login, '') ILIKE $2 ESCAPE '\\')
       ORDER BY display_name ASC
       LIMIT $3`,
      [ctx.actor.authRealm, likePattern, limit]
    );
    return res.rows.map((row) => ({
      ref: { v: 1, type: 'user', id: row.id, provider: 'system.platform', label: row.display_name },
      title: row.display_name,
      subtitle: row.external_login ? `@${row.external_login}` : `@${row.login}`,
      status: 'available',
      icon: 'icon:user',
      actions: [{ id: 'mention', label: '提及', kind: 'mention' }],
    }));
  },
  async resolve(ctx, refs) {
    const map = new Map<string, ResolvedBusinessResource>();
    const ids = refs.map((r) => r.id);
    if (ids.length === 0) return map;
    const res = await ctx.pool.query<UserRow>(
      `SELECT id, login, display_name, external_login
       FROM users
       WHERE status = 'active' AND auth_realm = $1 AND id::text = ANY($2::text[])`,
      [ctx.actor.authRealm, ids]
    );
    const byId = new Map(res.rows.map((r) => [r.id, r]));
    for (const ref of refs) {
      const u = byId.get(ref.id);
      map.set(
        buildBusinessResourceKey(ref),
        u
          ? {
              ref: { ...ref, label: u.display_name },
              title: u.display_name,
              subtitle: u.external_login ? `@${u.external_login}` : `@${u.login}`,
              status: 'available',
              icon: 'icon:user',
              actions: [{ id: 'mention', label: '提及', kind: 'mention' }],
            }
          : { ref, title: '无权限或不存在的用户', status: 'not_found', actions: [] }
      );
    }
    return map;
  },
};

export const appResourceProvider: CollaborationResourceProvider = {
  id: 'system.platform.apps',
  supportedTypes: ['app'],
  async search(ctx, query, limit) {
    const qLower = query.query.trim().toLowerCase();
    const res = await ctx.pool.query<GrantedAppRow>(
      `SELECT a.id, a.manifest
       FROM apps a
       INNER JOIN app_grants g ON g.app_id = a.id AND g.user_id = $1
       WHERE a.enabled = true
       ORDER BY a.id ASC
       LIMIT 100`,
      [ctx.actor.userId]
    );
    const items: ResolvedBusinessResource[] = [];
    for (const row of res.rows) {
      const parsed = AppManifestSchema.safeParse(row.manifest);
      if (!parsed.success) continue;
      const m = parsed.data;
      if (qLower) {
        const hay = [m.name, m.id, m.description ?? '', ...(m.aliases ?? [])].join(' ').toLowerCase();
        if (!hay.includes(qLower)) continue;
      }
      items.push({
        ref: {
          v: 1,
          type: 'app',
          id: m.id,
          provider: 'system.platform',
          label: m.name,
          ...(m.defaultRoute.startsWith('/') ? { route: m.defaultRoute } : {}),
        },
        title: m.name,
        subtitle: m.description ?? m.id,
        status: 'available',
        icon: m.icon,
        actions: [{ id: 'open', label: '打开应用', kind: 'open' }],
      });
      if (items.length >= limit) break;
    }
    return items;
  },
  async resolve(ctx, refs) {
    const map = new Map<string, ResolvedBusinessResource>();
    const ids = refs.map((r) => r.id);
    if (ids.length === 0) return map;
    const res = await ctx.pool.query<GrantedAppRow>(
      `SELECT a.id, a.manifest
       FROM apps a
       INNER JOIN app_grants g ON g.app_id = a.id AND g.user_id = $1
       WHERE a.enabled = true AND a.id = ANY($2::text[])`,
      [ctx.actor.userId, ids]
    );
    const byId = new Map<string, ReturnType<typeof AppManifestSchema.parse>>();
    for (const row of res.rows) {
      const parsed = AppManifestSchema.safeParse(row.manifest);
      if (parsed.success) byId.set(row.id, parsed.data);
    }
    for (const ref of refs) {
      const m = byId.get(ref.id);
      map.set(
        buildBusinessResourceKey(ref),
        m
          ? {
              ref: { ...ref, label: m.name },
              title: m.name,
              subtitle: m.description ?? m.id,
              status: 'available',
              icon: m.icon,
              actions: [{ id: 'open', label: '打开应用', kind: 'open' }],
            }
          : { ref, title: '受限应用', status: 'forbidden', actions: [] }
      );
    }
    return map;
  },
};

export const taskResourceProvider: CollaborationResourceProvider = {
  id: 'system.collaboration.tasks',
  supportedTypes: ['task'],
  async search(ctx, query, limit) {
    const q = query.query.trim();
    const likePattern = q ? `%${escapeLike(q)}%` : '%';
    const params: unknown[] = [likePattern];
    const where = [`(title ILIKE $1 ESCAPE '\\' OR description ILIKE $1 ESCAPE '\\')`];
    if (!ctx.isAdmin) {
      params.push(ctx.actor.userId);
      where.push(`(creator_user_id = $${params.length} OR assignee_user_id = $${params.length})`);
    }
    if (query.projectId) {
      params.push(query.projectId);
      where.push(`project_id = $${params.length}`);
    }
    params.push(limit);
    const res = await ctx.pool.query<TaskRow>(
      `SELECT id, title, status, priority, project_id, updated_at
       FROM collab_tasks
       WHERE ${where.join(' AND ')}
       ORDER BY updated_at DESC
       LIMIT $${params.length}`,
      params
    );
    return res.rows.map((row) => ({
      ref: {
        v: 1,
        type: 'task',
        id: row.id,
        provider: 'system.collaboration',
        ...(row.project_id ? { projectId: row.project_id } : {}),
        label: row.title,
      },
      title: row.title,
      subtitle: `状态: ${row.status} · 优先级: ${row.priority}`,
      status: 'available',
      icon: 'icon:check-square',
      updatedAt: (row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at)).toISOString(),
      actions: [{ id: 'open', label: '查看任务', kind: 'open' }],
    }));
  },
  async resolve(ctx, refs) {
    const map = new Map<string, ResolvedBusinessResource>();
    const ids = refs.map((r) => r.id);
    if (ids.length === 0) return map;
    const res = await ctx.pool.query<TaskRow>(
      ctx.isAdmin
        ? `SELECT id, title, status, priority, project_id, updated_at FROM collab_tasks WHERE id::text = ANY($1::text[])`
        : `SELECT id, title, status, priority, project_id, updated_at FROM collab_tasks WHERE id::text = ANY($1::text[]) AND (creator_user_id = $2 OR assignee_user_id = $2)`,
      ctx.isAdmin ? [ids] : [ids, ctx.actor.userId]
    );
    const byId = new Map(res.rows.map((r) => [r.id, r]));
    for (const ref of refs) {
      const t = byId.get(ref.id);
      map.set(
        buildBusinessResourceKey(ref),
        t
          ? {
              ref: { ...ref, label: t.title },
              title: t.title,
              subtitle: `状态: ${t.status} · 优先级: ${t.priority}`,
              status: 'available',
              icon: 'icon:check-square',
              updatedAt: (t.updated_at instanceof Date ? t.updated_at : new Date(t.updated_at)).toISOString(),
              actions: [{ id: 'open', label: '查看任务', kind: 'open' }],
            }
          : { ref, title: '无权访问或不存在的任务', status: 'forbidden', actions: [] }
      );
    }
    return map;
  },
};

async function searchLinkedResourcesByTypes(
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
  let scopeClause = '';
  if (!ctx.isAdmin) {
    params.push(ctx.actor.userId);
    scopeClause = `AND (l.created_by_user_id = $${params.length} OR EXISTS (SELECT 1 FROM collab_tasks t WHERE t.id::text = l.source_id AND (t.creator_user_id = $${params.length} OR t.assignee_user_id = $${params.length})))`;
  }
  params.push(limit);
  const res = await ctx.pool.query<LinkTargetRow>(
    `SELECT DISTINCT ON (l.target_type, l.target_id)
            l.target_type, l.target_id, l.target_provider, l.target_ref, l.created_at
     FROM collab_resource_links l
     WHERE l.target_type = ANY($1::text[])
       AND (l.target_id ILIKE $2 ESCAPE '\\' OR COALESCE(l.target_ref->>'label', '') ILIKE $2 ESCAPE '\\')
       ${scopeClause}
     ORDER BY l.target_type, l.target_id, l.created_at DESC
     LIMIT $${params.length}`,
    params
  );
  return res.rows.map((row) => {
    const ref: BusinessResourceRef = row.target_ref ?? {
      v: 1,
      type: row.target_type as BusinessResourceRef['type'],
      id: row.target_id,
      provider: row.target_provider,
    };
    return {
      ref,
      title: ref.label || `${row.target_type}:${row.target_id}`,
      subtitle: `${row.target_provider}${ref.projectId ? ` · 项目 ${ref.projectId}` : ''}`,
      status: 'available',
      icon,
      updatedAt: (row.created_at instanceof Date ? row.created_at : new Date(row.created_at)).toISOString(),
      actions: [{ id: 'open', label: actionLabel, kind: 'open' }],
    };
  });
}

export const projectResourceProvider: CollaborationResourceProvider = {
  id: 'production.management.projects',
  supportedTypes: ['project', 'department'],
  async search(ctx, query, limit) {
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
    const linked = await searchLinkedResourcesByTypes(
      ctx,
      ['project', 'department'],
      query,
      limit,
      'icon:folder',
      '查看关联对象'
    );
    return [...projects, ...linked].slice(0, limit);
  },
  async resolve(_ctx, refs) {
    const map = new Map<string, ResolvedBusinessResource>();
    for (const ref of refs) {
      map.set(buildBusinessResourceKey(ref), {
        ref,
        title: ref.label || `${ref.type === 'department' ? '部门' : '项目'} ${ref.id}`,
        subtitle: ref.provider,
        status: 'available',
        icon: 'icon:folder',
        actions: [{ id: 'open', label: '打开', kind: 'open' }],
      });
    }
    return map;
  },
};

export const fileResourceProvider: CollaborationResourceProvider = {
  id: 'files.workspace.resources',
  supportedTypes: ['file', 'drawing', 'submission'],
  search: (ctx, query, limit) =>
    searchLinkedResourcesByTypes(ctx, ['file', 'drawing', 'submission'], query, limit, 'icon:file', '打开文件'),
  async resolve(_ctx, refs) {
    const map = new Map<string, ResolvedBusinessResource>();
    for (const ref of refs) {
      map.set(buildBusinessResourceKey(ref), {
        ref,
        title: ref.label || `文件 ${ref.id.slice(0, 8)}`,
        subtitle: ref.versionId ? `锁定版本 ${ref.versionId.slice(0, 8)}` : ref.provider,
        status: 'available',
        icon: 'icon:file',
        actions: [{ id: 'open', label: '预览文件', kind: 'open' }],
      });
    }
    return map;
  },
};

export const messageResourceProvider: CollaborationResourceProvider = {
  id: 'system.message.resources',
  supportedTypes: ['message', 'conversation'],
  search: (ctx, query, limit) =>
    searchLinkedResourcesByTypes(ctx, ['message', 'conversation'], query, limit, 'icon:message', '定位消息'),
  async resolve(_ctx, refs) {
    const map = new Map<string, ResolvedBusinessResource>();
    for (const ref of refs) {
      map.set(buildBusinessResourceKey(ref), {
        ref,
        title: ref.label || (ref.type === 'conversation' ? '协作会话' : '协作消息'),
        subtitle: ref.provider,
        status: 'available',
        icon: 'icon:message',
        actions: [{ id: 'open', label: '在即时通讯中打开', kind: 'open' }],
      });
    }
    return map;
  },
};
