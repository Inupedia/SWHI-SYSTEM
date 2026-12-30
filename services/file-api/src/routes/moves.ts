import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { FileApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { checkNodeAccess, resolveLocationPermission } from '../auth/scope.js';
import { createFileSessionGuard, sendError } from '../auth/session.js';
import type { FileEventBus } from '../events/node-events.js';
import { enqueueOutboxEvent, PostgresOutboxEventBus, type OutboxRecordRow } from '../events/outbox.js';
import {
  extractEditLockTokenHeader,
  extractIfMatchHeader,
  matchesIfMatch,
  runIdempotentJson,
} from '../http/idempotency.js';
import {
  ApiErrorEnvelopeSchema,
  NodeIdParamsSchema,
  NodeMutationResultSchema,
  RelocateNodeBodySchema,
} from '../schemas.js';
import { StorageError } from '../storage/adapter.js';
import {
  assertDestinationStorageQuotas,
  resolveDestinationStorageBackendRecord,
} from '../storage/destination-backend.js';
import { assertEditLockAllowsMutation } from '../storage/edit-locks.js';
import { availableSiblingName, subtreeSql, withFileTransaction } from '../storage/tree.js';

export function registerMoveRoutes(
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

  typedApp.post(
    '/api/v1/nodes/:id/relocate',
    {
      schema: {
        tags: ['Nodes'],
        summary: 'Relocate an active managed file or folder subtree into another managed space',
        operationId: 'relocateNode',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: NodeIdParamsSchema,
        body: RelocateNodeBodySchema,
        response: {
          200: NodeMutationResultSchema,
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
      const { locationId, parentId, conflict } = request.body;

      const ifMatch = extractIfMatchHeader(request);
      const lockToken = extractEditLockTokenHeader(request);

      return runIdempotentJson(
        pool,
        request,
        reply,
        {
          actorUserId: session.user.id,
          route: '/api/v1/nodes/:id/relocate',
          requestPayload: { id, locationId, parentId, conflict, ifMatch },
        },
        async () => {
          const outboxRows: Array<OutboxRecordRow | null> = [];
          let relocatedEvents: Array<{
            locationId: string;
            locationCategory: string;
            ownerUserId: string | null;
            ownerLogin: string;
            parentId: string | null;
          }> = [];
          let result: { statusCode: number; body: { nodeId: string; name: string } } | null = null;
          try {
            result = await withFileTransaction(pool, async (db) => {
              await db.query(
                `SELECT id FROM fs_locations WHERE id = $1 OR id = (SELECT location_id FROM fs_nodes WHERE id = $2)
                 ORDER BY id FOR UPDATE`,
                [locationId, id]
              );

              const source = await checkNodeAccess(db, session.user, id, 'edit');
              const node = source.node;
              if (!source.allowed || !node || node.status !== 'active' || node.location_adapter_kind !== 'managed_posix') {
                sendError(
                  reply,
                  source.reason === 'NOT_FOUND' ? 404 : 403,
                  source.reason ?? 'FORBIDDEN',
                  'Cannot move this file to another space',
                  request.id
                );
                return null;
              }
              if (node.kind === 'file') {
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
              if (node.location_id === locationId) {
                sendError(
                  reply,
                  400,
                  'VALIDATION_ERROR',
                  'Use a directory move within the existing space',
                  request.id
                );
                return null;
              }
              const crossSpacePermission = await resolveLocationPermission(db, session.user, node.location_id);
              if (
                node.location_category !== 'personal' &&
                crossSpacePermission.permission !== 'admin' &&
                !source.effectiveActions?.has('manage')
              ) {
                sendError(
                  reply,
                  403,
                  'FORBIDDEN',
                  'Source space administrator permission is required',
                  request.id
                );
                return null;
              }

              const { location, permission } = await resolveLocationPermission(db, session.user, locationId);
              if (
                !location ||
                location.readOnly ||
                location.adapterKind !== 'managed_posix' ||
                permission === 'none' ||
                (!parentId && permission !== 'write' && permission !== 'admin')
              ) {
                sendError(reply, 403, 'FORBIDDEN', 'Move destination is not writable', request.id);
                return null;
              }
              let basePath = '';
              if (parentId) {
                const target = await checkNodeAccess(db, session.user, parentId, 'upload');
                if (
                  !target.allowed ||
                  target.node?.kind !== 'folder' ||
                  target.node.status !== 'active' ||
                  target.node.location_id !== locationId
                ) {
                  sendError(reply, 403, 'FORBIDDEN', 'Invalid destination directory', request.id);
                  return null;
                }
                basePath = target.node.virtual_path;
              }

              const srcBackend = await resolveDestinationStorageBackendRecord(db, {
                locationId: node.location_id,
                parentId: node.kind === 'folder' ? node.id : node.parent_id,
                storageKeyHint: node.storage_key,
              });
              const dstBackend = await resolveDestinationStorageBackendRecord(db, {
                locationId,
                parentId,
              });
              if (srcBackend && dstBackend && srcBackend.id !== dstBackend.id) {
                sendError(
                  reply,
                  409,
                  'CROSS_BUCKET_MOVE_NOT_ALLOWED',
                  '跨物理存储桶空间或目录不支持原地迁移，请下载后上传至目标专区',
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
                locationId,
                parentId,
                locationCategory: location.category,
                ownerUserId: session.user.id,
                incomingBytes: movedBytes,
              });
              const ownerLogin = location.category === 'personal' ? session.user.login : null;
              const ownerUserId = location.category === 'personal' ? session.user.id : null;
              const name =
                conflict === 'keepBoth'
                  ? await availableSiblingName(
                      db,
                      {
                        locationId,
                        parentId,
                        owner: ownerLogin ? { userId: ownerUserId, login: ownerLogin } : null,
                      },
                      node.name,
                      node.kind === 'file'
                    )
                  : node.name;
              const targetPath = `${basePath}/${name}`;
              await db.query('SET CONSTRAINTS fs_nodes_validate_hierarchy DEFERRED');
              await db.query(
                `WITH RECURSIVE paths(id, destination) AS (
                   SELECT id, $2::text FROM fs_nodes WHERE id = $1
                   UNION ALL
                   SELECT n.id, p.destination || '/' || n.name
                   FROM fs_nodes n JOIN paths p ON n.parent_id = p.id
                 )
                 UPDATE fs_nodes n
                 SET location_id = $3, virtual_path = p.destination, updated_at = now(),
                     parent_id = CASE WHEN n.id = $1 THEN $4 ELSE n.parent_id END,
                     name = CASE WHEN n.id = $1 THEN $5 ELSE n.name END,
                     owner_login = COALESCE($6, n.owner_login),
                     owner_user_id = COALESCE($7::uuid, n.owner_user_id)
                 FROM paths p WHERE n.id = p.id`,
                [id, targetPath, locationId, parentId, name, ownerLogin, ownerUserId]
              );
              await db.query(
                `${subtreeSql} UPDATE fs_grants SET revoked_at = now(), revoked_by_user_id = $2::uuid WHERE resource_id IN (SELECT id FROM subtree) AND revoked_at IS NULL`,
                [id, session.user.id]
              );
              await db.query(
                `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
                 VALUES ($1, $2, 'files.node.relocate', $3, $4, 'success', $5, $6::jsonb)`,
                [
                  session.user.id,
                  session.user.login,
                  node.kind,
                  id,
                  request.id,
                  JSON.stringify({ sourceLocation: node.location_id, destinationLocation: locationId }),
                ]
              );
              relocatedEvents = [
                {
                  locationId: node.location_id,
                  locationCategory: node.location_category,
                  ownerUserId: node.owner_user_id ?? null,
                  ownerLogin: node.owner_login,
                  parentId: node.parent_id,
                },
                {
                  locationId,
                  locationCategory: location.category,
                  ownerUserId: ownerUserId ?? node.owner_user_id ?? null,
                  ownerLogin: ownerLogin ?? node.owner_login,
                  parentId,
                },
              ];
              for (const ev of relocatedEvents) {
                outboxRows.push(
                  await enqueueOutboxEvent(db, {
                    eventType: 'node.changed',
                    locationId: ev.locationId,
                    parentId: ev.parentId,
                    nodeId: id,
                    action: 'node.relocate',
                    actorUserId: session.user.id,
                    visibility: {
                      locationCategory: ev.locationCategory,
                      ownerUserId: ev.ownerUserId,
                      ownerLogin: ev.ownerLogin,
                    },
                    payload: { sourceLocation: node.location_id, destinationLocation: locationId },
                  })
                );
              }
              return { statusCode: 200, body: { nodeId: id, name } };
            });
          } catch (err) {
            if (err instanceof StorageError) {
              sendError(reply, err.statusCode, err.code, err.message, request.id);
              return null;
            }
            throw err;
          }
          if (result && eventBus) {
            if (eventBus instanceof PostgresOutboxEventBus && outboxRows.length > 0) {
              eventBus.dispatchCommittedRows(outboxRows);
            } else {
              const at = new Date().toISOString();
              for (const ev of relocatedEvents) {
                eventBus.publish({
                  type: 'node.changed',
                  locationId: ev.locationId,
                  parentId: ev.parentId,
                  nodeId: id,
                  action: 'node.relocate',
                  at,
                  visibility: {
                    locationCategory: ev.locationCategory,
                    ownerUserId: ev.ownerUserId,
                    ownerLogin: ev.ownerLogin,
                  },
                });
              }
            }
          }
          return result;
        }
      );
    }
  );
}
