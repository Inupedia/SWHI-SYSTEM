import type { FastifyInstance } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import type { FileQueries } from '../auth/scope.js';
import { subtreeSql } from './tree.js';

export type VersionRetentionState =
  | 'standard'
  | 'pending_submission'
  | 'pinned_submission'
  | 'archived';

export interface SubmissionHoldRow {
  id: string;
  node_id: string;
  version_id: string;
  actor_user_id: string;
  intent_session_id: string | null;
  status: 'pending' | 'confirmed' | 'released' | 'expired';
  expires_at: Date;
  confirmed_link_id: string | null;
  created_at: Date;
  updated_at: Date;
}

export const DEFAULT_SUBMISSION_HOLD_TTL_MINUTES = 30;
export const MAX_SUBMISSION_HOLD_TTL_MINUTES = 240;

/**
 * Pure state machine deciding a version's effective retention state from active holds,
 * confirmed submission links, and existing archive protection.
 */
export function deriveRetentionState(params: {
  currentState: VersionRetentionState;
  activeSubmissionLinkCount: number;
  activePendingHoldCount: number;
  preservePinnedWithoutLinks?: boolean;
}): VersionRetentionState {
  if (params.currentState === 'archived') return 'archived';
  if (params.activeSubmissionLinkCount > 0) return 'pinned_submission';
  if (params.preservePinnedWithoutLinks && params.currentState === 'pinned_submission') {
    return 'pinned_submission';
  }
  if (params.activePendingHoldCount > 0) return 'pending_submission';
  return 'standard';
}

/**
 * Stage 1 (Picker / Reference staging): creates a short-lived pending submission hold
 * without prematurely locking the version in permanent `pinned_submission`.
 */
export async function createSubmissionHold(
  db: PoolClient,
  input: {
    nodeId: string;
    versionId: string;
    actorUserId: string;
    intentSessionId?: string | null;
    ttlMinutes?: number;
  }
): Promise<{ hold: SubmissionHoldRow; retentionState: VersionRetentionState }> {
  const ttlMinutes = Math.max(
    1,
    Math.min(MAX_SUBMISSION_HOLD_TTL_MINUTES, input.ttlMinutes ?? DEFAULT_SUBMISSION_HOLD_TTL_MINUTES)
  );

  const {
    rows: [ver],
  } = await db.query<{ retention_state: VersionRetentionState }>(
    'SELECT retention_state FROM fs_file_versions WHERE id = $1 AND node_id = $2 FOR UPDATE',
    [input.versionId, input.nodeId]
  );
  if (!ver) {
    throw new Error('Target version not found while creating submission hold');
  }

  const {
    rows: [hold],
  } = await db.query<SubmissionHoldRow>(
    `INSERT INTO fs_submission_holds
       (node_id, version_id, actor_user_id, intent_session_id, status, expires_at)
     VALUES ($1, $2, $3, $4, 'pending', now() + ($5 || ' minutes')::interval)
     RETURNING *`,
    [
      input.nodeId,
      input.versionId,
      input.actorUserId,
      input.intentSessionId ?? null,
      String(ttlMinutes),
    ]
  );

  let retentionState = ver.retention_state;
  if (retentionState === 'standard') {
    await db.query(
      `UPDATE fs_file_versions SET retention_state = 'pending_submission' WHERE id = $1`,
      [input.versionId]
    );
    retentionState = 'pending_submission';
  }

  return { hold: hold!, retentionState };
}

/**
 * Recomputes `fs_file_versions.retention_state` for a version after hold release/expiry
 * or formal submission withdrawal (`releaseRetention=1`).
 */
export async function recomputeVersionRetentionState(
  db: PoolClient,
  versionId: string,
  options: { preservePinnedWithoutLinks?: boolean } = {}
): Promise<VersionRetentionState | null> {
  const {
    rows: [ver],
  } = await db.query<{ retention_state: VersionRetentionState }>(
    'SELECT retention_state FROM fs_file_versions WHERE id = $1 FOR UPDATE',
    [versionId]
  );
  if (!ver) return null;

  const {
    rows: [counts],
  } = await db.query<{ submission_links: string; pending_holds: string }>(
    `SELECT
       (SELECT count(*)::text FROM fs_resource_links
        WHERE version_id = $1 AND purpose = 'submission') AS submission_links,
       (SELECT count(*)::text FROM fs_submission_holds
        WHERE version_id = $1 AND status = 'pending' AND expires_at > now()) AS pending_holds`,
    [versionId]
  );

  const nextState = deriveRetentionState({
    currentState: ver.retention_state,
    activeSubmissionLinkCount: Number(counts?.submission_links ?? 0),
    activePendingHoldCount: Number(counts?.pending_holds ?? 0),
    preservePinnedWithoutLinks: options.preservePinnedWithoutLinks,
  });

  if (nextState !== ver.retention_state) {
    await db.query(
      'UPDATE fs_file_versions SET retention_state = $2 WHERE id = $1',
      [versionId, nextState]
    );
  }
  return nextState;
}

/**
 * Stage 2 (Business commit): promotes a pending submission hold (if present) to `confirmed`
 * and transitions the target version to permanent `pinned_submission` retention.
 */
export async function confirmSubmissionHold(
  db: PoolClient,
  input: {
    nodeId: string;
    versionId: string;
    linkId?: string | null;
    holdId?: string | null;
    actorUserId?: string;
  }
): Promise<{ retentionState: VersionRetentionState; confirmedHoldIds: string[] }> {
  const {
    rows: [ver],
  } = await db.query<{ retention_state: VersionRetentionState }>(
    'SELECT retention_state FROM fs_file_versions WHERE id = $1 AND node_id = $2 FOR UPDATE',
    [input.versionId, input.nodeId]
  );
  if (!ver) {
    throw new Error('Target version not found while confirming submission');
  }

  let confirmedHoldIds: string[] = [];
  if (input.holdId) {
    const res = await db.query<{ id: string }>(
      `UPDATE fs_submission_holds
       SET status = 'confirmed',
           confirmed_link_id = COALESCE($2::uuid, confirmed_link_id),
           updated_at = now()
       WHERE id = $1 AND node_id = $3 AND version_id = $4 AND status = 'pending'
       RETURNING id`,
      [input.holdId, input.linkId ?? null, input.nodeId, input.versionId]
    );
    confirmedHoldIds = res.rows.map((r) => r.id);
  } else {
    // Fallback for legacy callers omitting explicit holdId: confirm AT MOST the single most
    // recent active pending hold for this actor & version so parallel sessions are not swept.
    const res = await db.query<{ id: string }>(
      `UPDATE fs_submission_holds
       SET status = 'confirmed',
           confirmed_link_id = COALESCE($3::uuid, confirmed_link_id),
           updated_at = now()
       WHERE id = (
         SELECT id FROM fs_submission_holds
         WHERE node_id = $1
           AND version_id = $2
           AND status = 'pending'
           AND expires_at > now()
           AND ($4::uuid IS NULL OR actor_user_id = $4::uuid)
         ORDER BY created_at DESC
         LIMIT 1
         FOR UPDATE
       )
       RETURNING id`,
      [input.nodeId, input.versionId, input.linkId ?? null, input.actorUserId ?? null]
    );
    confirmedHoldIds = res.rows.map((r) => r.id);
  }

  let retentionState = ver.retention_state;
  if (retentionState !== 'archived' && retentionState !== 'pinned_submission') {
    await db.query(
      `UPDATE fs_file_versions SET retention_state = 'pinned_submission' WHERE id = $1`,
      [input.versionId]
    );
    retentionState = 'pinned_submission';
  }

  return { retentionState, confirmedHoldIds };
}

/**
 * Stage 3 (Cancel / compensation): releases an unconfirmed pending hold and
 * automatically downgrades `pending_submission` back to `standard` when no other holds/links exist.
 */
export async function releaseSubmissionHold(
  db: PoolClient,
  input: {
    holdId: string;
    actorUserId: string;
    allowAnyActor?: boolean;
  }
): Promise<
  | { outcome: 'not_found' }
  | { outcome: 'forbidden' }
  | { outcome: 'already_confirmed'; hold: SubmissionHoldRow }
  | { outcome: 'released'; hold: SubmissionHoldRow; retentionState: VersionRetentionState }
> {
  const {
    rows: [hold],
  } = await db.query<SubmissionHoldRow>(
    'SELECT * FROM fs_submission_holds WHERE id = $1 FOR UPDATE',
    [input.holdId]
  );
  if (!hold) return { outcome: 'not_found' };
  if (!input.allowAnyActor && hold.actor_user_id !== input.actorUserId) {
    return { outcome: 'forbidden' };
  }
  if (hold.status === 'confirmed') {
    return { outcome: 'already_confirmed', hold };
  }

  let updatedHold = hold;
  if (hold.status === 'pending') {
    const {
      rows: [row],
    } = await db.query<SubmissionHoldRow>(
      `UPDATE fs_submission_holds
       SET status = 'released', updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [hold.id]
    );
    updatedHold = row!;
  }

  const retentionState =
    (await recomputeVersionRetentionState(db, hold.version_id, {
      preservePinnedWithoutLinks: true,
    })) ?? 'standard';

  return { outcome: 'released', hold: updatedHold, retentionState };
}

/**
 * Marks overdue pending holds as `expired` and recomputes version retention states
 * so abandoned picker sessions or failed business commits never lock versions forever.
 */
export async function expirePendingSubmissionHolds(
  db: PoolClient,
  nodeIds?: string[]
): Promise<{ expiredCount: number; recomputedVersionIds: string[] }> {
  const res = nodeIds && nodeIds.length > 0
    ? await db.query<{ id: string; version_id: string }>(
        `UPDATE fs_submission_holds
         SET status = 'expired', updated_at = now()
         WHERE status = 'pending' AND expires_at <= now() AND node_id = ANY($1::uuid[])
         RETURNING id, version_id`,
        [nodeIds]
      )
    : await db.query<{ id: string; version_id: string }>(
        `UPDATE fs_submission_holds
         SET status = 'expired', updated_at = now()
         WHERE status = 'pending' AND expires_at <= now()
         RETURNING id, version_id`
      );

  const uniqueVersions = [...new Set(res.rows.map((r) => r.version_id))];
  for (const versionId of uniqueVersions) {
    await recomputeVersionRetentionState(db, versionId, {
      preservePinnedWithoutLinks: true,
    });
  }
  return {
    expiredCount: res.rowCount ?? 0,
    recomputedVersionIds: uniqueVersions,
  };
}

/**
 * Checks whether a node or any descendant in its subtree is protected from permanent purge
 * by a confirmed submission/archived version, active non-expired submission hold,
 * active business link, or engineering version dependency.
 */
export async function isSubtreeRetentionProtected(
  db: PoolClient,
  nodeId: string
): Promise<boolean> {
  // Lazily expire overdue holds inside the target subtree before evaluating protection
  const subtreeRows = await db.query<{ id: string }>(
    `${subtreeSql} SELECT id FROM subtree`,
    [nodeId]
  );
  const subtreeIds = subtreeRows.rows.map((r) => r.id);
  if (subtreeIds.length > 0) {
    await expirePendingSubmissionHolds(db, subtreeIds);
  }

  const {
    rows: [row],
  } = await db.query<{ protected: boolean }>(
    `${subtreeSql}
     SELECT (
       EXISTS (
         SELECT 1 FROM fs_file_versions v
         JOIN subtree s ON s.id = v.node_id
         WHERE v.retention_state IN ('pinned_submission', 'archived')
            OR (
              v.retention_state = 'pending_submission'
              AND EXISTS (
                SELECT 1 FROM fs_submission_holds h
                WHERE h.version_id = v.id AND h.status = 'pending' AND h.expires_at > now()
              )
            )
       )
       OR EXISTS (
         SELECT 1 FROM fs_resource_links rl
         WHERE rl.node_id IN (SELECT id FROM subtree)
            OR rl.version_id IN (
              SELECT v.id FROM fs_file_versions v JOIN subtree s ON s.id = v.node_id
            )
       )
       OR EXISTS (
         SELECT 1 FROM fs_version_dependencies dep
         WHERE dep.upstream_node_id IN (SELECT id FROM subtree)
            OR dep.upstream_version_id IN (
              SELECT v.id FROM fs_file_versions v JOIN subtree s ON s.id = v.node_id
            )
       )
     ) AS protected`,
    [nodeId]
  );
  return Boolean(row?.protected);
}

/**
 * Registers background periodic cleanup for expired pending submission holds.
 */
export function registerSubmissionHoldCleanup(app: FastifyInstance, pool: Pool): void {
  const run = async () => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await expirePendingSubmissionHolds(client);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      app.log.warn({ err }, 'Submission hold expiry sweep failed');
    } finally {
      client.release();
    }
  };
  const timer = setInterval(() => void run(), 120_000).unref();
  app.addHook('onClose', async () => {
    clearInterval(timer);
  });
}

export async function listActiveSubmissionHoldsForNode(
  db: FileQueries,
  nodeId: string
): Promise<SubmissionHoldRow[]> {
  const { rows } = await db.query<SubmissionHoldRow>(
    `SELECT * FROM fs_submission_holds
     WHERE node_id = $1 AND status = 'pending' AND expires_at > now()
     ORDER BY created_at DESC`,
    [nodeId]
  );
  return rows;
}
