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
