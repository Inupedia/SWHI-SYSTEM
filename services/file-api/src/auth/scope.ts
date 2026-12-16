import type { NodeAction } from '@swhi/system-contracts';
import type { Pool } from 'pg';

export type FileQueries = Pick<Pool, 'query'>;

export interface FileActor {
  id: string;
  login: string;
}

export type LocationPermission = 'none' | 'read' | 'write' | 'admin';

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
  const { rows: [row] } = await db.query<{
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
  membership?: LocationPermission | null;
  directly_shared?: boolean;
}

export interface NodeAuthority {
  location_adapter_kind: string;
  location_category: string;
  location_read_only: boolean;
  owner_login: string;
  owner_user_id?: string | null;
  membership: LocationPermission | null;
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

function authority(node: NodeAuthority, actor: FileActor) {
  const personal = node.location_category === 'personal';
  const ownsPersonal = ownsPersonalNode(node, actor);
  const membership = personal ? null : node.membership;
  const canWrite = ownsPersonal || membership === 'write' || membership === 'admin';
  return { canWrite, membership, ownsPersonal };
}

export function nodeActions(
  node: NodeAuthority & { status: string; kind: string; purge_started_at?: Date | null },
  actor: FileActor
): NodeAction[] {
  const { canWrite, membership, ownsPersonal } = authority(node, actor);
  const mutable = canWrite && !node.location_read_only;
  if (node.status === 'trashed') {
    if (!mutable) return [];
    return node.purge_started_at ? ['purge'] : ['restore', 'purge'];
  }
  if (node.status === 'missing') return mutable ? ['trash'] : [];

  const actions: NodeAction[] = ['open', 'favorite'];
  if (node.location_adapter_kind === 'managed_posix') actions.push('copy');
  if (node.kind === 'file') {
    actions.push('preview', 'download');
    if (!node.location_read_only && (ownsPersonal || membership === 'admin')) actions.push('share');
  }
  if (mutable) {
    actions.push('rename', 'move', 'trash', 'tag');
    if (node.kind === 'file' && node.location_adapter_kind === 'managed_posix') actions.push('version');
    if (node.location_adapter_kind === 'managed_posix' && (ownsPersonal || membership === 'admin')) actions.push('relocate');
    if (node.kind === 'folder') actions.push('createChild');
  }
  return actions;
}

export async function checkNodeAccess(
  db: FileQueries,
  actor: FileActor,
  nodeId: string,
  required: 'read' | 'write' | 'share',
  { allowTrash = false }: { allowTrash?: boolean } = {}
): Promise<{
  allowed: boolean;
  reason?: 'NOT_FOUND' | 'FORBIDDEN' | 'READ_ONLY_MOUNT';
  node?: ScopedFileNode;
}> {
  const { rows: [node] } = await db.query<ScopedFileNode & {
    membership: LocationPermission | null;
    directly_shared: boolean;
  }>(
    `SELECT n.*, l.category AS location_category, l.read_only AS location_read_only,
            l.adapter_kind AS location_adapter_kind, m.permission AS membership,
            CASE WHEN n.parent_id IS NULL THEN false ELSE fs_hidden_by_parent(n.parent_id) END AS hidden_by_parent,
            EXISTS (SELECT 1 FROM fs_readable_shares s WHERE s.node_id = n.id AND s.recipient_user_id = $2::uuid)
              AS directly_shared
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
    [nodeId, actor.id, actor.login]
  );
  if (!node || node.hidden_by_parent || (!allowTrash && node.status === 'trashed')) {
    return { allowed: false, reason: 'NOT_FOUND' };
  }
  if (required !== 'read' && node.location_read_only) {
    return { allowed: false, reason: 'READ_ONLY_MOUNT' };
  }

  const { canWrite, membership, ownsPersonal } = authority(node, actor);
  const allowed = required === 'share'
    ? node.kind === 'file' && node.status === 'active' && (ownsPersonal || membership === 'admin')
    : required === 'write' ? canWrite : canWrite || membership === 'read' || node.directly_shared;
  return allowed ? { allowed, node } : { allowed, reason: 'FORBIDDEN' };
}
