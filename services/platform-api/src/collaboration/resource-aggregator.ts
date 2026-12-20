import {
  AppManifestSchema,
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
  creator_user_id?: string;
  assignee_user_id?: string | null;
  updated_at: Date;
}

function wantsType(types: readonly BusinessResourceType[] | undefined, target: BusinessResourceType): boolean {
  return !types || types.length === 0 || types.includes(target);
}

function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export async function searchUnifiedResources(
  pool: Pool,
  query: BusinessResourceSearchQuery,
  actor: ResourceSearchActor
): Promise<ResolvedBusinessResource[]> {
  const q = query.query.trim();
  const qLower = q.toLowerCase();
  const likePattern = q ? `%${escapeLike(q)}%` : '%';
  const limit = Math.min(50, Math.max(1, query.limit ?? 20));
  const isAdmin = actor.roles.includes('platform_admin');
  const items: ResolvedBusinessResource[] = [];

  if (wantsType(query.types, 'user')) {
    const res = await pool.query<UserRow>(
      `SELECT id, login, display_name, external_login
       FROM users
       WHERE status = 'active' AND auth_realm = $1
         AND (display_name ILIKE $2 ESCAPE '\\' OR login ILIKE $2 ESCAPE '\\' OR COALESCE(external_login, '') ILIKE $2 ESCAPE '\\')
       ORDER BY display_name ASC
       LIMIT $3`,
      [actor.authRealm, likePattern, limit]
    );
    for (const row of res.rows) {
      items.push({
        ref: {
          v: 1,
          type: 'user',
          id: row.id,
          provider: 'system.platform',
          label: row.display_name,
        },
        title: row.display_name,
        subtitle: row.external_login ? `@${row.external_login}` : `@${row.login}`,
        status: 'available',
        icon: 'icon:user',
        actions: [{ id: 'mention', label: '提及', kind: 'mention' }],
      });
    }
  }

  // App Provider: ONLY return enabled apps granted to this user via app_grants,
  // reading name/description/icon/defaultRoute from validated JSONB manifest.
  if (wantsType(query.types, 'app')) {
    const res = await pool.query<GrantedAppRow>(
      `SELECT a.id, a.manifest
       FROM apps a
       INNER JOIN app_grants g ON g.app_id = a.id AND g.user_id = $1
       WHERE a.enabled = true
       ORDER BY a.id ASC
       LIMIT 100`,
      [actor.userId]
    );
    for (const row of res.rows) {
      const parsed = AppManifestSchema.safeParse(row.manifest);
      if (!parsed.success) continue;
      const m = parsed.data;
      if (qLower) {
        const hay = [m.name, m.id, m.description ?? '', ...(m.aliases ?? [])]
          .join(' ')
          .toLowerCase();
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
    }
  }

  // Task Provider: enforce read authorization (creator, assignee, or platform_admin).
  if (wantsType(query.types, 'task')) {
    const params: unknown[] = [likePattern];
    const where = [`(title ILIKE $1 ESCAPE '\\' OR description ILIKE $1 ESCAPE '\\')`];
    if (!isAdmin) {
      params.push(actor.userId);
      where.push(`(creator_user_id = $${params.length} OR assignee_user_id = $${params.length})`);
    }
    if (query.projectId) {
      params.push(query.projectId);
      where.push(`project_id = $${params.length}`);
    }
    params.push(limit);
    const res = await pool.query<TaskRow>(
      `SELECT id, title, status, priority, project_id, updated_at
       FROM collab_tasks
       WHERE ${where.join(' AND ')}
       ORDER BY updated_at DESC
       LIMIT $${params.length}`,
      params
    );
    for (const row of res.rows) {
      items.push({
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
        updatedAt:
          row.updated_at instanceof Date
            ? row.updated_at.toISOString()
            : new Date(row.updated_at).toISOString(),
        actions: [{ id: 'open', label: '查看任务', kind: 'open' }],
      });
    }
  }

  return items.slice(0, limit);
}

export async function resolveUnifiedResources(
  pool: Pool,
  refs: readonly BusinessResourceRef[],
  actor: ResourceSearchActor
): Promise<ResolvedBusinessResource[]> {
  if (refs.length === 0) return [];
  const isAdmin = actor.roles.includes('platform_admin');

  const userIds = refs.filter((r) => r.type === 'user').map((r) => r.id);
  const appIds = refs.filter((r) => r.type === 'app').map((r) => r.id);
  const taskIds = refs.filter((r) => r.type === 'task').map((r) => r.id);

  const userMap = new Map<string, UserRow>();
  if (userIds.length > 0) {
    const res = await pool.query<UserRow>(
      `SELECT id, login, display_name, external_login
       FROM users
       WHERE status = 'active' AND auth_realm = $1 AND id::text = ANY($2::text[])`,
      [actor.authRealm, userIds]
    );
    for (const row of res.rows) userMap.set(row.id, row);
  }

  const appMap = new Map<string, ReturnType<typeof AppManifestSchema.parse>>();
  if (appIds.length > 0) {
    const res = await pool.query<GrantedAppRow>(
      `SELECT a.id, a.manifest
       FROM apps a
       INNER JOIN app_grants g ON g.app_id = a.id AND g.user_id = $1
       WHERE a.enabled = true AND a.id = ANY($2::text[])`,
      [actor.userId, appIds]
    );
    for (const row of res.rows) {
      const parsed = AppManifestSchema.safeParse(row.manifest);
      if (parsed.success) appMap.set(row.id, parsed.data);
    }
  }

  const taskMap = new Map<string, TaskRow>();
  if (taskIds.length > 0) {
    const res = await pool.query<TaskRow>(
      isAdmin
        ? `SELECT id, title, status, priority, project_id, updated_at FROM collab_tasks WHERE id::text = ANY($1::text[])`
        : `SELECT id, title, status, priority, project_id, updated_at FROM collab_tasks WHERE id::text = ANY($1::text[]) AND (creator_user_id = $2 OR assignee_user_id = $2)`,
      isAdmin ? [taskIds] : [taskIds, actor.userId]
    );
    for (const row of res.rows) taskMap.set(row.id, row);
  }

  return refs.map((ref): ResolvedBusinessResource => {
    if (ref.type === 'user') {
      const u = userMap.get(ref.id);
      if (!u) {
        return { ref, title: '无权限或不存在的用户', status: 'not_found', actions: [] };
      }
      return {
        ref: { ...ref, label: u.display_name },
        title: u.display_name,
        subtitle: u.external_login ? `@${u.external_login}` : `@${u.login}`,
        status: 'available',
        icon: 'icon:user',
        actions: [{ id: 'mention', label: '提及', kind: 'mention' }],
      };
    }

    if (ref.type === 'app') {
      const m = appMap.get(ref.id);
      if (!m) {
        return { ref, title: '受限应用', status: 'forbidden', actions: [] };
      }
      return {
        ref: { ...ref, label: m.name },
        title: m.name,
        subtitle: m.description ?? m.id,
        status: 'available',
        icon: m.icon,
        actions: [{ id: 'open', label: '打开应用', kind: 'open' }],
      };
    }

    if (ref.type === 'task') {
      const t = taskMap.get(ref.id);
      if (!t) {
        return { ref, title: '受限或不存在的任务', status: 'forbidden', actions: [] };
      }
      return {
        ref: { ...ref, label: t.title, ...(t.project_id ? { projectId: t.project_id } : {}) },
        title: t.title,
        subtitle: `状态: ${t.status} · 优先级: ${t.priority}`,
        status: 'available',
        icon: 'icon:check-square',
        updatedAt:
          t.updated_at instanceof Date
            ? t.updated_at.toISOString()
            : new Date(t.updated_at).toISOString(),
        actions: [{ id: 'open', label: '查看任务', kind: 'open' }],
      };
    }

    return {
      ref,
      title: ref.label ?? `${ref.type}:${ref.id}`,
      subtitle: ref.provider,
      status: 'available',
      actions: [{ id: 'open', label: '打开', kind: 'open' }],
    };
  });
}
