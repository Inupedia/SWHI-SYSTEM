import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { FileApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { authorize } from '../auth/authorize.js';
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
import { StorageError } from '../storage/adapter.js';
import {
  assertDestinationStorageQuotas,
  resolveDestinationStorageBackendRecord,
} from '../storage/destination-backend.js';
import { sanitizeNodeName } from '../storage/mime.js';
import { assertBlobLiveForMutation } from '../storage/resolve-readable.js';
import { availableSiblingName, subtreeSql, withFileTransaction } from '../storage/tree.js';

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
          410: ApiErrorEnvelopeSchema,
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
      const { locationId, parentId, versionId, conflict } = request.body;

      return runIdempotentJson(
        pool,
        request,
        reply,
        {
          actorUserId: session.user.id,
          route: '/api/v1/nodes/:id/copy',
          requestPayload: { id, locationId, parentId, versionId: versionId ?? null, conflict },
        },
        async () => {
          const copiedEvents: Array<{ locationId: string; locationCategory: string; parentId: string | null; nodeId: string }> = [];
          let result: { statusCode: number; body: { nodeId: string; name: string } } | null = null;
          try {
            result = await withFileTransaction(pool, async (db) => {
            await db.query(
              `SELECT id FROM fs_locations
               WHERE id = $1 OR id = (SELECT location_id FROM fs_nodes WHERE id = $2)
               ORDER BY id FOR UPDATE`,
              [locationId, id]
            );
            const source = await authorize(db, session.user, 'read', {
              resourceId: id,
              versionId: versionId ?? null,
            });
            const node = source.node;
            if (
              !source.allowed ||
              !node ||
              (node.status !== 'active' &&
                node.status !== 'detached' &&
                !source.accessibleViaRetention)
            ) {
              sendError(
                reply,
                source.reason === 'FORBIDDEN' ? 403 : 404,
                source.reason ?? 'NOT_FOUND',
                'Source is not available to copy',
                request.id
              );
              return null;
            }
            const requiredCopyCap = node.kind === 'file' ? 'download' : 'browse';
            if (!source.effectiveActions.has(requiredCopyCap)) {
              sendError(
                reply,
                403,
                'COPY_FORBIDDEN',
                '当前访问档位为仅预览，禁止转存副本到个人或项目空间',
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
              location.category === 'chat' ||
              location.adapterKind !== 'managed_posix' ||
              location.readOnly ||
              permission === 'none' ||
              (!parentId && permission !== 'write' && permission !== 'admin')
            ) {
              sendError(reply, 403, 'FORBIDDEN', 'Cannot write to the copy destination', request.id);
              return null;
            }

            let parentPath = '';
            if (parentId) {
              const parent = await checkNodeAccess(db, session.user, parentId, 'upload');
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
            const pinnedVer = source.version;
            if (pinnedVer) {
              await assertBlobLiveForMutation(db, { versionId: pinnedVer.id });
            } else if (node.kind === 'file') {
              await assertBlobLiveForMutation(db, { nodeId: node.id });
            } else {
              await assertBlobLiveForMutation(db, { subtreeRootId: node.id });
            }
            let incomingCopyBytes = 0;
            if (pinnedVer) {
              incomingCopyBytes = Number(pinnedVer.size_bytes ?? 0);
            } else if (node.kind === 'file') {
              incomingCopyBytes = Number(node.size_bytes ?? 0);
            } else {
              const sumRes = await db.query<{ total: string }>(
                `${subtreeSql}
                 SELECT COALESCE(SUM(n.size_bytes), 0)::text AS total
                 FROM subtree s JOIN fs_nodes n ON n.id = s.id
                 WHERE n.kind = 'file' AND n.status = 'active'`,
                [id]
              );
              incomingCopyBytes = Number(sumRes.rows[0]?.total ?? 0);
            }

            const srcBackend = await resolveDestinationStorageBackendRecord(db, {
              locationId: node.location_id,
              parentId: node.kind === 'folder' ? node.id : node.parent_id,
              storageKeyHint: pinnedVer?.storage_key ?? node.storage_key,
            });
            const dstBackend = await resolveDestinationStorageBackendRecord(db, {
              locationId,
              parentId,
            });
            if (srcBackend && dstBackend && srcBackend.id !== dstBackend.id) {
              sendError(
                reply,
                409,
                'CROSS_BUCKET_COPY_REQUIRES_UPLOAD',
                '跨物理存储桶目录不支持零拷贝引用复制，请下载后上传至目标存储专区',
                request.id
              );
              return null;
            }

            await assertDestinationStorageQuotas(db, config, {
              locationId,
              parentId,
              locationCategory: location.category,
              ownerUserId: session.user.id,
              incomingBytes: incomingCopyBytes,
            });
            const rootCopyId = randomUUID();
            await db.query('SET CONSTRAINTS fs_nodes_validate_hierarchy DEFERRED');
            const { rows: [created] } = pinnedVer
              ? await db.query<{ id: string }>(
                  `INSERT INTO fs_nodes (
                     id, location_id, parent_id, kind, name, virtual_path, storage_key,
                     mime_type, extension, size_bytes, sha256, etag, owner_login, owner_user_id
                   )
                   VALUES ($13::uuid, $1, $2::uuid, 'file', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::uuid)
                   RETURNING id`,
                  [
                    locationId,
                    parentId,
                    name,
                    `${parentPath}/${name}`,
                    pinnedVer.storage_key,
                    pinnedVer.mime_type,
                    node.extension,
                    pinnedVer.size_bytes,
                    pinnedVer.sha256,
                    pinnedVer.etag,
                    session.user.login,
                    session.user.id,
                    rootCopyId,
                  ]
                )
              : await db.query<{ id: string }>(
                  `WITH RECURSIVE copies AS (
                     SELECT n.id AS original_id, $8::uuid AS copy_id, $2::uuid AS copy_parent,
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
                   SELECT id FROM inserted WHERE id = $8::uuid`,
                  [
                    id,
                    parentId,
                    name,
                    `${parentPath}/${name}`,
                    locationId,
                    session.user.login,
                    session.user.id,
                    rootCopyId,
                  ]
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
          } catch (err) {
            if (err instanceof StorageError) {
              sendError(reply, err.statusCode, err.code, err.message, request.id);
              return null;
            }
            throw err;
          }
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
