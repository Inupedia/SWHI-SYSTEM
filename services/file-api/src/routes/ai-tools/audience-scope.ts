import type { BackendAiToolExecutionContext } from '@swhi/service-kit';
import type { AiAudienceScope } from '@swhi/system-contracts';
import type { Pool } from 'pg';
import { checkNodeAccess, type FileActor } from '../../auth/scope.js';
import { clearanceSqlPredicate } from '../files/shared-view.js';
import { requireInternalActor } from '../internal-bridge-helpers.js';
import { extractFilesContextHints } from './declarations.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ResolvedFilesAudienceConstraint {
  readonly isShared: boolean;
  readonly excludePersonal: boolean;
  readonly projectId: string | null;
  readonly lockedLocationId: string | null;
  readonly lockedRootFolderId: string | null;
  readonly lockedProjectLabel: string | null;
  readonly missingProjectSpace: boolean;
  readonly otherMemberActors: readonly FileActor[];
}

export async function resolveToolFileActor(
  pool: Pool,
  ctx: BackendAiToolExecutionContext
): Promise<FileActor | null> {
  return requireInternalActor(pool, {
    userId: ctx.actor.userId,
    userLogin: ctx.actor.login,
    userDisplayName: ctx.actor.displayName,
    userRoles: ctx.actor.roles,
  });
}

async function loadPeerFileActors(
  pool: Pool,
  memberUserIds: readonly string[],
  triggerUserId: string
): Promise<FileActor[]> {
  const peerIds = [...new Set(memberUserIds.filter((id) => UUID_RE.test(id) && id !== triggerUserId))];
  if (peerIds.length === 0) return [];

  const identityRes = await pool.query<{
    user_id: string;
    user_login: string;
    user_roles: unknown;
  }>(
    `SELECT DISTINCT ON (uid) uid AS user_id, user_login, user_roles
     FROM (
       SELECT platform_user_id AS uid, user_login, user_roles, updated_at
       FROM fs_platform_users
       WHERE platform_user_id = ANY($1::text[])
       UNION ALL
       SELECT user_id::text AS uid, user_login, user_roles, created_at AS updated_at
       FROM fs_business_sessions
       WHERE user_id = ANY($2::uuid[])
     ) combined
     ORDER BY uid, updated_at DESC`,
    [peerIds, peerIds]
  );

  const mapped = new Map<string, FileActor>();
  for (const row of identityRes.rows) {
    const roles = Array.isArray(row.user_roles)
      ? row.user_roles.filter((r): r is string => typeof r === 'string')
      : [];
    mapped.set(row.user_id, {
      id: row.user_id,
      login: row.user_login,
      roles,
    });
  }

  // Fail closed for members who have never opened Files yet by synthesizing a zero-privilege actor record
  return peerIds.map(
    (id) =>
      mapped.get(id) ?? {
        id,
        login: `__member_${id.slice(0, 8)}`,
        roles: [],
      }
  );
}

export async function resolveFilesAudienceConstraint(
  pool: Pool,
  fileActor: FileActor,
  audienceScope: AiAudienceScope | null | undefined
): Promise<ResolvedFilesAudienceConstraint> {
  if (!audienceScope || audienceScope.mode !== 'shared') {
    return {
      isShared: false,
      excludePersonal: false,
      projectId: null,
      lockedLocationId: null,
      lockedRootFolderId: null,
      lockedProjectLabel: null,
      missingProjectSpace: false,
      otherMemberActors: [],
    };
  }

  const projectId =
    typeof audienceScope.projectId === 'string' && audienceScope.projectId.trim()
      ? audienceScope.projectId.trim()
      : null;

  let lockedLocationId: string | null = null;
  let lockedRootFolderId: string | null = null;
  let lockedProjectLabel: string | null = null;
  let missingProjectSpace = false;

  if (projectId) {
    const projRes = await pool.query<{
      location_id: string;
      root_node_id: string;
      project_name: string;
    }>(
      `SELECT location_id, root_node_id, project_name
       FROM fs_project_spaces
       WHERE project_id = $1 AND status = 'active'
       LIMIT 1`,
      [projectId]
    );
    const space = projRes.rows[0];
    if (space) {
      lockedLocationId = space.location_id;
      lockedRootFolderId = space.root_node_id;
      lockedProjectLabel = space.project_name;
    } else {
      missingProjectSpace = true;
    }
  }

  const otherMemberActors = await loadPeerFileActors(
    pool,
    audienceScope.memberUserIds ?? [],
    fileActor.id
  );

  return {
    isShared: true,
    excludePersonal: true,
    projectId,
    lockedLocationId,
    lockedRootFolderId,
    lockedProjectLabel,
    missingProjectSpace,
    otherMemberActors,
  };
}

export async function isNodeVisibleToSharedAudience(
  pool: Pool,
  nodeId: string,
  constraint: ResolvedFilesAudienceConstraint
): Promise<boolean> {
  if (!constraint.isShared || constraint.otherMemberActors.length === 0) return true;
  for (const peer of constraint.otherMemberActors) {
    const access = await checkNodeAccess(pool, peer, nodeId, 'read');
    if (!access.allowed) return false;
  }
  return true;
}

export async function resolveConvertSourceNodeIds(
  pool: Pool,
  fileActor: FileActor,
  ctx: BackendAiToolExecutionContext
): Promise<{ ok: true; nodeIds: string[] } | { ok: false; error: string }> {
  const rawIds = Array.isArray(ctx.input.nodeIds)
    ? ctx.input.nodeIds.filter((x): x is string => typeof x === 'string' && UUID_RE.test(x))
    : [];
  if (rawIds.length > 0) return { ok: true, nodeIds: rawIds };

  const hints = extractFilesContextHints(ctx.activeContext);
  if (!ctx.input.query && hints.selectedIds.length > 0) {
    if (hints.selectionTruncated) {
      return {
        ok: false,
        error: '当前勾选文件数量超过单次安全转换上限（200 项），请分批勾选后重试',
      };
    }
    return { ok: true, nodeIds: hints.selectedIds };
  }

  const query = typeof ctx.input.query === 'string' ? ctx.input.query.trim() : '';
  if (!query) return { ok: true, nodeIds: [] };

  const esc = query.replace(/[\\%_]/g, (ch) => `\\${ch}`);
  const excludePersonal = ctx.audienceScope?.mode === 'shared';
  const found = await pool.query<{ id: string }>(
    `SELECT n.id
     FROM fs_nodes n
     INNER JOIN fs_locations l ON l.id = n.location_id
     WHERE l.enabled = true AND l.category <> 'chat'
       AND ($4::boolean = false OR l.category <> 'personal')
       AND n.status = 'active'
       AND NOT fs_hidden_by_parent(n.parent_id)
       AND ${clearanceSqlPredicate('n', '$1')}
       AND n.name ILIKE $2 ESCAPE '\\'
     ORDER BY (lower(n.name) = lower($3)) DESC, n.updated_at DESC
     LIMIT 15`,
    [fileActor.id, `%${esc}%`, query, excludePersonal]
  );
  for (const row of found.rows) {
    const access = await checkNodeAccess(pool, fileActor, row.id, 'read');
    if (access.allowed) return { ok: true, nodeIds: [row.id] };
  }
  return { ok: true, nodeIds: [] };
}
