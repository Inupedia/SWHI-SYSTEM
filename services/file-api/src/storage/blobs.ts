import type { ManagedStorageBackendKind } from '@swhi/system-contracts';
import type { Pool, PoolClient } from 'pg';
import type { S3StorageConfig } from './s3-adapter.js';
import { extractWgOssId } from './wg-oss-adapter.js';

export type DbQueryable = Pick<Pool, 'query'> | PoolClient;

export type StorageBackendState = 'active' | 'readonly' | 'retired';
export type BlobState = 'active' | 'orphaned' | 'deleting' | 'deleted' | 'destroyed';

export interface StorageBackendRecord {
  id: string;
  kind: ManagedStorageBackendKind;
  label: string;
  identityKey: string;
  configRef: Record<string, unknown>;
  state: StorageBackendState;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface BlobRecord {
  id: string;
  backendId: string | null;
  storageKey: string;
  sha256: string | null;
  sizeBytes: number;
  canonical: boolean;
  state: BlobState;
  orphanedAt: Date | null;
  deleteAttempts: number;
  nextRetryAt: Date | null;
  lastError: string | null;
  destroyedAt: Date | null;
  destroyedByUserId: string | null;
  destroyReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface StorageBackendRow {
  id: string;
  kind: ManagedStorageBackendKind;
  label: string;
  identity_key: string;
  config_ref: Record<string, unknown> | null;
  state: StorageBackendState;
  is_default?: boolean;
  created_at: Date;
  updated_at: Date;
}

interface BlobRow {
  id: string;
  backend_id: string | null;
  storage_key: string;
  sha256: string | null;
  size_bytes: string | number;
  canonical: boolean;
  state: BlobState;
  orphaned_at: Date | null;
  delete_attempts: number;
  next_retry_at: Date | null;
  last_error: string | null;
  destroyed_at: Date | null;
  destroyed_by_user_id: string | null;
  destroy_reason: string | null;
  created_at: Date;
  updated_at: Date;
}

function mapBackendRow(row: StorageBackendRow): StorageBackendRecord {
  return {
    id: row.id,
    kind: row.kind,
    label: row.label,
    identityKey: row.identity_key,
    configRef: row.config_ref ?? {},
    state: row.state,
    isDefault: Boolean(row.is_default),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapBlobRow(row: BlobRow): BlobRecord {
  return {
    id: row.id,
    backendId: row.backend_id,
    storageKey: row.storage_key,
    sha256: row.sha256,
    sizeBytes: Number(row.size_bytes),
    canonical: row.canonical,
    state: row.state,
    orphanedAt: row.orphaned_at,
    deleteAttempts: row.delete_attempts,
    nextRetryAt: row.next_retry_at,
    lastError: row.last_error,
    destroyedAt: row.destroyed_at,
    destroyedByUserId: row.destroyed_by_user_id,
    destroyReason: row.destroy_reason,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function buildBackendIdentityKey(
  kind: ManagedStorageBackendKind,
  s3?: Pick<S3StorageConfig, 'endpoint' | 'bucket'> | null
): string {
  if (kind === 'posix') return 'posix:default';
  if (kind === 'wg_oss') return 'wg_oss:default';
  if (!s3?.endpoint || !s3.bucket) {
    throw new Error('S3 backend identity requires endpoint and bucket');
  }
  const cleanEndpoint = s3.endpoint.trim().replace(/\/+$/, '').toLowerCase();
  return `s3:${cleanEndpoint}/${s3.bucket.trim()}`;
}

export function buildDefaultBackendLabel(
  kind: ManagedStorageBackendKind,
  s3?: Pick<S3StorageConfig, 'endpoint' | 'bucket'> | null,
  options?: { isPrimaryS3?: boolean }
): string {
  if (kind === 'posix') return '本地托管持久卷 (POSIX)';
  if (kind === 'wg_oss') return '企业网关应急存储 (wg-api)';
  let host = '';
  if (s3?.endpoint) {
    try {
      host = new URL(s3.endpoint).host;
    } catch {
      host = '';
    }
  }
  const bucket = s3?.bucket?.trim() || 'default';
  if (options?.isPrimaryS3) {
    return `平台默认主存储 (${host ? `${host} · ` : ''}${bucket})`;
  }
  return `部门直连 S3 (${host ? `${host} · ` : ''}${bucket})`;
}

export async function upsertStorageBackend(
  db: DbQueryable,
  input: {
    kind: ManagedStorageBackendKind;
    identityKey: string;
    label: string;
    configRef?: Record<string, unknown>;
    activate?: boolean;
    preserveOtherActive?: boolean;
    setAsDefault?: boolean;
    onlySetDefaultIfMissing?: boolean;
    actorUserId?: string | null;
  }
): Promise<StorageBackendRecord | null> {
  let shouldSetDefault =
    input.setAsDefault ?? (Boolean(input.activate) && !input.preserveOtherActive);
  if (input.onlySetDefaultIfMissing) {
    const existingDefault = await db.query<{ id: string }>(
      `SELECT id FROM fs_storage_backends WHERE is_default = true AND state = 'active' LIMIT 1`
    );
    shouldSetDefault = existingDefault.rowCount === 0 && Boolean(input.activate);
  }

  if (input.activate && !input.preserveOtherActive) {
    await db.query(
      `UPDATE fs_storage_backends sb
       SET state = 'readonly',
           is_default = false,
           updated_at = now()
       WHERE sb.state = 'active'
         AND sb.identity_key <> $1
         AND NOT EXISTS (SELECT 1 FROM fs_locations l WHERE l.storage_backend_id = sb.id)
         AND NOT EXISTS (SELECT 1 FROM fs_nodes n WHERE n.storage_backend_id = sb.id AND n.status = 'active')`,
      [input.identityKey]
    );
  }
  if (shouldSetDefault) {
    await db.query(
      `UPDATE fs_storage_backends
       SET is_default = false, updated_at = now()
       WHERE is_default = true AND identity_key <> $1`,
      [input.identityKey]
    );
  }

  const desiredState: StorageBackendState = input.activate ? 'active' : 'readonly';
  const res = await db.query<StorageBackendRow>(
    `INSERT INTO fs_storage_backends (
       kind, label, identity_key, config_ref, state, is_default, created_by_user_id, updated_at
     ) VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7::uuid, now())
     ON CONFLICT (identity_key) DO UPDATE SET
       label = EXCLUDED.label,
       config_ref = CASE
         WHEN $4::jsonb = '{}'::jsonb THEN fs_storage_backends.config_ref
         ELSE EXCLUDED.config_ref
       END,
       state = CASE
         WHEN $8::boolean THEN 'active'
         ELSE fs_storage_backends.state
       END,
       is_default = CASE
         WHEN $6::boolean THEN true
         ELSE fs_storage_backends.is_default
       END,
       updated_at = now()
     RETURNING *`,
    [
      input.kind,
      input.label,
      input.identityKey,
      JSON.stringify(input.configRef ?? {}),
      desiredState,
      Boolean(shouldSetDefault),
      input.actorUserId ?? null,
      Boolean(input.activate),
    ]
  );
  const mapped = res.rows[0] ? mapBackendRow(res.rows[0]) : null;
  const bucket = typeof mapped?.configRef?.bucket === 'string' ? mapped.configRef.bucket : null;
  if (mapped && input.activate && (bucket === 'swhi-datahub' || bucket === 'swhi-dev-datahub')) {
    await db
      .query(
        `UPDATE fs_locations
         SET storage_backend_id = COALESCE(storage_backend_id, $1::uuid),
             quota_bytes = COALESCE(quota_bytes, 536870912000)
         WHERE id = 'space.datahub'`,
        [mapped.id]
      )
      .catch(() => {});
  }
  return mapped;
}

export async function getActiveStorageBackend(
  db: DbQueryable
): Promise<StorageBackendRecord | null> {
  const res = await db.query<StorageBackendRow>(
    `SELECT * FROM fs_storage_backends WHERE state = 'active' ORDER BY is_default DESC, updated_at DESC LIMIT 1`
  );
  return res.rows[0] ? mapBackendRow(res.rows[0]) : null;
}

export async function getStorageBackendById(
  db: DbQueryable,
  backendId: string
): Promise<StorageBackendRecord | null> {
  const res = await db.query<StorageBackendRow>(
    `SELECT * FROM fs_storage_backends WHERE id = $1::uuid LIMIT 1`,
    [backendId]
  );
  return res.rows[0] ? mapBackendRow(res.rows[0]) : null;
}

export async function getStorageBackendByIdentity(
  db: DbQueryable,
  identityKey: string
): Promise<StorageBackendRecord | null> {
  const res = await db.query<StorageBackendRow>(
    `SELECT * FROM fs_storage_backends WHERE identity_key = $1 LIMIT 1`,
    [identityKey]
  );
  return res.rows[0] ? mapBackendRow(res.rows[0]) : null;
}

export async function listStorageBackends(db: DbQueryable): Promise<StorageBackendRecord[]> {
  const res = await db.query<StorageBackendRow>(
    `SELECT * FROM fs_storage_backends
     ORDER BY is_default DESC, (state = 'active') DESC, created_at ASC`
  );
  return res.rows.map(mapBackendRow);
}

/** Pre-write / publish dedup lookup locking (`FOR UPDATE`) a live blob on `(backendId, sha256, sizeBytes)`. */
export async function findReusableBlobOnBackend(
  db: DbQueryable,
  params: {
    backendId: string;
    sha256: string;
    sizeBytes: number;
    lock?: boolean;
  }
): Promise<BlobRecord | null> {
  const cleanSha = params.sha256.trim();
  if (!cleanSha) return null;
  const lockClause = params.lock === false ? '' : 'FOR UPDATE';
  const res = await db.query<BlobRow>(
    `SELECT *
     FROM fs_blobs
     WHERE backend_id = $1::uuid
       AND sha256 = $2
       AND size_bytes = $3
       AND state IN ('active', 'orphaned')
     ORDER BY canonical DESC, (state = 'active') DESC, created_at ASC
     LIMIT 1
     ${lockClause}`,
    [params.backendId, cleanSha, params.sizeBytes]
  );
  return res.rows[0] ? mapBlobRow(res.rows[0]) : null;
}

export async function recordOrphanedBlob(
  db: DbQueryable,
  params: {
    backendId: string | null;
    storageKey: string;
    sizeBytes: number;
    sha256?: string | null;
  }
): Promise<void> {
  const cleanSha = params.sha256?.trim() || null;
  if (params.backendId) {
    await db.query(
      `INSERT INTO fs_blobs (
         backend_id, storage_key, sha256, size_bytes, canonical, state, orphaned_at
       ) VALUES ($1::uuid, $2, $3, $4, false, 'orphaned', now())
       ON CONFLICT (backend_id, storage_key) WHERE backend_id IS NOT NULL DO NOTHING`,
      [params.backendId, params.storageKey, cleanSha, Math.max(0, params.sizeBytes)]
    );
    return;
  }
  await db.query(
    `INSERT INTO fs_blobs (
       backend_id, storage_key, sha256, size_bytes, canonical, state, orphaned_at
     ) VALUES (NULL, $1, $2, $3, false, 'orphaned', now())
     ON CONFLICT (storage_key) WHERE backend_id IS NULL DO NOTHING`,
    [params.storageKey, cleanSha, Math.max(0, params.sizeBytes)]
  );
}

/** Concurrency-safe content-addressed blob acquisition for `publishManagedUpload` (zero TX network I/O). */
export async function acquireOrCreateManagedBlob(
  db: DbQueryable,
  params: {
    backendId: string;
    storageKey: string;
    sha256: string | null;
    sizeBytes: number;
  }
): Promise<{ blob: BlobRecord; deduplicated: boolean }> {
  const cleanSha = params.sha256?.trim() || null;
  const wgOssId = extractWgOssId(params.storageKey);

  // wg-oss objects have distinct upstream Snowflake ossIds and external lifecycle semantics;
  // do not deduplicate across distinct wg-oss keys after upload, only register & protect them.
  if (!cleanSha || wgOssId) {
    const res = await db.query<BlobRow>(
      `INSERT INTO fs_blobs (
         backend_id, storage_key, sha256, size_bytes, canonical, state, orphaned_at
       ) VALUES ($1::uuid, $2, $3, $4, false, 'active', NULL)
       ON CONFLICT (backend_id, storage_key) WHERE backend_id IS NOT NULL DO UPDATE SET
         sha256 = COALESCE(EXCLUDED.sha256, fs_blobs.sha256),
         state = CASE
           WHEN fs_blobs.state = 'orphaned' THEN 'active'
           ELSE fs_blobs.state
         END,
         orphaned_at = CASE
           WHEN fs_blobs.state = 'orphaned' THEN NULL
           ELSE fs_blobs.orphaned_at
         END,
         updated_at = now()
       WHERE fs_blobs.state IN ('active', 'orphaned')
       RETURNING *`,
      [params.backendId, params.storageKey, cleanSha, params.sizeBytes]
    );
    const row = res.rows[0];
    if (!row) {
      throw new Error(`Blob ${params.storageKey} is in a non-live terminal state`);
    }
    return { blob: mapBlobRow(row), deduplicated: false };
  }

  // 1. Fast check & row lock on existing live blob on the same active backend
  const existing = await findReusableBlobOnBackend(db, {
    backendId: params.backendId,
    sha256: cleanSha,
    sizeBytes: params.sizeBytes,
    lock: true,
  });

  if (existing) {
    const reactivated = await db.query<BlobRow>(
      `UPDATE fs_blobs
       SET state = 'active',
           orphaned_at = NULL,
           next_retry_at = NULL,
           canonical = CASE
             WHEN canonical THEN true
             WHEN NOT EXISTS (
               SELECT 1 FROM fs_blobs c
               WHERE c.backend_id = $2::uuid
                 AND c.sha256 = $3
                 AND c.size_bytes = $4
                 AND c.canonical
                 AND c.state = 'active'
                 AND c.id <> $1::uuid
             ) THEN true
             ELSE false
           END,
           updated_at = now()
       WHERE id = $1::uuid
       RETURNING *`,
      [existing.id, params.backendId, cleanSha, params.sizeBytes]
    );
    const winner = mapBlobRow(reactivated.rows[0]!);
    const deduplicated = winner.storageKey !== params.storageKey;
    if (deduplicated) {
      await recordOrphanedBlob(db, {
        backendId: params.backendId,
        storageKey: params.storageKey,
        sizeBytes: params.sizeBytes,
        sha256: cleanSha,
      });
    }
    return { blob: winner, deduplicated };
  }

  // 2. Attempt atomic canonical insert; concurrent first upload blocks on index tuple and
  //    falls through cleanly with 0 rows instead of raising unique_violation.
  const inserted = await db.query<BlobRow>(
    `INSERT INTO fs_blobs (
       backend_id, storage_key, sha256, size_bytes, canonical, state
     ) VALUES ($1::uuid, $2, $3, $4, true, 'active')
     ON CONFLICT DO NOTHING
     RETURNING *`,
    [params.backendId, params.storageKey, cleanSha, params.sizeBytes]
  );
  if (inserted.rows[0]) {
    return { blob: mapBlobRow(inserted.rows[0]), deduplicated: false };
  }

  // 3. Lost concurrent canonical race (or same key already existed): lock the winning row.
  const winner = await findReusableBlobOnBackend(db, {
    backendId: params.backendId,
    sha256: cleanSha,
    sizeBytes: params.sizeBytes,
    lock: true,
  });
  if (!winner) {
    throw new Error(`Unable to resolve canonical blob for sha256=${cleanSha}`);
  }
  const deduplicated = winner.storageKey !== params.storageKey;
  if (deduplicated) {
    await recordOrphanedBlob(db, {
      backendId: params.backendId,
      storageKey: params.storageKey,
      sizeBytes: params.sizeBytes,
      sha256: cleanSha,
    });
  }
  return { blob: winner, deduplicated };
}

export async function registerBlobExternalRef(
  db: DbQueryable,
  params: {
    blobId: string;
    system: string;
    externalId: string;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  const cleanSystem = params.system.trim();
  const cleanExternalId = params.externalId.trim();
  if (!cleanSystem || !cleanExternalId) return;
  await db.query(
    `INSERT INTO fs_blob_external_refs (blob_id, system, external_id, metadata)
     VALUES ($1::uuid, $2, $3, $4::jsonb)
     ON CONFLICT (blob_id, system, external_id) DO NOTHING`,
    [params.blobId, cleanSystem, cleanExternalId, JSON.stringify(params.metadata ?? {})]
  );
}

export async function registerExternalRefByStorageKey(
  db: DbQueryable,
  params: {
    storageKey: string;
    system: string;
    externalId: string;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  const cleanSystem = params.system.trim();
  const cleanExternalId = params.externalId.trim();
  if (!cleanSystem || !cleanExternalId) return;
  await db.query(
    `INSERT INTO fs_blob_external_refs (blob_id, system, external_id, metadata)
     SELECT b.id, $2, $3, $4::jsonb
     FROM fs_blobs b
     WHERE b.storage_key = $1
       AND b.state IN ('active', 'orphaned')
     ON CONFLICT (blob_id, system, external_id) DO NOTHING`,
    [params.storageKey, cleanSystem, cleanExternalId, JSON.stringify(params.metadata ?? {})]
  );
}
