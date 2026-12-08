import type { Pool } from 'pg';

export interface FileActor {
  login: string;
  roles: readonly string[];
}

export type LocationPermission = 'none' | 'read' | 'write' | 'admin';

const PRIVILEGED_ROLES = new Set(['platform_admin', 'admin', 'files_admin']);

export function isPrivilegedFileRole(roles: readonly string[]): boolean {
  return roles.some((role) => PRIVILEGED_ROLES.has(role));
}

export async function resolveLocationPermission(
  pool: Pool,
  actor: FileActor,
  locationId: string
): Promise<{
  location: {
    id: string;
    name: string;
    category: string;
    mode: string;
    readOnly: boolean;
    adapterKind: string;
  } | null;
  permission: LocationPermission;
}> {
  const locRes = await pool.query<{
    id: string;
    name: string;
    category: string;
    mode: string;
    read_only: boolean;
    adapter_kind: string;
  }>(
    `SELECT id, name, category, mode, read_only, adapter_kind
     FROM fs_locations
     WHERE id = $1 AND enabled = true`,
    [locationId]
  );
  const loc = locRes.rows[0];
  if (!loc) {
    return { location: null, permission: 'none' };
  }

  const location = {
    id: loc.id,
    name: loc.name,
    category: loc.category,
    mode: loc.mode,
    readOnly: loc.read_only,
    adapterKind: loc.adapter_kind,
  };

  // Personal space is always writable by every authenticated user — scoped strictly to their own owner_login!
  if (loc.category === 'personal') {
    return { location, permission: 'write' };
  }

  // Privileged admins get admin on managed spaces and read on external_ro mounts
  if (isPrivilegedFileRole(actor.roles)) {
    return { location, permission: loc.read_only ? 'read' : 'admin' };
  }

  const memRes = await pool.query<{ permission: 'read' | 'write' | 'admin' }>(
    `SELECT permission FROM fs_space_memberships
     WHERE location_id = $1 AND user_login = $2 AND active = true`,
    [locationId, actor.login]
  );
  const perm = memRes.rows[0]?.permission ?? 'none';
  if (loc.read_only && perm !== 'none') {
    return { location, permission: 'read' };
  }
  return { location, permission: perm };
}

/**
 * Checks whether `actor` can read or mutate a specific node (respecting personal-space ownership,
 * space membership, read-only mounts, and explicit shares in `fs_shares`).
 */
export async function checkNodeAccess(
  pool: Pool,
  actor: FileActor,
  nodeId: string,
  required: 'read' | 'write'
): Promise<{
  allowed: boolean;
  reason?: 'NOT_FOUND' | 'FORBIDDEN' | 'READ_ONLY_MOUNT';
  node?: {
    id: string;
    location_id: string;
    parent_id: string | null;
    kind: 'file' | 'folder';
    name: string;
    virtual_path: string;
    storage_key: string | null;
    mime_type: string;
    extension: string;
    size_bytes: string;
    sha256: string | null;
    etag: string | null;
    version: number;
    owner_login: string;
    status: 'active' | 'trashed' | 'missing';
    location_category: string;
    location_read_only: boolean;
    location_adapter_kind: string;
  };
}> {
  const res = await pool.query<{
    id: string;
    location_id: string;
    parent_id: string | null;
    kind: 'file' | 'folder';
    name: string;
    virtual_path: string;
    storage_key: string | null;
    mime_type: string;
    extension: string;
    size_bytes: string;
    sha256: string | null;
    etag: string | null;
    version: number;
    owner_login: string;
    status: 'active' | 'trashed' | 'missing';
    location_category: string;
    location_read_only: boolean;
    location_adapter_kind: string;
  }>(
    `SELECT n.id, n.location_id, n.parent_id, n.kind, n.name, n.virtual_path, n.storage_key,
            n.mime_type, n.extension, n.size_bytes, n.sha256, n.etag, n.version,
            n.owner_login, n.status,
            l.category AS location_category, l.read_only AS location_read_only, l.adapter_kind AS location_adapter_kind
     FROM fs_nodes n
     JOIN fs_locations l ON l.id = n.location_id AND l.enabled = true
     WHERE n.id = $1`,
    [nodeId]
  );
  const node = res.rows[0];
  if (!node) {
    return { allowed: false, reason: 'NOT_FOUND' };
  }

  if (required === 'write' && node.location_read_only) {
    return { allowed: false, reason: 'READ_ONLY_MOUNT', node };
  }

  // Personal space is STRICTLY scoped to owner_login (even admins do not read another user's private files unless shared!)
  if (node.location_category === 'personal') {
    if (node.owner_login === actor.login) {
      return { allowed: true, node };
    }
    const shareRes = await pool.query<{ permission: 'read' | 'write' }>(
      `SELECT permission FROM fs_shares WHERE node_id = $1 AND shared_with_login = $2`,
      [node.id, actor.login]
    );
    const share = shareRes.rows[0];
    if (share && (required === 'read' || share.permission === 'write')) {
      return { allowed: true, node };
    }
    return { allowed: false, reason: 'FORBIDDEN', node };
  }

  const { permission } = await resolveLocationPermission(pool, actor, node.location_id);
  if (permission === 'none') {
    // Check direct share fallback
    const shareRes = await pool.query<{ permission: 'read' | 'write' }>(
      `SELECT permission FROM fs_shares WHERE node_id = $1 AND shared_with_login = $2`,
      [node.id, actor.login]
    );
    const share = shareRes.rows[0];
    if (share && (required === 'read' || share.permission === 'write')) {
      return { allowed: true, node };
    }
    return { allowed: false, reason: 'FORBIDDEN', node };
  }

  if (required === 'write' && permission === 'read') {
    return { allowed: false, reason: 'FORBIDDEN', node };
  }
  return { allowed: true, node };
}
