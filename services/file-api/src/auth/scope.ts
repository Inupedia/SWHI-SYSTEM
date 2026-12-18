import type { FileAclAction, NodeAction } from '@swhi/system-contracts';
import type { Pool } from 'pg';

export type FileQueries = Pick<Pool, 'query'>;

export interface FileActor {
  id: string;
  login: string;
  roles?: string[];
}

export type LocationPermission = 'none' | 'read' | 'write' | 'admin';

export type RequiredNodeAccess = 'read' | 'write' | 'share' | FileAclAction;

export const ALL_FILE_ACL_ACTIONS: readonly FileAclAction[] = [
  'browse',
  'preview',
  'download',
  'upload',
  'edit',
  'delete',
  'share',
  'submit',
  'archive',
  'manage',
] as const;

const MUTATING_ACL_ACTIONS: ReadonlySet<FileAclAction> = new Set([
  'upload',
  'edit',
  'delete',
  'share',
  'submit',
  'archive',
  'manage',
]);

const READ_ACTIONS: readonly FileAclAction[] = ['browse', 'preview', 'download'];

export const ACL_ROLE_PRESETS: Record<
  'viewer' | 'reviewer' | 'editor' | 'submitter' | 'lead' | 'restricted',
  readonly FileAclAction[]
> = {
  viewer: ['browse', 'preview', 'download'],
  reviewer: ['browse', 'preview', 'download'],
  editor: ['browse', 'preview', 'download', 'upload', 'edit', 'delete'],
  submitter: ['browse', 'preview', 'download', 'upload', 'edit', 'submit'],
  lead: [...ALL_FILE_ACL_ACTIONS],
  restricted: [],
};

export interface AncestorAclNode {
  id: string;
  depth: number;
  aclInherit: boolean;
}

export interface NodeAclRule {
  nodeId: string;
  principalType: 'user' | 'role';
  principalId: string;
  effect: 'allow' | 'deny';
  actions: FileAclAction[];
  inherit: boolean;
}

export function baselineActionsForPermission(
  permission: LocationPermission | null | undefined,
  ownsPersonal: boolean
): FileAclAction[] {
  if (ownsPersonal || permission === 'admin') {
    return [...ALL_FILE_ACL_ACTIONS];
  }
  if (permission === 'write') {
    return ['browse', 'preview', 'download', 'upload', 'edit', 'delete', 'submit'];
  }
  if (permission === 'read') {
    return ['browse', 'preview', 'download'];
  }
  return [];
}

/**
 * Pure deterministic directory ACL evaluator with inheritance, break-inheritance boundaries,
 * descendant overrides, and fail-closed `deny > allow` precedence at every depth.
 */
export function computeEffectiveAclActions(params: {
  spaceBaseline: readonly FileAclAction[];
  ancestors: readonly AncestorAclNode[];
  rules: readonly NodeAclRule[];
  isPersonalOwner: boolean;
  isSpaceAdmin: boolean;
  locationReadOnly: boolean;
  directlyShared: boolean;
}): Set<FileAclAction> {
  const allowed = new Set<FileAclAction>(params.spaceBaseline);

  // Order from highest ancestor (largest depth) down to target node (depth 0)
  const ordered = [...params.ancestors].sort((a, b) => b.depth - a.depth);
  const rulesByNode = new Map<string, NodeAclRule[]>();
  for (const rule of params.rules) {
    const bucket = rulesByNode.get(rule.nodeId);
    if (bucket) bucket.push(rule);
    else rulesByNode.set(rule.nodeId, [rule]);
  }

  const deniedDirectlyOnTarget = new Set<FileAclAction>();

  for (const ancestor of ordered) {
    if (!ancestor.aclInherit && !params.isPersonalOwner && !params.isSpaceAdmin) {
      allowed.clear();
    }
    const nodeRules = (rulesByNode.get(ancestor.id) ?? []).filter(
      (rule) => ancestor.depth === 0 || rule.inherit
    );
    // Apply allow first, then deny (deny always takes precedence at the same level)
    for (const rule of nodeRules) {
      if (rule.effect !== 'allow') continue;
      for (const action of rule.actions) allowed.add(action);
    }
    for (const rule of nodeRules) {
      if (rule.effect !== 'deny') continue;
      for (const action of rule.actions) {
        allowed.delete(action);
        if (ancestor.depth === 0) deniedDirectlyOnTarget.add(action);
      }
    }
  }

  // Personal owners and space admins retain 'manage' so folders can never be permanently orphaned
  if (params.isPersonalOwner || params.isSpaceAdmin) {
    allowed.add('manage');
  }

  // Direct read-share grants read capabilities unless explicitly denied directly on the node
  if (params.directlyShared) {
    for (const action of READ_ACTIONS) {
      if (!deniedDirectlyOnTarget.has(action)) {
        allowed.add(action);
      }
    }
  }

  // Read-only mounts/spaces strictly strip all mutating capabilities
  if (params.locationReadOnly) {
    for (const action of MUTATING_ACL_ACTIONS) {
      allowed.delete(action);
    }
  }

  return allowed;
}

/**
 * SQL predicate matching a personal-space node owner by immutable UUID first,
 * falling back to legacy login only when `owner_user_id IS NULL`.
 */
export function personalOwnerMatchSql(alias: string, userIdParam: string, loginParam: string): string {
  return `((${alias}.owner_user_id IS NOT NULL AND ${alias}.owner_user_id = ${userIdParam}::uuid) OR (${alias}.owner_user_id IS NULL AND ${alias}.owner_login = ${loginParam}))`;
}

/**
 * SQL predicate matching an active space membership row by immutable UUID first,
 * falling back to legacy login only when `user_id IS NULL`.
 */
export function membershipActorMatchSql(alias: string, userIdParam: string, loginParam: string): string {
  return `((${alias}.user_id IS NOT NULL AND ${alias}.user_id = ${userIdParam}::uuid) OR (${alias}.user_id IS NULL AND ${alias}.user_login = ${loginParam}))`;
}

/**
 * SQL predicate matching a favorite row by immutable UUID first,
 * falling back to legacy login only when `user_id IS NULL`.
 */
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

export async function resolveLocationPermission(
  db: FileQueries,
  actor: FileActor,
  locationId: string
) {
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
    `SELECT l.id, l.name, l.category, l.read_only, l.adapter_kind,
            CASE WHEN l.category = 'personal' THEN 'write'
                 WHEN l.read_only AND m.permission IS NOT NULL THEN 'read'
                 ELSE COALESCE(m.permission, 'none') END AS permission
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
    [locationId, actor.id, actor.login]
  );
  if (!row) return { location: null, permission: 'none' as const };

  return {
    location: {
      id: row.id,
      name: row.name,
      category: row.category,
      readOnly: row.read_only,
      adapterKind: row.adapter_kind,
    },
    permission: row.permission,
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
  owner_login: string;
  owner_user_id?: string | null;
  status: 'active' | 'trashed' | 'missing';
  created_at: Date;
  updated_at: Date;
  purge_started_at: Date | null;
  location_category: string;
  location_read_only: boolean;
  location_adapter_kind: string;
  hidden_by_parent: boolean;
  acl_inherit?: boolean;
  membership?: LocationPermission | null;
  directly_shared?: boolean;
  acl_chain?: AncestorAclNode[] | null;
  acl_rules?: NodeAclRule[] | null;
}

export interface NodeAuthority {
  location_adapter_kind: string;
  location_category: string;
  location_read_only: boolean;
  owner_login: string;
  owner_user_id?: string | null;
  membership: LocationPermission | null;
  directly_shared?: boolean;
  acl_chain?: AncestorAclNode[] | null;
  acl_rules?: NodeAclRule[] | null;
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

export function resolveEffectiveActions(
  node: NodeAuthority,
  actor: FileActor
): Set<FileAclAction> {
  const personal = node.location_category === 'personal';
  const ownsPersonal = ownsPersonalNode(node, actor);
  const membership = personal ? null : node.membership;
  const baseline = baselineActionsForPermission(membership, ownsPersonal);

  const ancestors = Array.isArray(node.acl_chain) ? node.acl_chain : [];
  const rules = Array.isArray(node.acl_rules) ? node.acl_rules : [];

  return computeEffectiveAclActions({
    spaceBaseline: baseline,
    ancestors,
    rules,
    isPersonalOwner: ownsPersonal,
    isSpaceAdmin: membership === 'admin',
    locationReadOnly: Boolean(node.location_read_only),
    directlyShared: Boolean(node.directly_shared),
  });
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
  if (node.status === 'missing') return canDelete && !node.location_read_only ? ['trash'] : [];

  const actions: NodeAction[] = [];
  if (effective.has('browse') || effective.has('preview') || effective.has('download')) {
    actions.push('open', 'favorite');
  }
  if (node.location_adapter_kind === 'managed_posix' && (effective.has('browse') || effective.has('download'))) {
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
  if (required === 'read') {
    return effective.has('browse') || effective.has('preview') || effective.has('download');
  }
  if (required === 'write') {
    return effective.has('edit') || effective.has('upload') || effective.has('delete');
  }
  if (required === 'share') {
    return node.kind === 'file' && node.status === 'active' && effective.has('share');
  }
  return effective.has(required);
}

export async function checkNodeAccess(
  db: FileQueries,
  actor: FileActor,
  nodeId: string,
  required: RequiredNodeAccess,
  {
    allowTrash = false,
    allowHiddenByParent = false,
  }: { allowTrash?: boolean; allowHiddenByParent?: boolean } = {}
): Promise<{
  allowed: boolean;
  reason?: 'NOT_FOUND' | 'FORBIDDEN' | 'READ_ONLY_MOUNT';
  node?: ScopedFileNode;
  effectiveActions?: Set<FileAclAction>;
}> {
  const actorRoles = Array.isArray(actor.roles) ? actor.roles : [];
  const {
    rows: [node],
  } = await db.query<
    ScopedFileNode & {
      membership: LocationPermission | null;
      directly_shared: boolean;
    }
  >(
    `WITH RECURSIVE anc AS (
       SELECT id, parent_id, acl_inherit, 0 AS depth
       FROM fs_nodes
       WHERE id = $1
       UNION ALL
       SELECT p.id, p.parent_id, p.acl_inherit, anc.depth + 1
       FROM fs_nodes p
       JOIN anc ON p.id = anc.parent_id
     )
     SELECT n.*, l.category AS location_category, l.read_only AS location_read_only,
            l.adapter_kind AS location_adapter_kind, m.permission AS membership,
            CASE WHEN n.parent_id IS NULL THEN false ELSE fs_hidden_by_parent(n.parent_id) END AS hidden_by_parent,
            EXISTS (SELECT 1 FROM fs_readable_shares s WHERE s.node_id = n.id AND s.recipient_user_id = $2::uuid)
              AS directly_shared,
            COALESCE(
              (SELECT jsonb_agg(jsonb_build_object('id', anc.id, 'depth', anc.depth, 'aclInherit', anc.acl_inherit) ORDER BY anc.depth DESC)
               FROM anc),
              '[]'::jsonb
            ) AS acl_chain,
            COALESCE(
              (SELECT jsonb_agg(jsonb_build_object(
                 'nodeId', a.node_id,
                 'principalType', a.principal_type,
                 'principalId', a.principal_id,
                 'effect', a.effect,
                 'actions', a.actions,
                 'inherit', a.inherit
               ))
               FROM fs_node_acls a
               JOIN anc ON anc.id = a.node_id
               WHERE (a.principal_type = 'user' AND (a.principal_id = $2::text OR a.principal_id = $3))
                  OR (a.principal_type = 'role' AND a.principal_id = ANY($4::text[]))),
              '[]'::jsonb
            ) AS acl_rules
     FROM fs_nodes n
     JOIN fs_locations l ON l.id = n.location_id AND l.enabled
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
     WHERE n.id = $1`,
    [nodeId, actor.id, actor.login, actorRoles]
  );

  if (
    !node ||
    (!allowHiddenByParent && node.hidden_by_parent) ||
    (!allowTrash && node.status === 'trashed')
  ) {
    return { allowed: false, reason: 'NOT_FOUND' };
  }

  const isMutatingRequirement =
    required === 'write' ||
    required === 'share' ||
    MUTATING_ACL_ACTIONS.has(required as FileAclAction);
  if (isMutatingRequirement && node.location_read_only) {
    return { allowed: false, reason: 'READ_ONLY_MOUNT' };
  }

  const effectiveActions = resolveEffectiveActions(node, actor);
  const allowed = satisfiesRequiredAccess(required, node, effectiveActions);
  return allowed
    ? { allowed, node, effectiveActions }
    : { allowed, reason: 'FORBIDDEN', effectiveActions };
}
