import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../../auth/platform-client.js';
import {
  checkNodeAccess,
  favoriteActorMatchSql,
  membershipActorMatchSql,
  personalOwnerMatchSql,
  resolveLocationPermission,
} from '../../auth/scope.js';
import { createFileSessionGuard, sendError } from '../../auth/session.js';
import type { FileApiConfig } from '../../config/env.js';
import {
  ApiErrorEnvelopeSchema,
  FileListResponseSchema,
  NodeIdParamsSchema,
  NodeResponseSchema,
  NodesQuerySchema,
} from '../../schemas.js';
import { StorageError } from '../../storage/adapter.js';
import type { RemoteStorageService } from '../../storage/remote/remote-service.js';
import { RemoteAuthError } from '../../storage/remote/types.js';
import { buildKeysetPredicate, decodeAndVerifyNodesCursor, encodeNodesCursor } from '../cursor.js';
import {
  mapFileNode,
  nodeAuthorityColumns,
  resolveListingPage,
  type RawNodeRow,
} from './shared.js';

export function registerNodeBrowseRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient,
  remoteStorage?: RemoteStorageService
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireReadSession = createFileSessionGuard(pool, config, platformClient);

  // Server-side paginated directory listing & smart views (recent / favorites / shared / trash / search)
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

      // Smart view: Shared with me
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

      // Smart views: recent / favorites / trash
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
          conditions.push(
            `EXISTS (SELECT 1 FROM fs_favorites f WHERE ${favoriteActorMatchSql('f', '$1', '$2')} AND f.node_id = n.id)`
          );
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
          return sendError(
            reply,
            400,
            'VALIDATION_ERROR',
            'Cursor pagination is not supported for remote NAS locations',
            request.id
          );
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

      const breadcrumbs: Array<{ id: string | null; name: string }> = [{ id: null, name: location.name }];
      let canCreate = !location.readOnly && (permission === 'write' || permission === 'admin');
      if (q.parentId) {
        const parentAccess = await checkNodeAccess(pool, session.user, q.parentId, 'browse');
        if (
          !parentAccess.allowed ||
          parentAccess.node?.kind !== 'folder' ||
          parentAccess.node.location_id !== location.id
        ) {
          return sendError(reply, 403, 'FORBIDDEN', 'Folder not accessible', request.id);
        }
        canCreate =
          !location.readOnly &&
          parentAccess.node.status === 'active' &&
          Boolean(
            parentAccess.effectiveActions?.has('upload') || parentAccess.effectiveActions?.has('edit')
          );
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
      const conditions: string[] = [`n.location_id = $1`, `n.status IN ('active', 'missing')`];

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

  // Get single node metadata & ResourceRef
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
}
