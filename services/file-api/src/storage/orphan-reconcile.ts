import fsp from 'node:fs/promises';
import path from 'node:path';
import type { Pool } from 'pg';
import { DEFAULT_BLOB_GC_GRACE_MS, resolveBackendAdapterForBlob } from './blob-gc.js';
import { listStorageBackends, type StorageBackendRecord } from './blobs.js';
import type { FileRouteAdapters } from './registry.js';
import { S3StorageAdapter } from './s3-adapter.js';

export const DEFAULT_ORPHAN_MIN_AGE_MS = Math.max(24 * 60 * 60 * 1000, DEFAULT_BLOB_GC_GRACE_MS);

export interface ReconcileOrphansOptions {
  /** Defaults to true so bucket/disk reconciliation never deletes without explicit opt-in. */
  dryRun?: boolean;
  /** Minimum object age (ms) required before an untracked physical object is eligible for deletion. */
  minAgeMs?: number;
  /** Optional target backend identity key (defaults to scanning all posix/s3 registered backends). */
  backendIdentityKey?: string;
  /** Maximum orphan deletions per run. */
  maxDeletes?: number;
}

export interface ReconciledBackendReport {
  backendId: string;
  identityKey: string;
  kind: 'posix' | 's3';
  totalPhysicalObjects: number;
  recentSkippedCount: number;
  inflightSkippedCount: number;
  orphanKeys: string[];
  deletedCount: number;
  failedKeys: string[];
}

export interface ReconcileOrphansResult {
  dryRun: boolean;
  minAgeMs: number;
  backends: ReconciledBackendReport[];
  totalOrphansFound: number;
  totalDeleted: number;
}

interface PhysicalObjectMeta {
  key: string;
  sizeBytes: number;
  mtimeMs: number;
}

async function listPosixObjects(managedRoot: string): Promise<PhysicalObjectMeta[]> {
  const objectsDir = path.join(managedRoot, 'objects');
  const results: PhysicalObjectMeta[] = [];
  let shards: string[] = [];
  try {
    shards = await fsp.readdir(objectsDir);
  } catch {
    return results;
  }

  for (const shard of shards) {
    const shardDir = path.join(objectsDir, shard);
    let entries: string[] = [];
    try {
      const st = await fsp.stat(shardDir);
      if (!st.isDirectory()) continue;
      entries = await fsp.readdir(shardDir);
    } catch {
      continue;
    }
    for (const name of entries) {
      const fullPath = path.join(shardDir, name);
      try {
        const st = await fsp.stat(fullPath);
        if (!st.isFile()) continue;
        results.push({
          key: `objects/${shard}/${name}`,
          sizeBytes: st.size,
          mtimeMs: st.mtimeMs,
        });
      } catch {
        continue;
      }
    }
  }
  return results;
}

/**
 * Reconciles physical objects in POSIX / S3 buckets against `fs_blobs` + in-flight upload tables.
 * Safely excludes:
 *  - Any key present in `fs_blobs` (on that backend or with `backend_id IS NULL`), `fs_file_versions`, or `fs_nodes`
 *  - Any key matching active/pending `fs_pending_uploads` (`objects/<aa>/<id>`) or `fs_resumable_uploads.storage_key`
 *  - Any physical object whose `mtimeMs` is newer than `now - minAgeMs` (default >= 24h)
 * Defaults to `dryRun: true`.
 */
export async function reconcileOrphanObjects(
  pool: Pool,
  managedStorageRoot: string,
  adapters: FileRouteAdapters,
  options: ReconcileOrphansOptions = {}
): Promise<ReconcileOrphansResult> {
  const dryRun = options.dryRun ?? true;
  const minAgeMs =
    options.minAgeMs !== undefined && Number.isFinite(options.minAgeMs) && options.minAgeMs >= 0
      ? Math.trunc(options.minAgeMs)
      : DEFAULT_ORPHAN_MIN_AGE_MS;
  const maxDeletes = Math.max(1, Math.min(options.maxDeletes ?? 500, 5000));
  const cutoffMs = Date.now() - minAgeMs;

  const allBackends = await listStorageBackends(pool);
  const targets = allBackends.filter(
    (b): b is StorageBackendRecord & { kind: 'posix' | 's3' } =>
      (b.kind === 'posix' || b.kind === 's3') &&
      (!options.backendIdentityKey || b.identityKey === options.backendIdentityKey)
  );

  const [inflightPendingRes, inflightResumableRes, unassignedBlobsRes, legacyKeysRes] =
    await Promise.all([
      pool.query<{ key: string }>(
        `SELECT 'objects/' || substr(id::text, 1, 2) || '/' || id::text AS key
         FROM fs_pending_uploads`
      ),
      pool.query<{ storage_key: string }>(
        `SELECT storage_key
         FROM fs_resumable_uploads
         WHERE storage_key IS NOT NULL`
      ),
      pool.query<{ storage_key: string }>(
        `SELECT storage_key
         FROM fs_blobs
         WHERE backend_id IS NULL
           AND state IN ('active', 'orphaned', 'deleting')`
      ),
      pool.query<{ storage_key: string }>(
        `SELECT storage_key FROM fs_file_versions
         UNION
         SELECT storage_key FROM fs_nodes WHERE storage_key IS NOT NULL`
      ),
    ]);

  const inflightKeys = new Set<string>([
    ...inflightPendingRes.rows.map((r) => r.key),
    ...inflightResumableRes.rows.map((r) => r.storage_key),
  ]);
  const globallyProtectedKeys = new Set<string>([
    ...unassignedBlobsRes.rows.map((r) => r.storage_key),
    ...legacyKeysRes.rows.map((r) => r.storage_key),
  ]);

  const reports: ReconciledBackendReport[] = [];
  let totalOrphansFound = 0;
  let totalDeleted = 0;
  let remainingDeleteBudget = maxDeletes;

  for (const backend of targets) {
    const adapter = resolveBackendAdapterForBlob(adapters, backend);
    if (!adapter) continue;

    let physicalObjects: PhysicalObjectMeta[] = [];
    if (backend.kind === 'posix') {
      physicalObjects = await listPosixObjects(managedStorageRoot);
    } else if (adapter instanceof S3StorageAdapter) {
      physicalObjects = await adapter.listObjects('objects/');
    } else {
      continue;
    }

    const trackedRes = await pool.query<{ storage_key: string }>(
      `SELECT storage_key
       FROM fs_blobs
       WHERE backend_id = $1::uuid
         AND state IN ('active', 'orphaned', 'deleting')`,
      [backend.id]
    );
    const trackedKeys = new Set(trackedRes.rows.map((r) => r.storage_key));

    let recentSkippedCount = 0;
    let inflightSkippedCount = 0;
    const orphanKeys: string[] = [];
    const failedKeys: string[] = [];
    let deletedCount = 0;

    for (const obj of physicalObjects) {
      if (trackedKeys.has(obj.key) || globallyProtectedKeys.has(obj.key)) {
        continue;
      }
      if (inflightKeys.has(obj.key)) {
        inflightSkippedCount += 1;
        continue;
      }
      if (obj.mtimeMs > cutoffMs) {
        recentSkippedCount += 1;
        continue;
      }

      orphanKeys.push(obj.key);

      if (!dryRun && remainingDeleteBudget > 0) {
        // Re-check DB immediately prior to physical deletion to eliminate TOCTOU window
        const recheck = await pool.query(
          `SELECT 1
           WHERE EXISTS (
             SELECT 1 FROM fs_blobs
             WHERE storage_key = $1
               AND (backend_id = $2::uuid OR backend_id IS NULL)
               AND state IN ('active', 'orphaned', 'deleting')
           )
           OR EXISTS (SELECT 1 FROM fs_file_versions WHERE storage_key = $1)
           OR EXISTS (
             SELECT 1 FROM fs_pending_uploads
             WHERE ('objects/' || substr(id::text, 1, 2) || '/' || id::text) = $1
           )
           OR EXISTS (SELECT 1 FROM fs_resumable_uploads WHERE storage_key = $1)`,
          [obj.key, backend.id]
        );
        if (recheck.rowCount && recheck.rowCount > 0) {
          continue;
        }

        try {
          await adapter.deleteObject(obj.key);
          deletedCount += 1;
          totalDeleted += 1;
          remainingDeleteBudget -= 1;
        } catch {
          failedKeys.push(obj.key);
        }
      }
    }

    totalOrphansFound += orphanKeys.length;
    if (!dryRun && deletedCount > 0) {
      await pool
        .query(
          `INSERT INTO fs_audit_events (action, target_type, target_id, outcome, metadata)
           VALUES ('files.blob.orphan_reconcile', 'storage_backend', $1, 'success', $2::jsonb)`,
          [
            backend.id,
            JSON.stringify({
              identityKey: backend.identityKey,
              deletedCount,
              orphanCount: orphanKeys.length,
              failedCount: failedKeys.length,
            }),
          ]
        )
        .catch(() => {});
    }

    reports.push({
      backendId: backend.id,
      identityKey: backend.identityKey,
      kind: backend.kind,
      totalPhysicalObjects: physicalObjects.length,
      recentSkippedCount,
      inflightSkippedCount,
      orphanKeys,
      deletedCount,
      failedKeys,
    });
  }

  return {
    dryRun,
    minAgeMs,
    backends: reports,
    totalOrphansFound,
    totalDeleted,
  };
}
