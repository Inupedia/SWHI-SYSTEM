import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../../auth/platform-client.js';
import {
  checkNodeAccess,
  favoriteActorMatchSql,
  isSamePersonalOwner,
  personalOwnerMatchSql,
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
  CreateFolderBodySchema,
  NodeIdParamsSchema,
  NodeResponseSchema,
  PatchNodeBodySchema,
} from '../../schemas.js';
import { StorageError } from '../../storage/adapter.js';
import { assertEditLockAllowsMutation } from '../../storage/edit-locks.js';
import { extractExtension, inferMimeType, sanitizeNodeName } from '../../storage/mime.js';
import {
  availableSiblingName,
  lockFileLocation,
  lockNodeLocation,
  subtreeSql,
  withFileTransaction,
} from '../../storage/tree.js';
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

  // Create folder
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
          const outboxRows: Array<OutboxRecordRow | null> = [];
          const fallbackEvents: NodeChangedEvent[] = [];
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
            if (location.readOnly || location.category === 'chat') {
              sendError(reply, 403, 'READ_ONLY_MOUNT', 'Cannot create folder in this space', request.id);
              return null;
            }
            if (permission === 'none' || (!body.parentId && permission !== 'write' && permission !== 'admin')) {
              sendError(reply, 403, 'FORBIDDEN', 'Write permission required', request.id);
              return null;
            }

            let parentPath = '';
            const parentId = body.parentId ?? null;
            if (parentId) {
              const parentAccess = await checkNodeAccess(db, session.user, parentId, 'upload');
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

            outboxRows.push(
              await enqueueOutboxEvent(db, {
                eventType: 'node.changed',
                locationId: location.id,
                parentId,
                nodeId: id,
                action: 'folder.create',
                actorUserId: session.user.id,
                visibility: {
                  locationCategory: location.category,
                  ownerUserId: session.user.id,
                  ownerLogin: session.user.login,
                },
                payload: { virtualPath },
              })
            );

            const created = await db.query<RawNodeRow>(
              `SELECT n.*, ${nodeAuthorityColumns('$2', '$3')}, false AS is_favorite
               FROM fs_nodes n JOIN fs_locations l ON l.id = n.location_id WHERE n.id = $1`,
              [id, session.user.id, session.user.login]
            );
            fallbackEvents.push({
              type: 'node.changed',
              locationId: location.id,
              parentId,
              nodeId: id,
              action: 'folder.create',
              at: new Date().toISOString(),
              visibility: {
                locationCategory: location.category,
                ownerUserId: session.user.id,
                ownerLogin: session.user.login,
              },
            });
            return {
              statusCode: 201,
              body: { node: mapFileNode(created.rows[0]!, config.appId, session.user) },
            };
          });
          if (result) {
            publishFileEvents(eventBus, outboxRows, fallbackEvents);
          }
          return result;
        }
      );
    }
  );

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
