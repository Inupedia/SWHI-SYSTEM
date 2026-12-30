import type {
  AdminBlobLookupItem,
  AdminDestroyBlobResult,
  ManagedStorageBackendKind,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import { runWithStorageActorContext } from './actor-context.js';
import { StorageError } from './adapter.js';
import { resolveBackendAdapterForBlob } from './blob-gc.js';
import { mapBlobRow, type StorageBackendRecord, type StorageBackendState } from './blobs.js';
import type { FileRouteAdapters } from './registry.js';
import { WG_OSS_KEY_PREFIX } from './wg-oss-adapter.js';

const UUID_QUERY_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX_PREFIX_RE = /^[0-9a-f]{6,64}$/i;

function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, '\\$&');
}

export async function lookupManagedBlobs(
  pool: Pool,
  rawQuery: string
): Promise<AdminBlobLookupItem[]> {
  const q = rawQuery.trim();
  if (q.length < 2) return [];
  const isUuid = UUID_QUERY_RE.test(q);
  const isHex = HEX_PREFIX_RE.test(q);
  const namePattern = `%${escapeLike(q)}%`;
  const shaPattern = isHex ? `${q.toLowerCase()}%` : null;

  const res = await pool.query<{
    blob_id: string;
    state: AdminBlobLookupItem['state'];
    backend_label: string | null;
    size_bytes: string;
    sha256: string | null;
    version_count: string;
    protected_version_count: string;
    sample_names: string[] | null;
  }>(
    `SELECT b.id AS blob_id,
            b.state,
            sb.label AS backend_label,
            b.size_bytes::text AS size_bytes,
            b.sha256,
            COUNT(DISTINCT v.id)::text AS version_count,
            COUNT(DISTINCT v.id) FILTER (
              WHERE v.retention_state IN ('pinned_submission', 'archived')
            )::text AS protected_version_count,
            ARRAY(
              SELECT DISTINCT n2.name
              FROM fs_file_versions v2
              JOIN fs_nodes n2 ON n2.id = v2.node_id
              WHERE v2.blob_id = b.id
              ORDER BY n2.name ASC
              LIMIT 4
            ) AS sample_names
     FROM fs_blobs b
     LEFT JOIN fs_storage_backends sb ON sb.id = b.backend_id
     LEFT JOIN fs_file_versions v ON v.blob_id = b.id
     LEFT JOIN fs_nodes n ON n.id = v.node_id
     WHERE (
       ($1::uuid IS NOT NULL AND (b.id = $1::uuid OR n.id = $1::uuid OR v.id = $1::uuid))
       OR ($2::text IS NOT NULL AND b.sha256 ILIKE $2::text)
       OR n.name ILIKE $3::text ESCAPE '\\'
     )
     GROUP BY b.id, sb.label
     ORDER BY (b.state = 'active') DESC, b.updated_at DESC
     LIMIT 10`,
    [isUuid ? q : null, shaPattern, namePattern]
  );

  return res.rows.map((row) => ({
    blobId: row.blob_id,
    state: row.state,
    backendLabel: row.backend_label,
    sizeBytes: Number(row.size_bytes),
    sha256: row.sha256,
    versionCount: Number(row.version_count),
    protectedVersionCount: Number(row.protected_version_count),
    sampleFileNames: row.sample_names ?? [],
  }));
}

export interface DestroyManagedBlobParams {
  blobId: string;
  reason: string;
  overrideRetention?: boolean;
  actorUserId?: string | null;
  actorLogin?: string | null;
  requestId?: string;
}

/**
 * Compliance physical destruction (`POST /api/v1/admin/storage/blobs/:id/destroy`, ADR-034):
 *  1. Atomically blocks destruction if any referencing version is protected by formal submission
 *     retention (`pinned_submission` / `archived` / active submission link) unless `overrideRetention`
 *     is explicitly confirmed.
 *  2. Marks `fs_blobs.state = 'destroyed'` so every read gate immediately returns `410 BLOB_DESTROYED`,
 *     revokes active grants exclusively tied to destroyed versions/nodes, and records immutable audit.
 *  3. Immediately deletes physical object (and upstream `wg-oss/<ossId>` external refs when applicable);
 *     if storage is temporarily unreachable, schedules exponential retry in `blob-gc` while preserving
 *     `state = 'destroyed'`.
 */
export async function destroyManagedBlob(
  pool: Pool,
  adapters: FileRouteAdapters,
  params: DestroyManagedBlobParams
): Promise<AdminDestroyBlobResult> {
  const cleanReason = params.reason.trim();
  if (cleanReason.length < 2) {
    throw new StorageError('CONFLICT', '必须填写合规销毁原因', 400);
  }

  let storageKey = '';
  let sizeBytes = 0;
  let deleteAttempts = 0;
  let backend: StorageBackendRecord | null = null;
  let affectedVersions = 0;
  let externalRefRows: Array<{ system: string; external_id: string }> = [];
  let inFlightResumables: Array<{
    id: string;
    mode: string;
    storage_key: string | null;
    storage_upload_id: string | null;
  }> = [];

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const blobRes = await client.query(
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
       LEFT JOIN fs_storage_backends sb ON sb.id = b.backend_id
       WHERE b.id = $1::uuid
       FOR UPDATE OF b`,
      [params.blobId]
    );
    const raw = blobRes.rows[0];
    if (!raw) {
      throw new StorageError('NOT_FOUND', '目标物理对象不存在', 404);
    }

    const blob = mapBlobRow(raw);
    storageKey = blob.storageKey;
    sizeBytes = blob.sizeBytes;
    deleteAttempts = blob.deleteAttempts;

    if (raw.backend_id && raw.backend_kind && raw.backend_identity_key) {
      backend = {
        id: raw.backend_id as string,
        kind: raw.backend_kind as ManagedStorageBackendKind,
        label: (raw.backend_label as string) || raw.backend_identity_key,
        identityKey: raw.backend_identity_key as string,
        configRef: (raw.backend_config_ref as Record<string, unknown> | null) ?? {},
        state: (raw.backend_state as StorageBackendState) || 'readonly',
        isDefault: Boolean(raw.backend_is_default),
        createdAt: (raw.backend_created_at as Date) ?? new Date(),
        updatedAt: (raw.backend_updated_at as Date) ?? new Date(),
      };
    }

    const retentionCheck = await client.query<{ protected_count: string }>(
      `SELECT COUNT(*)::text AS protected_count
       FROM fs_file_versions v
       WHERE v.blob_id = $1::uuid
         AND (
           v.retention_state IN ('pinned_submission', 'archived')
           OR EXISTS (
             SELECT 1 FROM fs_submission_holds h
             WHERE h.version_id = v.id
               AND (h.status = 'confirmed' OR (h.status = 'pending' AND h.expires_at > now()))
           )
           OR EXISTS (
             SELECT 1 FROM fs_resource_links rl
             WHERE rl.version_id = v.id AND rl.purpose = 'submission'
           )
         )`,
      [params.blobId]
    );
    const protectedCount = Number(retentionCheck.rows[0]?.protected_count ?? 0);
    if (protectedCount > 0 && !params.overrideRetention) {
      throw new StorageError(
        'CONFLICT',
        `该物理对象关联 ${protectedCount} 个正式提资或归档保留版本，默认禁止销毁；确需强制销毁请勾选覆盖提资保留`,
        409
      );
    }

    const verRes = await client.query<{ id: string; node_id: string }>(
      `SELECT id, node_id FROM fs_file_versions WHERE blob_id = $1::uuid`,
      [params.blobId]
    );
    affectedVersions = verRes.rows.length;
    const versionIds = verRes.rows.map((r) => r.id);
    const candidateNodeIds = [...new Set(verRes.rows.map((r) => r.node_id))];

    const extRes = await client.query<{ system: string; external_id: string }>(
      `SELECT system, external_id FROM fs_blob_external_refs WHERE blob_id = $1::uuid ORDER BY system, external_id`,
      [params.blobId]
    );
    externalRefRows = extRes.rows;

    const resumableRes = await client.query<{
      id: string;
      mode: string;
      storage_key: string | null;
      storage_upload_id: string | null;
    }>(
      `DELETE FROM fs_resumable_uploads
       WHERE storage_key = $1 AND completed_node_id IS NULL
       RETURNING id, mode, storage_key, storage_upload_id`,
      [storageKey]
    );
    inFlightResumables = resumableRes.rows;

    await client.query(
      `UPDATE fs_blobs
       SET state = 'destroyed',
           canonical = false,
           orphaned_at = NULL,
           destroyed_at = COALESCE(destroyed_at, now()),
           destroyed_by_user_id = COALESCE($2::uuid, destroyed_by_user_id),
           destroy_reason = $3,
           updated_at = now()
       WHERE id = $1::uuid`,
      [params.blobId, params.actorUserId ?? null, cleanReason]
    );

    if (versionIds.length > 0) {
      await client.query(
        `UPDATE fs_grants
         SET revoked_at = now(),
             revoked_by_user_id = $2::uuid
         WHERE version_id = ANY($1::uuid[])
           AND revoked_at IS NULL`,
        [versionIds, params.actorUserId ?? null]
      );
    }

    if (candidateNodeIds.length > 0) {
      await client.query(
        `UPDATE fs_grants g
         SET revoked_at = now(),
             revoked_by_user_id = $2::uuid
         WHERE g.resource_id = ANY($1::uuid[])
           AND g.version_id IS NULL
           AND g.revoked_at IS NULL
           AND NOT EXISTS (
             SELECT 1
             FROM fs_file_versions v
             JOIN fs_blobs b ON b.id = v.blob_id
             WHERE v.node_id = g.resource_id
               AND b.state <> 'destroyed'
           )`,
        [candidateNodeIds, params.actorUserId ?? null]
      );
    }

    await client.query(
      `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
       VALUES ($1::uuid, $2, 'files.blob.destroy', 'blob', $3, 'initiated', $4, $5::jsonb)`,
      [
        params.actorUserId ?? null,
        params.actorLogin ?? 'platform_admin',
        params.blobId,
        params.requestId ?? null,
        JSON.stringify({
          reason: cleanReason,
          overrideRetention: Boolean(params.overrideRetention),
          storageKey,
          backendId: backend?.id ?? null,
          backendIdentity: backend?.identityKey ?? null,
          sizeBytes,
          affectedVersions,
          externalRefs: externalRefRows,
        }),
      ]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  const resolvedTargetAdapter = backend
    ? resolveBackendAdapterForBlob(adapters, backend)
    : adapters.managed;
  const stagingCleanupAdapter = resolvedTargetAdapter ?? adapters.managed;

  // Abort & purge any matching in-flight staging artifacts outside DB transaction
  for (const row of inFlightResumables) {
    if (row.mode === 'multipart') {
      await stagingCleanupAdapter
        .abortMultipartUpload(row.id, row.storage_key, row.storage_upload_id)
        .catch(() => {});
    }
    await stagingCleanupAdapter.removeResumableUpload(row.id).catch(() => {});
  }

  const runInActorCtx = async <T>(fn: () => Promise<T>): Promise<T> => {
    if (params.actorUserId) {
      return runWithStorageActorContext(
        { userId: params.actorUserId, userLogin: params.actorLogin ?? undefined },
        fn
      );
    }
    return fn();
  };

  let physicalDeleted = false;
  let queuedForRetry = false;
  let destroyErrMessage: string | null = null;

  try {
    await runInActorCtx(async () => {
      if (!resolvedTargetAdapter) {
        throw new Error('Target storage backend adapter is not configured');
      }
      await resolvedTargetAdapter.deleteObject(storageKey);
    });
    physicalDeleted = true;
  } catch (err) {
    queuedForRetry = true;
    destroyErrMessage =
      err instanceof Error ? err.message.slice(0, 500) : String(err).slice(0, 500);
  }

  const externalRefResults: AdminDestroyBlobResult['externalRefs'] = [];
  for (const ext of externalRefRows) {
    let upstreamDeleted = false;
    if (storageKey === `${WG_OSS_KEY_PREFIX}${ext.external_id}` && physicalDeleted) {
      upstreamDeleted = true;
    } else if (
      (ext.system === 'wg_oss' || ext.system === 'ruoyi_legacy' || ext.system === 'internal_bridge') &&
      adapters.dynamicManaged
    ) {
      const wgAdapter = adapters.dynamicManaged.getAdapterForBackendRecord({
        id: '00000000-0000-4000-8000-000000000000',
        kind: 'wg_oss',
        identityKey: 'wg_oss:default',
        configRef: {},
      });
      if (wgAdapter) {
        try {
          await runInActorCtx(() => wgAdapter.deleteObject(`${WG_OSS_KEY_PREFIX}${ext.external_id}`));
          upstreamDeleted = true;
        } catch {
          upstreamDeleted = false;
        }
      }
    }
    externalRefResults.push({
      system: ext.system,
      externalId: ext.external_id,
      upstreamDeleted,
    });
  }

  if (physicalDeleted) {
    await pool
      .query(
        `UPDATE fs_blobs
         SET last_error = NULL,
             next_retry_at = NULL,
             updated_at = now()
         WHERE id = $1::uuid`,
        [params.blobId]
      )
      .catch(() => {});
  } else {
    const nextAttempt = deleteAttempts + 1;
    await pool
      .query(
        `UPDATE fs_blobs
         SET delete_attempts = $2,
             last_error = $3,
             next_retry_at = now() + interval '30 seconds',
             updated_at = now()
         WHERE id = $1::uuid`,
        [params.blobId, nextAttempt, destroyErrMessage]
      )
      .catch(() => {});
  }

  await pool
    .query(
      `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
       VALUES ($1::uuid, $2, 'files.blob.destroy', 'blob', $3, $4, $5, $6::jsonb)`,
      [
        params.actorUserId ?? null,
        params.actorLogin ?? 'platform_admin',
        params.blobId,
        physicalDeleted ? 'success' : 'retry_queued',
        params.requestId ?? null,
        JSON.stringify({
          reason: cleanReason,
          physicalDeleted,
          queuedForRetry,
          error: destroyErrMessage,
          externalRefs: externalRefResults,
        }),
      ]
    )
    .catch(() => {});

  return {
    blobId: params.blobId,
    state: 'destroyed',
    physicalDeleted,
    queuedForRetry,
    affectedVersions,
    externalRefs: externalRefResults,
  };
}
