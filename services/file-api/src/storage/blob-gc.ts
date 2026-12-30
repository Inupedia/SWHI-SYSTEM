import type { FastifyInstance } from 'fastify';
import type { ManagedStorageBackendKind } from '@swhi/system-contracts';
import type { Pool } from 'pg';
import type { ManagedStorageAdapter } from './adapter.js';
import { mapBlobRow, type BlobRecord, type StorageBackendRecord } from './blobs.js';
import { runBlobHasherCycle } from './blob-hasher.js';
import { sweepUnreferencedDetachedNodes } from './detached-nodes.js';
import type { FileRouteAdapters } from './registry.js';

export const DEFAULT_BLOB_GC_GRACE_MS = 24 * 60 * 60 * 1000;

export interface BlobGcOptions {
  /** Grace window (ms) after `orphaned_at` before an orphaned blob is eligible for physical deletion. */
  graceMs?: number;
  /** Maximum number of blobs claimed in one GC cycle. */
  batchSize?: number;
  /** When true, reports eligible blobs without mutating state or deleting physical objects. */
  dryRun?: boolean;
}

export interface BlobGcCycleResult {
  dryRun: boolean;
  claimedCount: number;
  deletedCount: number;
  reactivatedCount: number;
  failedCount: number;
  wouldDeleteIds: string[];
}

interface ClaimedGcBlob {
  blob: BlobRecord;
  backend: StorageBackendRecord;
}

function resolveGcGraceMs(explicit?: number): number {
  if (explicit !== undefined && Number.isFinite(explicit) && explicit >= 0) {
    return Math.trunc(explicit);
  }
  const envMs = process.env.FILE_BLOB_GC_GRACE_MS?.trim();
  if (envMs) {
    const parsed = Number(envMs);
    if (Number.isFinite(parsed) && parsed >= 0) return Math.trunc(parsed);
  }
  return DEFAULT_BLOB_GC_GRACE_MS;
}

function resolveGcDryRun(explicit?: boolean): boolean {
  if (explicit !== undefined) return explicit;
  return process.env.FILE_BLOB_GC_DRY_RUN === '1';
}

export function resolveBackendAdapterForBlob(
  adapters: FileRouteAdapters,
  backend: Pick<StorageBackendRecord, 'id' | 'kind' | 'identityKey' | 'configRef'>
): ManagedStorageAdapter | null {
  if (adapters.dynamicManaged) {
    return adapters.dynamicManaged.getAdapterForBackendRecord(backend);
  }
  if (adapters.managed.backendKind === backend.kind) {
    return adapters.managed;
  }
  return null;
}

/**
 * Periodic safety sweep marking any `state = 'active'` blob that lost all version & external
 * references as `orphaned` (defense-in-depth against missed trigger transitions).
 */
export async function sweepActiveUnreferencedBlobs(
  pool: Pool,
  limit = 100
): Promise<number> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const candidates = await client.query<{ id: string }>(
      `SELECT b.id
       FROM fs_blobs b
       WHERE b.state = 'active'
         AND NOT EXISTS (SELECT 1 FROM fs_file_versions v WHERE v.blob_id = b.id)
         AND NOT EXISTS (SELECT 1 FROM fs_blob_external_refs x WHERE x.blob_id = b.id)
       ORDER BY b.updated_at ASC
       LIMIT $1
       FOR UPDATE SKIP LOCKED`,
      [limit]
    );

    let marked = 0;
    for (const { id } of candidates.rows) {
      const stillReferenced = await client.query(
        `SELECT 1
         WHERE EXISTS (SELECT 1 FROM fs_file_versions v WHERE v.blob_id = $1::uuid)
            OR EXISTS (SELECT 1 FROM fs_blob_external_refs x WHERE x.blob_id = $1::uuid)`,
        [id]
      );
      if (stillReferenced.rowCount) continue;

      const updated = await client.query(
        `UPDATE fs_blobs
         SET state = 'orphaned',
             orphaned_at = COALESCE(orphaned_at, now()),
             canonical = false,
             updated_at = now()
         WHERE id = $1::uuid AND state = 'active'`,
        [id]
      );
      marked += updated.rowCount ?? 0;
    }

    await client.query('COMMIT');
    return marked;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Executes one two-phase mark-and-sweep Blob GC cycle:
 *  1. Short DB transaction (`FOR UPDATE SKIP LOCKED`): skips any blob with `backend_id IS NULL`,
 *     re-verifies zero version refs, zero external refs, and zero in-flight upload sessions,
 *     reactivating resurrected blobs or transitioning eligible blobs to `state = 'deleting'`.
 *  2. Out-of-transaction physical deletion on the exact target `backend_id` ONLY, recording
 *     audit events and exponential backoff retries on transient storage failures.
 */
export async function runBlobGcCycle(
  pool: Pool,
  adapters: FileRouteAdapters,
  options: BlobGcOptions = {}
): Promise<BlobGcCycleResult> {
  const graceMs = resolveGcGraceMs(options.graceMs);
  const batchSize = Math.max(1, Math.min(options.batchSize ?? 25, 200));
  const dryRun = resolveGcDryRun(options.dryRun);

  const claimed: ClaimedGcBlob[] = [];
  const wouldDeleteIds: string[] = [];
  let reactivatedCount = 0;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const res = await client.query(
      `SELECT b.*,
              sb.kind AS backend_kind,
              sb.label AS backend_label,
              sb.identity_key AS backend_identity_key,
              sb.config_ref AS backend_config_ref,
              sb.state AS backend_state,
              sb.is_default AS backend_is_default,
              sb.created_at AS backend_created_at,
              sb.updated_at AS backend_updated_at
       FROM fs_blobs b
       JOIN fs_storage_backends sb ON sb.id = b.backend_id
       WHERE b.backend_id IS NOT NULL
         AND (
           (b.state = 'orphaned' AND b.orphaned_at <= now() - ($1::bigint * interval '1 millisecond'))
           OR (b.state = 'deleting' AND (b.next_retry_at IS NULL OR b.next_retry_at <= now()))
           OR (b.state = 'destroyed' AND b.next_retry_at IS NOT NULL AND b.next_retry_at <= now())
         )
       ORDER BY COALESCE(b.next_retry_at, b.orphaned_at, b.destroyed_at) ASC
       LIMIT $2
       FOR UPDATE OF b SKIP LOCKED`,
      [graceMs, batchSize]
    );

    for (const raw of res.rows) {
      const blob = mapBlobRow(raw);
      const isDestroyedRetry = blob.state === 'destroyed';
      if (!isDestroyedRetry) {
        const refCheck = await client.query(
          `SELECT 1
           WHERE EXISTS (SELECT 1 FROM fs_file_versions v WHERE v.blob_id = $1::uuid)
              OR EXISTS (SELECT 1 FROM fs_blob_external_refs x WHERE x.blob_id = $1::uuid)`,
          [blob.id]
        );
        if (refCheck.rowCount && refCheck.rowCount > 0) {
          await client.query(
            `UPDATE fs_blobs
             SET state = 'active',
                 orphaned_at = NULL,
                 next_retry_at = NULL,
                 last_error = NULL,
                 updated_at = now()
             WHERE id = $1::uuid`,
            [blob.id]
          );
          reactivatedCount += 1;
          continue;
        }

        const inflightCheck = await client.query(
          `SELECT 1
           FROM fs_resumable_uploads r
           WHERE r.storage_key = $1
             AND r.completed_node_id IS NULL
             AND r.expires_at > now()
           LIMIT 1`,
          [blob.storageKey]
        );
        if (inflightCheck.rowCount && inflightCheck.rowCount > 0) {
          continue;
        }
      }

      if (dryRun) {
        wouldDeleteIds.push(blob.id);
        continue;
      }

      const nextClaimState = isDestroyedRetry ? 'destroyed' : 'deleting';
      if (!isDestroyedRetry) {
        await client.query(
          `UPDATE fs_blobs
           SET state = 'deleting',
               updated_at = now()
           WHERE id = $1::uuid`,
          [blob.id]
        );
      }

      claimed.push({
        blob: { ...blob, state: nextClaimState },
        backend: {
          id: raw.backend_id as string,
          kind: raw.backend_kind as ManagedStorageBackendKind,
          label: raw.backend_label as string,
          identityKey: raw.backend_identity_key as string,
          configRef: (raw.backend_config_ref as Record<string, unknown> | null) ?? {},
          state: raw.backend_state,
          isDefault: Boolean(raw.backend_is_default),
          createdAt: raw.backend_created_at as Date,
          updatedAt: raw.backend_updated_at as Date,
        },
      });
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  if (dryRun) {
    return {
      dryRun: true,
      claimedCount: 0,
      deletedCount: 0,
      reactivatedCount,
      failedCount: 0,
      wouldDeleteIds,
    };
  }

  let deletedCount = 0;
  let failedCount = 0;

  for (const item of claimed) {
    const { blob, backend } = item;
    try {
      const targetAdapter = resolveBackendAdapterForBlob(adapters, backend);
      if (!targetAdapter) {
        throw new Error(
          `Backend adapter "${backend.identityKey}" (${backend.kind}) is not configured in this process`
        );
      }
      await targetAdapter.deleteObject(blob.storageKey);

      await pool.query(
        `UPDATE fs_blobs
         SET state = CASE WHEN state = 'destroyed' THEN 'destroyed' ELSE 'deleted' END,
             last_error = NULL,
             next_retry_at = NULL,
             updated_at = now()
         WHERE id = $1::uuid`,
        [blob.id]
      );
      await pool
        .query(
          `INSERT INTO fs_audit_events (action, target_type, target_id, outcome, metadata)
           VALUES ('files.blob.gc_delete', 'blob', $1, 'success', $2::jsonb)`,
          [
            blob.id,
            JSON.stringify({
              backendId: backend.id,
              backendIdentity: backend.identityKey,
              storageKey: blob.storageKey,
              sizeBytes: blob.sizeBytes,
            }),
          ]
        )
        .catch(() => {});
      deletedCount += 1;
    } catch (err) {
      failedCount += 1;
      const errMsg = err instanceof Error ? err.message.slice(0, 500) : String(err).slice(0, 500);
      const nextAttempt = blob.deleteAttempts + 1;
      const retryDelaySec = Math.min(3600, 30 * Math.pow(2, Math.min(blob.deleteAttempts, 7)));

      await pool
        .query(
          `UPDATE fs_blobs
           SET state = CASE WHEN state = 'destroyed' THEN 'destroyed' ELSE 'deleting' END,
               delete_attempts = $2,
               last_error = $3,
               next_retry_at = now() + ($4::int * interval '1 second'),
               updated_at = now()
           WHERE id = $1::uuid`,
          [blob.id, nextAttempt, errMsg, retryDelaySec]
        )
        .catch(() => {});
      await pool
        .query(
          `INSERT INTO fs_audit_events (action, target_type, target_id, outcome, metadata)
           VALUES ('files.blob.gc_delete', 'blob', $1, 'failure', $2::jsonb)`,
          [
            blob.id,
            JSON.stringify({
              backendId: backend.id,
              backendIdentity: backend.identityKey,
              storageKey: blob.storageKey,
              attempt: nextAttempt,
              retryDelaySec,
              error: errMsg,
            }),
          ]
        )
        .catch(() => {});
    }
  }

  return {
    dryRun: false,
    claimedCount: claimed.length,
    deletedCount,
    reactivatedCount,
    failedCount,
    wouldDeleteIds: [],
  };
}

export function registerBlobLifecycleWorker(
  app: FastifyInstance,
  pool: Pool,
  adapters: FileRouteAdapters
): void {
  let gcTimer: NodeJS.Timeout | undefined;
  let running: Promise<void> | undefined;
  let cycleSeq = 0;

  const tick = async () => {
    cycleSeq += 1;
    await runBlobHasherCycle(pool, adapters).catch((err: unknown) =>
      app.log.warn({ err }, 'Blob authentic SHA-256 hasher cycle failed')
    );
    await sweepUnreferencedDetachedNodes(pool).catch((err: unknown) =>
      app.log.warn({ err }, 'Detached node sweep failed')
    );
    // Run defense-in-depth active-unreferenced sweep on first tick and every 360 ticks (~6 hours)
    if (cycleSeq === 1 || cycleSeq % 360 === 1) {
      await sweepActiveUnreferencedBlobs(pool).catch((err: unknown) =>
        app.log.warn({ err }, 'Active unreferenced blob sweep failed')
      );
    }
    await runBlobGcCycle(pool, adapters).catch((err: unknown) =>
      app.log.error({ err }, 'Blob GC cycle failed')
    );
  };

  app.addHook('onReady', async () => {
    gcTimer = setInterval(() => {
      running ??= tick().finally(() => {
        running = undefined;
      });
    }, 60_000).unref();
  });

  app.addHook('onClose', async () => {
    if (gcTimer) clearInterval(gcTimer);
    await running;
  });
}
