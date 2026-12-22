import {
  AppManifestSchema,
  buildBusinessResourceKey,
  parseUserAvatarSpec,
  type ResolvedBusinessResource,
} from '@swhi/system-contracts';
import type { CollaborationResourceProvider } from '../provider-registry.js';

export {
  fileResourceProvider,
  messageResourceProvider,
  projectResourceProvider,
} from './domain-providers.js';

interface UserRow {
  id: string;
  login: string;
  display_name: string;
  leaf_department_name?: string | null;
  department_name?: string | null;
  external_login: string | null;
  avatar_config?: unknown;
  avatar_revision?: number | null;
}

function userSubtitle(row: UserRow): string {
  const handle = '@' + (row.external_login || row.login);
  return row.department_name ? row.department_name + ' · ' + handle : handle;
}

const directoryUsers = `SELECT id, login, display_name, external_login, avatar_config, avatar_revision,
       d.name AS leaf_department_name,
       CASE WHEN p.parent_id IS NOT NULL THEN left(p.name, 80) || ' / ' || left(d.name, 80)
            ELSE d.name END AS department_name
       FROM users LEFT JOIN directory_departments d USING (auth_realm, dept_id)
       LEFT JOIN directory_departments p ON p.auth_realm = d.auth_realm AND p.dept_id = d.parent_id
       WHERE status = 'active' AND users.auth_realm = $1`;

function buildUserAvatarMetadata(row: UserRow): Record<string, unknown> {
  const avatar = parseUserAvatarSpec(row.avatar_config);
  const avatarRevision =
    typeof row.avatar_revision === 'number' && Number.isFinite(row.avatar_revision)
      ? row.avatar_revision
      : undefined;
  const fullPath = row.department_name?.trim() || null;
  const rawLeaf = (row.leaf_department_name ?? fullPath)?.split(' / ').pop()?.trim() || null;
  const username = (row.external_login || row.login).trim();
  return {
    ...(avatar ? { avatar } : avatarRevision && avatarRevision > 0 ? { avatar: null } : {}),
    ...(avatarRevision !== undefined ? { avatarRevision } : {}),
    departmentName: rawLeaf,
    departmentPath: fullPath,
    username,
  };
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
      `${directoryUsers}
         AND (display_name ILIKE $2 ESCAPE '\\' OR d.name ILIKE $2 OR p.name ILIKE $2
              OR login ILIKE $2 ESCAPE '\\' OR COALESCE(external_login, '') ILIKE $2 ESCAPE '\\')
       ORDER BY (display_name ILIKE $2) DESC, display_name, id
       LIMIT $3`,
      [ctx.actor.authRealm, likePattern, limit]
    );
    return res.rows.map((row) => {
      const metadata = buildUserAvatarMetadata(row);
      return {
        ref: { v: 1, type: 'user', id: row.id, provider: 'system.platform', label: row.display_name },
        title: row.display_name,
        subtitle: userSubtitle(row),
        status: 'available',
        icon: 'icon:user',
        actions: [{ id: 'mention', label: '提及', kind: 'mention' }],
        ...(metadata ? { metadata } : {}),
      };
    });
  },
  async resolve(ctx, refs) {
    const map = new Map<string, ResolvedBusinessResource>();
    const ids = refs.map((r) => r.id);
    if (ids.length === 0) return map;
    const res = await ctx.pool.query<UserRow>(
      `${directoryUsers} AND id::text = ANY($2::text[])`,
      [ctx.actor.authRealm, ids]
    );
    const byId = new Map(res.rows.map((r) => [r.id, r]));
    for (const ref of refs) {
      const u = byId.get(ref.id);
      const metadata = u ? buildUserAvatarMetadata(u) : undefined;
      map.set(
        buildBusinessResourceKey(ref),
        u
          ? {
              ref: { ...ref, label: u.display_name },
              title: u.display_name,
              subtitle: userSubtitle(u),
              status: 'available',
              icon: 'icon:user',
              actions: [{ id: 'mention', label: '提及', kind: 'mention' }],
              ...(metadata ? { metadata } : {}),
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
