import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../../auth/platform-client.js';
import {
  checkNodeAccess,
  personalOwnerMatchSql,
  resolveLocationPermission,
} from '../../auth/scope.js';
import { createFileSessionGuard, sendError } from '../../auth/session.js';
import type { FileApiConfig } from '../../config/env.js';
import type { FileEventBus, NodeChangedEvent } from '../../events/node-events.js';
import { enqueueOutboxEvent, type OutboxRecordRow } from '../../events/outbox.js';
import { runIdempotentJson } from '../../http/idempotency.js';
import {
  ApiErrorEnvelopeSchema,
  CreateFolderBodySchema,
  NodeResponseSchema,
} from '../../schemas.js';
import { sanitizeNodeName } from '../../storage/mime.js';
import { lockFileLocation, withFileTransaction } from '../../storage/tree.js';
import {
  mapFileNode,
  nodeAuthorityColumns,
  publishFileEvents,
  type RawNodeRow,
} from './shared.js';

export function registerCreateFolderRoute(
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
        return sendError(
          reply,
          400,
          'INVALID_NAME',
          'Folder name contains forbidden characters',
          request.id
        );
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
              sendError(
                reply,
                404,
                'LOCATION_NOT_FOUND',
                'Storage location not found',
                request.id
              );
              return null;
            }
            if (location.readOnly || location.category === 'chat') {
              sendError(
                reply,
                403,
                'READ_ONLY_MOUNT',
                'Cannot create folder in this space',
                request.id
              );
              return null;
            }
            if (
              permission === 'none' ||
              (!body.parentId && permission !== 'write' && permission !== 'admin')
            ) {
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
              [
                id,
                location.id,
                parentId,
                cleanName,
                virtualPath,
                session.user.login,
                session.user.id,
              ]
            );

            await db.query(
              `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
               VALUES ($1, $2, 'files.folder.create', 'folder', $3, 'success', $4, $5::jsonb)`,
              [
                session.user.id,
                session.user.login,
                id,
                request.id,
                JSON.stringify({ locationId: location.id, virtualPath }),
              ]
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
}
