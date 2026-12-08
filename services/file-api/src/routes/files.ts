import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { FileNodeSchema, type FileNode } from '@swhi/system-contracts';
import type { FileApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { checkNodeAccess, resolveLocationPermission } from '../auth/scope.js';
import { requireFileSession, sendError, verifyTrustedOrigin, watchFileStream } from '../auth/session.js';
import {
  type ManagedPosixStorageAdapter,
  type MountedDirectoryAdapter,
  type StorageAdapter,
  StorageError,
  parseHttpRangeHeader,
} from '../storage/adapter.js';
import { extractExtension, inferMimeType, safeInlineMime, sanitizeNodeName } from '../storage/mime.js';
import { syncExternalMountToDb } from '../storage/mount-index.js';
import { lockFileLocation, lockNodeLocation, subtreeSql, withFileTransaction } from '../storage/tree.js';
import { cleanPendingUpload } from '../storage/uploads.js';

const NodesQuerySchema = z.object({
  locationId: z.string().max(80).optional(),
  parentId: z.string().uuid().optional(),
  view: z.enum(['browse', 'recent', 'favorites', 'shared', 'trash']).default('browse'),
  search: z.string().max(120).optional(),
  sort: z.enum(['name', 'updated', 'size']).default('name'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

const CreateFolderSchema = z.object({
  locationId: z.string().min(1).max(80),
  parentId: z.string().uuid().nullable().optional(),
  name: z.string().min(1).max(200),
});

const PatchNodeSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  parentId: z.string().uuid().nullable().optional(),
  isFavorite: z.boolean().optional(),
});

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
  status: 'active' | 'trashed' | 'missing';
  created_at: Date;
  updated_at: Date;
  trashed_at: Date | null;
  location_read_only: boolean;
  is_favorite: boolean;
  shared_by_login?: string | null;
  share_permission?: 'read' | 'write' | null;
}

function mapFileNode(row: RawNodeRow, appId: string): FileNode {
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
    readOnly: Boolean(row.location_read_only),
    status: row.status,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    trashedAt: row.trashed_at ? row.trashed_at.toISOString() : null,
    sharedBy: row.shared_by_login ?? undefined,
    sharePermission: row.share_permission ?? undefined,
  });
}

function encodeContentDisposition(disposition: 'inline' | 'attachment', filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(filename);
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

export interface FileRouteAdapters {
  managed: ManagedPosixStorageAdapter;
  externalNas: MountedDirectoryAdapter;
}

export function resolveAdapter(
  adapterKind: string,
  adapters: FileRouteAdapters
): StorageAdapter {
  return adapterKind === 'mounted_dir_ro' ? adapters.externalNas : adapters.managed;
}

export function registerFileRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient,
  adapters: FileRouteAdapters
): void {
  // 1. List all authorized Enterprise Spaces & Storage Locations
  app.get('/api/v1/locations', async (request, reply) => {
    const session = await requireFileSession(request, reply, pool, config, platformClient);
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
    }>(
      `SELECT l.id, l.name, l.category, l.mode, l.read_only, l.adapter_kind, l.description,
              (
                SELECT COUNT(*) FROM fs_nodes n
                WHERE n.location_id = l.id AND n.status = 'active'
                  AND NOT fs_hidden_by_parent(n.parent_id)
                  AND (l.category <> 'personal' OR n.owner_login = $1)
              )::text AS item_count,
              (
                SELECT COALESCE(SUM(n.size_bytes), 0) FROM fs_nodes n
                WHERE n.location_id = l.id AND n.kind = 'file' AND n.status = 'active'
                  AND NOT fs_hidden_by_parent(n.parent_id)
                  AND (l.category <> 'personal' OR n.owner_login = $1)
              )::text AS used_bytes
       FROM fs_locations l
       WHERE l.enabled = true
         AND (
           l.category = 'personal'
           OR EXISTS (
             SELECT 1 FROM fs_space_memberships m
             WHERE m.location_id = l.id AND m.user_login = $1 AND m.active = true
           )
         )
       ORDER BY l.sort_order ASC, l.name ASC`,
      [session.user.login]
    );

    const locations = rows.rows.map((r) => ({
      id: r.id,
      name: r.name,
      category: r.category,
      mode: r.mode,
      readOnly: r.read_only,
      status: 'online' as const,
      description: r.description,
      itemCount: Number(r.item_count ?? 0),
      usedBytes: Number(r.used_bytes ?? 0),
    }));

    return reply.send({ locations });
  });

  // 2. Refresh / rescan external NAS mount to detect new or moved/missing files
  app.post('/api/v1/locations/:locationId/sync', async (request, reply) => {
    if (!verifyTrustedOrigin(request, reply, config)) return;
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;

    const locationId = (request.params as { locationId?: string }).locationId?.trim() ?? '';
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

    const result = await syncExternalMountToDb(pool, location.id, adapters.externalNas);
    await pool.query(
      `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
       VALUES ($1, $2, 'files.mount.sync', 'location', $3, 'success', $4, $5::jsonb)`,
      [session.user.id, session.user.login, location.id, request.id, JSON.stringify(result)]
    );

    return reply.send({ ok: true, ...result });
  });

  // 3. Server-side paginated directory listing & smart views (recent / favorites / shared / trash)
  app.get('/api/v1/nodes', async (request, reply) => {
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;

    const parsed = NodesQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid file query parameters', request.id);
    }

    const q = parsed.data;
    const login = session.user.login;
    const offset = (q.page - 1) * q.pageSize;

    const orderSql =
      q.sort === 'updated'
        ? `n.kind DESC, n.updated_at DESC, n.name ASC`
        : q.sort === 'size'
          ? `n.kind DESC, n.size_bytes DESC, n.name ASC`
          : `n.kind DESC, n.name ASC`;

    // Smart view: Shared with me (F07)
    if (q.view === 'shared') {
      const params: unknown[] = [session.user.id];
      const searchSql = q.search?.trim()
        ? (() => {
            params.push(`%${q.search.trim()}%`);
            return ` AND n.name ILIKE $${params.length}`;
          })()
        : '';

      const countRes = await pool.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total
         FROM fs_readable_shares s
         JOIN fs_nodes n ON n.id = s.node_id AND n.status = 'active'
         JOIN fs_locations l ON l.id = n.location_id AND l.enabled
         WHERE s.recipient_user_id = $1 AND NOT fs_hidden_by_parent(n.parent_id)${searchSql}`,
        params
      );
      const listParams = [...params, login, q.pageSize, offset];
      const rows = await pool.query<RawNodeRow>(
        `SELECT n.*, l.read_only AS location_read_only,
                EXISTS (SELECT 1 FROM fs_favorites f WHERE f.user_login = $${params.length + 1} AND f.node_id = n.id) AS is_favorite,
                s.shared_by_login, s.permission AS share_permission
         FROM fs_readable_shares s
         JOIN fs_nodes n ON n.id = s.node_id AND n.status = 'active'
         JOIN fs_locations l ON l.id = n.location_id AND l.enabled = true
         WHERE s.recipient_user_id = $1 AND NOT fs_hidden_by_parent(n.parent_id)${searchSql}
         ORDER BY s.created_at DESC
         LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
        listParams
      );
      return reply.send({
        items: rows.rows.map((r) => mapFileNode(r, config.appId)),
        breadcrumbs: [{ id: null, name: '与我共享' }],
        total: Number(countRes.rows[0]?.total ?? 0),
        page: q.page,
        pageSize: q.pageSize,
      });
    }

    // Smart views: recent / favorites / trash across all spaces authorized for this user
    if (q.view === 'recent' || q.view === 'favorites' || q.view === 'trash') {
      const params: unknown[] = [login];
      const allowedMemberships = q.view === 'trash' ? "AND m.permission IN ('write', 'admin')" : '';
      const accessSql = `(
        (l.category = 'personal' AND n.owner_login = $1)
        OR (l.category <> 'personal' AND (
          EXISTS (SELECT 1 FROM fs_space_memberships m WHERE m.location_id = l.id AND m.user_login = $1 AND m.active = true ${allowedMemberships})
        ))
      )`;
      const conditions: string[] = [accessSql, 'NOT fs_hidden_by_parent(n.parent_id)'];

      if (q.view === 'trash') {
        conditions.push(`n.status = 'trashed'`);
      } else {
        conditions.push(`n.status = 'active'`);
      }
      if (q.view === 'recent') {
        params.push(session.user.id);
        conditions.push(`r.user_id = $${params.length}`);
        conditions[0] = `(${accessSql} OR EXISTS (
          SELECT 1 FROM fs_readable_shares s WHERE s.node_id = n.id AND s.recipient_user_id = $${params.length}
        ))`;
      }
      if (q.view === 'favorites') {
        conditions.push(`EXISTS (SELECT 1 FROM fs_favorites f WHERE f.user_login = $1 AND f.node_id = n.id)`);
      }
      if (q.search?.trim()) {
        params.push(`%${q.search.trim()}%`);
        conditions.push(`(n.name ILIKE $${params.length} OR n.virtual_path ILIKE $${params.length})`);
      }

      const recentJoin = q.view === 'recent' ? 'JOIN fs_user_recent_resources r ON r.node_id = n.id' : '';
      const whereSql = conditions.join(' AND ');
      const smartOrder =
        q.view === 'recent'
          ? 'r.accessed_at DESC, n.updated_at DESC'
          : q.view === 'trash'
            ? 'n.trashed_at DESC NULLS LAST'
            : orderSql;

      const countRes = await pool.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total
         FROM fs_nodes n
         JOIN fs_locations l ON l.id = n.location_id AND l.enabled = true
         ${recentJoin}
         WHERE ${whereSql}`,
        params
      );
      const listParams = [...params, q.pageSize, offset];
      const rows = await pool.query<RawNodeRow>(
        `SELECT n.*, l.read_only AS location_read_only,
                EXISTS (SELECT 1 FROM fs_favorites f WHERE f.user_login = $1 AND f.node_id = n.id) AS is_favorite
         FROM fs_nodes n
         JOIN fs_locations l ON l.id = n.location_id AND l.enabled = true
         ${recentJoin}
         WHERE ${whereSql}
         ORDER BY ${smartOrder}
         LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
        listParams
      );

      const label = q.view === 'recent' ? '最近使用' : q.view === 'favorites' ? '收藏' : '回收站';
      return reply.send({
        items: rows.rows.map((r) => mapFileNode(r, config.appId)),
        breadcrumbs: [{ id: null, name: label }],
        total: Number(countRes.rows[0]?.total ?? 0),
        page: q.page,
        pageSize: q.pageSize,
      });
    }

    // Standard directory browse inside a specific location
    const locationId = q.locationId?.trim() || 'space.personal';
    const { location, permission } = await resolveLocationPermission(pool, session.user, locationId);
    if (!location) {
      return sendError(reply, 404, 'LOCATION_NOT_FOUND', 'Storage location not found', request.id);
    }
    if (permission === 'none') {
      return sendError(reply, 403, 'FORBIDDEN', 'You do not have access to this space', request.id);
    }

    // Validate parentId belongs to this location & user scope if provided
    const breadcrumbs: Array<{ id: string | null; name: string }> = [{ id: null, name: location.name }];
    if (q.parentId) {
      const parentAccess = await checkNodeAccess(pool, session.user, q.parentId, 'read');
      if (!parentAccess.allowed || parentAccess.node?.kind !== 'folder' || parentAccess.node.location_id !== location.id) {
        return sendError(reply, 403, 'FORBIDDEN', 'Folder not accessible', request.id);
      }
      // Build breadcrumb chain up to root (bounded to 16 hops)
      const chain: Array<{ id: string; name: string }> = [];
      let cursorId: string | null = parentAccess.node.id;
      for (let depth = 0; depth < 16 && cursorId; depth++) {
        const res: { rows: Array<{ id: string; name: string; parent_id: string | null }> } =
          await pool.query<{ id: string; name: string; parent_id: string | null }>(
            `SELECT id, name, parent_id FROM fs_nodes WHERE id = $1 AND location_id = $2`,
            [cursorId, location.id]
          );
        const cur = res.rows[0];
        if (!cur) break;
        chain.unshift({ id: cur.id, name: cur.name });
        cursorId = cur.parent_id;
      }
      breadcrumbs.push(...chain);
    }

    const params: unknown[] = [location.id];
    const conditions: string[] = [
      `n.location_id = $1`,
      `n.status IN ('active', 'missing')`,
      `NOT fs_hidden_by_parent(n.parent_id)`,
    ];

    if (location.category === 'personal') {
      params.push(login);
      conditions.push(`n.owner_login = $${params.length}`);
    }

    if (q.search?.trim()) {
      params.push(`%${q.search.trim()}%`);
      conditions.push(`(n.name ILIKE $${params.length} OR n.virtual_path ILIKE $${params.length})`);
    } else if (q.parentId) {
      params.push(q.parentId);
      conditions.push(`n.parent_id = $${params.length}`);
    } else {
      conditions.push(`n.parent_id IS NULL`);
    }

    const whereSql = conditions.join(' AND ');
    const countRes = await pool.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total FROM fs_nodes n WHERE ${whereSql}`,
      params
    );

    const listParams = [...params, login, q.pageSize, offset];
    const favLoginIdx = params.length + 1;
    const limitIdx = params.length + 2;
    const offsetIdx = params.length + 3;
    const rows = await pool.query<RawNodeRow>(
      `SELECT n.*, l.read_only AS location_read_only,
              EXISTS (SELECT 1 FROM fs_favorites f WHERE f.user_login = $${favLoginIdx} AND f.node_id = n.id) AS is_favorite
       FROM fs_nodes n
       JOIN fs_locations l ON l.id = n.location_id
       WHERE ${whereSql}
       ORDER BY ${orderSql}
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      listParams
    );

    return reply.send({
      items: rows.rows.map((r) => mapFileNode(r, config.appId)),
      breadcrumbs,
      total: Number(countRes.rows[0]?.total ?? 0),
      page: q.page,
      pageSize: q.pageSize,
    });
  });

  // 4. Get single node metadata & ResourceRef
  app.get('/api/v1/nodes/:id', async (request, reply) => {
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;

    const id = (request.params as { id?: string }).id?.trim() ?? '';
    if (!z.string().uuid().safeParse(id).success) {
      return sendError(reply, 400, 'INVALID_ID', 'Invalid node ID', request.id);
    }

    const access = await checkNodeAccess(pool, session.user, id, 'read');
    if (!access.allowed) {
      return sendError(
        reply,
        access.reason === 'NOT_FOUND' ? 404 : 403,
        access.reason ?? 'FORBIDDEN',
        access.reason === 'NOT_FOUND' ? 'Resource not found' : 'Access denied',
        request.id
      );
    }

    const res = await pool.query<RawNodeRow>(
      `SELECT n.*, l.read_only AS location_read_only,
              EXISTS (SELECT 1 FROM fs_favorites f WHERE f.user_login = $1 AND f.node_id = n.id) AS is_favorite
       FROM fs_nodes n
       JOIN fs_locations l ON l.id = n.location_id
       WHERE n.id = $2`,
      [session.user.login, id]
    );
    const row = res.rows[0];
    if (!row) return sendError(reply, 404, 'NOT_FOUND', 'Resource not found', request.id);
    return reply.send({ node: mapFileNode(row, config.appId) });
  });

  // 5. Create folder
  app.post('/api/v1/folders', async (request, reply) => {
    if (!verifyTrustedOrigin(request, reply, config)) return;
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;

    const parsed = CreateFolderSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid folder creation payload', request.id);
    }

    const cleanName = sanitizeNodeName(parsed.data.name);
    if (!cleanName) {
      return sendError(reply, 400, 'INVALID_NAME', 'Folder name contains forbidden characters', request.id);
    }

    return withFileTransaction(pool, async (db) => {
      await lockFileLocation(db, parsed.data.locationId);
      const { location, permission } = await resolveLocationPermission(
        db,
        session.user,
        parsed.data.locationId
      );
      if (!location) {
        return sendError(reply, 404, 'LOCATION_NOT_FOUND', 'Storage location not found', request.id);
      }
      if (location.readOnly) {
        return sendError(reply, 403, 'READ_ONLY_MOUNT', 'Cannot create folder in a read-only mount', request.id);
      }
      if (permission !== 'write' && permission !== 'admin') {
        return sendError(reply, 403, 'FORBIDDEN', 'Write permission required', request.id);
      }

      let parentPath = '';
      const parentId = parsed.data.parentId ?? null;
      if (parentId) {
        const parentAccess = await checkNodeAccess(db, session.user, parentId, 'write');
        if (
          !parentAccess.allowed ||
          !parentAccess.node ||
          parentAccess.node.kind !== 'folder' || parentAccess.node.status !== 'active' ||
          parentAccess.node.location_id !== location.id
        ) {
          return sendError(reply, 403, 'FORBIDDEN', 'Invalid parent folder', request.id);
        }
        parentPath = parentAccess.node.virtual_path;
      }

      const virtualPath = parentPath ? `${parentPath}/${cleanName}` : `/${cleanName}`;
      const id = randomUUID();
      await db.query(
        `INSERT INTO fs_nodes (
           id, location_id, parent_id, kind, name, virtual_path,
           mime_type, extension, size_bytes, owner_login, status
         ) VALUES ($1,$2,$3,'folder',$4,$5,'inode/directory','',0,$6,'active')`,
        [id, location.id, parentId, cleanName, virtualPath, session.user.login]
      );

      await db.query(
        `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
         VALUES ($1, $2, 'files.folder.create', 'folder', $3, 'success', $4, $5::jsonb)`,
        [session.user.id, session.user.login, id, request.id, JSON.stringify({ locationId: location.id, virtualPath })]
      );

      const created = await db.query<RawNodeRow>(
        `SELECT n.*, l.read_only AS location_read_only, false AS is_favorite
         FROM fs_nodes n JOIN fs_locations l ON l.id = n.location_id WHERE n.id = $1`,
        [id]
      );
      reply.code(201);
      return { node: mapFileNode(created.rows[0]!, config.appId) };
    });
  });

  // 6. Streaming file upload (multipart/form-data -> ManagedPosixStorageAdapter, zero full-file RAM buffer)
  app.post('/api/v1/files/upload', async (request, reply) => {
    if (!verifyTrustedOrigin(request, reply, config)) return;
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;

    const query = (request.query ?? {}) as { locationId?: string; parentId?: string };
    const locationId = query.locationId?.trim() || 'space.personal';
    const parentId = query.parentId?.trim() || null;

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
      if (!z.string().uuid().safeParse(parentId).success) {
        return sendError(reply, 400, 'INVALID_PARENT', 'Invalid parentId', request.id);
      }
      const parentAccess = await checkNodeAccess(pool, session.user, parentId, 'write');
      if (
        !parentAccess.allowed ||
        !parentAccess.node ||
        parentAccess.node.kind !== 'folder' || parentAccess.node.status !== 'active' ||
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
    try {
      const node = await withFileTransaction(pool, async (db) => {
        const pending = await db.query('SELECT 1 FROM fs_pending_uploads WHERE id = $1 FOR UPDATE', [id]);
        if (!pending.rowCount) throw new Error('Upload no longer pending');
        const stored = await adapters.managed.putStream(part.file, config.maxUploadBytes, id);
        if (part.file.truncated) {
          throw new StorageError('PAYLOAD_TOO_LARGE', 'File exceeds maximum upload size', 413);
        }

        if (!(await requireFileSession(request, reply, db, config, platformClient))) return null;
        await lockFileLocation(db, locationId);
        const current = await resolveLocationPermission(db, session.user, locationId);
        if (!current.location || current.location.readOnly ||
            (current.permission !== 'write' && current.permission !== 'admin')) return null;
        let parentPath = '';
        if (parentId) {
          const parent = await checkNodeAccess(db, session.user, parentId, 'write');
          if (parent.node?.kind !== 'folder' || parent.node.status !== 'active' ||
              parent.node.location_id !== locationId) return null;
          parentPath = parent.node.virtual_path;
        }

        const virtualPath = `${parentPath}/${cleanName}`;
        await db.query(
          `INSERT INTO fs_nodes (id, location_id, parent_id, kind, name, virtual_path,
             storage_key, mime_type, extension, size_bytes, sha256, etag, owner_login)
           VALUES ($1,$2,$3,'file',$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [id, locationId, parentId, cleanName, virtualPath, stored.storageKey,
            inferMimeType(cleanName, part.mimetype), extractExtension(cleanName), stored.sizeBytes,
            stored.sha256, stored.etag, session.user.login]
        );
        await db.query(
          `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
           VALUES ($1, $2, 'files.file.upload', 'file', $3, 'success', $4, $5::jsonb)`,
          [session.user.id, session.user.login, id, request.id,
            JSON.stringify({ locationId, name: cleanName, sizeBytes: stored.sizeBytes })]
        );
        const created = await db.query<RawNodeRow>(
          'SELECT n.*, false AS location_read_only, false AS is_favorite FROM fs_nodes n WHERE n.id = $1', [id]
        );
        await db.query('DELETE FROM fs_pending_uploads WHERE id = $1', [id]);
        return mapFileNode(created.rows[0]!, config.appId);
      });
      if (node) return reply.code(201).send({ node });
      if (reply.sent) return;
      return sendError(reply, 403, 'FORBIDDEN', 'Upload destination is no longer writable', request.id);
    } catch (err) {
      if (err instanceof StorageError) return sendError(reply, err.statusCode, err.code, err.message, request.id);
      throw err;
    } finally {
      await cleanPendingUpload(pool, adapters.managed, id)
        .catch((err: unknown) => request.log.error({ err, uploadId: id }, 'Upload cleanup will be retried'));
    }
  });

  // 7. Streaming file download & Quick Look preview with RFC 9110 Range (206 Partial Content) support!
  app.get('/api/v1/files/:id/content', async (request, reply) => {
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;

    const id = (request.params as { id?: string }).id?.trim() ?? '';
    if (!z.string().uuid().safeParse(id).success) {
      return sendError(reply, 400, 'INVALID_ID', 'Invalid file ID', request.id);
    }

    const access = await checkNodeAccess(pool, session.user, id, 'read');
    if (!access.allowed || !access.node) {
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

    const adapter = resolveAdapter(node.location_adapter_kind, adapters);
    try {
      const st = await adapter.stat(node.storage_key);
      if (!st.exists) {
        if (adapter.mode === 'managed') {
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

      const rangeHeader = request.headers.range;
      const parsedRange = parseHttpRangeHeader(rangeHeader, st.sizeBytes);
      if (parsedRange === 'invalid') {
        reply.header('Content-Range', `bytes */${st.sizeBytes}`);
        return sendError(reply, 416, 'INVALID_RANGE', 'Requested range not satisfiable', request.id);
      }

      const readRes = await adapter.openReadStream(
        node.storage_key,
        parsedRange ?? undefined,
        node.external_fingerprint
          ? { fingerprint: node.external_fingerprint, identity: node.external_identity }
          : undefined
      );

      void pool.query(
        `INSERT INTO fs_user_recent_resources (user_id, node_id) VALUES ($1, $2)
         ON CONFLICT (user_id, node_id) DO UPDATE SET accessed_at = now()
         WHERE fs_user_recent_resources.accessed_at < now() - interval '30 seconds'`,
        [session.user.id, node.id]
      ).catch((err: unknown) => request.log.debug({ err }, 'Could not record file access'));

      const query = (request.query ?? {}) as { download?: string };
      const inlineMime = query.download === '1' ? null : safeInlineMime(node.name, node.mime_type);
      const disposition = inlineMime ? 'inline' : 'attachment';
      reply.header('Content-Security-Policy', "sandbox; default-src 'none'; frame-ancestors 'none'");
      reply.header('Content-Type', inlineMime ?? 'application/octet-stream');
      reply.header('Accept-Ranges', 'bytes');
      reply.header('X-Content-Type-Options', 'nosniff');
      reply.header('Content-Disposition', encodeContentDisposition(disposition, node.name));
      if (node.etag) {
        reply.header('ETag', node.etag);
      }

      if (readRes.isPartial) {
        const chunkLen = readRes.end - readRes.start + 1;
        reply.code(206);
        reply.header('Content-Range', `bytes ${readRes.start}-${readRes.end}/${readRes.totalSize}`);
        reply.header('Content-Length', String(chunkLen));
      } else {
        reply.code(200);
        reply.header('Content-Length', String(readRes.totalSize));
      }

      watchFileStream(readRes.stream, reply, pool, platformClient, session, async () => {
        const current = await checkNodeAccess(pool, session.user, id, 'read');
        return current.allowed && current.node?.status === 'active';
      });
      return reply.send(readRes.stream);
    } catch (err) {
      if (err instanceof StorageError) {
        return sendError(reply, err.statusCode, err.code, err.message, request.id);
      }
      throw err;
    }
  });

  // 8. Rename, Move, or Favorite a node
  app.patch('/api/v1/nodes/:id', async (request, reply) => {
    if (!verifyTrustedOrigin(request, reply, config)) return;
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;

    const id = (request.params as { id?: string }).id?.trim() ?? '';
    if (!z.string().uuid().safeParse(id).success) {
      return sendError(reply, 400, 'INVALID_ID', 'Invalid node ID', request.id);
    }

    const parsed = PatchNodeSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid node update payload', request.id);
    }

    return withFileTransaction(pool, async (db) => {
      await lockNodeLocation(db, id);
      const wantsMutation = parsed.data.name !== undefined || parsed.data.parentId !== undefined;
      const access = await checkNodeAccess(db, session.user, id, wantsMutation ? 'write' : 'read');
      if (!access.allowed || !access.node) {
        return sendError(
          reply,
          access.reason === 'NOT_FOUND' ? 404 : 403,
          access.reason ?? 'FORBIDDEN',
          access.reason === 'READ_ONLY_MOUNT'
            ? 'External NAS mount is read-only'
            : 'Not authorized to modify this resource',
          request.id
        );
      }

      const node = access.node;

      if (wantsMutation) {
        let nextName = node.name;
        if (parsed.data.name !== undefined) {
          const clean = sanitizeNodeName(parsed.data.name);
          if (!clean) {
            return sendError(reply, 400, 'INVALID_NAME', 'Name contains forbidden characters', request.id);
          }
          nextName = clean;
        }

        let nextParentId = node.parent_id;
        let parentPath = '';
        if (parsed.data.parentId !== undefined) {
          nextParentId = parsed.data.parentId;
          if (nextParentId === node.id) {
            return sendError(reply, 400, 'INVALID_MOVE', 'Cannot move folder into itself', request.id);
          }
        }

        if (nextParentId) {
          const targetParent = await checkNodeAccess(db, session.user, nextParentId, 'write');
          if (
            !targetParent.allowed ||
            !targetParent.node ||
            targetParent.node.kind !== 'folder' || targetParent.node.status !== 'active' ||
            (node.location_category === 'personal' && targetParent.node.owner_login !== node.owner_login) ||
            targetParent.node.location_id !== node.location_id
          ) {
            return sendError(reply, 403, 'FORBIDDEN', 'Invalid destination folder', request.id);
          }
          if (node.kind === 'folder') {
            const descendant = await db.query(`${subtreeSql} SELECT 1 FROM subtree WHERE id = $2`,
              [node.id, nextParentId]);
            if (descendant.rowCount) {
              return sendError(reply, 400, 'INVALID_MOVE', 'Cannot move folder into its own subfolder', request.id);
            }
          }
          parentPath = targetParent.node.virtual_path;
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
      }

      if (parsed.data.isFavorite !== undefined) {
        if (parsed.data.isFavorite) {
          await db.query(
            `INSERT INTO fs_favorites (user_login, node_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            [session.user.login, node.id]
          );
        } else {
          await db.query(
            `DELETE FROM fs_favorites WHERE user_login = $1 AND node_id = $2`,
            [session.user.login, node.id]
          );
        }
      }

      const updated = await db.query<RawNodeRow>(
        `SELECT n.*, l.read_only AS location_read_only,
                EXISTS (SELECT 1 FROM fs_favorites f WHERE f.user_login = $1 AND f.node_id = n.id) AS is_favorite
         FROM fs_nodes n JOIN fs_locations l ON l.id = n.location_id WHERE n.id = $2`,
        [session.user.login, node.id]
      );
      return { node: mapFileNode(updated.rows[0]!, config.appId) };
    });
  });

  // 10. Soft-delete to Trash or permanently purge
  app.delete('/api/v1/nodes/:id', async (request, reply) => {
    if (!verifyTrustedOrigin(request, reply, config)) return;
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;

    const id = (request.params as { id?: string }).id?.trim() ?? '';
    if (!z.string().uuid().safeParse(id).success) {
      return sendError(reply, 400, 'INVALID_ID', 'Invalid node ID', request.id);
    }

    const permanent = (request.query as { permanent?: string })?.permanent === '1';
    const node = await withFileTransaction(pool, async (db) => {
      await lockNodeLocation(db, id);
      const access = await checkNodeAccess(db, session.user, id, 'write', { allowTrash: true });
      if (!access.allowed || !access.node) {
        sendError(reply, access.reason === 'NOT_FOUND' ? 404 : 403,
          access.reason ?? 'FORBIDDEN', 'Not authorized to delete this resource', request.id);
        return null;
      }

      const target = access.node;
      if (permanent) {
        if (target.status !== 'trashed') {
          sendError(reply, 409, 'NOT_TRASHED', 'Move the resource to Trash before purging', request.id);
          return null;
        }
        await db.query('UPDATE fs_nodes SET purge_started_at = COALESCE(purge_started_at, now()) WHERE id = $1', [id]);
      } else if (target.status !== 'trashed') {
        await db.query("UPDATE fs_nodes SET status = 'trashed', trashed_at = now(), updated_at = now() WHERE id = $1", [id]);
        await db.query(
          `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id)
           VALUES ($1, $2, 'files.node.trash', $3, $4, 'success', $5)`,
          [session.user.id, session.user.login, target.kind, id, request.id]
        );
      }
      return target;
    });
    if (!node) return;
    if (!permanent) return { ok: true, trashed: true };

    try {
      await withFileTransaction(pool, async (db) => {
        await lockNodeLocation(db, id);
        const keys = await db.query<{ storage_key: string }>(
          `${subtreeSql} SELECT n.storage_key
           FROM fs_nodes n JOIN subtree s ON n.id = s.id WHERE n.storage_key IS NOT NULL`,
          [id]
        );
        const adapter = resolveAdapter(node.location_adapter_kind, adapters);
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
    } catch (err) {
      request.log.error({ err, nodeId: id }, 'File purge is pending retry');
      return sendError(reply, 503, 'PURGE_PENDING', 'Purge incomplete. Retry permanent deletion.', request.id);
    }
    return { ok: true, purged: true };
  });

  // 11. Restore from Trash
  app.post('/api/v1/nodes/:id/restore', async (request, reply) => {
    if (!verifyTrustedOrigin(request, reply, config)) return;
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;

    const id = (request.params as { id?: string }).id?.trim() ?? '';
    if (!z.string().uuid().safeParse(id).success) {
      return sendError(reply, 400, 'INVALID_ID', 'Invalid node ID', request.id);
    }

    return withFileTransaction(pool, async (db) => {
      await lockNodeLocation(db, id);
      const access = await checkNodeAccess(db, session.user, id, 'write', { allowTrash: true });
      if (!access.allowed || !access.node) {
        return sendError(reply, access.reason === 'NOT_FOUND' ? 404 : 403,
          access.reason ?? 'FORBIDDEN', 'Not authorized to restore this resource', request.id);
      }
      if (access.node.purge_started_at) {
        return sendError(reply, 409, 'PURGE_PENDING', 'Permanent deletion has already started', request.id);
      }
      if (access.node.status !== 'trashed') {
        return sendError(reply, 409, 'NOT_TRASHED', 'Resource is not in Trash', request.id);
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
      return { ok: true, restored: true };
    });
  });
}
