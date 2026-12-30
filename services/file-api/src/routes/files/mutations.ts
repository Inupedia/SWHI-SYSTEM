import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../../auth/platform-client.js';
import {
  checkNodeAccess,
  favoriteActorMatchSql,
  isSamePersonalOwner,
  resolveLocationPermission,
} from '../../auth/scope.js';
import { createFileSessionGuard, sendError } from '../../auth/session.js';
import type { FileApiConfig } from '../../config/env.js';
import type { FileEventBus, NodeChangedEvent } from '../../events/node-events.js';
import { enqueueOutboxEvent, type OutboxRecordRow } from '../../events/outbox.js';
import {
  extractEditLockTokenHeader,
  extractIfMatchHeader,
  matchesIfMatch,
  runIdempotentJson,
} from '../../http/idempotency.js';
import {
  ApiErrorEnvelopeSchema,
  NodeIdParamsSchema,
  NodeResponseSchema,
  PatchNodeBodySchema,
} from '../../schemas.js';
import { StorageError } from '../../storage/adapter.js';
import {
  assertDestinationStorageQuotas,
  resolveDestinationStorageBackendRecord,
} from '../../storage/destination-backend.js';
import { assertEditLockAllowsMutation } from '../../storage/edit-locks.js';
import { extractExtension, inferMimeType, sanitizeNodeName } from '../../storage/mime.js';
import {
  availableSiblingName,
  lockNodeLocation,
  subtreeSql,
  withFileTransaction,
} from '../../storage/tree.js';
import { registerCreateFolderRoute } from './create-folder-route.js';
import {
  mapFileNode,
  nodeAuthorityColumns,
  publishFileEvents,
  type RawNodeRow,
} from './shared.js';

export function registerNodeMutationRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient,
  eventBus?: FileEventBus
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireMutationSession = createFileSessionGuard(pool, config, platformClient, {
    requireTrustedOrigin: true,
  });
  registerCreateFolderRoute(app, pool, config, platformClient, eventBus);

  // Rename, Move, or Favorite a node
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
      const { id } = request.params;
      const body = request.body;
      const ifMatch = extractIfMatchHeader(request);
      const lockToken = extractEditLockTokenHeader(request);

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
          const outboxRows: Array<OutboxRecordRow | null> = [];
          const fallbackEvents: NodeChangedEvent[] = [];
          let result: { statusCode: number; body: { node: ReturnType<typeof mapFileNode> } } | null = null;
          try {
            result = await withFileTransaction(pool, async (db) => {
              await lockNodeLocation(db, id);
              const wantsMutation = body.name !== undefined || body.parentId !== undefined;
              const access = await checkNodeAccess(db, session.user, id, wantsMutation ? 'edit' : 'read');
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
              if (wantsMutation && node.kind === 'file') {
                await assertEditLockAllowsMutation(db, {
                  nodeId: node.id,
                  actor: session.user,
                  lockToken,
                  ifMatch,
                  currentEtag: node.etag,
                });
              }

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

                const isMovingParent = body.parentId !== undefined && nextParentId !== node.parent_id;
                if (isMovingParent && nextParentId === null) {
                  const locPerm = await resolveLocationPermission(db, session.user, node.location_id);
                  if (locPerm.permission !== 'write' && locPerm.permission !== 'admin') {
                    sendError(
                      reply,
                      403,
                      'FORBIDDEN',
                      'Space-level write permission is required to move items to the space root',
                      request.id
                    );
                    return null;
                  }
                }

                if (nextParentId) {
                  const targetParent = await checkNodeAccess(db, session.user, nextParentId, 'upload');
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

                if (isMovingParent) {
                  const srcBackend = await resolveDestinationStorageBackendRecord(db, {
                    locationId: node.location_id,
                    parentId: node.kind === 'folder' ? node.id : node.parent_id,
                    storageKeyHint: node.storage_key,
                  });
                  const dstBackend = await resolveDestinationStorageBackendRecord(db, {
                    locationId: node.location_id,
                    parentId: nextParentId,
                  });
                  if (srcBackend && dstBackend && srcBackend.id !== dstBackend.id) {
                    sendError(
                      reply,
                      409,
                      'CROSS_BUCKET_MOVE_NOT_ALLOWED',
                      '跨物理存储桶目录不支持原地移动，请下载后上传至目标存储专区',
                      request.id
                    );
                    return null;
                  }

                  let movedBytes = 0;
                  if (node.kind === 'file') {
                    movedBytes = Number(node.size_bytes ?? 0);
                  } else {
                    const sumRes = await db.query<{ total: string }>(
                      `${subtreeSql}
                       SELECT COALESCE(SUM(n.size_bytes), 0)::text AS total
                       FROM subtree s JOIN fs_nodes n ON n.id = s.id
                       WHERE n.kind = 'file' AND n.status IN ('active', 'trashed')`,
                      [node.id]
                    );
                    movedBytes = Number(sumRes.rows[0]?.total ?? 0);
                  }
                  await assertDestinationStorageQuotas(db, config, {
                    locationId: node.location_id,
                    parentId: nextParentId,
                    locationCategory: node.location_category,
                    ownerUserId: node.owner_user_id ?? session.user.id,
                    incomingBytes: movedBytes,
                    skipLocationQuota: true,
                    excludeSubtreeRootId: node.id,
                  });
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
                const at = new Date().toISOString();
                const parentsToNotify =
                  nextParentId !== node.parent_id ? [nextParentId, node.parent_id] : [nextParentId];
                for (const pId of parentsToNotify) {
                  outboxRows.push(
                    await enqueueOutboxEvent(db, {
                      eventType: 'node.changed',
                      locationId: node.location_id,
                      parentId: pId,
                      nodeId: node.id,
                      action: actionName,
                      actorUserId: session.user.id,
                      visibility: {
                        locationCategory: node.location_category,
                        ownerUserId: node.owner_user_id ?? null,
                        ownerLogin: node.owner_login,
                      },
                      payload: { from: node.virtual_path, to: nextVirtualPath },
                    })
                  );
                  fallbackEvents.push({
                    type: 'node.changed',
                    locationId: node.location_id,
                    parentId: pId,
                    nodeId: node.id,
                    action: actionName,
                    at,
                    visibility: {
                      locationCategory: node.location_category,
                      ownerUserId: node.owner_user_id ?? null,
                      ownerLogin: node.owner_login,
                    },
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
          } catch (err) {
            if (err instanceof StorageError) {
              sendError(reply, err.statusCode, err.code, err.message, request.id);
              return null;
            }
            throw err;
          }
          if (result) {
            publishFileEvents(eventBus, outboxRows, fallbackEvents);
          }
          return result;
        }
      );
    }
  );
}
