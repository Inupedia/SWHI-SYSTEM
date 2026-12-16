import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { FileApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import {
  createFileSessionGuard,
  requireFileSession,
  sendError,
  verifyTrustedOrigin,
} from '../auth/session.js';
import { extractIfMatchHeader, runIdempotentJson } from '../http/idempotency.js';
import {
  ApiErrorEnvelopeSchema,
  CompleteResumableUploadBodySchema,
  CompleteResumableUploadResponseSchema,
  CreateResumableUploadBodySchema,
  CreateResumableUploadResponseSchema,
  GetResumableUploadResponseSchema,
  UploadChunkQuerySchema,
  UploadChunkResponseSchema,
  UploadIdParamsSchema,
} from '../schemas.js';
import type { ManagedPosixStorageAdapter } from '../storage/adapter.js';
import { StorageError } from '../storage/adapter.js';
import { sanitizeNodeName } from '../storage/mime.js';
import { withFileTransaction } from '../storage/tree.js';
import { cleanPendingUpload, stageUpload } from '../storage/uploads.js';
import { getUploadDestination, publishManagedUpload } from '../storage/publish-upload.js';

const chunkMax = 4 * 1024 * 1024;

interface UploadRecord {
  id: string;
  location_id: string;
  parent_id: string | null;
  replace_id: string | null;
  name: string;
  mime_type: string;
  size_bytes: string;
  uploaded_bytes: string;
  completed_node_id: string | null;
  publish_token: string | null;
  publish_until: Date | null;
}

export function registerResumableUploads(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient,
  adapter: ManagedPosixStorageAdapter
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireReadSession = createFileSessionGuard(pool, config, platformClient);
  const requireMutationSession = createFileSessionGuard(pool, config, platformClient, {
    requireTrustedOrigin: true,
  });

  app.addContentTypeParser(
    'application/octet-stream',
    { parseAs: 'buffer', bodyLimit: chunkMax },
    (_request, buffer, done) => done(null, buffer)
  );

  typedApp.post(
    '/api/v1/uploads',
    {
      schema: {
        tags: ['Uploads'],
        summary: 'Initialize a resumable chunked upload session',
        operationId: 'createResumableUpload',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: CreateResumableUploadBodySchema,
        response: {
          201: CreateResumableUploadResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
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
      const input = request.body;
      const name = sanitizeNodeName(input.name);
      if (!name) return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid upload details', request.id);
      if (input.sizeBytes > config.maxUploadBytes) {
        return sendError(reply, 413, 'PAYLOAD_TOO_LARGE', 'File is too large', request.id);
      }
      const ifMatch = extractIfMatchHeader(request);
      return runIdempotentJson(
        pool,
        request,
        reply,
        {
          actorUserId: session.user.id,
          route: '/api/v1/uploads',
          requestPayload: { ...input, name, ifMatch },
        },
        async () => {
          const id = randomUUID();
          try {
            return await withFileTransaction(pool, async (db) => {
              if (!(await getUploadDestination(db, session, { ...input, ifMatch }))) {
                sendError(reply, 403, 'FORBIDDEN', 'Invalid upload destination', request.id);
                return null;
              }
              await db.query(
                `INSERT INTO fs_resumable_uploads (id,user_id,location_id,parent_id,replace_id,name,mime_type,size_bytes)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
                [
                  id,
                  session.user.id,
                  input.locationId,
                  input.parentId,
                  input.replaceId ?? null,
                  name,
                  input.mime,
                  input.sizeBytes,
                ]
              );
              return { statusCode: 201, body: { id, offset: 0 } };
            });
          } catch (error) {
            if (error instanceof StorageError) {
              sendError(
                reply,
                error.statusCode,
                error.statusCode === 409 ? 'CONFLICT' : error.code,
                error.message,
                request.id
              );
              return null;
            }
            throw error;
          }
        }
      );
    }
  );

  typedApp.get(
    '/api/v1/uploads/:id',
    {
      schema: {
        tags: ['Uploads'],
        summary: 'Inspect current byte offset and completion state of a resumable upload session',
        operationId: 'getResumableUpload',
        security: [{ sessionCookie: [] }],
        params: UploadIdParamsSchema,
        response: {
          200: GetResumableUploadResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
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
      const { rows: [record] } = await pool.query<UploadRecord>(
        'SELECT * FROM fs_resumable_uploads WHERE id = $1 AND user_id = $2 AND expires_at > now()',
        [request.params.id, session.user.id]
      );
      if (!record) return sendError(reply, 404, 'UPLOAD_EXPIRED', 'Upload session is unavailable', request.id);
      return reply.code(200).send({
        id: record.id,
        offset: Number(record.uploaded_bytes),
        nodeId: record.completed_node_id,
      });
    }
  );

  // Raw application/octet-stream chunk upload (non-JSON requestBody enriched in OpenAPI transformObject)
  typedApp.patch(
    '/api/v1/uploads/:id',
    {
      bodyLimit: chunkMax,
      schema: {
        tags: ['Uploads'],
        summary: 'Append a binary chunk at the expected offset of a resumable upload session',
        operationId: 'uploadResumableChunk',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: UploadIdParamsSchema,
        querystring: UploadChunkQuerySchema,
        response: {
          200: UploadChunkResponseSchema,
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
      onRequest: async (request, reply) => {
        if (!verifyTrustedOrigin(request, reply, config)) return reply;
        const session = await requireFileSession(request, reply, pool, config, platformClient);
        if (!session) return reply;
        request.fileSession = session;
      },
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const bytes = request.body;
      if (!Buffer.isBuffer(bytes) || !bytes.length) {
        return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid upload chunk', request.id);
      }
      const { id } = request.params;
      const { offset } = request.query;
      return withFileTransaction(pool, async (db) => {
        const { rows: [record] } = await db.query<UploadRecord>(
          'SELECT * FROM fs_resumable_uploads WHERE id = $1 AND user_id = $2 AND expires_at > now() FOR UPDATE',
          [id, session.user.id]
        );
        if (!record) return sendError(reply, 404, 'UPLOAD_EXPIRED', 'Upload session is unavailable', request.id);
        if (
          record.completed_node_id ||
          Number(record.uploaded_bytes) !== offset ||
          offset + bytes.length > Number(record.size_bytes)
        ) {
          return sendError(reply, 409, 'OFFSET_MISMATCH', 'Refresh the upload offset', request.id);
        }
        await adapter.putUploadChunk(id, offset, bytes);
        const next = offset + bytes.length;
        await db.query(
          "UPDATE fs_resumable_uploads SET uploaded_bytes = $2, expires_at = now() + interval '24 hours' WHERE id = $1",
          [id, next]
        );
        return reply.code(200).send({ offset: next });
      });
    }
  );

  typedApp.post(
    '/api/v1/uploads/:id/complete',
    {
      schema: {
        tags: ['Uploads'],
        summary: 'Finalize a fully uploaded resumable session and publish the file node',
        operationId: 'completeResumableUpload',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: UploadIdParamsSchema,
        body: CompleteResumableUploadBodySchema,
        response: {
          200: CompleteResumableUploadResponseSchema,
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
      const conflict = request.body?.conflict ?? 'fail';
      const ifMatch = extractIfMatchHeader(request);
      const objectId = randomUUID();
      const claim = await withFileTransaction(pool, async (db) => {
        const { rows: [record] } = await db.query<UploadRecord>(
          'SELECT * FROM fs_resumable_uploads WHERE id = $1 AND user_id = $2 AND expires_at > now() FOR UPDATE',
          [id, session.user.id]
        );
        if (!record || record.completed_node_id) return record;
        if (record.uploaded_bytes !== record.size_bytes || (record.publish_until && record.publish_until > new Date())) {
          return false;
        }
        await db.query(
          "UPDATE fs_resumable_uploads SET publish_token = $2, publish_until = now() + interval '5 minutes' WHERE id = $1",
          [id, objectId]
        );
        await db.query('INSERT INTO fs_pending_uploads (id) VALUES ($1)', [objectId]);
        return record;
      });
      if (!claim) {
        return sendError(
          reply,
          claim === false ? 409 : 404,
          claim === false ? 'UPLOAD_PENDING' : 'UPLOAD_EXPIRED',
          'Upload cannot be finalized yet',
          request.id
        );
      }
      if (claim.completed_node_id) return reply.code(200).send({ nodeId: claim.completed_node_id });

      try {
        const size = Number(claim.size_bytes);
        const object = await stageUpload(pool, adapter, adapter.readResumableUpload(id), size, objectId);
        if (object.sizeBytes !== size) {
          return sendError(reply, 409, 'SIZE_MISMATCH', 'Upload data is incomplete', request.id);
        }
        if (!(await requireFileSession(request, reply, pool, config, platformClient))) return;

        const nodeId = await withFileTransaction(pool, async (db) => {
          const held = await db.query(
            'SELECT 1 FROM fs_resumable_uploads WHERE id = $1 AND publish_token = $2 FOR UPDATE',
            [id, objectId]
          );
          if (!held.rowCount) return null;
          const pending = await db.query('SELECT 1 FROM fs_pending_uploads WHERE id = $1 FOR UPDATE', [objectId]);
          if (!pending.rowCount) return null;
          const publishedNodeId = await publishManagedUpload(
            db,
            session,
            objectId,
            {
              locationId: claim.location_id,
              parentId: claim.parent_id,
              replaceId: claim.replace_id,
              ifMatch,
              conflict,
              name: claim.name,
              mime: claim.mime_type,
            },
            object,
            request.id
          );
          if (!publishedNodeId) return null;
          await db.query('UPDATE fs_resumable_uploads SET completed_node_id = $2 WHERE id = $1', [id, publishedNodeId]);
          await db.query('DELETE FROM fs_pending_uploads WHERE id = $1', [objectId]);
          return publishedNodeId;
        });

        if (!nodeId) return sendError(reply, 403, 'FORBIDDEN', 'Cannot publish to the destination', request.id);
        await adapter.removeResumableUpload(id).catch((error: unknown) =>
          request.log.warn({ err: error, uploadId: id }, 'Could not clear uploaded chunks')
        );
        return reply.code(200).send({ nodeId });
      } catch (error) {
        if (error instanceof StorageError) {
          return sendError(reply, error.statusCode, error.code, error.message, request.id);
        }
        throw error;
      } finally {
        await pool
          .query(
            'UPDATE fs_resumable_uploads SET publish_token = NULL, publish_until = NULL WHERE id = $1 AND publish_token = $2',
            [id, objectId]
          )
          .catch((error: unknown) => request.log.warn({ err: error }, 'Could not release upload lease'));
        await cleanPendingUpload(pool, adapter, objectId).catch((error: unknown) =>
          request.log.warn({ err: error }, 'Resumable upload cleanup will retry')
        );
      }
    }
  );
}
