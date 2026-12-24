import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import { checkNodeAccess } from '../auth/scope.js';
import { createFileSessionGuard, sendError } from '../auth/session.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import type { FileApiConfig } from '../config/env.js';
import type { FileEventBus, NodeChangedEvent } from '../events/node-events.js';
import { enqueueOutboxEvent, type OutboxRecordRow } from '../events/outbox.js';
import {
  extractEditLockTokenHeader,
  extractIfMatchHeader,
  matchesIfMatch,
} from '../http/idempotency.js';
import { ApiErrorEnvelopeSchema, NodeVersionParamsSchema } from '../schemas.js';
import { StorageError } from '../storage/adapter.js';
import { assertEditLockAllowsMutation } from '../storage/edit-locks.js';
import { expirePendingSubmissionHolds, type VersionRetentionState } from '../storage/retention.js';
import { lockNodeLocation, withFileTransaction } from '../storage/tree.js';
import { publishFileEvents } from './files/shared.js';

export const DeleteNodeVersionResponseSchema = z.object({
  ok: z.literal(true),
  deletedVersion: z.number().int().positive(),
  deletedVersionId: z.uuid(),
});

export function registerVersionDeleteRoute(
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

  typedApp.delete(
    '/api/v1/nodes/:id/versions/:version',
    {
      schema: {
        tags: ['Versions'],
        summary: 'Delete a non-current, unreferenced historical version pointer from a managed file',
        operationId: 'deleteNodeVersion',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: NodeVersionParamsSchema,
        response: {
          200: DeleteNodeVersionResponseSchema,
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
      const { id, version } = request.params;
      const ifMatch = extractIfMatchHeader(request);
      const lockToken = extractEditLockTokenHeader(request);

      const outboxRows: Array<OutboxRecordRow | null> = [];
      const fallbackEvents: NodeChangedEvent[] = [];
      let deleted: { deletedVersion: number; deletedVersionId: string } | null = null;

      try {
        deleted = await withFileTransaction(pool, async (db) => {
          await lockNodeLocation(db, id);
          const access = await checkNodeAccess(db, session.user, id, 'delete');
          if (!access.allowed || !access.node) {
            sendError(
              reply,
              access.reason === 'NOT_FOUND' ? 404 : 403,
              access.reason ?? 'FORBIDDEN',
              access.reason === 'NOT_FOUND' ? 'File not found' : 'Not authorized to delete file versions',
              request.id
            );
            return null;
          }

          const canMutateVersion = Boolean(
            access.effectiveActions?.has('edit') || access.effectiveActions?.has('upload')
          );
          if (
            access.node.kind !== 'file' ||
            access.node.location_adapter_kind !== 'managed_posix' ||
            access.node.status !== 'active' ||
            access.node.location_read_only ||
            !canMutateVersion
          ) {
            sendError(
              reply,
              403,
              'FORBIDDEN',
              'Cannot delete historical versions on this resource',
              request.id
            );
            return null;
          }

          await assertEditLockAllowsMutation(db, {
            nodeId: id,
            actor: session.user,
            lockToken,
            ifMatch,
            currentEtag: access.node.etag,
          });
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

          await expirePendingSubmissionHolds(db, [id]);

          const {
            rows: [revision],
          } = await db.query<{
            id: string;
            version: number;
            retention_state: VersionRetentionState;
          }>(
            `SELECT id, version, retention_state
             FROM fs_file_versions
             WHERE node_id = $1 AND version = $2
             FOR UPDATE`,
            [id, version]
          );
          if (!revision) {
            sendError(reply, 404, 'NOT_FOUND', 'Version not found', request.id);
            return null;
          }

          if (
            revision.version === access.node.version ||
            (access.node.current_version_id != null && revision.id === access.node.current_version_id)
          ) {
            sendError(
              reply,
              409,
              'CANNOT_DELETE_CURRENT_VERSION',
              '不能删除当前正在使用的版本',
              request.id
            );
            return null;
          }

          if (revision.retention_state !== 'standard') {
            sendError(
              reply,
              409,
              'VERSION_RETENTION_PROTECTED',
              '该历史版本处于提资或归档保留保护中，无法删除',
              request.id
            );
            return null;
          }

          const {
            rows: [refRow],
          } = await db.query<{ referenced: boolean }>(
            `SELECT (
               EXISTS (
                 SELECT 1 FROM fs_submission_holds h
                 WHERE h.version_id = $1::uuid
                   AND (h.status = 'confirmed' OR (h.status = 'pending' AND h.expires_at > now()))
               )
               OR EXISTS (
                 SELECT 1 FROM fs_resource_links rl
                 WHERE rl.version_id = $1::uuid
               )
               OR EXISTS (
                 SELECT 1 FROM fs_version_dependencies dep
                 WHERE dep.upstream_version_id = $1::uuid
               )
               OR EXISTS (
                 SELECT 1 FROM fs_grants g
                 WHERE g.version_id = $1::uuid
                   AND g.revoked_at IS NULL
                   AND (g.expires_at IS NULL OR g.expires_at > now())
               )
             ) AS referenced`,
            [revision.id]
          );
          if (refRow?.referenced) {
            sendError(
              reply,
              409,
              'VERSION_REFERENCED',
              '该历史版本已被共享授权、业务单据或专业依赖引用，无法删除',
              request.id
            );
            return null;
          }

          await db.query(
            `DELETE FROM fs_submission_holds
             WHERE version_id = $1::uuid AND status IN ('released', 'expired')`,
            [revision.id]
          );
          // Pointer-only delete: DB trigger marks unreferenced fs_blobs as orphaned for post-commit GC
          await db.query('DELETE FROM fs_file_versions WHERE id = $1::uuid AND node_id = $2::uuid', [
            revision.id,
            id,
          ]);

          await db.query(
            `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
             VALUES ($1, $2, 'files.version.delete', 'file', $3, 'success', $4, $5::jsonb)`,
            [
              session.user.id,
              session.user.login,
              id,
              request.id,
              JSON.stringify({ deletedVersion: revision.version, deletedVersionId: revision.id }),
            ]
          );
          outboxRows.push(
            await enqueueOutboxEvent(db, {
              eventType: 'node.changed',
              locationId: access.node.location_id,
              parentId: access.node.parent_id,
              nodeId: id,
              versionId: revision.id,
              action: 'version.delete',
              actorUserId: session.user.id,
              visibility: {
                locationCategory: access.node.location_category,
                ownerUserId: access.node.owner_user_id ?? null,
                ownerLogin: access.node.owner_login,
              },
              payload: { deletedVersion: revision.version, deletedVersionId: revision.id },
            })
          );
          fallbackEvents.push({
            type: 'node.changed',
            locationId: access.node.location_id,
            parentId: access.node.parent_id,
            nodeId: id,
            action: 'version.delete',
            at: new Date().toISOString(),
            visibility: {
              locationCategory: access.node.location_category,
              ownerUserId: access.node.owner_user_id ?? null,
              ownerLogin: access.node.owner_login,
            },
          });

          return {
            deletedVersion: revision.version,
            deletedVersionId: revision.id,
          };
        });
      } catch (err) {
        if (err instanceof StorageError) {
          return sendError(reply, err.statusCode, err.code, err.message, request.id);
        }
        if (err && typeof err === 'object' && 'code' in err && err.code === '23503') {
          return sendError(
            reply,
            409,
            'VERSION_REFERENCED',
            '该历史版本已被共享授权、业务单据或专业依赖引用，无法删除',
            request.id
          );
        }
        throw err;
      }

      if (!deleted) return;
      publishFileEvents(eventBus, outboxRows, fallbackEvents);
      return reply.code(200).send({
        ok: true,
        deletedVersion: deleted.deletedVersion,
        deletedVersionId: deleted.deletedVersionId,
      });
    }
  );
}
