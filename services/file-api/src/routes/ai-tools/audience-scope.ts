import type { BackendAiToolExecutionContext } from '@swhi/service-kit';
import type { AiAudienceScope } from '@swhi/system-contracts';
import type { Pool } from 'pg';
import {
  checkNodeAccess,
  type FileActor,
  type FileQueries,
  type RequiredNodeAccess,
  type ScopedFileNode,
} from '../../auth/scope.js';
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
  readonly audienceMemberUserIds: readonly string[];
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
    grantedPermissions: ctx.actor.grantedPermissions,
  });
}

export async function loadPeerFileActors(
  db: FileQueries,
  memberUserIds: readonly string[],
  triggerUserId: string
): Promise<FileActor[]> {
  const peerIds = [...new Set(memberUserIds.filter((id) => UUID_RE.test(id) && id !== triggerUserId))];
  if (peerIds.length === 0) return [];

  const identityRes = await db.query<{
    user_id: string;
    user_login: string;
    user_roles: unknown;
    granted_permissions?: unknown;
  }>(
    `SELECT DISTINCT ON (uid) uid AS user_id, user_login, user_roles,
            (SELECT s.granted_permissions
             FROM fs_business_sessions s
             WHERE s.user_id = combined.uid::uuid
               AND s.revoked_at IS NULL
               AND s.expires_at > now()
               AND s.granted_permissions IS NOT NULL
             ORDER BY s.created_at DESC
             LIMIT 1) AS granted_permissions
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
    const grantedPermissions = Array.isArray(row.granted_permissions)
      ? row.granted_permissions.filter((p): p is string => typeof p === 'string')
      : undefined;
    mapped.set(row.user_id, {
      id: row.user_id,
      login: row.user_login,
      roles,
      ...(grantedPermissions ? { grantedPermissions } : {}),
    });
  }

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
      audienceMemberUserIds: [],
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
    if (space && space.location_id && space.root_node_id) {
      lockedLocationId = space.location_id;
      lockedRootFolderId = space.root_node_id;
      lockedProjectLabel = space.project_name;
    } else {
      missingProjectSpace = true;
    }
  }

  const audienceMemberUserIds = [
    ...new Set((audienceScope.memberUserIds ?? []).filter((id) => UUID_RE.test(id))),
  ];
  const otherMemberActors = await loadPeerFileActors(pool, audienceMemberUserIds, fileActor.id);

  return {
    isShared: true,
    excludePersonal: true,
    projectId,
    lockedLocationId,
    lockedRootFolderId,
    lockedProjectLabel,
    missingProjectSpace,
    audienceMemberUserIds,
    otherMemberActors,
  };
}

export function missingProjectSpaceSummary(projectId: string | null): string {
  return projectId
    ? `当前项目（${projectId}）尚未初始化关联项目文件空间，已停止执行文件操作（禁止自动扩大到其他项目或全局空间）`
    : '当前项目群尚未初始化关联项目文件空间，已停止执行文件操作';
}

/**
 * Verifies that `nodeId` is either `rootFolderId` itself or an active descendant inside
 * `rootFolderId` within `locationId`. Walks ancestors upward in O(depth).
 */
export async function isNodeWithinFolderSubtree(
  db: FileQueries,
  nodeId: string,
  locationId: string,
  rootFolderId: string
): Promise<boolean> {
  if (!UUID_RE.test(nodeId) || !UUID_RE.test(rootFolderId)) return false;
  const res = await db.query<{ ok: number }>(
    `WITH RECURSIVE ancestors AS (
       SELECT id, parent_id, location_id, status
       FROM fs_nodes
       WHERE id = $1::uuid
       UNION ALL
       SELECT p.id, p.parent_id, p.location_id, p.status
       FROM fs_nodes p
       INNER JOIN ancestors a ON a.parent_id = p.id
     )
     SELECT 1 AS ok
     FROM ancestors
     WHERE id = $2::uuid
       AND location_id = $3
       AND status = 'active'
     LIMIT 1`,
    [nodeId, rootFolderId, locationId]
  );
  return res.rows.length > 0;
}

export async function isNodeVisibleToSharedAudience(
  db: FileQueries,
  nodeId: string,
  constraint: Pick<ResolvedFilesAudienceConstraint, 'isShared' | 'otherMemberActors'>,
  peerRequiredAccess: RequiredNodeAccess = 'read'
): Promise<boolean> {
  if (!constraint.isShared || constraint.otherMemberActors.length === 0) return true;
  for (const peer of constraint.otherMemberActors) {
    const access = await checkNodeAccess(db, peer, nodeId, peerRequiredAccess);
    if (!access.allowed) return false;
  }
  return true;
}

/**
 * Unified 4-way intersection check required for every file tool operation:
 *   Allowed = ActorPermission(requiredAccess)
 *           ∩ SharedAudienceReadable(otherMemberActors)
 *           ∩ ProjectRootSubtree(lockedLocationId, lockedRootFolderId)
 *           ∩ NonPersonalInSharedMode
 */
export async function checkUnifiedFileToolNodeScope(params: {
  db: FileQueries;
  fileActor: FileActor;
  nodeId: string;
  requiredAccess: RequiredNodeAccess;
  audience: ResolvedFilesAudienceConstraint;
}): Promise<
  | { ok: true; node: ScopedFileNode }
  | {
      ok: false;
      reason:
        | 'missing_project_space'
        | 'actor_denied'
        | 'personal_blocked'
        | 'outside_project_root'
        | 'audience_denied';
      message: string;
    }
> {
  const { db, fileActor, nodeId, requiredAccess, audience } = params;
  if (audience.missingProjectSpace) {
    return {
      ok: false,
      reason: 'missing_project_space',
      message: missingProjectSpaceSummary(audience.projectId),
    };
  }

  const access = await checkNodeAccess(db, fileActor, nodeId, requiredAccess);
  if (!access.allowed || !access.node) {
    return {
      ok: false,
      reason: 'actor_denied',
      message: '目标文件或目录不存在，或当前账号缺少所需操作权限',
    };
  }

  if (audience.excludePersonal && access.node.location_category === 'personal') {
    return {
      ok: false,
      reason: 'personal_blocked',
      message: '多人会话已屏蔽个人私有空间文件，请前往智能体 1v1 私聊或 AI 工作台操作',
    };
  }

  if (audience.lockedLocationId && audience.lockedRootFolderId) {
    const inProjectTree =
      access.node.location_id === audience.lockedLocationId &&
      (await isNodeWithinFolderSubtree(
        db,
        nodeId,
        audience.lockedLocationId,
        audience.lockedRootFolderId
      ));
    if (!inProjectTree) {
      return {
        ok: false,
        reason: 'outside_project_root',
        message: audience.lockedProjectLabel
          ? `目标对象不属于当前项目「${audience.lockedProjectLabel}」文件目录范围，已拒绝跨项目操作`
          : '目标对象不属于当前项目文件目录范围，已拒绝跨项目操作',
      };
    }
  }

  const peerAccess: RequiredNodeAccess =
    requiredAccess === 'ai_content_read' ? 'ai_content_read' : 'read';
  if (!(await isNodeVisibleToSharedAudience(db, nodeId, audience, peerAccess))) {
    return {
      ok: false,
      reason: 'audience_denied',
      message: '目标对象不在当前会话全体成员共享可见范围内，请前往智能体 1v1 私聊或 AI 工作台操作',
    };
  }

  return { ok: true, node: access.node };
}

export async function resolveConvertSourceNodeIds(
  pool: Pool,
  fileActor: FileActor,
  ctx: BackendAiToolExecutionContext,
  audience: ResolvedFilesAudienceConstraint
): Promise<{ ok: true; nodeIds: string[] } | { ok: false; error: string }> {
  if (audience.missingProjectSpace) {
    return { ok: false, error: missingProjectSpaceSummary(audience.projectId) };
  }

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
  const hasLockedTree = Boolean(audience.lockedLocationId && audience.lockedRootFolderId);
  const found = await pool.query<{ id: string }>(
    hasLockedTree
      ? `WITH RECURSIVE scope_tree AS (
           SELECT id FROM fs_nodes WHERE id = $5::uuid AND location_id = $6 AND status = 'active'
           UNION ALL
           SELECT c.id FROM fs_nodes c INNER JOIN scope_tree s ON c.parent_id = s.id WHERE c.status = 'active'
         )
         SELECT n.id
         FROM fs_nodes n
         INNER JOIN fs_locations l ON l.id = n.location_id
         WHERE l.enabled = true AND l.category <> 'chat'
           AND ($4::boolean = false OR l.category <> 'personal')
           AND n.location_id = $6
           AND n.parent_id IN (SELECT id FROM scope_tree)
           AND n.status = 'active'
           AND NOT fs_hidden_by_parent(n.parent_id)
           AND ${clearanceSqlPredicate('n', '$1')}
           AND n.name ILIKE $2 ESCAPE '\\'
         ORDER BY (lower(n.name) = lower($3)) DESC, n.updated_at DESC
         LIMIT 15`
      : `SELECT n.id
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
    hasLockedTree
      ? [
          fileActor.id,
          `%${esc}%`,
          query,
          audience.excludePersonal,
          audience.lockedRootFolderId,
          audience.lockedLocationId,
        ]
      : [fileActor.id, `%${esc}%`, query, audience.excludePersonal]
  );

  for (const row of found.rows) {
    const scopeCheck = await checkUnifiedFileToolNodeScope({
      db: pool,
      fileActor,
      nodeId: row.id,
      requiredAccess: 'read',
      audience,
    });
    if (scopeCheck.ok) return { ok: true, nodeIds: [row.id] };
  }
  return { ok: true, nodeIds: [] };
}
