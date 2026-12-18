import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../../auth/platform-client.js';
import { checkNodeAccess, type ScopedFileNode } from '../../auth/scope.js';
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
  DeleteNodeQuerySchema,
  DeleteNodeResponseSchema,
  NodeIdParamsSchema,
  RestoreNodeResponseSchema,
} from '../../schemas.js';
import { StorageError } from '../../storage/adapter.js';
import { assertEditLockAllowsMutation } from '../../storage/edit-locks.js';
import { resolveAdapter, type FileRouteAdapters } from '../../storage/registry.js';
import { isSubtreeRetentionProtected } from '../../storage/retention.js';
import {
  lockNodeLocation,
  lockStorageReferences,
  subtreeSql,
  withFileTransaction,
} from '../../storage/tree.js';
import { publishFileEvents } from './shared.js';

export function registerTrashRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient,
  adapters: FileRouteAdapters,
  eventBus?: FileEventBus
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireMutationSession = createFileSessionGuard(pool, config, platformClient, {
    requireTrustedOrigin: true,
  });

  // Soft-delete to Trash or permanently purge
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
      const lockToken = extractEditLockTokenHeader(request);

      const trashOutbox: Array<OutboxRecordRow | null> = [];
      let node: ScopedFileNode | null = null;
      try {
        node = await withFileTransaction(pool, async (db) => {
          await lockNodeLocation(db, id);
          const access = await checkNodeAccess(db, session.user, id, 'delete', { allowTrash: true });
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
          if (target.kind === 'file') {
            await assertEditLockAllowsMutation(db, {
              nodeId: target.id,
              actor: session.user,
              lockToken,
              ifMatch,
              currentEtag: target.etag,
            });
          }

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
            if (await isSubtreeRetentionProtected(db, id)) {
              sendError(
                reply,
                409,
                'CONFLICT',
                'Resource is protected by a pinned submission version, active hold, business link, or engineering dependency and cannot be purged',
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
            trashOutbox.push(
              await enqueueOutboxEvent(db, {
                eventType: 'node.changed',
                locationId: target.location_id,
                parentId: target.parent_id,
                nodeId: target.id,
                action: 'node.trash',
                actorUserId: session.user.id,
                visibility: {
                  locationCategory: target.location_category,
                  ownerUserId: target.owner_user_id ?? null,
                  ownerLogin: target.owner_login,
                },
              })
            );
          }
          return target;
        });
      } catch (err) {
        if (err instanceof StorageError) {
          return sendError(reply, err.statusCode, err.code, err.message, request.id);
        }
        throw err;
      }

      if (!node) return;
      if (!permanent) {
        publishFileEvents(eventBus, trashOutbox, [
          {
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
          },
        ]);
        return reply.code(200).send({ ok: true, trashed: true });
      }

      const purgeOutbox: Array<OutboxRecordRow | null> = [];
      try {
        let blockedByRetention = false;
        await withFileTransaction(pool, async (db) => {
          await lockStorageReferences(db);
          await lockNodeLocation(db, id);
          if (await isSubtreeRetentionProtected(db, id)) {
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
               WHERE $2 = 'managed_posix' AND pv.storage_key = o.storage_key AND pv.retention_state IN ('pinned_submission', 'archived')
             ) AND NOT EXISTS (
               SELECT 1 FROM fs_resource_links rl
               JOIN fs_nodes rn ON rn.id = rl.node_id
               WHERE $2 = 'managed_posix' AND rn.storage_key = o.storage_key
             ) AND NOT EXISTS (
               SELECT 1 FROM fs_resource_links rl
               JOIN fs_file_versions rv ON rv.id = rl.version_id
               WHERE $2 = 'managed_posix' AND rv.storage_key = o.storage_key
             )`,
            [id, node!.location_adapter_kind]
          );
          const adapter = resolveAdapter(node!.location_adapter_kind, node!.location_id, adapters);
          for (const { storage_key } of keys.rows) await adapter.deleteObject(storage_key);
          // Remove expired/released non-active holds referencing subtree before deleting node
          await db.query(
            `${subtreeSql} DELETE FROM fs_submission_holds WHERE node_id IN (SELECT id FROM subtree) AND status IN ('released', 'expired')`,
            [id]
          );
          const deleted = await db.query('DELETE FROM fs_nodes WHERE id = $1', [id]);
          if (deleted.rowCount) {
            await db.query(
              `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id)
               VALUES ($1, $2, 'files.node.purge', $3, $4, 'success', $5)`,
              [session.user.id, session.user.login, node!.kind, id, request.id]
            );
            purgeOutbox.push(
              await enqueueOutboxEvent(db, {
                eventType: 'node.changed',
                locationId: node!.location_id,
                parentId: node!.parent_id,
                nodeId: node!.id,
                action: 'node.purge',
                actorUserId: session.user.id,
                visibility: {
                  locationCategory: node!.location_category,
                  ownerUserId: node!.owner_user_id ?? null,
                  ownerLogin: node!.owner_login,
                },
              })
            );
          }
        });
        if (blockedByRetention) {
          return sendError(
            reply,
            409,
            'CONFLICT',
            'Resource is protected by a pinned submission version, active hold, business link, or engineering dependency and cannot be purged',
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
            'Resource is referenced by active business links or dependencies and cannot be purged',
            request.id,
            undefined,
            { retryable: false }
          );
        }
        request.log.error({ err, nodeId: id }, 'File purge is pending retry');
        return sendError(reply, 503, 'PURGE_PENDING', 'Purge incomplete. Retry permanent deletion.', request.id);
      }

      publishFileEvents(eventBus, purgeOutbox, [
        {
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
        },
      ]);
      return reply.code(200).send({ ok: true, purged: true });
    }
  );

  // Restore from Trash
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
          const outboxRows: Array<OutboxRecordRow | null> = [];
          const fallbackEvents: NodeChangedEvent[] = [];
          const result = await withFileTransaction(pool, async (db) => {
            await lockNodeLocation(db, id);
            const access = await checkNodeAccess(db, session.user, id, 'delete', { allowTrash: true });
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
            outboxRows.push(
              await enqueueOutboxEvent(db, {
                eventType: 'node.changed',
                locationId: access.node.location_id,
                parentId: access.node.parent_id,
                nodeId: id,
                action: 'node.restore',
                actorUserId: session.user.id,
                visibility: {
                  locationCategory: access.node.location_category,
                  ownerUserId: access.node.owner_user_id ?? null,
                  ownerLogin: access.node.owner_login,
                },
              })
            );
            fallbackEvents.push({
              type: 'node.changed',
              locationId: access.node.location_id,
              parentId: access.node.parent_id,
              nodeId: id,
              action: 'node.restore',
              at: new Date().toISOString(),
              visibility: {
                locationCategory: access.node.location_category,
                ownerUserId: access.node.owner_user_id ?? null,
                ownerLogin: access.node.owner_login,
              },
            });
            return { statusCode: 200, body: { ok: true, restored: true } };
          });
          if (result) {
            publishFileEvents(eventBus, outboxRows, fallbackEvents);
          }
          return result;
        }
      );
    }
  );
}
