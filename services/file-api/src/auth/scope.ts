import type { Pool } from 'pg';

export type FileQueries = Pick<Pool, 'query'>;

interface FileActor {
  id: string;
  login: string;
}

export type LocationPermission = 'none' | 'read' | 'write' | 'admin';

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
     LEFT JOIN fs_space_memberships m ON m.location_id = l.id AND m.user_login = $2 AND m.active
     WHERE l.id = $1 AND l.enabled`,
    [locationId, actor.login]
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

interface ScopedFileNode {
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
  etag: string | null;
  owner_login: string;
  status: 'active' | 'trashed' | 'missing';
  purge_started_at: Date | null;
  location_category: string;
  location_read_only: boolean;
  location_adapter_kind: string;
  hidden_by_parent: boolean;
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
            EXISTS (SELECT 1 FROM fs_readable_shares s WHERE s.node_id = n.id AND s.recipient_user_id = $3)
              AS directly_shared
     FROM fs_nodes n
     JOIN fs_locations l ON l.id = n.location_id AND l.enabled
     LEFT JOIN fs_space_memberships m ON m.location_id = l.id AND m.user_login = $2 AND m.active
     WHERE n.id = $1`,
    [nodeId, actor.login, actor.id]
  );
  if (!node || node.hidden_by_parent || (!allowTrash && node.status === 'trashed')) {
    return { allowed: false, reason: 'NOT_FOUND' };
  }
  if (required !== 'read' && node.location_read_only) {
    return { allowed: false, reason: 'READ_ONLY_MOUNT' };
  }

  const ownsPersonal = node.location_category === 'personal' && node.owner_login === actor.login;
  const membership = node.location_category === 'personal' ? null : node.membership;
  const canManage = ownsPersonal || membership === 'write' || membership === 'admin';
  const allowed = required === 'share'
    ? node.kind === 'file' && node.status === 'active' && (ownsPersonal || membership === 'admin')
    : required === 'write' ? canManage : canManage || membership === 'read' || node.directly_shared;
  return allowed ? { allowed, node } : { allowed, reason: 'FORBIDDEN' };
}
