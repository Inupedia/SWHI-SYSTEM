import type {
  FileAccessTier,
  FileAclAction,
  FileAclPrincipalType,
  FileGrantSourceType,
  FileGrantSubjectType,
  FileSensitivityLevel,
} from '@swhi/system-contracts';
import type { LocationPermission } from './acl-evaluator.js';
import type { ActivePrincipalMembership } from './principals.js';
import { datahubMenuPermissionLevel, type FileActor, type FileQueries } from './scope.js';

export interface BatchTreeNodeRow {
  id: string;
  parent_id: string | null;
  acl_inherit: boolean;
  kind: 'file' | 'folder';
  status: 'active' | 'trashed' | 'detached';
  location_id: string;
  location_category: 'personal' | 'department' | 'project' | 'datahub' | 'knowledge' | 'chat';
  location_read_only: boolean;
  location_adapter_kind: 'managed_posix' | 'mounted_posix' | 's3';
  owner_user_id: string | null;
  owner_login: string;
  virtual_path: string;
  sensitivity_level: FileSensitivityLevel | null;
  no_external_share: boolean | null;
  max_access_tier: FileAccessTier | null;
  root_project_id: string | null;
  root_project_status: string | null;
  root_dept_id: string | null;
  hidden_by_parent: boolean;
  current_version_id: string | null;
}

export interface BatchAclRow {
  node_id: string;
  principal_type: FileAclPrincipalType;
  principal_id: string;
  effect: 'allow' | 'deny';
  actions: FileAclAction[];
  inherit: boolean;
}

export interface BatchGrantRow {
  id: string;
  resource_id: string;
  version_id: string | null;
  subject_type: FileGrantSubjectType;
  subject_id: string;
  actions: FileAclAction[];
  access_tier: FileAccessTier;
  watermark: boolean;
  source_type: FileGrantSourceType;
  source_id: string;
  source_seq: number | null;
  project_id: string | null;
  granted_by_login: string;
}

interface BatchSpaceMembershipRow {
  location_id: string;
  user_id: string | null;
  lower_login: string | null;
  permission: LocationPermission;
}

interface BatchPrincipalMemberRow {
  user_id: string;
  principal_type: Exclude<FileGrantSubjectType, 'user'>;
  principal_id: string;
  visible_from_seq: string | number;
  visible_until_seq: string | number | null;
  active: boolean;
  metadata: { retainedWindows?: Array<{ fromSeq: number; untilSeq: number }> } | null;
}

export interface BatchLoadedAuthSnapshot {
  treeById: Map<string, BatchTreeNodeRow>;
  aclsByNode: Map<string, BatchAclRow[]>;
  grantsByNode: Map<string, BatchGrantRow[]>;
  clearanceByUserId: Map<string, FileSensitivityLevel>;
  enterpriseLoginByUserId: Map<string, string>;
  principalsByUserId: Map<string, ActivePrincipalMembership[]>;
  ledSubtreeByUser: Map<string, Set<string>>;
  resolveSpaceMembership(locationId: string, actor: FileActor): LocationPermission | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PERMISSION_RANK: Record<LocationPermission, number> = {
  none: 0,
  traverse: 0,
  read: 1,
  write: 2,
  admin: 3,
};

export async function loadBatchAuthSnapshot(
  db: FileQueries,
  uniqueNodeIds: readonly string[],
  allActors: readonly FileActor[]
): Promise<BatchLoadedAuthSnapshot | null> {
  const treeRes = await db.query<BatchTreeNodeRow>(
    `WITH RECURSIVE tree AS (
       SELECT n.id, n.parent_id, n.acl_inherit, n.kind, n.status, n.location_id,
              n.owner_user_id::text AS owner_user_id, n.owner_login, n.virtual_path,
              n.sensitivity_level, n.no_external_share, n.max_access_tier
       FROM fs_nodes n
       WHERE n.id = ANY($1::uuid[])
       UNION
       SELECT p.id, p.parent_id, p.acl_inherit, p.kind, p.status, p.location_id,
              p.owner_user_id::text AS owner_user_id, p.owner_login, p.virtual_path,
              p.sensitivity_level, p.no_external_share, p.max_access_tier
       FROM fs_nodes p
       INNER JOIN tree t ON p.id = t.parent_id
     )
     SELECT t.*,
            l.category AS location_category,
            l.read_only AS location_read_only,
            l.adapter_kind AS location_adapter_kind,
            ps.project_id AS root_project_id,
            ps.status AS root_project_status,
            fd.dept_id AS root_dept_id,
            CASE
              WHEN t.id = ANY($1::uuid[]) AND t.parent_id IS NOT NULL THEN fs_hidden_by_parent(t.parent_id)
              ELSE false
            END AS hidden_by_parent,
            CASE
              WHEN t.id = ANY($1::uuid[]) THEN (
                SELECT v.id FROM fs_file_versions v WHERE v.node_id = t.id ORDER BY v.version DESC LIMIT 1
              )
              ELSE NULL
            END AS current_version_id
     FROM tree t
     INNER JOIN fs_locations l ON l.id = t.location_id AND l.enabled = true
     LEFT JOIN fs_project_spaces ps ON ps.root_node_id = t.id
     LEFT JOIN fs_departments fd ON fd.root_node_id = t.id`,
    [uniqueNodeIds]
  );

  const treeById = new Map<string, BatchTreeNodeRow>();
  const locationIds = new Set<string>();
  for (const row of treeRes.rows) {
    treeById.set(row.id, row);
    locationIds.add(row.location_id);
  }
  if (treeById.size === 0) return null;

  const allTreeIds = [...treeById.keys()];
  const actorUserIds = [...new Set(allActors.map((a) => a.id).filter((id) => UUID_RE.test(id)))];
  const actorLowerLogins = [...new Set(allActors.map((a) => a.login.toLowerCase()))];

  const aclRes = await db.query<BatchAclRow>(
    `SELECT node_id::text AS node_id, principal_type, principal_id, effect, actions, inherit
     FROM fs_node_acls WHERE node_id = ANY($1::uuid[])`,
    [allTreeIds]
  );
  const aclsByNode = new Map<string, BatchAclRow[]>();
  for (const acl of aclRes.rows) {
    const bucket = aclsByNode.get(acl.node_id);
    if (bucket) bucket.push(acl);
    else aclsByNode.set(acl.node_id, [acl]);
  }

  const grantRes = await db.query<BatchGrantRow>(
    `SELECT id::text AS id, resource_id::text AS resource_id, version_id::text AS version_id,
            subject_type, subject_id, actions, access_tier, watermark,
            source_type, source_id, source_seq, project_id, granted_by_login
     FROM fs_grants
     WHERE resource_id = ANY($1::uuid[])
       AND revoked_at IS NULL
       AND (expires_at IS NULL OR expires_at > now())`,
    [uniqueNodeIds]
  );
  const grantsByNode = new Map<string, BatchGrantRow[]>();
  for (const grant of grantRes.rows) {
    const bucket = grantsByNode.get(grant.resource_id);
    if (bucket) bucket.push(grant);
    else grantsByNode.set(grant.resource_id, [grant]);
  }

  const spaceMemRes = await db.query<BatchSpaceMembershipRow>(
    `SELECT location_id, user_id::text AS user_id, lower(user_login) AS lower_login, permission
     FROM fs_space_memberships
     WHERE location_id = ANY($1::text[])
       AND active = true
       AND ((user_id IS NOT NULL AND user_id::text = ANY($2::text[]))
            OR (user_login IS NOT NULL AND lower(user_login) = ANY($3::text[])))`,
    [[...locationIds], actorUserIds, actorLowerLogins]
  );

  const clearanceByUserId = new Map<string, FileSensitivityLevel>();
  const enterpriseLoginByUserId = new Map<string, string>();
  const principalsByUserId = new Map<string, ActivePrincipalMembership[]>();
  let hasAnyDeptLead = false;

  if (actorUserIds.length > 0) {
    const clearanceRes = await db.query<{
      platform_user_id: string;
      clearance_level: FileSensitivityLevel | null;
      enterprise_login: string | null;
    }>(
      `SELECT platform_user_id, clearance_level, enterprise_login FROM fs_platform_users WHERE platform_user_id = ANY($1::text[])`,
      [actorUserIds]
    );
    for (const row of clearanceRes.rows) {
      if (row.clearance_level) clearanceByUserId.set(row.platform_user_id, row.clearance_level);
      if (row.enterprise_login?.trim()) {
        enterpriseLoginByUserId.set(row.platform_user_id, row.enterprise_login.trim());
      }
    }

    const pmRes = await db.query<BatchPrincipalMemberRow>(
      `SELECT user_id::text AS user_id, principal_type, principal_id,
              visible_from_seq, visible_until_seq, (valid_to IS NULL) AS active, metadata
       FROM fs_principal_members WHERE user_id = ANY($1::uuid[])`,
      [actorUserIds]
    );
    for (const row of pmRes.rows) {
      if (row.principal_type === 'dept_lead' && row.active) hasAnyDeptLead = true;
      const list = principalsByUserId.get(row.user_id) ?? [];
      list.push({
        principalType: row.principal_type,
        principalId: row.principal_id,
        visibleFromSeq: Number(row.visible_from_seq ?? 0) || 0,
        visibleUntilSeq: row.visible_until_seq != null ? Number(row.visible_until_seq) : null,
        active: Boolean(row.active),
        retainedWindows: Array.isArray(row.metadata?.retainedWindows)
          ? row.metadata!.retainedWindows
          : undefined,
      });
      principalsByUserId.set(row.user_id, list);
    }
  }

  const childDeptsByParent = new Map<string, string[]>();
  if (hasAnyDeptLead) {
    const deptRes = await db.query<{ dept_id: string; parent_id: string | null }>(
      `SELECT dept_id, parent_id FROM fs_departments`
    );
    for (const d of deptRes.rows) {
      if (!d.parent_id) continue;
      const children = childDeptsByParent.get(d.parent_id) ?? [];
      children.push(d.dept_id);
      childDeptsByParent.set(d.parent_id, children);
    }
  }

  const ledSubtreeByUser = new Map<string, Set<string>>();
  for (const actor of allActors) {
    const subtree = new Set<string>();
    if (hasAnyDeptLead) {
      const queue = (principalsByUserId.get(actor.id) ?? [])
        .filter((m) => m.principalType === 'dept_lead' && m.active !== false)
        .map((m) => m.principalId);
      for (const id of queue) subtree.add(id);
      while (queue.length > 0) {
        const curr = queue.pop()!;
        for (const child of childDeptsByParent.get(curr) ?? []) {
          if (!subtree.has(child)) {
            subtree.add(child);
            queue.push(child);
          }
        }
      }
    }
    ledSubtreeByUser.set(actor.id, subtree);
  }

  return {
    treeById,
    aclsByNode,
    grantsByNode,
    clearanceByUserId,
    enterpriseLoginByUserId,
    principalsByUserId,
    ledSubtreeByUser,
    resolveSpaceMembership(locationId, actor) {
      const lowerLogin = actor.login.toLowerCase();
      let best: LocationPermission | null = null;
      let bestByUserId = false;
      for (const row of spaceMemRes.rows) {
        if (row.location_id !== locationId) continue;
        const byUid = row.user_id !== null && row.user_id === actor.id;
        const byLogin = !row.user_id && row.lower_login === lowerLogin;
        if (!byUid && !byLogin) continue;
        if (
          best === null ||
          (byUid && !bestByUserId) ||
          (byUid === bestByUserId && PERMISSION_RANK[row.permission] > PERMISSION_RANK[best])
        ) {
          best = row.permission;
          bestByUserId = byUid;
        }
      }
      if (best) return best;
      for (const node of treeById.values()) {
        if (node.location_id !== locationId) continue;
        if (node.location_category === 'datahub') {
          const dhLevel = datahubMenuPermissionLevel(actor);
          if (dhLevel === 'none') return null;
          if (dhLevel === 'admin') return node.location_read_only ? 'read' : 'admin';
          const isDhRole = (principalsByUserId.get(actor.id) ?? []).some(
            (m) => m.principalType === 'org_role' && m.principalId === 'datahub_member' && m.active !== false
          );
          if (dhLevel === 'write' || (dhLevel === null && isDhRole)) {
            return node.location_read_only ? 'read' : 'write';
          }
          if (dhLevel === 'read' || (dhLevel === 'read_only_cap' && isDhRole)) return 'read';
        }
        break;
      }
      return null;
    },
  };
}
