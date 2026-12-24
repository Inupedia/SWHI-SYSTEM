import type { Pool } from 'pg';
import type { ManagedStorageAdapter } from './adapter.js';
import { listStorageBackends, type StorageBackendRecord } from './blobs.js';
import type { FileRouteAdapters } from './registry.js';
import { WG_OSS_KEY_PREFIX } from './wg-oss-adapter.js';

export interface LocateBlobsCursor {
  afterCreatedAt: string;
  afterId: string;
}

export interface LocateBlobsOptions {
  limit?: number;
  dryRun?: boolean;
  cursor?: LocateBlobsCursor | null;
}

export interface LocateBlobsResult {
  dryRun: boolean;
  scannedCount: number;
  locatedCount: number;
  ambiguousCount: number;
  missingCount: number;
  ambiguousKeys: string[];
  missingKeys: string[];
  nextCursor: LocateBlobsCursor | null;
}

interface UnlocatedBlobRow {
  id: string;
  storage_key: string;
  sha256: string | null;
  size_bytes: string;
  state: 'active' | 'orphaned';
  created_at: Date;
  any_multipart_etag: boolean;
}

function resolveCandidateAdapter(
  adapters: FileRouteAdapters,
  backend: StorageBackendRecord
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
 * Offline / administrative keyset-paginated locator for historical `fs_blobs` rows whose
 * `backend_id` is NULL (e.g. `objects/<aa>/<uuid>` rows backfilled before backend identity tracking).
 * Advances strictly via `(created_at, id)` keyset cursor so `missing` or `ambiguous` rows (whose
 * `backend_id` remains NULL) never starve subsequent rows or trigger $O(N^2)$ re-probing.
 */
export async function locateUnassignedBlobs(
  pool: Pool,
  adapters: FileRouteAdapters,
  options: LocateBlobsOptions = {}
): Promise<LocateBlobsResult> {
  const limit = Math.max(1, Math.min(options.limit ?? 200, 2000));
  const dryRun = Boolean(options.dryRun);
  const cursor = options.cursor ?? null;

  const backends = await listStorageBackends(pool);
  const wgBackend = backends.find((b) => b.kind === 'wg_oss') ?? null;
  const objBackends = backends
    .filter((b) => b.kind === 'posix' || b.kind === 's3')
    .map((backend) => ({ backend, adapter: resolveCandidateAdapter(adapters, backend) }))
    .filter((entry): entry is { backend: StorageBackendRecord; adapter: ManagedStorageAdapter } =>
      Boolean(entry.adapter)
    );

  const res = await pool.query<UnlocatedBlobRow>(
    `SELECT b.id,
            b.storage_key,
            b.sha256,
            b.size_bytes::text AS size_bytes,
            b.state,
            b.created_at,
            EXISTS (
              SELECT 1 FROM fs_file_versions v
              WHERE v.blob_id = b.id
                AND COALESCE(v.etag, '') ~ '^"[0-9a-fA-F]{32}-[0-9]+"$'
            ) AS any_multipart_etag
     FROM fs_blobs b
     WHERE b.backend_id IS NULL
       AND b.state IN ('active', 'orphaned')
       AND (
         $2::timestamptz IS NULL
         OR (b.created_at, b.id) > ($2::timestamptz, $3::uuid)
       )
     ORDER BY b.created_at ASC, b.id ASC
     LIMIT $1`,
    [limit, cursor?.afterCreatedAt ?? null, cursor?.afterId ?? null]
  );

  let locatedCount = 0;
  let ambiguousCount = 0;
  let missingCount = 0;
  const ambiguousKeys: string[] = [];
  const missingKeys: string[] = [];

  for (const row of res.rows) {
    if (row.storage_key.startsWith(WG_OSS_KEY_PREFIX)) {
      if (!wgBackend) {
        missingCount += 1;
        missingKeys.push(row.storage_key);
        continue;
      }
      if (!dryRun) {
        await assignBlobBackend(pool, row, wgBackend);
      }
      locatedCount += 1;
      continue;
    }

    const hits: StorageBackendRecord[] = [];
    for (const candidate of objBackends) {
      const st = await candidate.adapter.stat(row.storage_key).catch(() => ({ exists: false }));
      if (st.exists) {
        hits.push(candidate.backend);
      }
    }

    if (hits.length === 0) {
      missingCount += 1;
      missingKeys.push(row.storage_key);
      continue;
    }
    if (hits.length > 1) {
      ambiguousCount += 1;
      ambiguousKeys.push(row.storage_key);
      continue;
    }

    if (!dryRun) {
      await assignBlobBackend(pool, row, hits[0]!);
    }
    locatedCount += 1;
  }

  const lastRow = res.rows.at(-1);
  const nextCursor: LocateBlobsCursor | null =
    lastRow && res.rows.length === limit
      ? {
          afterCreatedAt:
            lastRow.created_at instanceof Date
              ? lastRow.created_at.toISOString()
              : String(lastRow.created_at),
          afterId: lastRow.id,
        }
      : null;

  return {
    dryRun,
    scannedCount: res.rows.length,
    locatedCount,
    ambiguousCount,
    missingCount,
    ambiguousKeys,
    missingKeys,
    nextCursor,
  };
}

async function assignBlobBackend(
  pool: Pool,
  row: UnlocatedBlobRow,
  backend: StorageBackendRecord
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const locked = await client.query<{ id: string; sha256: string | null; state: string }>(
      `SELECT id, sha256, state
       FROM fs_blobs
       WHERE id = $1::uuid AND backend_id IS NULL
       FOR UPDATE SKIP LOCKED`,
      [row.id]
    );
    if (!locked.rowCount) {
      await client.query('COMMIT');
      return;
    }

    const existingTarget = await client.query<{ id: string }>(
      `SELECT id FROM fs_blobs
       WHERE backend_id = $1::uuid AND storage_key = $2
       FOR UPDATE`,
      [backend.id, row.storage_key]
    );
    if (existingTarget.rows[0]) {
      const targetId = existingTarget.rows[0].id;
      await client.query(
        `UPDATE fs_file_versions SET blob_id = $1::uuid WHERE blob_id = $2::uuid`,
        [targetId, row.id]
      );
      await client.query(
        `INSERT INTO fs_blob_external_refs (blob_id, system, external_id, metadata)
         SELECT $1::uuid, system, external_id, metadata
         FROM fs_blob_external_refs WHERE blob_id = $2::uuid
         ON CONFLICT (blob_id, system, external_id) DO NOTHING`,
        [targetId, row.id]
      );
      await client.query(`DELETE FROM fs_blobs WHERE id = $1::uuid`, [row.id]);
      await client.query('COMMIT');
      return;
    }

    const trustedSha =
      backend.kind === 's3' && row.any_multipart_etag ? null : locked.rows[0]!.sha256;

    await client.query(
      `UPDATE fs_blobs
       SET backend_id = $2::uuid,
           sha256 = $3,
           canonical = CASE
             WHEN $3::text IS NOT NULL
                  AND state = 'active'
                  AND $4::text <> 'wg_oss'
                  AND NOT EXISTS (
                    SELECT 1 FROM fs_blobs c
                    WHERE c.backend_id = $2::uuid
                      AND c.sha256 = $3::text
                      AND c.size_bytes = $5::bigint
                      AND c.canonical
                      AND c.state = 'active'
                      AND c.id <> $1::uuid
                  )
             THEN true
             ELSE false
           END,
           updated_at = now()
       WHERE id = $1::uuid`,
      [row.id, backend.id, trustedSha, backend.kind, row.size_bytes]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
