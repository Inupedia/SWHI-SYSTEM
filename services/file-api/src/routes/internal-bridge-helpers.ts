import {
  buildFileAttachmentKey,
  FileRefSchema,
  FilesPickPurposeSchema,
  ProjectFileCategorySchema,
  ProjectFileSpaceStatusSchema,
  type FileAttachmentAction,
  type FileAttachmentItem,
  type FileRef,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import { z } from 'zod';
import { checkNodeAccess, ownsPersonalNode, type FileActor } from '../auth/scope.js';
import type { AuthenticatedFileSession } from '../auth/session.js';
import { checkVersionReadAccess } from '../auth/version-access.js';
import { StorageError } from '../storage/adapter.js';
import type { FileRouteAdapters } from '../storage/registry.js';
import { resolveReadableTarget } from '../storage/resolve-readable.js';
import type { VersionRetentionState } from '../storage/retention.js';
import { registerExternalRefByStorageKey } from '../storage/blobs.js';
import { extractWgOssId } from '../storage/wg-oss-adapter.js';
import { resolveProviderActor, toFileActor } from './providers.js';

export const ProjectMemberRoleAssignmentSchema = z.object({
  userId: z.string().uuid(),
  roles: z
    .array(z.enum(['member', 'lead', 'design_chief', 'checker', 'reviewer', 'approver']))
    .max(8)
    .optional(),
  disciplines: z.array(z.string().trim().min(1).max(64)).max(12).optional(),
});

export const EnsureProjectSpaceBodySchema = z.object({
  actorUserId: z.string().uuid(),
  actorLogin: z.string().trim().min(1).max(120),
  actorRoles: z.array(z.string().trim().min(1).max(80)).max(16).optional(),
  projectId: z.string().trim().min(1).max(128),
  projectName: z.string().trim().min(1).max(240),
  projectCode: z.string().trim().max(128).nullable().optional(),
  status: ProjectFileSpaceStatusSchema.optional(),
  memberUserIds: z.array(z.string().uuid()).max(200).optional(),
  memberRoles: z.array(ProjectMemberRoleAssignmentSchema).max(200).optional(),
  isolateMembers: z.boolean().optional(),
  category: ProjectFileCategorySchema.optional(),
});

export const InternalProjectSpaceQuerySchema = z.object({
  actorUserId: z.string().uuid(),
  actorLogin: z.string().trim().max(120).optional(),
  category: ProjectFileCategorySchema.optional(),
});

export const InternalResolveBatchBodySchema = z.object({
  actorUserId: z.string().uuid(),
  actorLogin: z.string().trim().max(120).optional(),
  actorRoles: z.array(z.string().trim().min(1).max(80)).max(16).optional(),
  refs: z.array(FileRefSchema).max(50),
});

export const InternalUploadQuerySchema = z.object({
  actorUserId: z.string().uuid(),
  actorLogin: z.string().trim().min(1).max(120),
  projectId: z.string().trim().min(1).max(128).optional(),
  projectName: z.string().trim().min(1).max(240).optional(),
  projectCode: z.string().trim().max(128).optional(),
  category: ProjectFileCategorySchema.optional(),
  locationId: z.string().trim().min(1).max(128).optional(),
  parentId: z.string().uuid().optional(),
  purpose: FilesPickPurposeSchema.default('reference'),
  fileName: z.string().trim().max(255).optional(),
});

export const InternalContentQuerySchema = z.object({
  actorUserId: z.string().uuid(),
  actorLogin: z.string().trim().max(120).optional(),
  versionId: z.string().uuid().optional(),
  download: z.enum(['0', '1']).optional(),
});

export interface InternalVersionRow {
  id: string;
  version: number;
  storage_key: string;
  size_bytes: string;
  mime_type: string;
  etag: string | null;
  retention_state: VersionRetentionState;
  author_login: string | null;
  created_at: Date;
}

export function parseInternalActorRolesHeader(
  rawHeader: string | string[] | undefined
): string[] | undefined {
  const raw = Array.isArray(rawHeader) ? rawHeader.join(',') : rawHeader;
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  let candidates: unknown[];
  if (trimmed.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (!Array.isArray(parsed)) return undefined;
      candidates = parsed;
    } catch {
      return undefined;
    }
  } else {
    candidates = trimmed.split(',');
  }

  const normalized: string[] = [];
  for (const entry of candidates) {
    if (typeof entry !== 'string') continue;
    const role = entry.trim();
    if (!role || role.length > 80) continue;
    if (!normalized.includes(role)) {
      normalized.push(role);
      if (normalized.length >= 16) break;
    }
  }
  return normalized;
}

export async function requireInternalActor(
  pool: Pool,
  input: {
    userId: string;
    userLogin?: string;
    userDisplayName?: string;
    userRoles?: string[];
    grantedPermissions?: readonly string[] | null;
  }
): Promise<FileActor | null> {
  const resolved = await resolveProviderActor(pool, input);
  const actor = resolved ? toFileActor(resolved) : null;
  if (!actor) return null;
  const effectiveRoles = input.userRoles ?? actor.roles;
  let grantedPermissions = input.grantedPermissions;
  if (grantedPermissions === undefined) {
    const sessRes = await pool
      .query<{ granted_permissions: unknown }>(
        `SELECT granted_permissions
         FROM fs_business_sessions
         WHERE user_id = $1::uuid
           AND revoked_at IS NULL
           AND expires_at > now()
           AND granted_permissions IS NOT NULL
         ORDER BY created_at DESC
         LIMIT 1`,
        [actor.id]
      )
      .catch(() => ({ rows: [] as Array<{ granted_permissions: unknown }> }));
    const raw = sessRes.rows[0]?.granted_permissions;
    if (Array.isArray(raw)) {
      grantedPermissions = raw.filter((p): p is string => typeof p === 'string');
    }
  }
  return {
    ...actor,
    ...(effectiveRoles ? { roles: effectiveRoles } : {}),
    ...(grantedPermissions !== undefined ? { grantedPermissions } : {}),
  };
}

export function buildSyntheticSession(actor: FileActor): AuthenticatedFileSession {
  const perms = Array.isArray(actor.grantedPermissions) ? [...actor.grantedPermissions] : null;
  return {
    id: '00000000-0000-4000-8000-000000000000',
    platformBusinessSessionId: '00000000-0000-4000-8000-000000000000',
    csrfToken: '',
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    user: {
      id: actor.id,
      login: actor.login || `user-${actor.id.slice(0, 8)}`,
      displayName: actor.displayName || actor.login || actor.id,
      roles: actor.roles ?? ['employee'],
      ...(perms ? { grantedPermissions: perms } : {}),
    },
    grantedCapabilities: [],
    ...(perms ? { grantedPermissions: perms } : {}),
  };
}

export async function resolveSingleRefForActor(
  pool: Pool,
  adapters: FileRouteAdapters,
  actor: FileActor,
  ref: FileRef
): Promise<FileAttachmentItem> {
  const key = buildFileAttachmentKey({ ref });

  if (ref.revision.mode === 'pinned') {
    const versionAccess = await checkVersionReadAccess(
      pool,
      actor,
      ref.resourceId,
      ref.revision.versionId
    );
    if (!versionAccess.allowed) {
      return {
        key,
        ref,
        name: `文件 ${ref.resourceId.slice(0, 8)}`,
        status: 'unavailable',
        unavailableReason: versionAccess.reason,
        ...(versionAccess.deniedBy ? { deniedBy: versionAccess.deniedBy } : {}),
        actions: [],
      };
    }
    const { node, version: ver, accessibleViaRetention, canBrowse, canDownload, canPreview } =
      versionAccess;
    let statExists = false;
    let pinnedDestroyed = false;
    try {
      const readable = await resolveReadableTarget({
        db: pool,
        adapters,
        locationAdapterKind: node.location_adapter_kind,
        locationId: node.location_id,
        storageKey: ver.storage_key,
        nodeId: node.id,
        versionId: ver.id,
      });
      statExists = (await readable.adapter.stat(readable.storageKey)).exists;
    } catch (err) {
      if (err instanceof StorageError && err.code === 'BLOB_DESTROYED') {
        pinnedDestroyed = true;
      } else if (err instanceof StorageError && err.code === 'NOT_FOUND') {
        statExists = false;
      } else {
        throw err;
      }
    }
    if (pinnedDestroyed || !statExists) {
      return {
        key,
        ref,
        name: node.name,
        status: 'unavailable',
        unavailableReason: pinnedDestroyed ? 'BLOB_DESTROYED' : 'VERSION_GONE',
        actions: [],
      };
    }
    const actions: FileAttachmentAction[] = ['open'];
    if (canPreview) actions.push('preview');
    if (canDownload) actions.push('download');
    if (canBrowse) actions.push('reveal');
    if (!accessibleViaRetention) actions.push('versions');
    const wgOssId = extractWgOssId(ver.storage_key);
    if (wgOssId) {
      await registerExternalRefByStorageKey(pool, {
        storageKey: ver.storage_key,
        system: 'internal_bridge',
        externalId: wgOssId,
      }).catch(() => {});
    }
    const grantSource = versionAccess.via.find((v) => v.path === 'grant')?.sourceType;
    return {
      key,
      ref,
      ...(wgOssId ? { ossId: wgOssId, syncStatus: 'synced' as const } : {}),
      name: node.name,
      mimeType: ver.mime_type,
      extension: node.extension,
      sizeBytes: Number(ver.size_bytes),
      version: ver.version,
      versionId: ver.id,
      retentionState: ver.retention_state,
      accessibleViaRetention,
      status: 'available',
      updatedAt: ver.created_at.toISOString(),
      actions,
      accessTier: versionAccess.effectiveTier,
      watermark: versionAccess.watermark,
      ...(versionAccess.watermarkText ? { watermarkText: versionAccess.watermarkText } : {}),
      ...(grantSource ? { grantSourceType: grantSource } : {}),
    };
  }

  const access = await checkNodeAccess(pool, actor, ref.resourceId, 'read', { allowTrash: false });
  if (!access.allowed || !access.node || access.node.kind !== 'file' || !access.node.storage_key) {
    return {
      key,
      ref,
      name: `文件 ${ref.resourceId.slice(0, 8)}`,
      status: 'unavailable',
      unavailableReason: access.reason ?? 'NOT_FOUND',
      ...(access.deniedBy ? { deniedBy: access.deniedBy } : {}),
      actions: [],
    };
  }
  const node = access.node;
  const storageKey = node.storage_key;
  if (!storageKey) {
    return {
      key,
      ref,
      name: node.name,
      status: 'unavailable',
      unavailableReason: 'NOT_FOUND',
      actions: [],
    };
  }
  let latestStatExists = false;
  let latestDestroyed = false;
  try {
    const readable = await resolveReadableTarget({
      db: pool,
      adapters,
      locationAdapterKind: node.location_adapter_kind,
      locationId: node.location_id,
      storageKey,
      nodeId: node.id,
      versionId: node.current_version_id ?? null,
    });
    latestStatExists = (await readable.adapter.stat(readable.storageKey)).exists;
  } catch (err) {
    if (err instanceof StorageError && err.code === 'BLOB_DESTROYED') {
      latestDestroyed = true;
    } else if (err instanceof StorageError && err.code === 'NOT_FOUND') {
      latestStatExists = false;
    } else {
      throw err;
    }
  }
  if (latestDestroyed || !latestStatExists) {
    return {
      key,
      ref,
      name: node.name,
      status: 'unavailable',
      unavailableReason: latestDestroyed ? 'BLOB_DESTROYED' : 'NOT_FOUND',
      actions: [],
    };
  }

  const verRes = await pool.query<InternalVersionRow>(
    `SELECT id, version, storage_key, size_bytes, mime_type, etag, retention_state, author_login, created_at
     FROM fs_file_versions
     WHERE node_id = $1
     ORDER BY (version = $2) DESC, version DESC
     LIMIT 1`,
    [node.id, node.version]
  );
  const latestVer = verRes.rows[0];
  const effective = access.effectiveActions;
  const canBrowse =
    node.status === 'detached'
      ? false
      : node.location_category === 'personal'
        ? ownsPersonalNode(node, actor)
        : node.membership !== null &&
          node.membership !== undefined &&
          node.membership !== 'none' &&
          (effective ? effective.has('browse') : true);
  const actions: FileAttachmentAction[] = ['open'];
  if (!effective || effective.has('preview')) actions.push('preview');
  if (!effective || effective.has('download')) actions.push('download');
  if (canBrowse) actions.push('reveal');
  if (node.location_adapter_kind === 'managed_posix' && node.status !== 'detached') {
    actions.push('versions');
  }

  const effectiveStorageKey = latestVer?.storage_key ?? storageKey;
  const wgOssId = extractWgOssId(effectiveStorageKey);
  if (wgOssId && effectiveStorageKey) {
    await registerExternalRefByStorageKey(pool, {
      storageKey: effectiveStorageKey,
      system: 'internal_bridge',
      externalId: wgOssId,
    }).catch(() => {});
  }
  return {
    key,
    ref,
    ...(wgOssId ? { ossId: wgOssId, syncStatus: 'synced' as const } : {}),
    name: node.name,
    mimeType: node.mime_type,
    extension: node.extension,
    sizeBytes: Number(node.size_bytes),
    version: node.version,
    versionId: latestVer?.id ?? null,
    retentionState: latestVer?.retention_state ?? null,
    accessibleViaRetention: false,
    status: 'available',
    updatedAt: node.updated_at.toISOString(),
    actions,
    accessTier: access.effectiveTier ?? 'full',
    watermark: Boolean(access.watermark),
    ...(access.watermarkText ? { watermarkText: access.watermarkText } : {}),
  };
}
