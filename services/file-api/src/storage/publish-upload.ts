import type { PoolClient } from 'pg';
import { checkNodeAccess, resolveLocationPermission } from '../auth/scope.js';
import type { AuthenticatedFileSession } from '../auth/session.js';
import { matchesIfMatch } from '../http/idempotency.js';
import { StorageError, type StoredObjectResult } from './adapter.js';
import { extractExtension, inferMimeType } from './mime.js';
import { availableSiblingName, lockFileLocation } from './tree.js';
import { appendFileRevision } from './versions.js';

export interface UploadDestination {
  locationId: string;
  parentId: string | null;
  replaceId?: string | null;
  ifMatch?: string;
}

export async function getUploadDestination(
  db: PoolClient,
  session: AuthenticatedFileSession,
  destination: UploadDestination
): Promise<{ parentPath: string; category: string; replacementName?: string; replacementEtag?: string | null } | null> {
  const { locationId, parentId, replaceId, ifMatch } = destination;
  const current = await resolveLocationPermission(db, session.user, locationId);
  if (
    current.location?.adapterKind !== 'managed_posix' ||
    current.location.readOnly ||
    (current.permission !== 'write' && current.permission !== 'admin')
  ) {
    return null;
  }
  let parentPath = '';
  if (parentId) {
    const parent = await checkNodeAccess(db, session.user, parentId, 'write');
    if (
      parent.node?.kind !== 'folder' ||
      parent.node.status !== 'active' ||
      parent.node.location_id !== locationId
    ) {
      return null;
    }
    parentPath = parent.node.virtual_path;
  }
  if (!replaceId) return { parentPath, category: current.location.category };
  const existing = await checkNodeAccess(db, session.user, replaceId, 'write');
  if (
    existing.node?.kind !== 'file' ||
    existing.node.status !== 'active' ||
    existing.node.location_id !== locationId ||
    existing.node.parent_id !== parentId
  ) {
    return null;
  }
  if (!matchesIfMatch(ifMatch, existing.node.etag)) {
    throw new StorageError('CONFLICT', 'If-Match ETag does not match current resource version', 409);
  }
  return {
    parentPath,
    category: current.location.category,
    replacementName: existing.node.name,
    replacementEtag: existing.node.etag,
  };
}

export async function publishManagedUpload(
  db: PoolClient,
  session: AuthenticatedFileSession,
  id: string,
  target: UploadDestination & { name: string; mime: string; conflict: 'fail' | 'keepBoth' },
  stored: StoredObjectResult,
  requestId: string
): Promise<string | null> {
  const { locationId, parentId, replaceId } = target;

  await lockFileLocation(db, locationId);
  const permission = await getUploadDestination(db, session, target);
  if (!permission) return null;
  let name = target.name;
  if (replaceId && permission.replacementName) {
    name = permission.replacementName;
    if (extractExtension(name) !== extractExtension(target.name)) {
      throw new StorageError('RESOURCE_CHANGED', 'The version must use the original file extension', 409);
    }
    await appendFileRevision(
      db,
      replaceId,
      { id: session.user.id, login: session.user.login },
      {
        storage_key: stored.storageKey,
        size_bytes: stored.sizeBytes,
        sha256: stored.sha256,
        etag: stored.etag,
        mime_type: inferMimeType(name, target.mime),
      }
    );
  } else {
    if (target.conflict === 'keepBoth') {
      name = await availableSiblingName(
        db,
        {
          locationId,
          parentId,
          owner:
            permission.category === 'personal'
              ? { userId: session.user.id, login: session.user.login }
              : null,
        },
        name,
        true
      );
    }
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
        stored.storageKey,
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
  await db.query(
    `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
     VALUES ($1, $2, $6, 'file', $3, 'success', $4, $5::jsonb)`,
    [
      session.user.id,
      session.user.login,
      replaceId ?? id,
      requestId,
      JSON.stringify({ locationId, name, sizeBytes: stored.sizeBytes }),
      replaceId ? 'files.version.upload' : 'files.file.upload',
    ]
  );
  return replaceId ?? id;
}
