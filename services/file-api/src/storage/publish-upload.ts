import type { PoolClient } from 'pg';
import { checkNodeAccess, resolveLocationPermission } from '../auth/scope.js';
import type { AuthenticatedFileSession } from '../auth/session.js';
import { enqueueOutboxEvent, type OutboxRecordRow } from '../events/outbox.js';
import { matchesIfMatch } from '../http/idempotency.js';
import { StorageError, type StoredObjectResult } from './adapter.js';
import {
  acquireOrCreateManagedBlob,
  getActiveStorageBackend,
  getStorageBackendById,
  getStorageBackendByIdentity,
} from './blobs.js';
import { propagateUpstreamVersionChange } from './dependencies.js';
import { assertDestinationStorageQuotas } from './destination-backend.js';
import { assertEditLockAllowsMutation } from './edit-locks.js';
import { extractExtension, inferMimeType } from './mime.js';
import type { StorageQuotaLimits } from './quota.js';
import { availableSiblingName, lockFileLocation } from './tree.js';
import { appendFileRevision } from './versions.js';
import { WG_OSS_KEY_PREFIX } from './wg-oss-adapter.js';

export interface UploadDestination {
  locationId: string;
  parentId: string | null;
  replaceId?: string | null;
  ifMatch?: string;
  lockToken?: string;
}

export async function getUploadDestination(
  db: PoolClient,
  session: AuthenticatedFileSession,
  destination: UploadDestination
): Promise<{
  parentPath: string;
  category: string;
  replacementName?: string;
  replacementEtag?: string | null;
  replacementOwnerUserId?: string | null;
  replacementOwnerLogin?: string;
} | null> {
  const { locationId, parentId, replaceId, ifMatch, lockToken } = destination;
  const current = await resolveLocationPermission(db, session.user, locationId);
  if (
    current.location?.adapterKind !== 'managed_posix' ||
    current.location.readOnly ||
    current.permission === 'none' ||
    (!parentId && current.permission !== 'write' && current.permission !== 'admin')
  ) {
    return null;
  }
  let parentPath = '';
  if (parentId) {
    const parent = await checkNodeAccess(db, session.user, parentId, 'upload');
    if (
      !parent.allowed ||
      parent.node?.kind !== 'folder' ||
      parent.node.status !== 'active' ||
      parent.node.location_id !== locationId
    ) {
      return null;
    }
    parentPath = parent.node.virtual_path;
  }
  if (!replaceId) return { parentPath, category: current.location.category };
  const existing = await checkNodeAccess(db, session.user, replaceId, 'edit');
  if (
    !existing.allowed ||
    existing.node?.kind !== 'file' ||
    existing.node.status !== 'active' ||
    existing.node.location_id !== locationId ||
    existing.node.parent_id !== parentId
  ) {
    return null;
  }
  // Enforce CAD/WPS exclusive edit lock (and strict If-Match when locked)
  await assertEditLockAllowsMutation(db, {
    nodeId: replaceId,
    actor: session.user,
    lockToken,
    ifMatch,
    currentEtag: existing.node.etag,
  });

  if (!matchesIfMatch(ifMatch, existing.node.etag)) {
    throw new StorageError('CONFLICT', 'If-Match ETag does not match current resource version', 409);
  }
  return {
    parentPath,
    category: current.location.category,
    replacementName: existing.node.name,
    replacementEtag: existing.node.etag,
    replacementOwnerUserId: existing.node.owner_user_id ?? null,
    replacementOwnerLogin: existing.node.owner_login,
  };
}

export async function publishManagedUpload(
  db: PoolClient,
  session: AuthenticatedFileSession,
  id: string,
  target: UploadDestination & {
    name: string;
    mime: string;
    conflict: 'fail' | 'keepBoth';
    quota?: StorageQuotaLimits;
    explicitBackendId?: string | null;
    inheritedPolicy?: {
      sensitivityLevel: 'public' | 'internal' | 'controlled';
      noExternalShare: boolean;
      maxAccessTier: 'full' | 'download_watermarked' | 'preview_only' | 'preview_only_timed';
    };
  },
  stored: StoredObjectResult,
  requestId: string,
  outboxSink?: Array<OutboxRecordRow | null>
): Promise<string | null> {
  const { locationId, parentId, replaceId } = target;

  await lockFileLocation(db, locationId);
  const permission = await getUploadDestination(db, session, target);
  if (!permission) return null;

  await assertDestinationStorageQuotas(db, target.quota, {
    locationId,
    parentId,
    locationCategory: permission.category,
    ownerUserId: permission.replacementOwnerUserId ?? session.user.id,
    incomingBytes: stored.sizeBytes,
    replaceNodeId: replaceId ?? null,
  });

  // Content-addressed blob registration & deduplication on the target storage backend.
  // Serialized per-(backend_id, sha256, size_bytes) via ON CONFLICT + row lock with zero network I/O.
  let effectiveStorageKey = stored.storageKey;
  let effectiveBlobId: string | null = null;
  const targetBackend = stored.storageKey.startsWith(WG_OSS_KEY_PREFIX)
    ? await getStorageBackendByIdentity(db, 'wg_oss:default')
    : target.explicitBackendId
      ? (await getStorageBackendById(db, target.explicitBackendId).catch(() => null)) ??
        (await getActiveStorageBackend(db))
      : await getActiveStorageBackend(db);
  if (targetBackend) {
    const acquired = await acquireOrCreateManagedBlob(db, {
      backendId: targetBackend.id,
      storageKey: stored.storageKey,
      sha256: stored.sha256,
      sizeBytes: stored.sizeBytes,
    });
    effectiveStorageKey = acquired.blob.storageKey;
    effectiveBlobId = acquired.blob.id;
  }

  let name = target.name;
  let publishedVersionId: string | null = null;
  let publishedVersion = 1;

  if (replaceId && permission.replacementName) {
    name = permission.replacementName;
    if (extractExtension(name) !== extractExtension(target.name)) {
      throw new StorageError('RESOURCE_CHANGED', 'The version must use the original file extension', 409);
    }
    const createdRev = await appendFileRevision(
      db,
      replaceId,
      { id: session.user.id, login: session.user.login },
      {
        blob_id: effectiveBlobId,
        storage_key: effectiveStorageKey,
        size_bytes: stored.sizeBytes,
        sha256: stored.sha256,
        etag: stored.etag,
        mime_type: inferMimeType(name, target.mime),
      }
    );
    publishedVersionId = createdRev.versionId || null;
    publishedVersion = createdRev.version;

    // Propagate upstream version change to downstream engineering dependencies inside the same transaction
    if (publishedVersionId) {
      const impact = await propagateUpstreamVersionChange(db, {
        upstreamNodeId: replaceId,
        newVersionId: publishedVersionId,
        newVersion: publishedVersion,
        actorUserId: session.user.id,
        locationId,
        locationCategory: permission.category,
        ownerUserId: permission.replacementOwnerUserId ?? session.user.id,
        ownerLogin: permission.replacementOwnerLogin ?? session.user.login,
        parentId,
      });
      if (impact.outboxRow && outboxSink) {
        outboxSink.push(impact.outboxRow);
      }
    }
  } else {
    if (target.conflict === 'keepBoth') {
      name = await availableSiblingName(
        db,
        {
          locationId,
          parentId,
          owner:
            permission.category === 'personal' || permission.category === 'chat'
              ? { userId: session.user.id, login: session.user.login }
              : null,
        },
        name,
        true
      );
    }
    if (target.inheritedPolicy) {
      await db.query(
        `INSERT INTO fs_nodes (
           id, location_id, parent_id, kind, name, virtual_path, storage_key,
           mime_type, extension, size_bytes, sha256, etag, owner_login, owner_user_id,
           sensitivity_level, no_external_share, max_access_tier
         )
         VALUES ($1,$2,$3,'file',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
        [
          id,
          locationId,
          parentId,
          name,
          `${permission.parentPath}/${name}`,
          effectiveStorageKey,
          inferMimeType(name, target.mime),
          extractExtension(name),
          stored.sizeBytes,
          stored.sha256,
          stored.etag,
          session.user.login,
          session.user.id,
          target.inheritedPolicy.sensitivityLevel,
          target.inheritedPolicy.noExternalShare,
          target.inheritedPolicy.maxAccessTier,
        ]
      );
    } else {
      await db.query(
        `INSERT INTO fs_nodes (id, location_id, parent_id, kind, name, virtual_path, storage_key,
           mime_type, extension, size_bytes, sha256, etag, owner_login, owner_user_id)
         VALUES ($1,$2,$3,'file',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [
          id,
          locationId,
          parentId,
          name,
          `${permission.parentPath}/${name}`,
          effectiveStorageKey,
          inferMimeType(name, target.mime),
          extractExtension(name),
          stored.sizeBytes,
          stored.sha256,
          stored.etag,
          session.user.login,
          session.user.id,
        ]
      );
    }
  }
  await db.query(
    `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
     VALUES ($1, $2, $6, 'file', $3, 'success', $4, $5::jsonb)`,
    [
      session.user.id,
      session.user.login,
      replaceId ?? id,
      requestId,
      JSON.stringify({
        locationId,
        name,
        sizeBytes: stored.sizeBytes,
        ...(publishedVersionId ? { version: publishedVersion, versionId: publishedVersionId } : {}),
      }),
      replaceId ? 'files.version.upload' : 'files.file.upload',
    ]
  );

  // Transactional Outbox event persisted atomically with file upload / new version publish
  if (outboxSink) {
    const outboxRow = await enqueueOutboxEvent(db, {
      eventType: replaceId ? 'version.published' : 'node.changed',
      locationId,
      parentId,
      nodeId: replaceId ?? id,
      versionId: publishedVersionId,
      action: replaceId ? 'version.upload' : 'file.upload',
      actorUserId: session.user.id,
      visibility: {
        locationCategory: permission.category,
        ownerUserId: permission.replacementOwnerUserId ?? session.user.id,
        ownerLogin: permission.replacementOwnerLogin ?? session.user.login,
      },
      payload: {
        name,
        sizeBytes: stored.sizeBytes,
        version: publishedVersion,
        versionId: publishedVersionId,
        etag: stored.etag,
      },
    });
    outboxSink.push(outboxRow);
  }

  return replaceId ?? id;
}
