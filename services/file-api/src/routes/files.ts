import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { z } from 'zod';
import { FileNodeSchema, type FileNode, type FileTag } from '@swhi/system-contracts';
import type { FileApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import {
  checkNodeAccess,
  favoriteActorMatchSql,
  isSamePersonalOwner,
  membershipActorMatchSql,
  nodeActions,
  ownsPersonalNode,
  personalOwnerMatchSql,
  resolveLocationPermission,
  type FileActor,
  type LocationPermission,
} from '../auth/scope.js';
import { createFileSessionGuard, requireFileSession, sendError, watchFileStream } from '../auth/session.js';
import {
  beginIdempotentOperation,
  completeIdempotentOperation,
  extractIfMatchHeader,
  failIdempotentOperation,
  matchesIfMatch,
  runIdempotentJson,
} from '../http/idempotency.js';
import {
  ApiErrorEnvelopeSchema,
  CreateFolderBodySchema,
  DeleteNodeQuerySchema,
  DeleteNodeResponseSchema,
  FileContentQuerySchema,
  FileListResponseSchema,
  LocationIdParamsSchema,
  NodeIdParamsSchema,
  NodeResponseSchema,
  NodesQuerySchema,
  PatchNodeBodySchema,
  RestoreNodeResponseSchema,
  StorageLocationsResponseSchema,
  SyncLocationResponseSchema,
  UploadFileQuerySchema,
} from '../schemas.js';
import {
  StorageError,
  parseHttpRangeHeader,
} from '../storage/adapter.js';
import { extractExtension, inferMimeType, inlineImageFormats, safeInlineMime, sanitizeNodeName } from '../storage/mime.js';
import { enqueueMountScan, type MountScanStatus } from '../storage/mount-jobs.js';
import { availableSiblingName, lockFileLocation, lockNodeLocation, lockStorageReferences, subtreeSql, withFileTransaction } from '../storage/tree.js';
import { cleanPendingUpload, stageUpload } from '../storage/uploads.js';
import { getMountAdapter, resolveAdapter, type FileRouteAdapters } from '../storage/registry.js';
import { storageHealth } from '../storage/health.js';
import type { RemoteStorageService } from '../storage/remote/remote-service.js';
import { RemoteAuthError } from '../storage/remote/types.js';
import type { FileRevision } from '../storage/versions.js';
import { publishManagedUpload } from '../storage/publish-upload.js';
import type { FileEventBus } from '../events/node-events.js';
import { buildKeysetPredicate, decodeAndVerifyNodesCursor, encodeNodesCursor } from './cursor.js';
import type { TrackDownload } from './downloads.js';

async function resolveListingPage(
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
    const { rows: [image] } = await pool.query<{ id: string; position: string }>(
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

  const { rows: [focus] } = await pool.query<{ position: string }>(
    `SELECT position FROM (${ranked} ${filtered}) ranked WHERE id = ${anchor}`,
    [...params, query.focusId]
  );
  return { page: focus ? Math.ceil(Number(focus.position) / query.pageSize) : query.page };
}

interface RawNodeRow {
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

function mapFileNode(row: RawNodeRow, appId: string, actor: FileActor): FileNode {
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

function nodeAuthorityColumns(userIdParameter: string, loginParameter: string): string {
  return `l.read_only AS location_read_only, l.category AS location_category, l.adapter_kind AS location_adapter_kind,
    (SELECT m.permission FROM fs_space_memberships m
     WHERE m.location_id = l.id AND ${membershipActorMatchSql('m', userIdParameter, loginParameter)} AND m.active
     ORDER BY (m.user_id IS NOT NULL) DESC,
              CASE m.permission WHEN 'admin' THEN 3 WHEN 'write' THEN 2 ELSE 1 END DESC
     LIMIT 1) AS membership,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('name', t.name, 'color', t.color) ORDER BY t.normalized_name)
      FROM fs_node_tags t WHERE t.node_id = n.id), '[]'::jsonb) AS tags`;
}

export function encodeContentDisposition(disposition: 'inline' | 'attachment', filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(filename);
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

export function registerFileRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient,
  adapters: FileRouteAdapters,
  trackDownload: TrackDownload,
  remoteStorage?: RemoteStorageService,
  eventBus?: FileEventBus
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireReadSession = createFileSessionGuard(pool, config, platformClient);
  const requireMutationSession = createFileSessionGuard(pool, config, platformClient, {
    requireTrustedOrigin: true,
  });

  // 1. List all authorized Enterprise Spaces & Storage Locations
  typedApp.get(
    '/api/v1/locations',
    {
      schema: {
        tags: ['Locations'],
        summary: 'List all authorized enterprise storage spaces and remote NAS locations',
        operationId: 'listLocations',
        security: [{ sessionCookie: [] }],
        response: {
          200: StorageLocationsResponseSchema,
          401: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireReadSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;

      const rows = await pool.query<{
        id: string;
        name: string;
        category: 'personal' | 'department' | 'project' | 'knowledge' | 'chat' | 'location';
        mode: 'managed' | 'external_ro' | 'local_browser';
        read_only: boolean;
        adapter_kind: string;
        description: string;
        item_count: string;
        used_bytes: string;
        can_create: boolean;
        last_indexed_at: Date | null;
        scan: MountScanStatus | null;
      }>(
        `SELECT l.id, l.name, l.category, l.mode, l.read_only, l.adapter_kind, l.description,
                GREATEST(
                  (SELECT max(s.completed_at) FROM fs_mount_scans s WHERE s.location_id = l.id AND s.phase = 'complete'),
                  (SELECT max(a.created_at) FROM fs_audit_events a WHERE a.action = 'files.mount.sync'
                     AND a.target_id = l.id AND a.outcome = 'success' AND a.metadata->>'complete' = 'true')
                ) AS last_indexed_at,
                (SELECT jsonb_build_object('phase', s.phase, 'scanned', s.scanned, 'indexed', s.indexed,
                          'missing', s.missing, 'errorCode', s.error_code)
                 FROM fs_mount_scans s WHERE s.location_id = l.id ORDER BY s.created_at DESC LIMIT 1) AS scan,
                (NOT l.read_only AND (l.category = 'personal' OR EXISTS (
                   SELECT 1 FROM fs_space_memberships m WHERE m.location_id = l.id
                     AND ${membershipActorMatchSql('m', '$1', '$2')}
                     AND m.active AND m.permission IN ('write', 'admin')
                ))) AS can_create,
                (
                  SELECT COUNT(*) FROM fs_nodes n
                  WHERE n.location_id = l.id AND n.status = 'active'
                    AND NOT fs_hidden_by_parent(n.parent_id)
                    AND (l.category <> 'personal' OR ${personalOwnerMatchSql('n', '$1', '$2')})
                )::text AS item_count,
                (
                  SELECT COALESCE(SUM(n.size_bytes), 0) FROM fs_nodes n
                  WHERE n.location_id = l.id AND n.kind = 'file' AND n.status = 'active'
                    AND NOT fs_hidden_by_parent(n.parent_id)
                    AND (l.category <> 'personal' OR ${personalOwnerMatchSql('n', '$1', '$2')})
                )::text AS used_bytes
         FROM fs_locations l
         WHERE l.enabled = true
           AND (
             l.category = 'personal'
             OR EXISTS (
               SELECT 1 FROM fs_space_memberships m
               WHERE m.location_id = l.id AND ${membershipActorMatchSql('m', '$1', '$2')} AND m.active = true
             )
           )
         ORDER BY l.sort_order ASC, l.name ASC`,
        [session.user.id, session.user.login]
      );

      const locations = await Promise.all(
        rows.rows.map(async (r) => ({
          id: r.id,
          name: r.name,
          category: r.category,
          mode: r.mode,
          readOnly: r.read_only,
          canCreate: r.can_create,
          ...(await storageHealth(
            r.adapter_kind === 'managed_posix' ? adapters.managed : getMountAdapter(adapters, r.id)
          )),
          lastIndexedAt: r.last_indexed_at?.toISOString() ?? null,
          scan: r.scan ?? undefined,
          description: r.description,
          itemCount: Number(r.item_count ?? 0),
          usedBytes: Number(r.used_bytes ?? 0),
        }))
      );

      const remoteLocations = remoteStorage ? await remoteStorage.listStorageLocations(session) : [];
      return reply.code(200).send({ locations: [...locations, ...remoteLocations] });
    }
  );

  // 2. Refresh / rescan external NAS mount to detect new or moved/missing files
  typedApp.post(
    '/api/v1/locations/:locationId/sync',
    {
      schema: {
        tags: ['Locations'],
        summary: 'Enqueue an asynchronous rescan job for an external read-only mount',
        operationId: 'syncExternalLocation',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: LocationIdParamsSchema,
        response: {
          202: SyncLocationResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireMutationSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;

      const { locationId } = request.params;
      const { location, permission } = await resolveLocationPermission(pool, session.user, locationId);
      if (!location) {
        return sendError(reply, 404, 'LOCATION_NOT_FOUND', 'Storage location not found', request.id);
      }
      if (permission === 'none') {
        return sendError(reply, 403, 'FORBIDDEN', 'No access to storage location', request.id);
      }
      if (location.adapterKind !== 'mounted_dir_ro') {
        return sendError(reply, 400, 'NOT_EXTERNAL_MOUNT', 'Only external mounts require rescanning', request.id);
      }

      const adapter = getMountAdapter(adapters, location.id);
      if (!adapter) {
        return sendError(reply, 503, 'MOUNT_UNAVAILABLE', 'External mount is not configured', request.id);
      }
      await enqueueMountScan(pool, location.id);
      await pool.query(
        `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id)
         VALUES ($1, $2, 'files.mount.scan.request', 'location', $3, 'success', $4)`,
        [session.user.id, session.user.login, location.id, request.id]
      );
      return reply.code(202).send({ accepted: true });
    }
  );

  // 3. Server-side paginated directory listing & smart views (recent / favorites / shared / trash)
  typedApp.get(
    '/api/v1/nodes',
    {
      schema: {
        tags: ['Nodes'],
        summary: 'Browse directory nodes or query smart views (search, recent, favorites, shared, trash)',
        operationId: 'listNodes',
        security: [{ sessionCookie: [] }],
        querystring: NodesQuerySchema,
        response: {
          200: FileListResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireReadSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;

      const q = request.query;
      const login = session.user.login;
      const searchTerm = q.search?.trim();
      const searchPattern = searchTerm ? `%${searchTerm.replace(/[\\%_]/g, '\\$&')}%` : undefined;

      const orderSql =
        q.sort === 'updated'
          ? `n.kind DESC, n.updated_at DESC, n.name ASC`
          : q.sort === 'size'
            ? `n.kind DESC, n.size_bytes DESC, n.name ASC`
            : `n.kind DESC, n.name ASC`;

      if (q.view === 'search') {
        if (q.cursor !== undefined) {
          return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid cursor for search view', request.id);
        }
        const params: unknown[] = [session.user.id, login];
        const conditions = [
          "n.status = 'active'",
          'NOT fs_hidden_by_parent(n.parent_id)',
          `((l.category = 'personal' AND ${personalOwnerMatchSql('n', '$1', '$2')})
             OR (l.category <> 'personal' AND EXISTS (
               SELECT 1 FROM fs_space_memberships m WHERE m.location_id = l.id AND ${membershipActorMatchSql('m', '$1', '$2')} AND m.active
             )) OR EXISTS (
               SELECT 1 FROM fs_readable_shares s WHERE s.node_id = n.id AND s.recipient_user_id = $1::uuid
             ))`,
        ];
        const addFilter = (value: unknown, condition: (parameter: string) => string) => {
          if (value === undefined || value === '') return;
          params.push(value);
          conditions.push(condition(`$${params.length}`));
        };

        addFilter(searchPattern, (id) => `(n.name ILIKE ${id} OR n.virtual_path ILIKE ${id})`);
        addFilter(q.locationId, (id) => `n.location_id = ${id}`);
        addFilter(q.extension?.toLowerCase(), (id) => `n.extension = ${id}`);
        addFilter(q.kind, (id) => `n.kind = ${id}`);
        addFilter(q.modifiedFrom, (id) => `n.updated_at >= ${id}::date`);
        addFilter(q.modifiedTo, (id) => `n.updated_at < ${id}::date + interval '1 day'`);
        addFilter(q.minSize, (id) => `n.kind = 'file' AND n.size_bytes >= ${id}`);
        addFilter(q.maxSize, (id) => `n.kind = 'file' AND n.size_bytes <= ${id}`);
        addFilter(q.owner?.toLowerCase(), (id) => `lower(n.owner_login) = ${id}`);
        addFilter(
          q.tag?.toLowerCase(),
          (id) => `EXISTS (
          SELECT 1 FROM fs_node_tags t WHERE t.node_id = n.id AND t.normalized_name = ${id}
        )`
        );

        const relevance = q.sort === 'relevance' ? searchTerm : undefined;
        const orderedParams = relevance ? [...params, relevance] : params;
        const order = relevance ? `similarity(n.name, $${orderedParams.length}) DESC, n.name ASC` : orderSql;
        const filtered = `FROM fs_nodes n JOIN fs_locations l ON l.id = n.location_id AND l.enabled
          WHERE ${conditions.join(' AND ')}`;
        const position = await resolveListingPage(pool, q, filtered, order, orderedParams);
        const results = await pool.query<RawNodeRow>(
          `SELECT n.*, ${nodeAuthorityColumns('$1', '$2')},
                  EXISTS (SELECT 1 FROM fs_favorites f WHERE ${favoriteActorMatchSql('f', '$1', '$2')} AND f.node_id = n.id) AS is_favorite
           ${filtered} ORDER BY ${order}, n.id LIMIT $${orderedParams.length + 1} OFFSET $${orderedParams.length + 2}`,
          [...orderedParams, q.pageSize, (position.page - 1) * q.pageSize]
        );
        const count = await pool.query<{ total: string }>(`SELECT count(*)::text AS total ${filtered}`, params);
        return reply.code(200).send({
          items: results.rows.map((row) => mapFileNode(row, config.appId, session.user)),
          total: Number(count.rows[0]?.total ?? 0),
          breadcrumbs: [{ id: null, name: '搜索结果' }],
          canCreate: false,
          ...position,
          pageSize: q.pageSize,
          nextCursor: null,
        });
      }

      // Smart view: Shared with me (F07)
      if (q.view === 'shared') {
        if (q.cursor !== undefined) {
          return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid cursor for shared view', request.id);
        }
        const params: unknown[] = [session.user.id];
        if (searchPattern) params.push(searchPattern);
        const order = q.sort ? orderSql : 's.created_at DESC';
        const sharedNodes = `FROM fs_readable_shares s
           JOIN fs_nodes n ON n.id = s.node_id AND n.status = 'active'
           JOIN fs_locations l ON l.id = n.location_id AND l.enabled
           WHERE s.recipient_user_id = $1 AND NOT fs_hidden_by_parent(n.parent_id)${searchPattern ? ' AND n.name ILIKE $2' : ''}`;

        const countRes = await pool.query<{ total: string }>(
          `SELECT COUNT(*)::text AS total ${sharedNodes}`,
          params
        );
        const position = await resolveListingPage(pool, q, sharedNodes, order, params);
        const loginParamIdx = params.length + 1;
        const listParams = [...params, login, q.pageSize, (position.page - 1) * q.pageSize];
        const rows = await pool.query<RawNodeRow>(
          `SELECT n.*, ${nodeAuthorityColumns('$1', `$${loginParamIdx}`)},
                  EXISTS (SELECT 1 FROM fs_favorites f WHERE ${favoriteActorMatchSql('f', '$1', `$${loginParamIdx}`)} AND f.node_id = n.id) AS is_favorite,
                  s.shared_by_login, s.permission AS share_permission
           ${sharedNodes}
           ORDER BY ${order}, n.id
           LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
          listParams
        );
        return reply.code(200).send({
          items: rows.rows.map((r) => mapFileNode(r, config.appId, session.user)),
          breadcrumbs: [{ id: null, name: '与我共享' }],
          total: Number(countRes.rows[0]?.total ?? 0),
          canCreate: false,
          ...position,
          pageSize: q.pageSize,
          nextCursor: null,
        });
      }

      // Smart views: recent / favorites / trash across all spaces authorized for this user
      if (q.view === 'recent' || q.view === 'favorites' || q.view === 'trash') {
        if (q.cursor !== undefined) {
          return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid cursor for smart view', request.id);
        }
        const params: unknown[] = [session.user.id, login];
        const allowedMemberships = q.view === 'trash' ? "AND m.permission IN ('write', 'admin')" : '';
        const accessSql = `(
          (l.category = 'personal' AND ${personalOwnerMatchSql('n', '$1', '$2')})
          OR (l.category <> 'personal' AND (
            EXISTS (SELECT 1 FROM fs_space_memberships m WHERE m.location_id = l.id AND ${membershipActorMatchSql('m', '$1', '$2')} AND m.active = true ${allowedMemberships})
          ))
        )`;
        const conditions: string[] = [accessSql, 'NOT fs_hidden_by_parent(n.parent_id)'];

        if (q.view === 'trash') {
          conditions.push(`n.status = 'trashed'`);
        } else {
          conditions.push(`n.status = 'active'`);
        }
        if (q.view === 'recent') {
          conditions.push(`r.user_id = $1::uuid`);
          conditions[0] = `(${accessSql} OR EXISTS (
            SELECT 1 FROM fs_readable_shares s WHERE s.node_id = n.id AND s.recipient_user_id = $1::uuid
          ))`;
        }
        if (q.view === 'favorites') {
          conditions.push(`EXISTS (SELECT 1 FROM fs_favorites f WHERE ${favoriteActorMatchSql('f', '$1', '$2')} AND f.node_id = n.id)`);
        }
        if (searchPattern) {
          params.push(searchPattern);
          conditions.push(`(n.name ILIKE $${params.length} OR n.virtual_path ILIKE $${params.length})`);
        }

        const recentJoin = q.view === 'recent' ? 'JOIN fs_user_recent_resources r ON r.node_id = n.id' : '';
        const smartOrder = q.sort
          ? orderSql
          : {
              recent: 'r.accessed_at DESC, n.updated_at DESC',
              trash: 'n.trashed_at DESC NULLS LAST',
              favorites: orderSql,
            }[q.view];

        const filtered = `FROM fs_nodes n
           JOIN fs_locations l ON l.id = n.location_id AND l.enabled = true
           ${recentJoin}
           WHERE ${conditions.join(' AND ')}`;
        const countRes = await pool.query<{ total: string }>(`SELECT COUNT(*)::text AS total ${filtered}`, params);
        const position = await resolveListingPage(pool, q, filtered, smartOrder, params);
        const listParams = [...params, q.pageSize, (position.page - 1) * q.pageSize];
        const rows = await pool.query<RawNodeRow>(
          `SELECT n.*, ${nodeAuthorityColumns('$1', '$2')},
                  EXISTS (SELECT 1 FROM fs_favorites f WHERE ${favoriteActorMatchSql('f', '$1', '$2')} AND f.node_id = n.id) AS is_favorite
           ${filtered}
           ORDER BY ${smartOrder}, n.id
           LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
          listParams
        );

        const label = q.view === 'recent' ? '最近使用' : q.view === 'favorites' ? '收藏' : '回收站';
        return reply.code(200).send({
          items: rows.rows.map((r) => mapFileNode(r, config.appId, session.user)),
          breadcrumbs: [{ id: null, name: label }],
          total: Number(countRes.rows[0]?.total ?? 0),
          canCreate: false,
          ...position,
          pageSize: q.pageSize,
          nextCursor: null,
        });
      }

      // Standard directory browse inside a specific location
      const locationId = q.locationId?.trim() || 'space.personal';
      if (remoteStorage?.hasLocation(locationId)) {
        if (q.cursor !== undefined) {
          return sendError(reply, 400, 'VALIDATION_ERROR', 'Cursor pagination is not supported for remote NAS locations', request.id);
        }
        try {
          const result = await remoteStorage.listDirectory(
            {
              locationId,
              parentId: q.parentId,
              focusId: q.focusId,
              imageStep: q.imageStep,
              search: q.search,
              sort: q.sort,
              foldersOnly: q.foldersOnly === '1',
              page: q.page,
              pageSize: q.limit ?? q.pageSize,
            },
            session
          );
          return reply.code(200).send({ ...result, nextCursor: null });
        } catch (err) {
          if (err instanceof RemoteAuthError) {
            return sendError(reply, err.statusCode, err.code, err.message, request.id);
          }
          if (err instanceof StorageError) {
            return sendError(reply, err.statusCode, err.code, err.message, request.id);
          }
          throw err;
        }
      }

      const { location, permission } = await resolveLocationPermission(pool, session.user, locationId);
      if (!location) {
        return sendError(reply, 404, 'LOCATION_NOT_FOUND', 'Storage location not found', request.id);
      }
      if (permission === 'none') {
        return sendError(reply, 403, 'FORBIDDEN', 'You do not have access to this space', request.id);
      }

      // Validate parentId belongs to this location & user scope if provided
      const breadcrumbs: Array<{ id: string | null; name: string }> = [{ id: null, name: location.name }];
      let canCreate = !location.readOnly && (permission === 'write' || permission === 'admin');
      if (q.parentId) {
        const parentAccess = await checkNodeAccess(pool, session.user, q.parentId, 'read');
        if (
          !parentAccess.allowed ||
          parentAccess.node?.kind !== 'folder' ||
          parentAccess.node.location_id !== location.id
        ) {
          return sendError(reply, 403, 'FORBIDDEN', 'Folder not accessible', request.id);
        }
        canCreate &&= parentAccess.node.status === 'active';
        const chain = await pool.query<{ id: string; name: string }>(
          `WITH RECURSIVE ancestors AS (
             SELECT id, name, parent_id, 0 AS depth FROM fs_nodes WHERE id = $1
             UNION ALL
             SELECT p.id, p.name, p.parent_id, child.depth + 1
             FROM fs_nodes p JOIN ancestors child ON p.id = child.parent_id
           )
           SELECT id, name FROM ancestors ORDER BY depth DESC`,
          [q.parentId]
        );
        breadcrumbs.push(...chain.rows);
      }

      const params: unknown[] = [location.id];
      const conditions: string[] = [
        `n.location_id = $1`,
        `n.status IN ('active', 'missing')`,
      ];

      // When browsing a specific parent directory (!searchPattern), parentId was already verified as active
      // and not hidden by any trashed ancestor (or is root parent_id IS NULL), so per-row recursive CTE is unnecessary.
      if (searchPattern) {
        conditions.push(`NOT fs_hidden_by_parent(n.parent_id)`);
      }

      if (q.foldersOnly) conditions.push("n.kind = 'folder' AND n.status = 'active'");

      if (location.category === 'personal') {
        params.push(session.user.id, login);
        conditions.push(personalOwnerMatchSql('n', `$${params.length - 1}`, `$${params.length}`));
      }

      if (searchPattern) {
        params.push(searchPattern);
        conditions.push(`(n.name ILIKE $${params.length} OR n.virtual_path ILIKE $${params.length})`);
      } else if (q.parentId) {
        params.push(q.parentId);
        conditions.push(`n.parent_id = $${params.length}`);
      } else {
        conditions.push(`n.parent_id IS NULL`);
      }

      const cursorSort: 'name' | 'updated' | 'size' =
        q.sort === 'updated' ? 'updated' : q.sort === 'size' ? 'size' : 'name';
      const cursorScope = {
        userId: session.user.id,
        locationId: location.id,
        parentId: q.parentId ?? null,
        sort: cursorSort,
        search: searchTerm ?? '',
        foldersOnly: q.foldersOnly === '1',
      };

      const useCursorMode = q.cursor !== undefined || q.limit !== undefined;
      if (q.cursor !== undefined && q.sort === 'relevance') {
        return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid cursor sort mode', request.id);
      }

      let decodedCursor = null;
      if (q.cursor !== undefined) {
        decodedCursor = decodeAndVerifyNodesCursor(q.cursor, cursorScope, config.serviceSecret);
        if (!decodedCursor) {
          return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid or mismatched pagination cursor', request.id);
        }
      }

      const filtered = `FROM fs_nodes n JOIN fs_locations l ON l.id = n.location_id
        WHERE ${conditions.join(' AND ')}`;

      const buildNextCursor = (row: RawNodeRow): string =>
        encodeNodesCursor(
          {
            v: 1,
            ...cursorScope,
            kind: row.kind,
            name: row.name,
            ...(cursorSort === 'updated'
              ? { updatedAtUs: row.updated_at_us ?? row.updated_at.toISOString() }
              : {}),
            ...(cursorSort === 'size' ? { sizeBytes: Number(row.size_bytes ?? 0) } : {}),
            id: row.id,
          },
          config.serviceSecret
        );

      if (useCursorMode) {
        const effectiveLimit = q.limit ?? 100;
        const countRes = await pool.query<{ total: string }>(`SELECT COUNT(*)::text AS total ${filtered}`, params);
        const keysetParams = [...params];
        const keysetConditions = [...conditions];
        if (decodedCursor) {
          keysetConditions.push(buildKeysetPredicate(decodedCursor, keysetParams));
        }
        const keysetFiltered = `FROM fs_nodes n JOIN fs_locations l ON l.id = n.location_id
          WHERE ${keysetConditions.join(' AND ')}`;
        const favUserIdIdx = keysetParams.length + 1;
        const favLoginIdx = keysetParams.length + 2;
        const limitIdx = keysetParams.length + 3;
        const listParams = [...keysetParams, session.user.id, login, effectiveLimit + 1];
        const rows = await pool.query<RawNodeRow>(
          `SELECT n.*,
                  to_char(n.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at_us,
                  ${nodeAuthorityColumns(`$${favUserIdIdx}`, `$${favLoginIdx}`)},
                  EXISTS (SELECT 1 FROM fs_favorites f WHERE ${favoriteActorMatchSql('f', `$${favUserIdIdx}`, `$${favLoginIdx}`)} AND f.node_id = n.id) AS is_favorite
           ${keysetFiltered}
           ORDER BY ${orderSql}, n.id ASC
           LIMIT $${limitIdx}`,
          listParams
        );
        const hasMore = rows.rows.length > effectiveLimit;
        const pageRows = hasMore ? rows.rows.slice(0, effectiveLimit) : rows.rows;
        const lastRow = pageRows[pageRows.length - 1];
        const nextCursor = hasMore && lastRow ? buildNextCursor(lastRow) : null;

        return reply.code(200).send({
          items: pageRows.map((r) => mapFileNode(r, config.appId, session.user)),
          breadcrumbs,
          total: Number(countRes.rows[0]?.total ?? 0),
          canCreate,
          page: 1,
          pageSize: effectiveLimit,
          nextCursor,
        });
      }

      const countRes = await pool.query<{ total: string }>(`SELECT COUNT(*)::text AS total ${filtered}`, params);
      const total = Number(countRes.rows[0]?.total ?? 0);
      const position = await resolveListingPage(pool, q, filtered, orderSql, params);
      const offset = (position.page - 1) * q.pageSize;
      const listParams = [...params, session.user.id, login, q.pageSize + 1, offset];
      const favUserIdIdx = params.length + 1;
      const favLoginIdx = params.length + 2;
      const limitIdx = params.length + 3;
      const offsetIdx = params.length + 4;
      const rows = await pool.query<RawNodeRow>(
        `SELECT n.*,
                to_char(n.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at_us,
                ${nodeAuthorityColumns(`$${favUserIdIdx}`, `$${favLoginIdx}`)},
                EXISTS (SELECT 1 FROM fs_favorites f WHERE ${favoriteActorMatchSql('f', `$${favUserIdIdx}`, `$${favLoginIdx}`)} AND f.node_id = n.id) AS is_favorite
         ${filtered}
         ORDER BY ${orderSql}, n.id ASC
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        listParams
      );
      const hasMore = rows.rows.length > q.pageSize;
      const pageRows = hasMore ? rows.rows.slice(0, q.pageSize) : rows.rows;
      const lastRow = pageRows[pageRows.length - 1];
      const nextCursor = hasMore && lastRow ? buildNextCursor(lastRow) : null;

      return reply.code(200).send({
        items: pageRows.map((r) => mapFileNode(r, config.appId, session.user)),
        breadcrumbs,
        total,
        canCreate,
        ...position,
        pageSize: q.pageSize,
        nextCursor,
      });
    }
  );

  // 4. Get single node metadata & ResourceRef
  typedApp.get(
    '/api/v1/nodes/:id',
    {
      schema: {
        tags: ['Nodes'],
        summary: 'Get metadata and ResourceRef for a single file or folder node',
        operationId: 'getNode',
        security: [{ sessionCookie: [] }],
        params: NodeIdParamsSchema,
        response: {
          200: NodeResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireReadSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const { id } = request.params;

      const access = await checkNodeAccess(pool, session.user, id, 'read');
      if (!access.allowed) {
        if (access.reason === 'NOT_FOUND' && remoteStorage) {
          const remote = await remoteStorage.findNodeById(id, session);
          if (remote) return reply.code(200).send({ node: remote.node });
        }
        return sendError(
          reply,
          access.reason === 'NOT_FOUND' ? 404 : 403,
          access.reason ?? 'FORBIDDEN',
          access.reason === 'NOT_FOUND' ? 'Resource not found' : 'Access denied',
          request.id
        );
      }

      const res = await pool.query<RawNodeRow>(
        `SELECT n.*, ${nodeAuthorityColumns('$2', '$3')},
                EXISTS (SELECT 1 FROM fs_favorites f WHERE ${favoriteActorMatchSql('f', '$2', '$3')} AND f.node_id = n.id) AS is_favorite
         FROM fs_nodes n
         JOIN fs_locations l ON l.id = n.location_id
         WHERE n.id = $1`,
        [id, session.user.id, session.user.login]
      );
      const row = res.rows[0];
      if (!row) return sendError(reply, 404, 'NOT_FOUND', 'Resource not found', request.id);
      return reply.code(200).send({ node: mapFileNode(row, config.appId, session.user) });
    }
  );

  // 5. Create folder
  typedApp.post(
    '/api/v1/folders',
    {
      schema: {
        tags: ['Nodes'],
        summary: 'Create a folder (or reuse an existing folder when reuse=true)',
        operationId: 'createFolder',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: CreateFolderBodySchema,
        response: {
          200: NodeResponseSchema,
          201: NodeResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireMutationSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const body = request.body;

      const cleanName = sanitizeNodeName(body.name);
      if (!cleanName) {
        return sendError(reply, 400, 'INVALID_NAME', 'Folder name contains forbidden characters', request.id);
      }

      return runIdempotentJson(
        pool,
        request,
        reply,
        {
          actorUserId: session.user.id,
          route: '/api/v1/folders',
          requestPayload: {
            locationId: body.locationId,
            parentId: body.parentId ?? null,
            name: cleanName,
            reuse: body.reuse,
          },
        },
        async () => {
          const createdEvents: Array<{ locationId: string; locationCategory: string; parentId: string | null; nodeId: string }> = [];
          const result = await withFileTransaction(pool, async (db) => {
            await lockFileLocation(db, body.locationId);
            const { location, permission } = await resolveLocationPermission(
              db,
              session.user,
              body.locationId
            );
            if (!location) {
              sendError(reply, 404, 'LOCATION_NOT_FOUND', 'Storage location not found', request.id);
              return null;
            }
            if (location.readOnly) {
              sendError(reply, 403, 'READ_ONLY_MOUNT', 'Cannot create folder in a read-only mount', request.id);
              return null;
            }
            if (permission !== 'write' && permission !== 'admin') {
              sendError(reply, 403, 'FORBIDDEN', 'Write permission required', request.id);
              return null;
            }

            let parentPath = '';
            const parentId = body.parentId ?? null;
            if (parentId) {
              const parentAccess = await checkNodeAccess(db, session.user, parentId, 'write');
              if (
                !parentAccess.allowed ||
                !parentAccess.node ||
                parentAccess.node.kind !== 'folder' ||
                parentAccess.node.status !== 'active' ||
                parentAccess.node.location_id !== location.id
              ) {
                sendError(reply, 403, 'FORBIDDEN', 'Invalid parent folder', request.id);
                return null;
              }
              parentPath = parentAccess.node.virtual_path;
            }

            if (body.reuse) {
              const existing = await db.query<RawNodeRow>(
                `SELECT n.*, ${nodeAuthorityColumns('$4', '$5')}, false AS is_favorite
                 FROM fs_nodes n JOIN fs_locations l ON l.id = n.location_id
                 WHERE n.location_id = $1 AND n.parent_id IS NOT DISTINCT FROM $2::uuid
                   AND n.name = $3 AND n.kind = 'folder' AND n.status = 'active'
                   AND (l.category <> 'personal' OR ${personalOwnerMatchSql('n', '$4', '$5')})`,
                [location.id, parentId, cleanName, session.user.id, session.user.login]
              );
              if (existing.rows[0]) {
                return {
                  statusCode: 200,
                  body: { node: mapFileNode(existing.rows[0], config.appId, session.user) },
                };
              }
            }

            const virtualPath = parentPath ? `${parentPath}/${cleanName}` : `/${cleanName}`;
            const id = randomUUID();
            await db.query(
              `INSERT INTO fs_nodes (
                 id, location_id, parent_id, kind, name, virtual_path,
                 mime_type, extension, size_bytes, owner_login, owner_user_id, status
               ) VALUES ($1,$2,$3,'folder',$4,$5,'inode/directory','',0,$6,$7,'active')`,
              [id, location.id, parentId, cleanName, virtualPath, session.user.login, session.user.id]
            );

            await db.query(
              `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
               VALUES ($1, $2, 'files.folder.create', 'folder', $3, 'success', $4, $5::jsonb)`,
              [session.user.id, session.user.login, id, request.id, JSON.stringify({ locationId: location.id, virtualPath })]
            );

            const created = await db.query<RawNodeRow>(
              `SELECT n.*, ${nodeAuthorityColumns('$2', '$3')}, false AS is_favorite
               FROM fs_nodes n JOIN fs_locations l ON l.id = n.location_id WHERE n.id = $1`,
              [id, session.user.id, session.user.login]
            );
            createdEvents.push({
              locationId: location.id,
              locationCategory: location.category,
              parentId,
              nodeId: id,
            });
            return {
              statusCode: 201,
              body: { node: mapFileNode(created.rows[0]!, config.appId, session.user) },
            };
          });
          if (result && eventBus) {
            for (const ev of createdEvents) {
              eventBus.publish({
                type: 'node.changed',
                locationId: ev.locationId,
                parentId: ev.parentId,
                nodeId: ev.nodeId,
                action: 'folder.create',
                at: new Date().toISOString(),
                visibility: {
                  locationCategory: ev.locationCategory,
                  ownerUserId: session.user.id,
                  ownerLogin: session.user.login,
                },
              });
            }
          }
          return result;
        }
      );
    }
  );

  // 6. Streaming file upload (multipart/form-data -> ManagedPosixStorageAdapter, zero full-file RAM buffer)
  // Non-JSON requestBody enriched in OpenAPI transformObject; never attach Zod body validator here.
  typedApp.post(
    '/api/v1/files/upload',
    {
      schema: {
        tags: ['Files'],
        summary: 'Stream a single multipart/form-data file upload into managed storage',
        operationId: 'uploadFile',
        security: [{ sessionCookie: [], csrfToken: [] }],
        querystring: UploadFileQuerySchema,
        response: {
          201: NodeResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          413: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireMutationSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;

      const { locationId, conflict, replaceId } = request.query;
      const parentId = request.query.parentId ?? null;
      const ifMatch = extractIfMatchHeader(request);

      const { location, permission } = await resolveLocationPermission(pool, session.user, locationId);
      if (!location) {
        return sendError(reply, 404, 'LOCATION_NOT_FOUND', 'Storage location not found', request.id);
      }
      if (location.readOnly) {
        return sendError(reply, 403, 'READ_ONLY_MOUNT', 'Cannot upload files to a read-only mount', request.id);
      }
      if (permission !== 'write' && permission !== 'admin') {
        return sendError(reply, 403, 'FORBIDDEN', 'Write permission required to upload', request.id);
      }

      if (parentId) {
        const parentAccess = await checkNodeAccess(pool, session.user, parentId, 'write');
        if (
          !parentAccess.allowed ||
          !parentAccess.node ||
          parentAccess.node.kind !== 'folder' ||
          parentAccess.node.status !== 'active' ||
          parentAccess.node.location_id !== location.id
        ) {
          return sendError(reply, 403, 'FORBIDDEN', 'Invalid parent folder', request.id);
        }
      }

      const part = await request.file();
      if (!part) {
        return sendError(reply, 400, 'NO_FILE', 'Multipart file field is required', request.id);
      }

      const cleanName = sanitizeNodeName(part.filename);
      if (!cleanName) {
        part.file.resume();
        return sendError(reply, 400, 'INVALID_FILENAME', 'Filename contains forbidden characters', request.id);
      }

      const id = randomUUID();
      await pool.query('INSERT INTO fs_pending_uploads (id) VALUES ($1)', [id]);
      let idempotencyAcquired: { key: string; actorUserId: string } | null = null;
      try {
        const stored = await stageUpload(pool, adapters.managed, part.file, config.maxUploadBytes, id);
        if (part.file.truncated) {
          throw new StorageError('PAYLOAD_TOO_LARGE', 'File exceeds maximum upload size', 413);
        }
        if (!(await requireFileSession(request, reply, pool, config, platformClient))) return;

        const idemGuard = await beginIdempotentOperation(pool, request, reply, {
          actorUserId: session.user.id,
          route: '/api/v1/files/upload',
          requestPayload: {
            locationId,
            parentId,
            replaceId: replaceId ?? null,
            conflict,
            filename: cleanName,
            sha256: stored.sha256,
            ifMatch,
          },
        });
        if (idemGuard.mode === 'replied') return;
        if (idemGuard.mode === 'acquired') {
          idempotencyAcquired = { key: idemGuard.key, actorUserId: idemGuard.actorUserId };
        }

        const node = await withFileTransaction(pool, async (db) => {
          const pending = await db.query(
            'SELECT 1 FROM fs_pending_uploads WHERE id = $1 AND lease_until > now() FOR UPDATE',
            [id]
          );
          if (!pending.rowCount) throw new Error('Upload no longer pending');

          const nodeId = await publishManagedUpload(
            db,
            session,
            id,
            {
              locationId,
              parentId,
              replaceId,
              ifMatch,
              conflict,
              name: cleanName,
              mime: part.mimetype,
            },
            stored,
            request.id
          );
          if (!nodeId) return null;
          const created = await db.query<RawNodeRow>(
            `SELECT n.*, ${nodeAuthorityColumns('$2', '$3')}, false AS is_favorite
             FROM fs_nodes n JOIN fs_locations l ON l.id = n.location_id WHERE n.id = $1`,
            [nodeId, session.user.id, session.user.login]
          );
          await db.query('DELETE FROM fs_pending_uploads WHERE id = $1', [id]);
          return mapFileNode(created.rows[0]!, config.appId, session.user);
        });
        if (node) {
          if (idempotencyAcquired) {
            await completeIdempotentOperation(
              pool,
              idempotencyAcquired.actorUserId,
              idempotencyAcquired.key,
              201,
              { node }
            );
          }
          eventBus?.publish({
            type: 'node.changed',
            locationId: node.locationId,
            parentId: node.parentId,
            nodeId: node.id,
            action: replaceId ? 'version.upload' : 'file.upload',
            at: new Date().toISOString(),
            visibility: {
              locationCategory: location.category,
              ownerUserId: session.user.id,
              ownerLogin: session.user.login,
            },
          });
          return reply.code(201).send({ node });
        }
        if (idempotencyAcquired) {
          await failIdempotentOperation(pool, idempotencyAcquired.actorUserId, idempotencyAcquired.key, 403).catch(() => {});
        }
        if (reply.sent) return;
        return sendError(reply, 403, 'FORBIDDEN', 'Upload destination is no longer writable', request.id);
      } catch (err) {
        if (idempotencyAcquired) {
          const status = err instanceof StorageError ? err.statusCode : 500;
          await failIdempotentOperation(pool, idempotencyAcquired.actorUserId, idempotencyAcquired.key, status).catch(() => {});
        }
        if (err instanceof StorageError) {
          return sendError(reply, err.statusCode, err.code, err.message, request.id);
        }
        throw err;
      } finally {
        await cleanPendingUpload(pool, adapters.managed, id).catch((err: unknown) =>
          request.log.error({ err, uploadId: id }, 'Upload cleanup will be retried')
        );
      }
    }
  );

  // 7. Streaming file download & Quick Look preview with RFC 9110 Range (206 Partial Content) support
  // Non-JSON 200/206/304 responses enriched in OpenAPI transformObject; never attach JSON serializer for 200/206.
  typedApp.get(
    '/api/v1/files/:id/content',
    {
      schema: {
        tags: ['Files'],
        summary: 'Stream file binary content with RFC 9110 HTTP Range (206 Partial Content) support',
        operationId: 'getFileContent',
        security: [{ sessionCookie: [] }],
        params: NodeIdParamsSchema,
        querystring: FileContentQuerySchema,
        response: {
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          416: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireReadSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;

      const { id } = request.params;
      const { version, transfer, download, recordRecent } = request.query;
      if (transfer && download !== '1') {
        return sendError(reply, 400, 'VALIDATION_ERROR', 'Download task requires an attachment request', request.id);
      }
      const tracked = trackDownload(transfer, session.id, { kind: 'file', id, version }, request, reply);
      if (!tracked) return;
      const required = version === undefined ? 'read' : 'write';
      const access = await checkNodeAccess(pool, session.user, id, required);
      if (!access.allowed || !access.node) {
        if (access.reason === 'NOT_FOUND' && version === undefined && remoteStorage) {
          try {
            const remoteInfo = await remoteStorage.statById(id, session);
            if (!remoteInfo) {
              return sendError(reply, 404, 'NOT_FOUND', 'File not found', request.id);
            }
            const ifRange = request.headers['if-range'];
            const etag = remoteInfo.record.etag;
            const rangeHeader =
              !ifRange || (etag && !etag.startsWith('W/') && ifRange === etag) ? request.headers.range : undefined;
            const parsedRange = parseHttpRangeHeader(rangeHeader, remoteInfo.sizeBytes);
            if (parsedRange === 'invalid') {
              reply.header('Content-Range', `bytes */${remoteInfo.sizeBytes}`);
              return sendError(reply, 416, 'INVALID_RANGE', 'Requested range not satisfiable', request.id);
            }

            const { record, result: readRes } = await remoteStorage.openReadStreamById(
              id,
              session,
              parsedRange ?? undefined
            );
            const inlineMime = download === '1' ? null : safeInlineMime(record.name, record.mime_type);
            const disposition = inlineMime ? 'inline' : 'attachment';
            reply.header('Content-Security-Policy', "sandbox; default-src 'none'; frame-ancestors 'none'");
            reply.header('Content-Type', inlineMime ?? 'application/octet-stream');
            reply.header('Accept-Ranges', 'bytes');
            reply.header('X-Content-Type-Options', 'nosniff');
            reply.header('Content-Disposition', encodeContentDisposition(disposition, record.name));
            if (etag) reply.header('ETag', etag);

            const streamReply: FastifyReply = reply;
            if (readRes.isPartial) {
              const chunkLen = readRes.end - readRes.start + 1;
              streamReply.code(206);
              streamReply.header('Content-Range', `bytes ${readRes.start}-${readRes.end}/${readRes.totalSize}`);
              streamReply.header('Content-Length', String(chunkLen));
            } else {
              streamReply.code(200);
              streamReply.header('Content-Length', String(readRes.totalSize));
            }

            watchFileStream(readRes.stream, streamReply, pool, platformClient, session, async () => {
              const found = await remoteStorage.findNodeById(id, session);
              return Boolean(found);
            });
            return streamReply.send(tracked.stream(readRes.stream, readRes.totalSize, readRes.start));
          } catch (err) {
            if (err instanceof RemoteAuthError) {
              return sendError(reply, err.statusCode, err.code, err.message, request.id);
            }
            if (err instanceof StorageError) {
              return sendError(reply, err.statusCode, err.code, err.message, request.id);
            }
            throw err;
          }
        }
        return sendError(
          reply,
          access.reason === 'NOT_FOUND' ? 404 : 403,
          access.reason ?? 'FORBIDDEN',
          access.reason === 'NOT_FOUND' ? 'File not found' : 'Access denied',
          request.id
        );
      }
      const node = access.node;
      if (node.status !== 'active') {
        return sendError(reply, 404, 'RESOURCE_MISSING', 'File content is unavailable', request.id);
      }
      if (node.kind !== 'file' || !node.storage_key) {
        return sendError(reply, 400, 'NOT_A_FILE', 'Requested resource is not a file', request.id);
      }

      const revision =
        version === undefined
          ? undefined
          : (
              await pool.query<FileRevision>(
                'SELECT version, storage_key, size_bytes, sha256, etag, mime_type FROM fs_file_versions WHERE node_id = $1 AND version = $2',
                [id, version]
              )
            ).rows[0];
      if (version !== undefined && !revision) {
        return sendError(reply, 404, 'NOT_FOUND', 'File version not found', request.id);
      }
      const key = revision?.storage_key ?? node.storage_key;
      const etag = revision?.etag ?? node.etag;

      try {
        const adapter = resolveAdapter(node.location_adapter_kind, node.location_id, adapters);
        const st = await adapter.stat(key);
        if (!st.exists) {
          if (adapter.mode === 'managed' && !revision) {
            await pool.query(
              `UPDATE fs_nodes SET status = 'missing', updated_at = now()
               WHERE id = $1 AND status = 'active' AND etag IS NOT DISTINCT FROM $2`,
              [node.id, node.etag]
            );
          }
          return sendError(
            reply,
            404,
            'RESOURCE_MISSING',
            '底层文件已从存储位置移除或移动，请刷新目录或联系管理员。',
            request.id
          );
        }

        const ifRange = request.headers['if-range'];
        const rangeHeader =
          !ifRange || (etag && !etag.startsWith('W/') && ifRange === etag) ? request.headers.range : undefined;
        const parsedRange = parseHttpRangeHeader(rangeHeader, st.sizeBytes);
        if (parsedRange === 'invalid') {
          reply.header('Content-Range', `bytes */${st.sizeBytes}`);
          return sendError(reply, 416, 'INVALID_RANGE', 'Requested range not satisfiable', request.id);
        }

        const readRes = await adapter.openReadStream(
          key,
          parsedRange ?? undefined,
          node.external_fingerprint
            ? { fingerprint: node.external_fingerprint, identity: node.external_identity }
            : undefined
        );

        if (recordRecent !== '0') {
          void pool
            .query(
              `INSERT INTO fs_user_recent_resources (user_id, node_id) VALUES ($1, $2)
               ON CONFLICT (user_id, node_id) DO UPDATE SET accessed_at = now()
               WHERE fs_user_recent_resources.accessed_at < now() - interval '30 seconds'`,
              [session.user.id, node.id]
            )
            .catch((err: unknown) => request.log.debug({ err }, 'Could not record file access'));
        }

        const inlineMime =
          download === '1' ? null : safeInlineMime(node.name, revision?.mime_type ?? node.mime_type);
        const disposition = inlineMime ? 'inline' : 'attachment';
        reply.header('Content-Security-Policy', "sandbox; default-src 'none'; frame-ancestors 'none'");
        reply.header('Content-Type', inlineMime ?? 'application/octet-stream');
        reply.header('Accept-Ranges', 'bytes');
        reply.header('X-Content-Type-Options', 'nosniff');
        reply.header('Content-Disposition', encodeContentDisposition(disposition, node.name));
        if (etag) reply.header('ETag', etag);

        const streamReply: FastifyReply = reply;
        if (readRes.isPartial) {
          const chunkLen = readRes.end - readRes.start + 1;
          streamReply.code(206);
          streamReply.header('Content-Range', `bytes ${readRes.start}-${readRes.end}/${readRes.totalSize}`);
          streamReply.header('Content-Length', String(chunkLen));
        } else {
          streamReply.code(200);
          streamReply.header('Content-Length', String(readRes.totalSize));
        }

        watchFileStream(readRes.stream, streamReply, pool, platformClient, session, async () => {
          const current = await checkNodeAccess(pool, session.user, id, required);
          return current.allowed && current.node?.status === 'active';
        });
        return streamReply.send(tracked.stream(readRes.stream, readRes.totalSize, readRes.start));
      } catch (err) {
        if (err instanceof StorageError) {
          return sendError(reply, err.statusCode, err.code, err.message, request.id);
        }
        throw err;
      }
    }
  );

  // 8. Rename, Move, or Favorite a node
  typedApp.patch(
    '/api/v1/nodes/:id',
    {
      schema: {
        tags: ['Nodes'],
        summary: 'Rename, move within the same space, or toggle favorite on a node',
        operationId: 'updateNode',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: NodeIdParamsSchema,
        body: PatchNodeBodySchema,
        response: {
          200: NodeResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireMutationSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const { id } = request.params;
      const body = request.body;
      const ifMatch = extractIfMatchHeader(request);

      return runIdempotentJson(
        pool,
        request,
        reply,
        {
          actorUserId: session.user.id,
          route: '/api/v1/nodes/:id',
          requestPayload: { id, body, ifMatch },
        },
        async () => {
          const pendingEvents: Array<{
            locationId: string;
            locationCategory: string;
            ownerUserId: string | null;
            ownerLogin: string;
            parentId: string | null;
            nodeId: string;
            action: string;
          }> = [];
          const result = await withFileTransaction(pool, async (db) => {
            await lockNodeLocation(db, id);
            const wantsMutation = body.name !== undefined || body.parentId !== undefined;
            const access = await checkNodeAccess(db, session.user, id, wantsMutation ? 'write' : 'read');
            if (!access.allowed || !access.node) {
              sendError(
                reply,
                access.reason === 'NOT_FOUND' ? 404 : 403,
                access.reason ?? 'FORBIDDEN',
                access.reason === 'READ_ONLY_MOUNT'
                  ? 'External NAS mount is read-only'
                  : 'Not authorized to modify this resource',
                request.id
              );
              return null;
            }

            const node = access.node;
            if (!matchesIfMatch(ifMatch, node.etag)) {
              sendError(
                reply,
                409,
                'CONFLICT',
                'If-Match ETag does not match current resource version',
                request.id
              );
              return null;
            }

            if (wantsMutation) {
              let nextName = node.name;
              if (body.name !== undefined) {
                const clean = sanitizeNodeName(body.name);
                if (!clean) {
                  sendError(reply, 400, 'INVALID_NAME', 'Name contains forbidden characters', request.id);
                  return null;
                }
                nextName = clean;
              }

              let nextParentId = node.parent_id;
              let parentPath = '';
              if (body.parentId !== undefined) {
                nextParentId = body.parentId;
                if (nextParentId === node.id) {
                  sendError(reply, 400, 'INVALID_MOVE', 'Cannot move folder into itself', request.id);
                  return null;
                }
              }

              if (nextParentId) {
                const targetParent = await checkNodeAccess(db, session.user, nextParentId, 'write');
                if (
                  !targetParent.allowed ||
                  !targetParent.node ||
                  targetParent.node.kind !== 'folder' ||
                  targetParent.node.status !== 'active' ||
                  (node.location_category === 'personal' && !isSamePersonalOwner(targetParent.node, node)) ||
                  targetParent.node.location_id !== node.location_id
                ) {
                  sendError(reply, 403, 'FORBIDDEN', 'Invalid destination folder', request.id);
                  return null;
                }
                if (node.kind === 'folder') {
                  const descendant = await db.query(`${subtreeSql} SELECT 1 FROM subtree WHERE id = $2`, [
                    node.id,
                    nextParentId,
                  ]);
                  if (descendant.rowCount) {
                    sendError(
                      reply,
                      400,
                      'INVALID_MOVE',
                      'Cannot move folder into its own subfolder',
                      request.id
                    );
                    return null;
                  }
                }
                parentPath = targetParent.node.virtual_path;
              }

              if (body.conflict === 'keepBoth' && (nextName !== node.name || nextParentId !== node.parent_id)) {
                nextName = await availableSiblingName(
                  db,
                  {
                    locationId: node.location_id,
                    parentId: nextParentId,
                    owner:
                      node.location_category === 'personal'
                        ? { userId: node.owner_user_id ?? null, login: node.owner_login }
                        : null,
                  },
                  nextName,
                  node.kind === 'file'
                );
              }
              const nextVirtualPath = parentPath ? `${parentPath}/${nextName}` : `/${nextName}`;
              const nextExt = node.kind === 'file' ? extractExtension(nextName) : '';
              const nextMime = node.kind === 'file' ? inferMimeType(nextName, node.mime_type) : 'inode/directory';

              await db.query(
                `UPDATE fs_nodes
                 SET name = $1, parent_id = $2, virtual_path = $3, extension = $4, mime_type = $5, updated_at = now()
                 WHERE id = $6`,
                [nextName, nextParentId, nextVirtualPath, nextExt, nextMime, node.id]
              );

              // Update descendant virtual paths if a folder was renamed or moved
              if (node.kind === 'folder' && nextVirtualPath !== node.virtual_path) {
                await db.query(
                  `WITH RECURSIVE paths(id, virtual_path) AS (
                     SELECT id, virtual_path FROM fs_nodes WHERE id = $1
                     UNION ALL
                     SELECT n.id, p.virtual_path || '/' || n.name
                     FROM fs_nodes n JOIN paths p ON n.parent_id = p.id
                   )
                   UPDATE fs_nodes n SET virtual_path = p.virtual_path, updated_at = now()
                   FROM paths p WHERE n.id = p.id AND n.id <> $1`,
                  [node.id]
                );
              }

              await db.query(
                `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
                 VALUES ($1, $2, 'files.node.update', $3, $4, 'success', $5, $6::jsonb)`,
                [
                  session.user.id,
                  session.user.login,
                  node.kind,
                  node.id,
                  request.id,
                  JSON.stringify({ from: node.virtual_path, to: nextVirtualPath }),
                ]
              );

              const actionName = nextParentId !== node.parent_id ? 'node.move' : 'node.rename';
              pendingEvents.push({
                locationId: node.location_id,
                locationCategory: node.location_category,
                ownerUserId: node.owner_user_id ?? null,
                ownerLogin: node.owner_login,
                parentId: nextParentId,
                nodeId: node.id,
                action: actionName,
              });
              if (nextParentId !== node.parent_id) {
                pendingEvents.push({
                  locationId: node.location_id,
                  locationCategory: node.location_category,
                  ownerUserId: node.owner_user_id ?? null,
                  ownerLogin: node.owner_login,
                  parentId: node.parent_id,
                  nodeId: node.id,
                  action: actionName,
                });
              }
            }

            if (body.isFavorite !== undefined) {
              if (body.isFavorite) {
                await db.query(
                  `DELETE FROM fs_favorites
                   WHERE node_id = $3 AND (user_id = $1::uuid OR (user_id IS NULL AND user_login = $2))`,
                  [session.user.id, session.user.login, node.id]
                );
                await db.query(
                  `INSERT INTO fs_favorites (user_id, user_login, node_id) VALUES ($1, $2, $3)
                   ON CONFLICT (user_login, node_id) DO UPDATE SET user_id = EXCLUDED.user_id`,
                  [session.user.id, session.user.login, node.id]
                );
              } else {
                await db.query(
                  `DELETE FROM fs_favorites
                   WHERE node_id = $3 AND (user_id = $1::uuid OR (user_id IS NULL AND user_login = $2))`,
                  [session.user.id, session.user.login, node.id]
                );
              }
            }

            const updated = await db.query<RawNodeRow>(
              `SELECT n.*, ${nodeAuthorityColumns('$2', '$3')},
                      EXISTS (SELECT 1 FROM fs_favorites f WHERE ${favoriteActorMatchSql('f', '$2', '$3')} AND f.node_id = n.id) AS is_favorite
               FROM fs_nodes n JOIN fs_locations l ON l.id = n.location_id WHERE n.id = $1`,
              [node.id, session.user.id, session.user.login]
            );
            return {
              statusCode: 200,
              body: { node: mapFileNode(updated.rows[0]!, config.appId, session.user) },
            };
          });
          if (result && eventBus) {
            const at = new Date().toISOString();
            for (const ev of pendingEvents) {
              eventBus.publish({
                type: 'node.changed',
                locationId: ev.locationId,
                parentId: ev.parentId,
                nodeId: ev.nodeId,
                action: ev.action,
                at,
                visibility: {
                  locationCategory: ev.locationCategory,
                  ownerUserId: ev.ownerUserId,
                  ownerLogin: ev.ownerLogin,
                },
              });
            }
          }
          return result;
        }
      );
    }
  );

  // 10. Soft-delete to Trash or permanently purge
  typedApp.delete(
    '/api/v1/nodes/:id',
    {
      schema: {
        tags: ['Nodes'],
        summary: 'Move a node to Trash or permanently purge a trashed node (permanent=1)',
        operationId: 'deleteNode',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: NodeIdParamsSchema,
        querystring: DeleteNodeQuerySchema,
        response: {
          200: DeleteNodeResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireMutationSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const { id } = request.params;
      const permanent = request.query.permanent === '1';
      const ifMatch = extractIfMatchHeader(request);

      const node = await withFileTransaction(pool, async (db) => {
        await lockNodeLocation(db, id);
        const access = await checkNodeAccess(db, session.user, id, 'write', { allowTrash: true });
        if (!access.allowed || !access.node) {
          sendError(
            reply,
            access.reason === 'NOT_FOUND' ? 404 : 403,
            access.reason ?? 'FORBIDDEN',
            'Not authorized to delete this resource',
            request.id
          );
          return null;
        }

        const target = access.node;
        if (!matchesIfMatch(ifMatch, target.etag)) {
          sendError(
            reply,
            409,
            'CONFLICT',
            'If-Match ETag does not match current resource version',
            request.id
          );
          return null;
        }
        if (permanent) {
          if (target.status !== 'trashed') {
            sendError(reply, 409, 'NOT_TRASHED', 'Move the resource to Trash before purging', request.id);
            return null;
          }
          const protectedCheck = await db.query<{ protected: boolean }>(
            `${subtreeSql}
             SELECT (
               EXISTS (
                 SELECT 1 FROM fs_file_versions v
                 JOIN subtree s ON s.id = v.node_id
                 WHERE v.retention_state <> 'standard'
               )
               OR EXISTS (
                 SELECT 1 FROM fs_resource_links rl
                 WHERE rl.node_id IN (SELECT id FROM subtree)
                    OR rl.version_id IN (
                      SELECT v.id FROM fs_file_versions v JOIN subtree s ON s.id = v.node_id
                    )
               )
             ) AS protected`,
            [id]
          );
          if (protectedCheck.rows[0]?.protected) {
            sendError(
              reply,
              409,
              'CONFLICT',
              'Resource is protected by a pinned submission version or active business link and cannot be purged',
              request.id,
              undefined,
              { retryable: false }
            );
            return null;
          }
          await db.query(
            'UPDATE fs_nodes SET purge_started_at = COALESCE(purge_started_at, now()) WHERE id = $1',
            [id]
          );
        } else if (target.status !== 'trashed') {
          await db.query(
            "UPDATE fs_nodes SET status = 'trashed', trashed_at = now(), updated_at = now() WHERE id = $1",
            [id]
          );
          await db.query(
            `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id)
             VALUES ($1, $2, 'files.node.trash', $3, $4, 'success', $5)`,
            [session.user.id, session.user.login, target.kind, id, request.id]
          );
        }
        return target;
      });
      if (!node) return;
      if (!permanent) {
        eventBus?.publish({
          type: 'node.changed',
          locationId: node.location_id,
          parentId: node.parent_id,
          nodeId: node.id,
          action: 'node.trash',
          at: new Date().toISOString(),
          visibility: {
            locationCategory: node.location_category,
            ownerUserId: node.owner_user_id ?? null,
            ownerLogin: node.owner_login,
          },
        });
        return reply.code(200).send({ ok: true, trashed: true });
      }

      try {
        let blockedByRetention = false;
        await withFileTransaction(pool, async (db) => {
          await lockStorageReferences(db);
          await lockNodeLocation(db, id);
          const protectedCheck = await db.query<{ protected: boolean }>(
            `${subtreeSql}
             SELECT (
               EXISTS (
                 SELECT 1 FROM fs_file_versions v
                 JOIN subtree s ON s.id = v.node_id
                 WHERE v.retention_state <> 'standard'
               )
               OR EXISTS (
                 SELECT 1 FROM fs_resource_links rl
                 WHERE rl.node_id IN (SELECT id FROM subtree)
                    OR rl.version_id IN (
                      SELECT v.id FROM fs_file_versions v JOIN subtree s ON s.id = v.node_id
                    )
               )
             ) AS protected`,
            [id]
          );
          if (protectedCheck.rows[0]?.protected) {
            blockedByRetention = true;
            await db.query('UPDATE fs_nodes SET purge_started_at = NULL WHERE id = $1', [id]);
            return;
          }
          const keys = await db.query<{ storage_key: string }>(
            `${subtreeSql}, objects AS (
               SELECT n.storage_key FROM fs_nodes n JOIN subtree s ON n.id = s.id WHERE n.storage_key IS NOT NULL
               UNION
               SELECT v.storage_key FROM fs_file_versions v JOIN subtree s ON v.node_id = s.id
             )
             SELECT o.storage_key FROM objects o
             WHERE NOT EXISTS (
               SELECT 1 FROM fs_nodes other JOIN fs_locations loc ON loc.id = other.location_id
               WHERE other.storage_key = o.storage_key AND loc.adapter_kind = $2
                 AND NOT EXISTS (SELECT 1 FROM subtree owned WHERE owned.id = other.id)
             ) AND NOT EXISTS (
               SELECT 1 FROM fs_file_versions v WHERE $2 = 'managed_posix' AND v.storage_key = o.storage_key
                 AND NOT EXISTS (SELECT 1 FROM subtree owned WHERE owned.id = v.node_id)
             ) AND NOT EXISTS (
               SELECT 1 FROM fs_file_versions pv
               WHERE $2 = 'managed_posix' AND pv.storage_key = o.storage_key AND pv.retention_state <> 'standard'
             ) AND NOT EXISTS (
               SELECT 1 FROM fs_resource_links rl
               JOIN fs_nodes rn ON rn.id = rl.node_id
               WHERE $2 = 'managed_posix' AND rn.storage_key = o.storage_key
             ) AND NOT EXISTS (
               SELECT 1 FROM fs_resource_links rl
               JOIN fs_file_versions rv ON rv.id = rl.version_id
               WHERE $2 = 'managed_posix' AND rv.storage_key = o.storage_key
             )`,
            [id, node.location_adapter_kind]
          );
          const adapter = resolveAdapter(node.location_adapter_kind, node.location_id, adapters);
          for (const { storage_key } of keys.rows) await adapter.deleteObject(storage_key);
          const deleted = await db.query('DELETE FROM fs_nodes WHERE id = $1', [id]);
          if (deleted.rowCount) {
            await db.query(
              `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id)
               VALUES ($1, $2, 'files.node.purge', $3, $4, 'success', $5)`,
              [session.user.id, session.user.login, node.kind, id, request.id]
            );
          }
        });
        if (blockedByRetention) {
          return sendError(
            reply,
            409,
            'CONFLICT',
            'Resource is protected by a pinned submission version or active business link and cannot be purged',
            request.id,
            undefined,
            { retryable: false }
          );
        }
      } catch (err) {
        if (err && typeof err === 'object' && 'code' in err && err.code === '23503') {
          return sendError(
            reply,
            409,
            'CONFLICT',
            'Resource is referenced by active business links and cannot be purged',
            request.id,
            undefined,
            { retryable: false }
          );
        }
        request.log.error({ err, nodeId: id }, 'File purge is pending retry');
        return sendError(reply, 503, 'PURGE_PENDING', 'Purge incomplete. Retry permanent deletion.', request.id);
      }
      eventBus?.publish({
        type: 'node.changed',
        locationId: node.location_id,
        parentId: node.parent_id,
        nodeId: node.id,
        action: 'node.purge',
        at: new Date().toISOString(),
        visibility: {
          locationCategory: node.location_category,
          ownerUserId: node.owner_user_id ?? null,
          ownerLogin: node.owner_login,
        },
      });
      return reply.code(200).send({ ok: true, purged: true });
    }
  );

  // 11. Restore from Trash
  typedApp.post(
    '/api/v1/nodes/:id/restore',
    {
      schema: {
        tags: ['Nodes'],
        summary: 'Restore a trashed file or folder back to active state',
        operationId: 'restoreNode',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: NodeIdParamsSchema,
        response: {
          200: RestoreNodeResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireMutationSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const { id } = request.params;
      const ifMatch = extractIfMatchHeader(request);

      return runIdempotentJson(
        pool,
        request,
        reply,
        {
          actorUserId: session.user.id,
          route: '/api/v1/nodes/:id/restore',
          requestPayload: { id, ifMatch },
        },
        async () => {
          const restoredNodes: Array<{
            locationId: string;
            locationCategory: string;
            ownerUserId: string | null;
            ownerLogin: string;
            parentId: string | null;
          }> = [];
          const result = await withFileTransaction(pool, async (db) => {
            await lockNodeLocation(db, id);
            const access = await checkNodeAccess(db, session.user, id, 'write', { allowTrash: true });
            if (!access.allowed || !access.node) {
              sendError(
                reply,
                access.reason === 'NOT_FOUND' ? 404 : 403,
                access.reason ?? 'FORBIDDEN',
                'Not authorized to restore this resource',
                request.id
              );
              return null;
            }
            if (!matchesIfMatch(ifMatch, access.node.etag)) {
              sendError(
                reply,
                409,
                'CONFLICT',
                'If-Match ETag does not match current resource version',
                request.id
              );
              return null;
            }
            if (access.node.purge_started_at) {
              sendError(reply, 409, 'PURGE_PENDING', 'Permanent deletion has already started', request.id);
              return null;
            }
            if (access.node.status !== 'trashed') {
              sendError(reply, 409, 'NOT_TRASHED', 'Resource is not in Trash', request.id);
              return null;
            }
            await db.query(
              "UPDATE fs_nodes SET status = 'active', trashed_at = NULL, updated_at = now() WHERE id = $1",
              [id]
            );
            await db.query(
              `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id)
               VALUES ($1, $2, 'files.node.restore', $3, $4, 'success', $5)`,
              [session.user.id, session.user.login, access.node.kind, id, request.id]
            );
            restoredNodes.push({
              locationId: access.node.location_id,
              locationCategory: access.node.location_category,
              ownerUserId: access.node.owner_user_id ?? null,
              ownerLogin: access.node.owner_login,
              parentId: access.node.parent_id,
            });
            return { statusCode: 200, body: { ok: true, restored: true } };
          });
          if (result && eventBus) {
            for (const restoredNode of restoredNodes) {
              eventBus.publish({
                type: 'node.changed',
                locationId: restoredNode.locationId,
                parentId: restoredNode.parentId,
                nodeId: id,
                action: 'node.restore',
                at: new Date().toISOString(),
                visibility: {
                  locationCategory: restoredNode.locationCategory,
                  ownerUserId: restoredNode.ownerUserId,
                  ownerLogin: restoredNode.ownerLogin,
                },
              });
            }
          }
          return result;
        }
      );
    }
  );
}
