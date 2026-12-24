import type { Pool, PoolClient } from 'pg';
import { subtreeSql } from './tree.js';

/**
 * Transitions grant-referenced files inside a trashed subtree to `status = 'detached'`
 * (detaching them from the former owner's directory tree, trash, favorites, and locks while
 * keeping recipients' active grants intact) and deletes all remaining unreferenced subtree nodes.
 * Zero physical storage deletion happens inside this transaction; cascading version deletes
 * mark unreferenced `fs_blobs` rows as `orphaned` via DB triggers for post-commit GC.
 */
export async function detachOrPurgeTrashedSubtree(
  db: PoolClient,
  rootNodeId: string,
  locationAdapterKind: string,
  options: { revokeGrants?: boolean; actorUserId?: string } = {}
): Promise<{ detachedNodeIds: string[]; deletedRootCount: number; revokedGrantCount?: number }> {
  // Remove non-active expired/released holds referencing the subtree before mutating nodes
  await db.query(
    `${subtreeSql}
     DELETE FROM fs_submission_holds
     WHERE node_id IN (SELECT id FROM subtree)
       AND status IN ('released', 'expired')`,
    [rootNodeId]
  );

  let detachedNodeIds: string[] = [];
  let revokedGrantCount: number | undefined;

  if (locationAdapterKind === 'managed_posix') {
    if (options.revokeGrants) {
      const revoked = await db.query(
        `${subtreeSql}
         UPDATE fs_grants
         SET revoked_at = now(),
             revoked_by_user_id = COALESCE($2::uuid, revoked_by_user_id)
         WHERE resource_id IN (SELECT id FROM subtree)
           AND revoked_at IS NULL`,
        [rootNodeId, options.actorUserId ?? null]
      );
      revokedGrantCount = revoked.rowCount ?? 0;
    } else {
      const grantHeld = await db.query<{ id: string }>(
        `${subtreeSql}
         SELECT n.id
         FROM fs_nodes n
         JOIN subtree s ON s.id = n.id
         WHERE n.kind = 'file'
           AND EXISTS (
             SELECT 1
             FROM fs_grants g
             WHERE g.resource_id = n.id
               AND g.revoked_at IS NULL
               AND (g.expires_at IS NULL OR g.expires_at > now())
           )
         FOR UPDATE OF n`,
        [rootNodeId]
      );
      detachedNodeIds = grantHeld.rows.map((r) => r.id);

      if (detachedNodeIds.length > 0) {
        await db.query(
          `UPDATE fs_nodes
           SET status = 'detached',
               parent_id = NULL,
               trashed_at = NULL,
               purge_started_at = NULL,
               updated_at = now()
           WHERE id = ANY($1::uuid[])`,
          [detachedNodeIds]
        );
        await db.query('DELETE FROM fs_favorites WHERE node_id = ANY($1::uuid[])', [detachedNodeIds]);
        await db.query('DELETE FROM fs_user_recent_resources WHERE node_id = ANY($1::uuid[])', [
          detachedNodeIds,
        ]);
        await db.query('DELETE FROM fs_edit_locks WHERE node_id = ANY($1::uuid[])', [
          detachedNodeIds,
        ]);
      }
    }
  }

  if (detachedNodeIds.includes(rootNodeId)) {
    return {
      detachedNodeIds,
      deletedRootCount: 0,
      ...(revokedGrantCount !== undefined ? { revokedGrantCount } : {}),
    };
  }

  const deleted = await db.query('DELETE FROM fs_nodes WHERE id = $1', [rootNodeId]);
  return {
    detachedNodeIds,
    deletedRootCount: deleted.rowCount ?? 0,
    ...(revokedGrantCount !== undefined ? { revokedGrantCount } : {}),
  };
}

/**
 * Reclaims a single `detached` node inside an active transaction when its last active grant,
 * business link, submission hold, or retention lock has disappeared.
 */
export async function purgeDetachedNodeIfUnreferenced(
  db: PoolClient,
  nodeId: string
): Promise<boolean> {
  const locked = await db.query<{ id: string }>(
    `SELECT n.id
     FROM fs_nodes n
     WHERE n.id = $1::uuid
       AND n.status = 'detached'
       AND NOT EXISTS (
         SELECT 1 FROM fs_grants g
         WHERE g.resource_id = n.id
           AND g.revoked_at IS NULL
           AND (g.expires_at IS NULL OR g.expires_at > now())
       )
       AND NOT EXISTS (
         SELECT 1 FROM fs_resource_links rl
         WHERE rl.node_id = n.id
            OR rl.version_id IN (SELECT v.id FROM fs_file_versions v WHERE v.node_id = n.id)
       )
       AND NOT EXISTS (
         SELECT 1 FROM fs_submission_holds h
         WHERE h.node_id = n.id
           AND (h.status = 'confirmed' OR (h.status = 'pending' AND h.expires_at > now()))
       )
       AND NOT EXISTS (
         SELECT 1 FROM fs_version_dependencies dep
         WHERE dep.upstream_node_id = n.id
       )
       AND NOT EXISTS (
         SELECT 1 FROM fs_file_versions v
         WHERE v.node_id = n.id
           AND v.retention_state IN ('pinned_submission', 'archived')
       )
     FOR UPDATE SKIP LOCKED`,
    [nodeId]
  );
  if (!locked.rowCount) return false;

  await db.query(
    `DELETE FROM fs_submission_holds
     WHERE node_id = $1::uuid AND status IN ('released', 'expired')`,
    [nodeId]
  );
  const res = await db.query(
    `DELETE FROM fs_nodes WHERE id = $1::uuid AND status = 'detached'`,
    [nodeId]
  );
  return Boolean(res.rowCount && res.rowCount > 0);
}

/**
 * Background batch sweep reclaiming `detached` nodes whose grants have expired or been revoked.
 */
export async function sweepUnreferencedDetachedNodes(
  pool: Pool,
  limit = 50
): Promise<number> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const candidates = await client.query<{ id: string }>(
      `SELECT n.id
       FROM fs_nodes n
       WHERE n.status = 'detached'
         AND NOT EXISTS (
           SELECT 1 FROM fs_grants g
           WHERE g.resource_id = n.id
             AND g.revoked_at IS NULL
             AND (g.expires_at IS NULL OR g.expires_at > now())
         )
         AND NOT EXISTS (
           SELECT 1 FROM fs_resource_links rl
           WHERE rl.node_id = n.id
              OR rl.version_id IN (SELECT v.id FROM fs_file_versions v WHERE v.node_id = n.id)
         )
         AND NOT EXISTS (
           SELECT 1 FROM fs_submission_holds h
           WHERE h.node_id = n.id
             AND (h.status = 'confirmed' OR (h.status = 'pending' AND h.expires_at > now()))
         )
         AND NOT EXISTS (
           SELECT 1 FROM fs_version_dependencies dep
           WHERE dep.upstream_node_id = n.id
         )
         AND NOT EXISTS (
           SELECT 1 FROM fs_file_versions v
           WHERE v.node_id = n.id
             AND v.retention_state IN ('pinned_submission', 'archived')
         )
       ORDER BY n.updated_at ASC
       LIMIT $1
       FOR UPDATE SKIP LOCKED`,
      [limit]
    );

    const ids = candidates.rows.map((r) => r.id);
    if (ids.length === 0) {
      await client.query('COMMIT');
      return 0;
    }

    await client.query(
      `DELETE FROM fs_submission_holds
       WHERE node_id = ANY($1::uuid[]) AND status IN ('released', 'expired')`,
      [ids]
    );
    const deleted = await client.query(
      `DELETE FROM fs_nodes WHERE id = ANY($1::uuid[]) AND status = 'detached'`,
      [ids]
    );
    await client.query('COMMIT');
    return deleted.rowCount ?? 0;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
