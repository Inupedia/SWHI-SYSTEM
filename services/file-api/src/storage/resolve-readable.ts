import type { ManagedStorageBackendKind } from '@swhi/system-contracts';
import { StorageError, type StorageAdapter } from './adapter.js';
import type { BlobState, DbQueryable, StorageBackendRecord, StorageBackendState } from './blobs.js';
import { resolveAdapter, type FileRouteAdapters } from './registry.js';
import { subtreeSql } from './tree.js';

export interface ReadableTargetInput {
  db: DbQueryable;
  adapters: FileRouteAdapters;
  locationAdapterKind: string;
  locationId: string;
  storageKey: string;
  nodeId?: string;
  versionId?: string | null;
  versionNumber?: number;
}

export interface ResolvedReadableStorage {
  adapter: StorageAdapter;
  storageKey: string;
  blobId: string | null;
  backendId: string | null;
  blobState: BlobState | null;
}

interface JoinedReadableBlobRow {
  blob_id: string;
  storage_key: string;
  blob_state: BlobState;
  destroy_reason: string | null;
  backend_id: string | null;
  backend_kind: ManagedStorageBackendKind | null;
  backend_label: string | null;
  backend_identity_key: string | null;
  backend_config_ref: Record<string, unknown> | null;
  backend_state: StorageBackendState | null;
  backend_created_at: Date | null;
  backend_updated_at: Date | null;
}

async function queryBlobForTarget(
  db: DbQueryable,
  input: Pick<ReadableTargetInput, 'storageKey' | 'nodeId' | 'versionId' | 'versionNumber'>
): Promise<JoinedReadableBlobRow | null> {
  const selectCols = `
    b.id AS blob_id,
    b.storage_key,
    b.state AS blob_state,
    b.destroy_reason,
    b.backend_id,
    sb.kind AS backend_kind,
    sb.label AS backend_label,
    sb.identity_key AS backend_identity_key,
    sb.config_ref AS backend_config_ref,
    sb.state AS backend_state,
    sb.created_at AS backend_created_at,
    sb.updated_at AS backend_updated_at
  `;

  if (input.versionId) {
    const res = await db.query<JoinedReadableBlobRow>(
      `SELECT ${selectCols}
       FROM fs_file_versions v
       JOIN fs_blobs b ON b.id = v.blob_id
       LEFT JOIN fs_storage_backends sb ON sb.id = b.backend_id
       WHERE v.id = $1::uuid
       LIMIT 1`,
      [input.versionId]
    );
    if (res.rows[0]) return res.rows[0];
  } else if (input.nodeId && input.versionNumber !== undefined) {
    const res = await db.query<JoinedReadableBlobRow>(
      `SELECT ${selectCols}
       FROM fs_file_versions v
       JOIN fs_blobs b ON b.id = v.blob_id
       LEFT JOIN fs_storage_backends sb ON sb.id = b.backend_id
       WHERE v.node_id = $1::uuid AND v.version = $2
       LIMIT 1`,
      [input.nodeId, input.versionNumber]
    );
    if (res.rows[0]) return res.rows[0];
  } else if (input.nodeId) {
    const res = await db.query<JoinedReadableBlobRow>(
      `SELECT ${selectCols}
       FROM fs_file_versions v
       JOIN fs_blobs b ON b.id = v.blob_id
       LEFT JOIN fs_storage_backends sb ON sb.id = b.backend_id
       WHERE v.node_id = $1::uuid
       ORDER BY v.version DESC
       LIMIT 1`,
      [input.nodeId]
    );
    if (res.rows[0]) return res.rows[0];
  }

  const byKey = await db.query<JoinedReadableBlobRow>(
    `SELECT ${selectCols}
     FROM fs_blobs b
     LEFT JOIN fs_storage_backends sb ON sb.id = b.backend_id
     WHERE b.storage_key = $1
     ORDER BY (b.state = 'destroyed') DESC,
              (b.state = 'active') DESC,
              (b.state = 'orphaned') DESC,
              b.updated_at DESC
     LIMIT 1`,
    [input.storageKey]
  );
  return byKey.rows[0] ?? null;
}

function assertLiveBlobState(state: BlobState | null | undefined): void {
  if (state === 'destroyed') {
    throw new StorageError('BLOB_DESTROYED', '该文件已按规定销毁，不再提供访问', 410);
  }
  if (state === 'deleted' || state === 'deleting') {
    throw new StorageError('NOT_FOUND', 'Stored file object is no longer available', 404);
  }
}

/**
 * Verifies inside a write transaction (copy, save-to-personal, version restore, FileRef creation)
 * that no target blob is in a terminal `destroyed` / `deleted` state, with zero network I/O.
 */
export async function assertBlobLiveForMutation(
  db: DbQueryable,
  target: {
    blobId?: string | null;
    versionId?: string | null;
    nodeId?: string;
    versionNumber?: number;
    subtreeRootId?: string;
  }
): Promise<void> {
  if (target.blobId) {
    const res = await db.query<{ state: BlobState }>(
      `SELECT state FROM fs_blobs WHERE id = $1::uuid LIMIT 1`,
      [target.blobId]
    );
    assertLiveBlobState(res.rows[0]?.state);
    return;
  }

  if (target.versionId) {
    const res = await db.query<{ state: BlobState }>(
      `SELECT b.state
       FROM fs_file_versions v
       JOIN fs_blobs b ON b.id = v.blob_id
       WHERE v.id = $1::uuid
       LIMIT 1`,
      [target.versionId]
    );
    assertLiveBlobState(res.rows[0]?.state);
    return;
  }

  if (target.nodeId && target.versionNumber !== undefined) {
    const res = await db.query<{ state: BlobState }>(
      `SELECT b.state
       FROM fs_file_versions v
       JOIN fs_blobs b ON b.id = v.blob_id
       WHERE v.node_id = $1::uuid AND v.version = $2
       LIMIT 1`,
      [target.nodeId, target.versionNumber]
    );
    assertLiveBlobState(res.rows[0]?.state);
    return;
  }

  if (target.nodeId) {
    const res = await db.query<{ state: BlobState }>(
      `SELECT b.state
       FROM fs_file_versions v
       JOIN fs_blobs b ON b.id = v.blob_id
       WHERE v.node_id = $1::uuid
       ORDER BY v.version DESC
       LIMIT 1`,
      [target.nodeId]
    );
    assertLiveBlobState(res.rows[0]?.state);
    return;
  }

  if (target.subtreeRootId) {
    const res = await db.query<{ state: BlobState }>(
      `${subtreeSql}
       SELECT b.state
       FROM subtree s
       JOIN fs_nodes n ON n.id = s.id AND n.kind = 'file' AND n.status IN ('active', 'detached')
       JOIN fs_file_versions v ON v.node_id = n.id AND v.version = n.version
       JOIN fs_blobs b ON b.id = v.blob_id
       WHERE b.state IN ('destroyed', 'deleted', 'deleting')
       ORDER BY (b.state = 'destroyed') DESC
       LIMIT 1`,
      [target.subtreeRootId]
    );
    assertLiveBlobState(res.rows[0]?.state);
  }
}

/**
 * Boolean liveness probe for `watchFileStream` periodic revalidation so active multi-GiB downloads
 * and previews terminate within 5s of an administrative compliance blob destruction.
 */
export async function isTargetBlobLive(
  db: DbQueryable,
  target: Parameters<typeof assertBlobLiveForMutation>[1]
): Promise<boolean> {
  try {
    await assertBlobLiveForMutation(db, target);
    return true;
  } catch (err) {
    if (err instanceof StorageError) return false;
    throw err;
  }
}

/**
 * Single unified fail-closed read gate (`resolveReadable`) for all file content, preview, archive,
 * extraction, and reference-resolution endpoints (ADR-034):
 *  1. Enforces `blob.state` lifecycle (`destroyed` -> 410 BLOB_DESTROYED, `deleted`/`deleting` -> 404).
 *  2. Routes directly to the blob's registered `backend_id` adapter when known, eliminating
 *     blind multi-backend `HEAD` probing and keeping historical S3 buckets readable after switches.
 */
export async function resolveReadableTarget(
  input: ReadableTargetInput
): Promise<ResolvedReadableStorage> {
  if (input.locationAdapterKind !== 'managed_posix') {
    return {
      adapter: resolveAdapter(input.locationAdapterKind, input.locationId, input.adapters),
      storageKey: input.storageKey,
      blobId: null,
      backendId: null,
      blobState: null,
    };
  }

  const blobRow = await queryBlobForTarget(input.db, input);
  if (!blobRow) {
    return {
      adapter: resolveAdapter(input.locationAdapterKind, input.locationId, input.adapters),
      storageKey: input.storageKey,
      blobId: null,
      backendId: null,
      blobState: null,
    };
  }

  assertLiveBlobState(blobRow.blob_state);

  const effectiveKey = blobRow.storage_key || input.storageKey;

  if (
    blobRow.backend_id &&
    blobRow.backend_kind &&
    blobRow.backend_identity_key &&
    input.adapters.dynamicManaged
  ) {
    const backendRec: Pick<StorageBackendRecord, 'id' | 'kind' | 'identityKey' | 'configRef'> = {
      id: blobRow.backend_id,
      kind: blobRow.backend_kind,
      identityKey: blobRow.backend_identity_key,
      configRef: blobRow.backend_config_ref ?? {},
    };
    const directAdapter = input.adapters.dynamicManaged.getAdapterForBackendRecord(backendRec);
    if (directAdapter) {
      return {
        adapter: directAdapter,
        storageKey: effectiveKey,
        blobId: blobRow.blob_id,
        backendId: blobRow.backend_id,
        blobState: blobRow.blob_state,
      };
    }
  }

  return {
    adapter: resolveAdapter(input.locationAdapterKind, input.locationId, input.adapters),
    storageKey: effectiveKey,
    blobId: blobRow.blob_id,
    backendId: blobRow.backend_id,
    blobState: blobRow.blob_state,
  };
}
