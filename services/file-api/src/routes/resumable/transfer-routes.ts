import { Readable } from 'node:stream';
import { requireFileSession, sendError, verifyTrustedOrigin } from '../../auth/session.js';
import {
  ApiErrorEnvelopeSchema,
  UploadChunkQuerySchema,
  UploadChunkResponseSchema,
  UploadIdParamsSchema,
  UploadPartParamsSchema,
  UploadPartResponseSchema,
} from '../../schemas.js';
import { StorageError } from '../../storage/adapter.js';
import { withFileTransaction } from '../../storage/tree.js';
import {
  DEFAULT_MULTIPART_PART_SIZE,
  drainStreamQuietly,
  readBoundedBuffer,
  resolveUploadSessionBackend,
  SEQUENTIAL_CHUNK_MAX,
  type ResumableRouteContext,
  type UploadRecord,
} from './shared.js';

export function registerResumableTransferRoutes(ctx: ResumableRouteContext): void {
  const { typedApp, pool, config, platformClient } = ctx;

  // Parallel multipart streaming part upload (raw application/octet-stream, zero Buffer buffering)
  typedApp.put(
    '/api/v1/uploads/:id/parts/:partIndex',
    {
      schema: {
        tags: ['Uploads'],
        summary: 'Stream a binary part for a parallel multipart upload session (idempotent per partIndex)',
        operationId: 'uploadResumablePart',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: UploadPartParamsSchema,
        response: {
          200: UploadPartResponseSchema,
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

      const bodyStream = request.body;
      if (!(bodyStream instanceof Readable)) {
        return sendError(
          reply,
          400,
          'VALIDATION_ERROR',
          'Content-Type application/octet-stream binary stream is required',
          request.id
        );
      }

      const { id, partIndex } = request.params;
      const { rows: [record] } = await pool.query<UploadRecord>(
        'SELECT * FROM fs_resumable_uploads WHERE id = $1 AND user_id = $2 AND expires_at > now()',
        [id, session.user.id]
      );
      if (!record) {
        drainStreamQuietly(bodyStream);
        return sendError(reply, 404, 'UPLOAD_EXPIRED', 'Upload session is unavailable', request.id);
      }
      if (record.completed_node_id) {
        drainStreamQuietly(bodyStream);
        return sendError(reply, 409, 'CONFLICT', 'Upload session is already completed', request.id);
      }
      if (record.mode !== 'multipart') {
        drainStreamQuietly(bodyStream);
        return sendError(
          reply,
          400,
          'VALIDATION_ERROR',
          'Upload session was initialized in sequential mode; use PATCH /api/v1/uploads/:id',
          request.id
        );
      }

      const totalSize = Number(record.size_bytes);
      const partSize = record.part_size ?? DEFAULT_MULTIPART_PART_SIZE;
      if (totalSize === 0) {
        drainStreamQuietly(bodyStream);
        return sendError(
          reply,
          400,
          'VALIDATION_ERROR',
          'Zero-byte upload sessions require 0 parts; call POST /complete directly',
          request.id
        );
      }

      const totalParts = Math.ceil(totalSize / partSize);
      if (partIndex < 0 || partIndex >= totalParts) {
        drainStreamQuietly(bodyStream);
        return sendError(
          reply,
          400,
          'VALIDATION_ERROR',
          `partIndex ${partIndex} is out of range (expected 0..${totalParts - 1})`,
          request.id
        );
      }

      const expectedSize =
        partIndex < totalParts - 1 ? partSize : totalSize - partIndex * partSize;

      const contentLengthHeader = request.headers['content-length'];
      if (contentLengthHeader !== undefined) {
        const declaredLen = Number(contentLengthHeader);
        if (!Number.isFinite(declaredLen) || declaredLen < 0) {
          drainStreamQuietly(bodyStream);
          return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid Content-Length header', request.id);
        }
        if (declaredLen > partSize) {
          drainStreamQuietly(bodyStream);
          return sendError(reply, 413, 'PAYLOAD_TOO_LARGE', 'Upload part exceeds configured partSize', request.id);
        }
        if (declaredLen !== expectedSize) {
          drainStreamQuietly(bodyStream);
          return sendError(
            reply,
            400,
            'VALIDATION_ERROR',
            `Part ${partIndex} must be exactly ${expectedSize} bytes (received Content-Length ${declaredLen})`,
            request.id
          );
        }
      }

      const abortController = new AbortController();
      const onAbort = () => abortController.abort();
      const onClose = () => {
        if (!request.raw.complete) {
          abortController.abort();
        }
      };
      request.raw.once('aborted', onAbort);
      request.raw.once('close', onClose);

      const { adapter: partAdapter } = await resolveUploadSessionBackend(ctx, record);
      try {
        const uploaded = await partAdapter.uploadPartStream({
          uploadId: record.id,
          storageKey: record.storage_key ?? `objects/${record.id.slice(0, 2)}/${record.id}`,
          storageUploadId: record.storage_upload_id,
          partIndex,
          source: bodyStream,
          maxBytes: partSize,
          expectedSize,
          signal: abortController.signal,
        });

        const updated = await withFileTransaction(pool, async (db) => {
          const { rows: [current] } = await db.query<{ completed_node_id: string | null }>(
            'SELECT completed_node_id FROM fs_resumable_uploads WHERE id = $1 AND user_id = $2 AND expires_at > now()',
            [id, session.user.id]
          );
          if (!current || current.completed_node_id) return false;
          await db.query(
            `INSERT INTO fs_upload_parts (upload_id, part_index, size_bytes, sha256, etag, temp_key, uploaded_at)
             VALUES ($1, $2, $3, $4, $5, $6, now())
             ON CONFLICT (upload_id, part_index)
             DO UPDATE SET size_bytes = EXCLUDED.size_bytes,
                           sha256 = EXCLUDED.sha256,
                           etag = EXCLUDED.etag,
                           temp_key = EXCLUDED.temp_key,
                           uploaded_at = now()`,
            [id, partIndex, uploaded.sizeBytes, uploaded.sha256, uploaded.etag, uploaded.tempKey]
          );
          await db.query(
            `UPDATE fs_resumable_uploads
             SET uploaded_bytes = LEAST(size_bytes, COALESCE((SELECT SUM(size_bytes) FROM fs_upload_parts WHERE upload_id = $1), 0)),
                 expires_at = now() + interval '24 hours'
             WHERE id = $1`,
            [id]
          );
          return true;
        });

        if (!updated) {
          return sendError(reply, 404, 'UPLOAD_EXPIRED', 'Upload session is no longer active', request.id);
        }

        return reply.code(200).send({
          partIndex,
          sizeBytes: uploaded.sizeBytes,
          sha256: uploaded.sha256,
          etag: uploaded.etag,
        });
      } catch (error) {
        if (abortController.signal.aborted) {
          return;
        }
        if (error instanceof StorageError) {
          return sendError(
            reply,
            error.statusCode === 499 ? 499 : error.statusCode,
            error.code === 'SIZE_MISMATCH' ? 'VALIDATION_ERROR' : error.code,
            error.message,
            request.id
          );
        }
        throw error;
      } finally {
        request.raw.removeListener('aborted', onAbort);
        request.raw.removeListener('close', onClose);
      }
    }
  );

  // Legacy sequential raw application/octet-stream chunk upload (backwards compatible)
  typedApp.patch(
    '/api/v1/uploads/:id',
    {
      schema: {
        tags: ['Uploads'],
        summary: 'Append a binary chunk at the expected offset of a sequential resumable upload session',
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

      let bytes: Buffer;
      if (Buffer.isBuffer(request.body)) {
        if (request.body.byteLength > SEQUENTIAL_CHUNK_MAX) {
          return sendError(reply, 413, 'PAYLOAD_TOO_LARGE', 'Request payload too large', request.id);
        }
        bytes = request.body;
      } else if (request.body instanceof Readable) {
        try {
          bytes = await readBoundedBuffer(request.body, SEQUENTIAL_CHUNK_MAX);
        } catch (err) {
          if (err instanceof StorageError) {
            return sendError(reply, err.statusCode, err.code, err.message, request.id);
          }
          throw err;
        }
      } else {
        return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid upload chunk', request.id);
      }

      if (!bytes.length) {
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
        const { adapter: seqAdapter } = await resolveUploadSessionBackend(ctx, record);
        await seqAdapter.putUploadChunk(id, offset, bytes);
        const next = offset + bytes.length;
        await db.query(
          "UPDATE fs_resumable_uploads SET uploaded_bytes = $2, expires_at = now() + interval '24 hours' WHERE id = $1",
          [id, next]
        );
        return reply.code(200).send({ offset: next });
      });
    }
  );
}
