import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { FileApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { checkNodeAccess, resolveLocationPermission } from '../auth/scope.js';
import { createFileSessionGuard, sendError } from '../auth/session.js';
import type { FileEventBus } from '../events/node-events.js';
import { runIdempotentJson } from '../http/idempotency.js';
import {
  ApiErrorEnvelopeSchema,
  CopyNodeBodySchema,
  NodeIdParamsSchema,
  NodeMutationResultSchema,
} from '../schemas.js';
import { sanitizeNodeName } from '../storage/mime.js';
import { availableSiblingName, lockStorageReferences, subtreeSql, withFileTransaction } from '../storage/tree.js';

export function registerCopyRoutes(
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
    '/api/v1/nodes/:id/copy',
    {
      schema: {
        tags: ['Nodes'],
        summary: 'Copy an active managed file or folder subtree to a target managed location',
        operationId: 'copyNode',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: NodeIdParamsSchema,
        body: CopyNodeBodySchema,
        response: {
          201: NodeMutationResultSchema,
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
      const { locationId, parentId, conflict } = request.body;

      return runIdempotentJson(
        pool,
        request,
        reply,
        {
          actorUserId: session.user.id,
          route: '/api/v1/nodes/:id/copy',
          requestPayload: { id, locationId, parentId, conflict },
        },
        async () => {
          const copiedEvents: Array<{ locationId: string; locationCategory: string; parentId: string | null; nodeId: string }> = [];
          const result = await withFileTransaction(pool, async (db) => {
            await lockStorageReferences(db);
            // Lock both locations in a consistent order before reading source or destination metadata.
            await db.query(
              `SELECT id FROM fs_locations
               WHERE id = $1 OR id = (SELECT location_id FROM fs_nodes WHERE id = $2)
               ORDER BY id FOR UPDATE`,
              [locationId, id]
            );
            const source = await checkNodeAccess(db, session.user, id, 'read');
            const node = source.node;
            if (!node || node.status !== 'active') {
              sendError(
                reply,
                source.reason === 'FORBIDDEN' ? 403 : 404,
                source.reason ?? 'NOT_FOUND',
                'Source is not available to copy',
                request.id
              );
              return null;
            }
            if (node.location_adapter_kind !== 'managed_posix') {
              sendError(
                reply,
                409,
                'NOT_SUPPORTED',
                'Copying from an external mount requires a file transfer',
                request.id
              );
              return null;
            }
            const { location, permission } = await resolveLocationPermission(db, session.user, locationId);
            if (
              !location ||
              location.adapterKind !== 'managed_posix' ||
              location.readOnly ||
              (permission !== 'write' && permission !== 'admin')
            ) {
              sendError(reply, 403, 'FORBIDDEN', 'Cannot write to the copy destination', request.id);
              return null;
            }

            let parentPath = '';
            if (parentId) {
              const parent = await checkNodeAccess(db, session.user, parentId, 'write');
              if (
                parent.node?.kind !== 'folder' ||
                parent.node.location_id !== locationId ||
                parent.node.status !== 'active'
              ) {
                sendError(reply, 403, 'FORBIDDEN', 'Invalid copy destination folder', request.id);
                return null;
              }
              if (node.kind === 'folder') {
                const descendant = await db.query(`${subtreeSql} SELECT 1 FROM subtree WHERE id = $2`, [id, parentId]);
                if (descendant.rowCount) {
                  sendError(reply, 409, 'INVALID_DESTINATION', 'Cannot copy a folder into itself', request.id);
                  return null;
                }
              }
              parentPath = parent.node.virtual_path;
            }

            const validName = sanitizeNodeName(node.name);
            if (!validName) {
              sendError(reply, 409, 'INVALID_NAME', 'Source name is invalid', request.id);
              return null;
            }
            const name =
              conflict === 'keepBoth'
                ? await availableSiblingName(
                    db,
                    {
                      locationId,
                      parentId,
                      owner:
                        location.category === 'personal'
                          ? { userId: session.user.id, login: session.user.login }
                          : null,
                    },
                    validName,
                    node.kind === 'file'
                  )
                : validName;
            const { rows: [created] } = await db.query<{ id: string }>(
              `WITH RECURSIVE copies AS (
                 SELECT n.id AS original_id, gen_random_uuid() AS copy_id, $2::uuid AS copy_parent,
                        $3::text AS name, $4::text AS virtual_path, 0 AS depth
                 FROM fs_nodes n WHERE n.id = $1
                 UNION ALL
                 SELECT n.id, gen_random_uuid(), p.copy_id, n.name, p.virtual_path || '/' || n.name, p.depth + 1
                 FROM fs_nodes n JOIN copies p ON n.parent_id = p.original_id WHERE n.status = 'active'
               ), inserted AS (
                 INSERT INTO fs_nodes (id, location_id, parent_id, kind, name, virtual_path, storage_key,
                   mime_type, extension, size_bytes, sha256, etag, owner_login, owner_user_id)
                 SELECT p.copy_id, $5, p.copy_parent, n.kind, p.name, p.virtual_path, n.storage_key,
                        n.mime_type, n.extension, n.size_bytes, n.sha256, n.etag, $6, $7::uuid
                 FROM copies p JOIN fs_nodes n ON n.id = p.original_id ORDER BY p.depth
                 RETURNING id
               )
               SELECT id FROM inserted WHERE id = (SELECT copy_id FROM copies WHERE depth = 0)`,
              [id, parentId, name, `${parentPath}/${name}`, locationId, session.user.login, session.user.id]
            );
            await db.query(
              `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
               VALUES ($1, $2, 'files.node.copy', $3, $4, 'success', $5, $6::jsonb)`,
              [session.user.id, session.user.login, node.kind, created!.id, request.id, JSON.stringify({ sourceId: id })]
            );
            copiedEvents.push({
              locationId,
              locationCategory: location.category,
              parentId,
              nodeId: created!.id,
            });
            return { statusCode: 201, body: { nodeId: created!.id, name } };
          });
          if (result && eventBus) {
            for (const copiedEvent of copiedEvents) {
              eventBus.publish({
                type: 'node.changed',
                locationId: copiedEvent.locationId,
                parentId: copiedEvent.parentId,
                nodeId: copiedEvent.nodeId,
                action: 'node.copy',
                at: new Date().toISOString(),
                visibility: {
                  locationCategory: copiedEvent.locationCategory,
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
}
