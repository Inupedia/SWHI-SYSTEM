import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../../auth/platform-client.js';
import {
  ledDepartmentSubtreeCteSql,
  nodeAclMatchSql,
} from '../../auth/principals.js';
import {
  checkNodeAccess,
  favoriteActorMatchSql,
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
import { handleSmartViewListing } from './smart-views.js';

export function registerNodeBrowseRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient,
  remoteStorage?: RemoteStorageService
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireReadSession = createFileSessionGuard(pool, config, platformClient);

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

      if (q.view !== 'browse') {
        return handleSmartViewListing({
          pool,
          config,
          session,
          query: q,
          searchTerm,
          searchPattern,
          orderSql,
          requestId: request.id,
          reply,
        });
      }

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
              search: searchTerm,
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
      if (location.category === 'chat') {
        return sendError(
          reply,
          403,
          'CHAT_SPACE_NOT_BROWSABLE',
          '通讯附件区为受控系统区，不支持目录浏览，请通过聊天或与我共享访问',
          request.id
        );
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

      const actorRoles = Array.isArray(session.user.roles) ? session.user.roles : [];
      const params: unknown[] = [location.id, session.user.id];
      let loginParam = '' as string;
      const ensureLoginParam = (): string => {
        if (!loginParam) {
          params.push(login);
          loginParam = `$${params.length}`;
        }
        return loginParam;
      };
      const bindListLoginParam = (targetParams: unknown[]): string => {
        if (loginParam) return loginParam;
        targetParams.push(login);
        return `$${targetParams.length}`;
      };
      const conditions: string[] = [
        `n.location_id = $1`,
        `n.status IN ('active', 'missing')`,
        `(CASE n.sensitivity_level WHEN 'controlled' THEN 2 WHEN 'internal' THEN 1 ELSE 0 END)
          <= (CASE COALESCE((SELECT u.clearance_level FROM fs_platform_users u WHERE u.platform_user_id = $2::text LIMIT 1), 'controlled')
                WHEN 'controlled' THEN 2 WHEN 'internal' THEN 1 ELSE 0 END)`,
      ];

      // Hide isolated subfolders (`acl_inherit = false`, such as another department or isolated project root)
      // unless the caller is space admin, explicit ACL grantee, or ancestor department lead!
      if (location.category !== 'personal' && permission !== 'admin') {
        const aclLoginParam = ensureLoginParam();
        params.push(actorRoles);
        const aclRolesParam = `$${params.length}`;
        conditions.push(`(
          n.acl_inherit = true
          OR EXISTS (
            SELECT 1 FROM fs_node_acls a
            WHERE a.node_id = n.id
              AND a.effect = 'allow'
              AND 'browse' = ANY(a.actions)
              AND ${nodeAclMatchSql({
                alias: 'a',
                userIdParam: '$2',
                loginParam: aclLoginParam,
                rolesParam: aclRolesParam,
              })}
          )
          OR (l.category = 'department' AND EXISTS (
            WITH RECURSIVE ${ledDepartmentSubtreeCteSql('led_depts', '$2')}
            SELECT 1 FROM fs_departments fd
            WHERE fd.root_node_id = n.id AND fd.dept_id IN (SELECT dept_id FROM led_depts)
          ))
        )`);
      }

      if (searchPattern) {
        conditions.push(`NOT fs_hidden_by_parent(n.parent_id)`);
      }
      if (q.foldersOnly) conditions.push("n.kind = 'folder' AND n.status = 'active'");

      if (location.category === 'personal') {
        conditions.push(personalOwnerMatchSql('n', '$2', ensureLoginParam()));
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
        const listParams = [...keysetParams];
        const listLoginParam = bindListLoginParam(listParams);
        listParams.push(effectiveLimit + 1);
        const limitIdx = listParams.length;
        const rows = await pool.query<RawNodeRow>(
          `SELECT n.*,
                  to_char(n.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at_us,
                  ${nodeAuthorityColumns('$2', listLoginParam)},
                  EXISTS (SELECT 1 FROM fs_favorites f WHERE ${favoriteActorMatchSql('f', '$2', listLoginParam)} AND f.node_id = n.id) AS is_favorite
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
      const listParams = [...params];
      const listLoginParam = bindListLoginParam(listParams);
      listParams.push(q.pageSize + 1, offset);
      const limitIdx = listParams.length - 1;
      const offsetIdx = listParams.length;
      const rows = await pool.query<RawNodeRow>(
        `SELECT n.*,
                 to_char(n.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at_us,
                 ${nodeAuthorityColumns('$2', listLoginParam)},
                 EXISTS (SELECT 1 FROM fs_favorites f WHERE ${favoriteActorMatchSql('f', '$2', listLoginParam)} AND f.node_id = n.id) AS is_favorite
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

      const access = await checkNodeAccess(pool, session.user, id, 'read', {
        allowPinnedMetadataOnLatest: true,
      });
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
