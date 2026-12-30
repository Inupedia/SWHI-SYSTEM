import {
  hasPermission,
  type FileAccessDeniedBy,
  type FileAccessTier,
  type FileAclAction,
  type FileSensitivityLevel,
  type NodeAction,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import {
  ALL_FILE_ACL_ACTIONS,
  baselineActionsForPermission,
  computeEffectiveAclActions,
  MUTATING_ACL_ACTIONS,
  type AncestorAclNode,
  type LocationPermission,
  type NodeAclRule,
} from './acl-evaluator.js';
import { authorize, type MatchedGrantSummary } from './authorize.js';
import { ledDepartmentSubtreeCteSql } from './principals.js';
import { spaceHasSubtreeBrowseAclSql } from './subfolder-traversal.js';

export { ALL_FILE_ACL_ACTIONS, MUTATING_ACL_ACTIONS, type LocationPermission };

export type FileQueries = Pick<Pool, 'query'>;

export interface FileActor {
  id: string;
  login: string;
  displayName?: string;
  employeeNo?: string | null;
  clearanceLevel?: FileSensitivityLevel;
  roles?: string[];
  grantedPermissions?: readonly string[] | null;
}

export type DatahubMenuPermLevel = 'admin' | 'write' | 'read' | 'read_only_cap' | 'none' | null;

export function datahubMenuPermissionLevel(actor: FileActor): DatahubMenuPermLevel {
  if (!Array.isArray(actor.grantedPermissions)) return null;
  const perms = actor.grantedPermissions;
  if (hasPermission(perms, 'files:datahub:view')) {
    if (hasPermission(perms, 'files:datahub:manage')) return 'admin';
    if (hasPermission(perms, 'files:datahub:write')) return 'write';
    return 'read';
  }
  if (hasPermission(perms, 'files:read') && hasPermission(perms, 'files:write')) return null;
  if (hasPermission(perms, 'files:read')) return 'read_only_cap';
  return 'none';
}

export function isLocationPermittedForActor(category: string, actor: FileActor): boolean {
  if (actor.roles?.includes('platform_admin')) return true;
  if (!Array.isArray(actor.grantedPermissions)) return true;
  const perms = actor.grantedPermissions;
  if (
    hasPermission(perms, '*') ||
    hasPermission(perms, 'files:*') ||
    hasPermission(perms, 'files:read')
  ) {
    return true;
  }
  if (category === 'personal') {
    return hasPermission(perms, 'files:personal:view');
  }
  if (category === 'project') {
    return hasPermission(perms, 'files:project:view');
  }
  if (category === 'datahub') {
    return hasPermission(perms, 'files:datahub:view');
  }
  if (category === 'location') {
    return hasPermission(perms, 'files:nas:view');
  }
  if (category === 'knowledge') {
    return (
      hasPermission(perms, 'files:knowledge:view') ||
      hasPermission(perms, 'files:personal:view')
    );
  }
  return true;
}

export type RequiredNodeAccess = 'read' | 'ai_content_read' | 'write' | 'share' | FileAclAction;

export const ACL_ROLE_PRESETS: Record<
  'viewer' | 'reviewer' | 'editor' | 'submitter' | 'lead' | 'restricted',
  readonly FileAclAction[]
> = {
  viewer: ['browse', 'preview', 'download'],
  reviewer: ['browse', 'preview', 'download'],
  editor: ['browse', 'preview', 'download', 'upload', 'edit', 'delete', 'share'],
  submitter: ['browse', 'preview', 'download', 'upload', 'edit', 'share', 'submit'],
  lead: [...ALL_FILE_ACL_ACTIONS],
  restricted: [],
};

export function personalOwnerMatchSql(alias: string, userIdParam: string, loginParam: string): string {
  return `((${alias}.owner_user_id IS NOT NULL AND ${alias}.owner_user_id = ${userIdParam}::uuid) OR (${alias}.owner_user_id IS NULL AND ${alias}.owner_login = ${loginParam}))`;
}

export function membershipActorMatchSql(alias: string, userIdParam: string, loginParam: string): string {
  return `((${alias}.user_id IS NOT NULL AND ${alias}.user_id = ${userIdParam}::uuid) OR (${alias}.user_id IS NULL AND ${alias}.user_login = ${loginParam}))`;
}

export function favoriteActorMatchSql(alias: string, userIdParam: string, loginParam: string): string {
  return `((${alias}.user_id IS NOT NULL AND ${alias}.user_id = ${userIdParam}::uuid) OR (${alias}.user_id IS NULL AND ${alias}.user_login = ${loginParam}))`;
}

export function isSamePersonalOwner(
  a: { owner_user_id?: string | null; owner_login: string },
  b: { owner_user_id?: string | null; owner_login: string }
): boolean {
  if (a.owner_user_id != null && b.owner_user_id != null) {
    return a.owner_user_id === b.owner_user_id;
  }
  return a.owner_login === b.owner_login;
}

/**
 * Resolves space-level baseline permission, supporting:
 * - `personal` and `chat` (owner-writable for uploads; `chat` non-browsable enforced at browse/authorize)
 * - explicit `fs_space_memberships`
 * - ReBAC principal access (`dept` / `dept_lead` downward read on `department` spaces; `project_role` on `project` spaces)
 */
export async function resolveLocationPermission(
  db: FileQueries,
  actor: FileActor,
  locationId: string
) {
  const actorRoles = Array.isArray(actor.roles) ? actor.roles : [];
  const isPlatformAdmin = actorRoles.includes('platform_admin');
  const datahubMenuPerm = datahubMenuPermissionLevel(actor);
  const {
    rows: [row],
  } = await db.query<{
    id: string;
    name: string;
    category: string;
    read_only: boolean;
    adapter_kind: string;
    permission: LocationPermission;
  }>(
    `WITH RECURSIVE ${ledDepartmentSubtreeCteSql('led_depts', '$2')}
     SELECT l.id, l.name, l.category, l.read_only, l.adapter_kind,
            CASE
              WHEN l.category IN ('personal', 'chat') THEN 'write'
              WHEN $5::boolean THEN CASE WHEN l.read_only THEN 'read' ELSE 'admin' END
              WHEN l.read_only AND (
                m.permission IS NOT NULL
                OR l.category = 'knowledge'
              ) THEN 'read'
              WHEN m.permission IS NOT NULL THEN m.permission
              WHEN l.category = 'datahub' AND $6::text = 'admin'
                THEN CASE WHEN l.read_only THEN 'read' ELSE 'admin' END
              WHEN l.category = 'datahub' AND (
                $6::text = 'write'
                OR ($6::text IS NULL AND EXISTS (
                  SELECT 1 FROM fs_principal_members pm
                  WHERE pm.user_id = $2::uuid AND pm.principal_type = 'org_role' AND pm.principal_id = 'datahub_member' AND pm.valid_to IS NULL
                ))
              ) THEN CASE WHEN l.read_only THEN 'read' ELSE 'write' END
              WHEN l.category = 'datahub' AND (
                $6::text = 'read'
                OR ($6::text = 'read_only_cap' AND EXISTS (
                  SELECT 1 FROM fs_principal_members pm
                  WHERE pm.user_id = $2::uuid AND pm.principal_type = 'org_role' AND pm.principal_id = 'datahub_member' AND pm.valid_to IS NULL
                ))
              ) THEN 'read'
              WHEN l.category = 'department' AND EXISTS (
                SELECT 1 FROM fs_principal_members pm
                WHERE pm.user_id = $2::uuid AND pm.principal_type IN ('dept', 'dept_lead') AND pm.valid_to IS NULL
              ) THEN 'read'
              WHEN l.category = 'department' AND EXISTS (SELECT 1 FROM led_depts) THEN 'read'
              WHEN l.category = 'project' AND EXISTS (
                SELECT 1 FROM fs_principal_members pm
                WHERE pm.user_id = $2::uuid AND pm.principal_type = 'project_role' AND pm.valid_to IS NULL
              ) THEN 'read'
              WHEN l.category = 'knowledge' THEN 'read'
              WHEN l.category <> 'chat' AND ${spaceHasSubtreeBrowseAclSql({
                locationAlias: 'l',
                userIdParam: '$2',
                loginParam: '$3',
                rolesParam: '$4',
              })} THEN 'traverse'
              ELSE 'none'
            END AS permission
     FROM fs_locations l
     LEFT JOIN LATERAL (
       SELECT m.permission
       FROM fs_space_memberships m
       WHERE m.location_id = l.id
         AND m.active
         AND ${membershipActorMatchSql('m', '$2', '$3')}
       ORDER BY (m.user_id IS NOT NULL) DESC,
                CASE m.permission WHEN 'admin' THEN 3 WHEN 'write' THEN 2 ELSE 1 END DESC
       LIMIT 1
     ) m ON true
     WHERE l.id = $1 AND l.enabled`,
    [locationId, actor.id, actor.login, actorRoles, isPlatformAdmin, datahubMenuPerm]
  );
  if (!row) return { location: null, permission: 'none' as const };

  const permittedByMenu = isLocationPermittedForActor(row.category, actor);
  return {
    location: {
      id: row.id,
      name: row.name,
      category: row.category,
      readOnly: row.read_only,
      adapterKind: row.adapter_kind,
    },
    permission: permittedByMenu ? row.permission : ('none' as const),
  };
}

export interface ScopedFileNode {
  id: string;
  location_id: string;
  parent_id: string | null;
  kind: 'file' | 'folder';
  name: string;
  virtual_path: string;
  storage_key: string | null;
  external_fingerprint: string | null;
  external_identity: string | null;
  mime_type: string;
  extension: string;
  size_bytes: string | number;
  sha256: string | null;
  etag: string | null;
  version: number;
  current_version_id?: string | null;
  owner_login: string;
  owner_user_id?: string | null;
  status: 'active' | 'trashed' | 'missing' | 'detached';
  created_at: Date;
  updated_at: Date;
  purge_started_at: Date | null;
  location_category: string;
  location_read_only: boolean;
  location_adapter_kind: string;
  hidden_by_parent: boolean;
  acl_inherit?: boolean;
  sensitivity_level?: FileSensitivityLevel;
  no_external_share?: boolean;
  max_access_tier?: FileAccessTier;
  membership?: LocationPermission | null;
  is_datahub_member?: boolean;
  directly_shared?: boolean;
  matched_grants?: MatchedGrantSummary[] | null;
  acl_chain?: AncestorAclNode[] | null;
  acl_rules?: NodeAclRule[] | null;
  dept_lead_subtree_read?: boolean;
}

export interface NodeAuthority {
  location_adapter_kind: string;
  location_category: string;
  location_read_only: boolean;
  owner_login: string;
  owner_user_id?: string | null;
  membership: LocationPermission | null;
  is_datahub_member?: boolean;
  directly_shared?: boolean;
  matched_grants?: MatchedGrantSummary[] | null;
  acl_chain?: AncestorAclNode[] | null;
  acl_rules?: NodeAclRule[] | null;
  sensitivity_level?: FileSensitivityLevel;
  no_external_share?: boolean;
  max_access_tier?: FileAccessTier;
}

export function ownsPersonalNode(
  node: Pick<NodeAuthority, 'location_category' | 'owner_login' | 'owner_user_id'>,
  actor: FileActor
): boolean {
  if (node.location_category !== 'personal') return false;
  if (node.owner_user_id != null) {
    return node.owner_user_id === actor.id;
  }
  return node.owner_login === actor.login;
}

export function ownsPersonalOrChatNode(
  node: Pick<NodeAuthority, 'location_category' | 'owner_login' | 'owner_user_id'>,
  actor: FileActor
): boolean {
  if (node.location_category !== 'personal' && node.location_category !== 'chat') return false;
  if (node.owner_user_id != null) {
    return node.owner_user_id === actor.id;
  }
  return node.owner_login === actor.login;
}

export function resolveEffectiveNodeMembership(
  node: Pick<NodeAuthority, 'location_category' | 'location_read_only' | 'membership' | 'is_datahub_member'>,
  actor: FileActor
): LocationPermission | null {
  const ownerScoped = node.location_category === 'personal' || node.location_category === 'chat';
  if (ownerScoped || !isLocationPermittedForActor(node.location_category, actor)) return null;
  if (actor.roles?.includes('platform_admin')) return node.location_read_only ? 'read' : 'admin';
  if (node.membership) return node.membership;
  if (node.location_category === 'datahub') {
    const dh = datahubMenuPermissionLevel(actor);
    if (dh === 'admin') return node.location_read_only ? 'read' : 'admin';
    if (dh === 'write' || (dh === null && node.is_datahub_member)) {
      return node.location_read_only ? 'read' : 'write';
    }
    if (dh === 'read' || (dh === 'read_only_cap' && node.is_datahub_member)) return 'read';
  }
  return null;
}

export function resolveEffectiveActions(
  node: NodeAuthority & { status?: string },
  actor: FileActor,
  options?: { containerOnly?: boolean }
): Set<FileAclAction> {
  const isDetached = node.status === 'detached';
  const canUseContainer = !isDetached && isLocationPermittedForActor(node.location_category, actor);
  const owns = canUseContainer && ownsPersonalOrChatNode(node, actor);
  const membership = isDetached ? null : resolveEffectiveNodeMembership(node, actor);
  const baseline = canUseContainer ? baselineActionsForPermission(membership, owns) : [];

  const ancestors = !canUseContainer || !Array.isArray(node.acl_chain) ? [] : node.acl_chain;
  const rules = isDetached || !Array.isArray(node.acl_rules) ? [] : node.acl_rules;
  const actions = computeEffectiveAclActions({
    spaceBaseline: baseline,
    ancestors,
    rules,
    isPersonalOwner: owns,
    isSpaceAdmin: !isDetached && membership === 'admin',
    locationReadOnly: Boolean(node.location_read_only),
    directlyShared: !options?.containerOnly && !isDetached && Boolean(node.directly_shared),
  });

  if (!options?.containerOnly && Array.isArray(node.matched_grants)) {
    for (const g of node.matched_grants) {
      for (const act of g.actions) actions.add(act);
    }
  }
  if (isDetached) {
    actions.delete('browse');
    for (const mut of MUTATING_ACL_ACTIONS) actions.delete(mut);
  }
  if (node.location_category === 'chat') {
    actions.delete('browse');
  }
  const isManager = owns || membership === 'admin' || actions.has('manage');
  if (
    !isManager &&
    (node.max_access_tier === 'preview_only' || node.max_access_tier === 'preview_only_timed')
  ) {
    actions.delete('download');
    actions.delete('share');
  }
  return actions;
}

export function nodeActions(
  node: NodeAuthority & { status: string; kind: string; purge_started_at?: Date | null },
  actor: FileActor,
  precomputedActions?: ReadonlySet<FileAclAction>
): NodeAction[] {
  const effective = precomputedActions ?? resolveEffectiveActions(node, actor);
  const canEdit = effective.has('edit');
  const canDelete = effective.has('delete');
  const canUpload = effective.has('upload');
  const canManage = effective.has('manage');
  const mutable = (canEdit || canDelete) && !node.location_read_only;

  if (node.status === 'trashed') {
    if (!mutable) return [];
    return node.purge_started_at ? ['purge'] : ['restore', 'purge'];
  }
  if (node.status === 'detached') {
    const detachedActions: NodeAction[] = [];
    if (effective.has('preview') || effective.has('download')) detachedActions.push('open');
    if (node.kind === 'file') {
      if (effective.has('preview')) detachedActions.push('preview');
      if (effective.has('download')) {
        detachedActions.push('download');
        if (node.location_adapter_kind === 'managed_posix') detachedActions.push('copy');
      }
    }
    return detachedActions;
  }
  if (node.status === 'missing') return canDelete && !node.location_read_only ? ['trash'] : [];

  const actions: NodeAction[] = [];
  if (effective.has('browse') || effective.has('preview') || effective.has('download')) {
    actions.push('open', 'favorite');
  }
  // Preview-only recipients (no 'download') MUST NOT get 'copy', preventing zero-copy exfiltration to personal space!
  if (
    node.location_adapter_kind === 'managed_posix' &&
    (node.kind === 'folder' ? effective.has('browse') && effective.has('download') : effective.has('download'))
  ) {
    actions.push('copy');
  }
  if (node.kind === 'file') {
    if (effective.has('preview')) actions.push('preview');
    if (effective.has('download')) actions.push('download');
    if (!node.location_read_only && effective.has('share')) actions.push('share');
    if (!node.location_read_only && node.location_adapter_kind === 'managed_posix') {
      if (effective.has('submit')) actions.push('submit');
      if (effective.has('archive')) actions.push('archive');
      if (canEdit) actions.push('checkout');
    }
  }
  if (!node.location_read_only) {
    if (canEdit) actions.push('rename', 'move', 'tag');
    if (canDelete) actions.push('trash');
    if (node.kind === 'file' && node.location_adapter_kind === 'managed_posix' && (canEdit || canUpload)) {
      actions.push('version');
    }
    if (node.location_adapter_kind === 'managed_posix' && canManage) {
      actions.push('relocate');
    }
    if (node.kind === 'folder' && (canUpload || canEdit)) {
      actions.push('createChild');
    }
    if (canManage) {
      actions.push('manageAcl');
    }
  }
  return actions;
}

export function satisfiesRequiredAccess(
  required: RequiredNodeAccess,
  node: Pick<ScopedFileNode, 'kind' | 'status'>,
  effective: ReadonlySet<FileAclAction>
): boolean {
  if (required === 'read') return effective.has('browse') || effective.has('preview') || effective.has('download');
  if (required === 'ai_content_read') return effective.has('preview') || effective.has('download');
  if (required === 'write') return effective.has('edit') || effective.has('upload') || effective.has('delete');
  if (required === 'share') return node.kind === 'file' && node.status === 'active' && effective.has('share');
  return effective.has(required);
}

export async function checkNodeAccess(
  db: FileQueries,
  actor: FileActor,
  nodeId: string,
  required: RequiredNodeAccess,
  opts: { allowTrash?: boolean; allowHiddenByParent?: boolean; allowPinnedMetadataOnLatest?: boolean } = {}
): Promise<{
  allowed: boolean;
  reason?: 'NOT_FOUND' | 'FORBIDDEN' | 'READ_ONLY_MOUNT';
  node?: ScopedFileNode;
  effectiveActions?: Set<FileAclAction>;
  effectiveTier?: FileAccessTier;
  watermark?: boolean;
  watermarkText?: string | null;
  deniedBy?: FileAccessDeniedBy | null;
}> {
  const decision = await authorize(db, actor, required, { resourceId: nodeId }, opts);
  if (decision.allowed && decision.node) {
    return {
      allowed: true,
      node: decision.node,
      effectiveActions: decision.effectiveActions,
      effectiveTier: decision.effectiveTier,
      watermark: decision.watermark,
      watermarkText: decision.watermarkText,
    };
  }
  const mappedReason =
    decision.reason === 'READ_ONLY_MOUNT'
      ? 'READ_ONLY_MOUNT'
      : decision.reason === 'FORBIDDEN'
        ? 'FORBIDDEN'
        : 'NOT_FOUND';
  return {
    allowed: false,
    reason: mappedReason,
    ...(mappedReason === 'FORBIDDEN' ? { effectiveActions: decision.effectiveActions } : {}),
    ...(decision.deniedBy ? { deniedBy: decision.deniedBy } : {}),
  };
}
