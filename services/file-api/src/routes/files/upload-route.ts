import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../../auth/platform-client.js';
import { checkNodeAccess, resolveLocationPermission } from '../../auth/scope.js';
import {
  createFileSessionGuard,
  requireFileSession,
  sendError,
} from '../../auth/session.js';
import type { FileApiConfig } from '../../config/env.js';
import type { FileEventBus } from '../../events/node-events.js';
import type { OutboxRecordRow } from '../../events/outbox.js';
import {
  beginIdempotentOperation,
  completeIdempotentOperation,
  extractEditLockTokenHeader,
  extractIfMatchHeader,
  failIdempotentOperation,
} from '../../http/idempotency.js';
import {
  ApiErrorEnvelopeSchema,
  NodeResponseSchema,
  UploadFileQuerySchema,
} from '../../schemas.js';
import { StorageError } from '../../storage/adapter.js';
import { setCurrentUploadFileName } from '../../storage/actor-context.js';
import {
  assertDestinationStorageQuotas,
  resolveDestinationStorageBackend,
} from '../../storage/destination-backend.js';
import { sanitizeNodeName } from '../../storage/mime.js';
import { publishManagedUpload } from '../../storage/publish-upload.js';
import type { FileRouteAdapters } from '../../storage/registry.js';
import { withFileTransaction } from '../../storage/tree.js';
import { cleanPendingUpload, stageUpload } from '../../storage/uploads.js';
import {
  mapFileNode,
  nodeAuthorityColumns,
  publishFileEvents,
  type RawNodeRow,
} from './shared.js';

export function registerSingleFileUploadRoute(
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

  typedApp.post(
    '/api/v1/files/upload',
    {
      schema: {
        tags: ['Files'],
        summary: 'Stream a single multipart/form-data file upload into managed storage',
        operationId: 'uploadFile',
        security: [{ sessionCookie: [], csrfToken: [] }],
        querystring: UploadFileQuerySchema,
        response: {
          201: NodeResponseSchema,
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

      const { locationId, conflict, replaceId } = request.query;
      let parentId = request.query.parentId ?? null;
      if (request.query.parentId === undefined && replaceId) {
        const repRes = await pool
          .query<{ parent_id: string | null }>(
            `SELECT parent_id FROM fs_nodes WHERE id = $1 AND location_id = $2 LIMIT 1`,
            [replaceId, locationId]
          )
          .catch(() => ({ rows: [] as Array<{ parent_id: string | null }> }));
        if (repRes.rows[0]) parentId = repRes.rows[0].parent_id;
      }
      const ifMatch = extractIfMatchHeader(request);
      const lockToken = extractEditLockTokenHeader(request);

      const { location, permission } = await resolveLocationPermission(
        pool,
        session.user,
        locationId
      );
      if (!location) {
        return sendError(reply, 404, 'LOCATION_NOT_FOUND', 'Storage location not found', request.id);
      }
      if (location.readOnly || location.category === 'chat') {
        return sendError(
          reply,
          403,
          'READ_ONLY_MOUNT',
          'Cannot upload files directly to this space',
          request.id
        );
      }
      if (permission === 'none' || (!parentId && permission !== 'write' && permission !== 'admin')) {
        return sendError(
          reply,
          403,
          'FORBIDDEN',
          'Write permission required to upload',
          request.id
        );
      }

      if (parentId) {
        const parentAccess = await checkNodeAccess(pool, session.user, parentId, 'upload');
        if (
          !parentAccess.allowed ||
          !parentAccess.node ||
          parentAccess.node.kind !== 'folder' ||
          parentAccess.node.status !== 'active' ||
          parentAccess.node.location_id !== location.id
        ) {
          return sendError(reply, 403, 'FORBIDDEN', 'Invalid parent folder', request.id);
        }
      }

      const { backend: targetBackend, adapter: targetAdapter } =
        await resolveDestinationStorageBackend(pool, adapters, { locationId, parentId });

      const declaredBytes = Number(request.headers['content-length'] ?? 0);
      if (Number.isFinite(declaredBytes) && declaredBytes > 0) {
        try {
          await assertDestinationStorageQuotas(pool, config, {
            locationId,
            parentId,
            locationCategory: location.category,
            ownerUserId: session.user.id,
            incomingBytes: Math.min(declaredBytes, config.maxUploadBytes),
            replaceNodeId: replaceId ?? null,
          });
        } catch (err) {
          if (err instanceof StorageError) {
            return sendError(reply, err.statusCode, err.code, err.message, request.id);
          }
          throw err;
        }
      }

      const part = await request.file();
      if (!part) {
        return sendError(reply, 400, 'NO_FILE', 'Multipart file field is required', request.id);
      }

      const cleanName = sanitizeNodeName(part.filename);
      if (!cleanName) {
        part.file.resume();
        return sendError(
          reply,
          400,
          'INVALID_FILENAME',
          'Filename contains forbidden characters',
          request.id
        );
      }

      const id = randomUUID();
      setCurrentUploadFileName(cleanName);
      await pool.query('INSERT INTO fs_pending_uploads (id) VALUES ($1)', [id]);
      let idempotencyAcquired: { key: string; actorUserId: string } | null = null;
      try {
        const stored = await stageUpload(
          pool,
          targetAdapter,
          part.file,
          config.maxUploadBytes,
          id
        );
        if (part.file.truncated) {
          throw new StorageError('PAYLOAD_TOO_LARGE', 'File exceeds maximum upload size', 413);
        }
        if (!(await requireFileSession(request, reply, pool, config, platformClient))) return;

        const idemGuard = await beginIdempotentOperation(pool, request, reply, {
          actorUserId: session.user.id,
          route: '/api/v1/files/upload',
          requestPayload: {
            locationId,
            parentId,
            replaceId: replaceId ?? null,
            conflict,
            filename: cleanName,
            sha256: stored.sha256,
            ifMatch,
          },
        });
        if (idemGuard.mode === 'replied') return;
        if (idemGuard.mode === 'acquired') {
          idempotencyAcquired = { key: idemGuard.key, actorUserId: idemGuard.actorUserId };
        }

        const outboxRows: Array<OutboxRecordRow | null> = [];
        const node = await withFileTransaction(pool, async (db) => {
          const pending = await db.query(
            'SELECT 1 FROM fs_pending_uploads WHERE id = $1 AND lease_until > now() FOR UPDATE',
            [id]
          );
          if (!pending.rowCount) throw new Error('Upload no longer pending');

          const nodeId = await publishManagedUpload(
            db,
            session,
            id,
            {
              locationId,
              parentId,
              replaceId,
              ifMatch,
              lockToken,
              conflict,
              name: cleanName,
              mime: part.mimetype,
              quota: config,
              explicitBackendId: targetBackend?.id ?? null,
            },
            stored,
            request.id,
            outboxRows
          );
          if (!nodeId) return null;
          const created = await db.query<RawNodeRow>(
            `SELECT n.*, ${nodeAuthorityColumns('$2', '$3')}, false AS is_favorite
             FROM fs_nodes n JOIN fs_locations l ON l.id = n.location_id WHERE n.id = $1`,
            [nodeId, session.user.id, session.user.login]
          );
          await db.query('DELETE FROM fs_pending_uploads WHERE id = $1', [id]);
          return mapFileNode(created.rows[0]!, config.appId, session.user);
        });
        if (node) {
          if (idempotencyAcquired) {
            await completeIdempotentOperation(
              pool,
              idempotencyAcquired.actorUserId,
              idempotencyAcquired.key,
              201,
              { node }
            );
          }
          publishFileEvents(eventBus, outboxRows, [
            {
              type: 'node.changed',
              locationId: node.locationId,
              parentId: node.parentId,
              nodeId: node.id,
              action: replaceId ? 'version.upload' : 'file.upload',
              at: new Date().toISOString(),
              visibility: {
                locationCategory: location.category,
                ownerUserId: session.user.id,
                ownerLogin: session.user.login,
              },
            },
          ]);
          return reply.code(201).send({ node });
        }
        if (idempotencyAcquired) {
          await failIdempotentOperation(
            pool,
            idempotencyAcquired.actorUserId,
            idempotencyAcquired.key,
            403
          ).catch(() => {});
        }
        if (reply.sent) return;
        return sendError(
          reply,
          403,
          'FORBIDDEN',
          'Upload destination is no longer writable',
          request.id
        );
      } catch (err) {
        if (idempotencyAcquired) {
          const status = err instanceof StorageError ? err.statusCode : 500;
          await failIdempotentOperation(
            pool,
            idempotencyAcquired.actorUserId,
            idempotencyAcquired.key,
            status
          ).catch(() => {});
        }
        if (err instanceof StorageError) {
          return sendError(reply, err.statusCode, err.code, err.message, request.id);
        }
        throw err;
      } finally {
        await cleanPendingUpload(pool, targetAdapter, id).catch((err: unknown) =>
          request.log.error({ err, uploadId: id }, 'Upload cleanup will be retried')
        );
      }
    }
  );
}
