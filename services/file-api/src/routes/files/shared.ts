import type { Pool } from 'pg';
import type { z } from 'zod';
import {
  FileNodeSchema,
  type FileEditLockSummary,
  type FileNode,
  type FileTag,
} from '@swhi/system-contracts';
import {
  membershipActorMatchSql,
  nodeActions,
  ownsPersonalNode,
  type FileActor,
  type LocationPermission,
} from '../../auth/scope.js';
import type { FileEventBus, NodeChangedEvent } from '../../events/node-events.js';
import { PostgresOutboxEventBus, type OutboxRecordRow } from '../../events/outbox.js';
import type { NodesQuerySchema } from '../../schemas.js';
import { inlineImageFormats } from '../../storage/mime.js';

export interface RawEditLockJson {
  holderUserId: string;
  holderLogin: string;
  holderDisplayName: string;
  clientApp: string;
  clientHost?: string | null;
  baseVersionId?: string | null;
  reason?: string;
  acquiredAt: string;
  renewedAt: string;
  expiresAt: string;
}

export interface RawNodeRow {
  id: string;
  location_id: string;
  parent_id: string | null;
  kind: 'file' | 'folder';
  name: string;
  virtual_path: string;
  mime_type: string;
  extension: string;
  size_bytes: string;
  sha256: string | null;
  etag: string | null;
  version: number;
  current_version_id?: string | null;
  edit_lock?: RawEditLockJson | null;
  owner_login: string;
  owner_user_id?: string | null;
  status: 'active' | 'trashed' | 'missing';
  created_at: Date;
  updated_at: Date;
  updated_at_us?: string;
  trashed_at: Date | null;
  location_read_only: boolean;
  location_adapter_kind: string;
  location_category: string;
  membership: LocationPermission | null;
  purge_started_at: Date | null;
  is_favorite: boolean;
  tags: FileTag[];
  shared_by_login?: string | null;
  share_permission?: 'read' | 'write' | null;
}

export async function resolveListingPage(
  pool: Pool,
  query: z.infer<typeof NodesQuerySchema>,
  filtered: string,
  order: string,
  params: unknown[]
): Promise<{ page: number; adjacentImageId?: string | null }> {
  if (!query.focusId) return { page: query.page };
  const anchor = `$${params.length + 1}`;
  const orderBy = `${order}, n.id`;
  const ranked = `SELECT n.id, row_number() OVER (ORDER BY ${orderBy}) AS position`;

  if (query.imageStep) {
    const next = query.imageStep === 'next';
    const {
      rows: [image],
    } = await pool.query<{ id: string; position: string }>(
      `WITH ranked AS (
         ${ranked},
         n.kind = 'file' AND n.status = 'active' AND
           (n.extension || ':' || lower(trim(split_part(n.mime_type, ';', 1)))) = ANY($${params.length + 2}::text[])
           AS inline_image
         ${filtered}
       )
       SELECT id, position FROM ranked
       WHERE inline_image AND position ${next ? '>' : '<'} (SELECT position FROM ranked WHERE id = ${anchor})
       ORDER BY position ${next ? 'ASC' : 'DESC'} LIMIT 1`,
      [...params, query.focusId, inlineImageFormats]
    );
    return {
      page: image ? Math.ceil(Number(image.position) / query.pageSize) : query.page,
      adjacentImageId: image?.id ?? null,
    };
  }

  const {
    rows: [focus],
  } = await pool.query<{ position: string }>(
    `SELECT position FROM (${ranked} ${filtered}) ranked WHERE id = ${anchor}`,
    [...params, query.focusId]
  );
  return { page: focus ? Math.ceil(Number(focus.position) / query.pageSize) : query.page };
}

function mapRawEditLock(
  lock: RawEditLockJson | null | undefined,
  actor: FileActor
): FileEditLockSummary | null {
  if (!lock) return null;
  return {
    holderUserId: lock.holderUserId,
    holderLogin: lock.holderLogin,
    holderDisplayName: lock.holderDisplayName || lock.holderLogin,
    clientApp: lock.clientApp,
    clientHost: lock.clientHost ?? null,
    baseVersionId: lock.baseVersionId ?? null,
    reason: lock.reason ?? '',
    acquiredAt: lock.acquiredAt,
    renewedAt: lock.renewedAt,
    expiresAt: lock.expiresAt,
    ownedByMe: lock.holderUserId === actor.id,
  };
}

export function mapFileNode(row: RawNodeRow, appId: string, actor: FileActor): FileNode {
  const sizeBytes = Number(row.size_bytes ?? 0);
  return FileNodeSchema.parse({
    id: row.id,
    resourceRef: {
      resourceId: `swhi:file:${row.id}`,
      kind: row.kind,
      appId,
      locationId: row.location_id,
      name: row.name,
      mimeType: row.mime_type,
      sizeBytes,
      etag: row.etag ?? undefined,
      version: row.version,
      route: `/location/${encodeURIComponent(row.location_id)}?node=${row.id}`,
    },
    locationId: row.location_id,
    parentId: row.parent_id,
    kind: row.kind,
    name: row.name,
    virtualPath: row.virtual_path,
    mimeType: row.mime_type,
    extension: row.extension,
    sizeBytes,
    sha256: row.sha256,
    etag: row.etag,
    version: row.version,
    currentVersionId: row.current_version_id ?? null,
    editLock: mapRawEditLock(row.edit_lock, actor),
    ownerLogin: row.owner_login,
    isFavorite: Boolean(row.is_favorite),
    tags: row.tags,
    capabilities: nodeActions(row, actor),
    canBrowseLocation:
      row.location_category === 'personal'
        ? ownsPersonalNode(row, actor)
        : row.membership !== null && row.membership !== 'none',
    readOnly: Boolean(row.location_read_only),
    status: row.status,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    trashedAt: row.trashed_at ? row.trashed_at.toISOString() : null,
    sharedBy: row.shared_by_login ?? undefined,
    sharePermission: row.share_permission ?? undefined,
  });
}

export function nodeAuthorityColumns(userIdParameter: string, loginParameter: string): string {
  return `l.read_only AS location_read_only, l.category AS location_category, l.adapter_kind AS location_adapter_kind,
    (SELECT m.permission FROM fs_space_memberships m
     WHERE m.location_id = l.id AND ${membershipActorMatchSql('m', userIdParameter, loginParameter)} AND m.active
     ORDER BY (m.user_id IS NOT NULL) DESC,
              CASE m.permission WHEN 'admin' THEN 3 WHEN 'write' THEN 2 ELSE 1 END DESC
     LIMIT 1) AS membership,
    (SELECT v.id FROM fs_file_versions v
     WHERE v.node_id = n.id
     ORDER BY (v.version = n.version) DESC, v.version DESC
     LIMIT 1) AS current_version_id,
    (SELECT jsonb_build_object(
       'holderUserId', el.holder_user_id,
       'holderLogin', el.holder_login,
       'holderDisplayName', el.holder_display_name,
       'clientApp', el.client_app,
       'clientHost', el.client_host,
       'baseVersionId', el.base_version_id,
       'reason', el.reason,
       'acquiredAt', to_char(el.acquired_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       'renewedAt', to_char(el.renewed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       'expiresAt', to_char(el.expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
     )
     FROM fs_edit_locks el
     WHERE el.node_id = n.id AND el.expires_at > now()
     LIMIT 1) AS edit_lock,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('name', t.name, 'color', t.color) ORDER BY t.normalized_name)
      FROM fs_node_tags t WHERE t.node_id = n.id), '[]'::jsonb) AS tags`;
}

export function encodeContentDisposition(disposition: 'inline' | 'attachment', filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(filename);
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

export function publishFileEvents(
  eventBus: FileEventBus | undefined,
  outboxRows: readonly (OutboxRecordRow | null | undefined)[],
  fallbackEvents: readonly NodeChangedEvent[]
): void {
  if (!eventBus) return;
  const nonNullRows = outboxRows.filter((row): row is OutboxRecordRow => Boolean(row));
  if (eventBus instanceof PostgresOutboxEventBus && nonNullRows.length > 0) {
    eventBus.dispatchCommittedRows(nonNullRows);
    return;
  }
  for (const ev of fallbackEvents) {
    eventBus.publish(ev);
  }
}
