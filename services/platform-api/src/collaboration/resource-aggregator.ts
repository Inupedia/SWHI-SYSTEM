import type {
  BusinessResourceRef,
  BusinessResourceSearchQuery,
  BusinessResourceType,
  ResolvedBusinessResource,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';

interface UserRow {
  id: string;
  login: string;
  display_name: string;
  external_login: string | null;
}

interface AppRow {
  id: string;
  name: string;
  description: string | null;
  icon: string | null;
  default_route: string | null;
}

interface TaskRow {
  id: string;
  title: string;
  status: string;
  priority: string;
  project_id: string | null;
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
  authRealm: string
): Promise<ResolvedBusinessResource[]> {
  const q = query.query.trim();
  const likePattern = q ? `%${escapeLike(q)}%` : '%';
  const limit = Math.min(50, Math.max(1, query.limit ?? 20));
  const items: ResolvedBusinessResource[] = [];

  if (wantsType(query.types, 'user')) {
    const res = await pool.query<UserRow>(
      `SELECT id, login, display_name, external_login
       FROM users
       WHERE status = 'active' AND auth_realm = $1
         AND (display_name ILIKE $2 ESCAPE '\\' OR login ILIKE $2 ESCAPE '\\' OR COALESCE(external_login, '') ILIKE $2 ESCAPE '\\')
       ORDER BY display_name ASC
       LIMIT $3`,
      [authRealm, likePattern, limit]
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

  if (wantsType(query.types, 'app')) {
    const res = await pool.query<AppRow>(
      `SELECT id, name, description, icon, default_route
       FROM apps
       WHERE enabled = true
         AND (name ILIKE $1 ESCAPE '\\' OR id ILIKE $1 ESCAPE '\\' OR COALESCE(description, '') ILIKE $1 ESCAPE '\\')
       ORDER BY name ASC
       LIMIT $2`,
      [likePattern, limit]
    );
    for (const row of res.rows) {
      items.push({
        ref: {
          v: 1,
          type: 'app',
          id: row.id,
          provider: 'system.platform',
          label: row.name,
          ...(row.default_route && row.default_route.startsWith('/') ? { route: row.default_route } : {}),
        },
        title: row.name,
        subtitle: row.description ?? row.id,
        status: 'available',
        icon: row.icon ?? 'icon:app',
        actions: [{ id: 'open', label: '打开应用', kind: 'open' }],
      });
    }
  }

  if (wantsType(query.types, 'task')) {
    const params: unknown[] = [likePattern];
    const where = [`(title ILIKE $1 ESCAPE '\\' OR description ILIKE $1 ESCAPE '\\')`];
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
        updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : new Date(row.updated_at).toISOString(),
        actions: [{ id: 'open', label: '查看任务', kind: 'open' }],
      });
    }
  }

  return items.slice(0, limit);
}

export async function resolveUnifiedResources(
  pool: Pool,
  refs: readonly BusinessResourceRef[]
): Promise<ResolvedBusinessResource[]> {
  if (refs.length === 0) return [];

  const userIds = refs.filter((r) => r.type === 'user').map((r) => r.id);
  const appIds = refs.filter((r) => r.type === 'app').map((r) => r.id);
  const taskIds = refs.filter((r) => r.type === 'task').map((r) => r.id);

  const userMap = new Map<string, UserRow>();
  if (userIds.length > 0) {
    const res = await pool.query<UserRow>(
      `SELECT id, login, display_name, external_login FROM users WHERE id::text = ANY($1::text[])`,
      [userIds]
    );
    for (const row of res.rows) userMap.set(row.id, row);
  }

  const appMap = new Map<string, AppRow>();
  if (appIds.length > 0) {
    const res = await pool.query<AppRow>(
      `SELECT id, name, description, icon, default_route FROM apps WHERE id = ANY($1::text[])`,
      [appIds]
    );
    for (const row of res.rows) appMap.set(row.id, row);
  }

  const taskMap = new Map<string, TaskRow>();
  if (taskIds.length > 0) {
    const res = await pool.query<TaskRow>(
      `SELECT id, title, status, priority, project_id, updated_at FROM collab_tasks WHERE id::text = ANY($1::text[])`,
      [taskIds]
    );
    for (const row of res.rows) taskMap.set(row.id, row);
  }

  return refs.map((ref): ResolvedBusinessResource => {
    if (ref.type === 'user') {
      const u = userMap.get(ref.id);
      if (!u) {
        return { ref, title: ref.label ?? ref.id, status: 'not_found', actions: [] };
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
      const a = appMap.get(ref.id);
      if (!a) {
        return { ref, title: ref.label ?? ref.id, status: 'not_found', actions: [] };
      }
      return {
        ref: { ...ref, label: a.name },
        title: a.name,
        subtitle: a.description ?? a.id,
        status: 'available',
        icon: a.icon ?? 'icon:app',
        actions: [{ id: 'open', label: '打开应用', kind: 'open' }],
      };
    }

    if (ref.type === 'task') {
      const t = taskMap.get(ref.id);
      if (!t) {
        return { ref, title: ref.label ?? ref.id, status: 'not_found', actions: [] };
      }
      return {
        ref: { ...ref, label: t.title, ...(t.project_id ? { projectId: t.project_id } : {}) },
        title: t.title,
        subtitle: `状态: ${t.status} · 优先级: ${t.priority}`,
        status: 'available',
        icon: 'icon:check-square',
        updatedAt: t.updated_at instanceof Date ? t.updated_at.toISOString() : new Date(t.updated_at).toISOString(),
        actions: [{ id: 'open', label: '查看任务', kind: 'open' }],
      };
    }

    // Domain-owned resources (file, project, message, drawing, etc.) preserve ref metadata cleanly
    return {
      ref,
      title: ref.label ?? `${ref.type}:${ref.id}`,
      subtitle: ref.provider,
      status: 'available',
      actions: [{ id: 'open', label: '打开', kind: 'open' }],
    };
  });
}
