import type { Pool, PoolClient } from 'pg';

export async function withFileTransaction<T>(pool: Pool, action: (db: PoolClient) => Promise<T>): Promise<T> {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const result = await action(db);
    await db.query('COMMIT');
    return result;
  } catch (err) {
    await db.query('ROLLBACK');
    throw err;
  } finally {
    db.release();
  }
}

export async function lockFileLocation(db: PoolClient, locationId: string): Promise<void> {
  await db.query('SELECT id FROM fs_locations WHERE id = $1 FOR UPDATE', [locationId]);
}

export async function lockNodeLocation(db: PoolClient, nodeId: string): Promise<void> {
  await db.query(
    'SELECT id FROM fs_locations WHERE id = (SELECT location_id FROM fs_nodes WHERE id = $1) FOR UPDATE',
    [nodeId]
  );
}

export const subtreeSql = `WITH RECURSIVE subtree(id) AS (
  SELECT id FROM fs_nodes WHERE id = $1
  UNION
  SELECT n.id FROM fs_nodes n JOIN subtree p ON n.parent_id = p.id
)`;

// Copies reuse immutable managed objects. Hold this lock through reference checks and physical purge.
export async function lockStorageReferences(db: PoolClient): Promise<void> {
  await db.query('SELECT pg_advisory_xact_lock(701928413)');
}

export interface SiblingOwnerScope {
  userId?: string | null;
  login: string;
}

export async function availableSiblingName(
  db: Pick<PoolClient, 'query'>,
  destination: {
    locationId: string;
    parentId: string | null;
    owner: SiblingOwnerScope | null;
  },
  name: string,
  file: boolean
): Promise<string> {
  const { rows } = await db.query<{ name: string }>(
    `SELECT name FROM fs_nodes
     WHERE location_id = $1
       AND parent_id IS NOT DISTINCT FROM $2::uuid
       AND (
         $3::text IS NULL
         OR (
           ($4::uuid IS NOT NULL AND owner_user_id IS NOT NULL AND owner_user_id = $4::uuid)
           OR (($4::uuid IS NULL OR owner_user_id IS NULL) AND owner_login = $3)
         )
       )
       AND status = 'active'`,
    [
      destination.locationId,
      destination.parentId,
      destination.owner?.login ?? null,
      destination.owner?.userId ?? null,
    ]
  );
  const existing = new Set(rows.map((row) => row.name));
  if (!existing.has(name)) return name;
  const dot = file ? name.lastIndexOf('.') : -1;
  const extension = dot > 0 && name.length - dot <= 25 ? name.slice(dot) : '';
  const base = name.slice(0, name.length - extension.length);
  let suffix = 1;
  while (true) {
    const label = suffix === 1 ? ' 副本' : ` 副本 ${suffix}`;
    const copy = base.slice(0, 200 - extension.length - label.length).trimEnd() + label + extension;
    if (!existing.has(copy)) return copy;
    suffix += 1;
  }
}
