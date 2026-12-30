import { createHash } from 'node:crypto';
import type { ManagedStorageBackendKind } from '@swhi/system-contracts';
import type { Pool } from 'pg';
import { StorageError } from './adapter.js';
import { resolveBackendAdapterForBlob } from './blob-gc.js';
import type { StorageBackendRecord, StorageBackendState } from './blobs.js';
import type { FileRouteAdapters } from './registry.js';

export interface BlobHasherCycleResult {
  scannedCount: number;
  hashedCount: number;
  deduplicatedCount: number;
  failedCount: number;
}

interface UnhashedBlobCandidate {
  id: string;
  backend_id: string;
  storage_key: string;
  size_bytes: string;
  state: 'active' | 'orphaned';
  backend_kind: ManagedStorageBackendKind;
  backend_label: string;
  backend_identity_key: string;
  backend_config_ref: Record<string, unknown> | null;
  backend_state: StorageBackendState;
  backend_is_default: boolean;
  backend_created_at: Date;
  backend_updated_at: Date;
}

const activeHasherByPool = new WeakMap<Pool, Promise<BlobHasherCycleResult>>();

/**
 * Computes authentic whole-file SHA-256 hashes for `fs_blobs` rows with `sha256 IS NULL`
 * (such as parallel multi-part S3 uploads or legacy S3 objects), backfills `fs_file_versions`
 * and `fs_nodes`, and deduplicates against any existing canonical blob on the same backend.
 *
 * Concurrency & deadlock invariants:
 *  - Coalesces concurrent in-process triggers per `Pool` so opportunistic post-upload triggers
 *    and the 60s lifecycle worker never double-stream multi-GiB S3 objects simultaneously.
 *  - Inside DB commit phase, acquires a transaction-scoped advisory lock on
 *    `blob-hash:<backend_id>:<sha256>:<bytes>` and locks `fs_blobs` rows (ordered by `id ASC`)
 *    BEFORE mutating `fs_nodes` or `fs_file_versions`, matching `publishManagedUpload` lock order
 *    and preventing both AB-BA deadlocks and `23505` canonical unique-index rollbacks.
 */
export async function runBlobHasherCycle(
  pool: Pool,
  adapters: FileRouteAdapters,
  options: { batchSize?: number } = {}
): Promise<BlobHasherCycleResult> {
  const inflight = activeHasherByPool.get(pool);
  if (inflight) return inflight;

  const task = executeBlobHasherCycle(pool, adapters, options).finally(() => {
    activeHasherByPool.delete(pool);
  });
  activeHasherByPool.set(pool, task);
  return task;
}

async function executeBlobHasherCycle(
  pool: Pool,
  adapters: FileRouteAdapters,
  options: { batchSize?: number }
): Promise<BlobHasherCycleResult> {
  const batchSize = Math.max(1, Math.min(options.batchSize ?? 10, 100));

  const candidatesRes = await pool.query<UnhashedBlobCandidate>(
    `SELECT b.id,
            b.backend_id,
            b.storage_key,
            b.size_bytes::text AS size_bytes,
            b.state,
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
     WHERE b.sha256 IS NULL
       AND b.backend_id IS NOT NULL
       AND b.state IN ('active', 'orphaned')
     ORDER BY b.created_at ASC
     LIMIT $1`,
    [batchSize]
  );

  let hashedCount = 0;
  let deduplicatedCount = 0;
  let failedCount = 0;

  for (const cand of candidatesRes.rows) {
    const backend: StorageBackendRecord = {
      id: cand.backend_id,
      kind: cand.backend_kind,
      label: cand.backend_label,
      identityKey: cand.backend_identity_key,
      configRef: cand.backend_config_ref ?? {},
      state: cand.backend_state,
      isDefault: Boolean(cand.backend_is_default),
      createdAt: cand.backend_created_at,
      updatedAt: cand.backend_updated_at,
    };

    const targetAdapter = resolveBackendAdapterForBlob(adapters, backend);
    if (!targetAdapter) {
      failedCount += 1;
      continue;
    }

    let realSha256: string;
    let actualBytes = 0;
    try {
      const opened = await targetAdapter.openReadStream(cand.storage_key);
      const hash = createHash('sha256');
      for await (const rawChunk of opened.stream) {
        const buf = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk);
        actualBytes += buf.byteLength;
        hash.update(buf);
      }
      realSha256 = hash.digest('hex');
    } catch (err) {
      if (err instanceof StorageError && err.code === 'NOT_FOUND') {
        failedCount += 1;
        continue;
      }
      failedCount += 1;
      continue;
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const fallbackBytes = actualBytes > 0 ? actualBytes : Number(cand.size_bytes);

      // 1. Serialize concurrent hashers for the same content tuple on the same backend
      await client.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [
        `blob-hash:${cand.backend_id}:${realSha256}:${fallbackBytes}`,
      ]);

      // 2. Locate any existing canonical winner BEFORE locking fs_nodes / fs_file_versions
      let winnerCandidate: { id: string; storage_key: string } | undefined;
      if (backend.kind !== 'wg_oss') {
        const winnerRes = await client.query<{ id: string; storage_key: string }>(
          `SELECT id, storage_key
           FROM fs_blobs
           WHERE backend_id = $1::uuid
             AND sha256 = $2
             AND size_bytes = $3
             AND canonical = true
             AND state = 'active'
             AND id <> $4::uuid
           LIMIT 1`,
          [cand.backend_id, realSha256, fallbackBytes, cand.id]
        );
        winnerCandidate = winnerRes.rows[0];
      }

      // 3. Lock target fs_blobs row(s) in deterministic UUID ascending order BEFORE fs_nodes
      const blobIdsToLock = winnerCandidate
        ? [cand.id, winnerCandidate.id].sort((a, b) => a.localeCompare(b))
        : [cand.id];
      const lockedBlobsRes = await client.query<{
        id: string;
        backend_id: string;
        storage_key: string;
        size_bytes: string;
        state: string;
        canonical: boolean;
        sha256: string | null;
      }>(
        `SELECT id, backend_id, storage_key, size_bytes::text AS size_bytes, state, canonical, sha256
         FROM fs_blobs
         WHERE id = ANY($1::uuid[])
         ORDER BY id ASC
         FOR UPDATE`,
        [blobIdsToLock]
      );

      const current = lockedBlobsRes.rows.find((r) => r.id === cand.id);
      if (!current || (current.state !== 'active' && current.state !== 'orphaned')) {
        await client.query('COMMIT');
        continue;
      }

      const effectiveBytes = actualBytes > 0 ? actualBytes : Number(current.size_bytes);
      const lockedWinner = winnerCandidate
        ? lockedBlobsRes.rows.find(
            (r) => r.id === winnerCandidate.id && r.state === 'active' && r.canonical
          )
        : undefined;

      if (backend.kind !== 'wg_oss' && current.state === 'active' && lockedWinner) {
        await client.query(
          `UPDATE fs_blobs
           SET sha256 = $2,
               size_bytes = $3,
               canonical = false,
               updated_at = now()
           WHERE id = $1::uuid`,
          [current.id, realSha256, effectiveBytes]
        );
        await client.query(
          `UPDATE fs_nodes n
           SET sha256 = COALESCE(n.sha256, $2),
               storage_key = $3
           FROM fs_file_versions v
           WHERE v.node_id = n.id
             AND v.version = n.version
             AND v.blob_id = $1::uuid`,
          [current.id, realSha256, lockedWinner.storage_key]
        );
        // Re-pointing versions fires `fs_file_versions_release_blob` trigger to mark `current.id` orphaned
        await client.query(
          `UPDATE fs_file_versions
           SET sha256 = COALESCE(sha256, $2),
               blob_id = $3::uuid,
               storage_key = $4
           WHERE blob_id = $1::uuid`,
          [current.id, realSha256, lockedWinner.id, lockedWinner.storage_key]
        );
        await client.query('COMMIT');
        hashedCount += 1;
        deduplicatedCount += 1;
        continue;
      }

      await client.query(
        `UPDATE fs_blobs
         SET sha256 = $2,
             size_bytes = $3,
             canonical = CASE
               WHEN state = 'active'
                    AND $4::text <> 'wg_oss'
                    AND NOT EXISTS (
                      SELECT 1 FROM fs_blobs c
                      WHERE c.backend_id = $5::uuid
                        AND c.sha256 = $2
                        AND c.size_bytes = $3
                        AND c.canonical
                        AND c.state = 'active'
                        AND c.id <> $1::uuid
                    )
               THEN true
               ELSE false
             END,
             updated_at = now()
         WHERE id = $1::uuid`,
        [current.id, realSha256, effectiveBytes, backend.kind, current.backend_id]
      );
      await client.query(
        `UPDATE fs_nodes n
         SET sha256 = $2
         FROM fs_file_versions v
         WHERE v.node_id = n.id
           AND v.version = n.version
           AND v.blob_id = $1::uuid
           AND n.sha256 IS NULL`,
        [current.id, realSha256]
      );
      await client.query(
        `UPDATE fs_file_versions
         SET sha256 = $2
         WHERE blob_id = $1::uuid AND sha256 IS NULL`,
        [current.id, realSha256]
      );
      await client.query('COMMIT');
      hashedCount += 1;
    } catch {
      await client.query('ROLLBACK').catch(() => {});
      failedCount += 1;
    } finally {
      client.release();
    }
  }

  return {
    scannedCount: candidatesRes.rows.length,
    hashedCount,
    deduplicatedCount,
    failedCount,
  };
}
