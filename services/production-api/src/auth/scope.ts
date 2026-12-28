import type { Pool } from 'pg';

export interface ScopedActor {
  login: string;
  roles: readonly string[];
}

const PRIVILEGED_ROLES = new Set(['platform_admin', 'admin', 'production_admin', 'production_manager']);

export function isPrivilegedBusinessRole(roles: readonly string[]): boolean {
  return roles.some((role) => PRIVILEGED_ROLES.has(role));
}

/**
 * Builds a parameterized SQL WHERE predicate enforcing real per-user project authorization.
 * - Always requires `p.accessible = true`.
 * - Privileged roles (`platform_admin` / `admin` / `production_manager`) can view all accessible projects.
 * - Standard employees are strictly scoped to projects where they hold an active membership.
 */
export function buildProjectAuthPredicate(
  actor: ScopedActor,
  params: unknown[],
  alias = 'p'
): string {
  if (isPrivilegedBusinessRole(actor.roles)) {
    return `${alias}.accessible = true`;
  }
  params.push(actor.login);
  const idx = params.length;
  return `${alias}.accessible = true AND EXISTS (
    SELECT 1 FROM pm_project_memberships m
    WHERE m.project_id = ${alias}.id
      AND m.user_login = $${idx}
      AND m.active = true
  )`;
}

/**
 * Set-based SQL predicate enforcing shared-audience project intersection BEFORE `ORDER BY` and `LIMIT`.
 * Requires every non-privileged peer in the shared audience to hold an active membership on `alias.id`.
 */
export function buildSharedPeersProjectAuthPredicate(
  peers: readonly ScopedActor[],
  params: unknown[],
  alias = 'p'
): string {
  const requiredLogins = [
    ...new Set(
      peers
        .filter((peer) => !isPrivilegedBusinessRole(peer.roles))
        .map((peer) => peer.login)
        .filter((login) => login.length > 0)
    ),
  ];
  if (requiredLogins.length === 0) {
    return 'true';
  }
  params.push(requiredLogins);
  const loginsIdx = params.length;
  params.push(requiredLogins.length);
  const countIdx = params.length;
  return `(
    SELECT COUNT(DISTINCT m_peer.user_login)
    FROM pm_project_memberships m_peer
    WHERE m_peer.project_id = ${alias}.id
      AND m_peer.active = true
      AND m_peer.user_login = ANY($${loginsIdx}::text[])
  ) = $${countIdx}`;
}

export async function checkProjectAccess(
  pool: Pool,
  actor: ScopedActor,
  projectId: string
): Promise<'ok' | 'not_found' | 'forbidden'> {
  const res = await pool.query<{ id: string; accessible: boolean }>(
    `SELECT id, accessible FROM pm_projects WHERE id = $1`,
    [projectId]
  );
  const row = res.rows[0];
  if (!row) return 'not_found';
  if (!row.accessible) return 'forbidden';
  if (isPrivilegedBusinessRole(actor.roles)) return 'ok';

  const membership = await pool.query(
    `SELECT 1 FROM pm_project_memberships
     WHERE project_id = $1 AND user_login = $2 AND active = true
     LIMIT 1`,
    [projectId, actor.login]
  );
  return membership.rows.length > 0 ? 'ok' : 'forbidden';
}
