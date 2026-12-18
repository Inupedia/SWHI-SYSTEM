import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool, PoolClient } from 'pg';
import type { FileApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { personalOwnerMatchSql, resolveLocationPermission } from '../auth/scope.js';
import { setCurrentUploadFileName } from '../storage/actor-context.js';
import {
  createFileSessionGuard,
  requireFileSession,
  sendError,
  verifyTrustedOrigin,
} from '../auth/session.js';
import type { FileEventBus } from '../events/node-events.js';
import { PostgresOutboxEventBus, type OutboxRecordRow } from '../events/outbox.js';
import {
  extractEditLockTokenHeader,
  extractIfMatchHeader,
  runIdempotentJson,
} from '../http/idempotency.js';
import {
  ApiErrorEnvelopeSchema,
  CompleteResumableUploadBodySchema,
  CompleteResumableUploadResponseSchema,
  CreateResumableUploadBodySchema,
  CreateResumableUploadResponseSchema,
  DeleteResumableUploadResponseSchema,
  GetResumableUploadResponseSchema,
  UploadChunkQuerySchema,
  UploadChunkResponseSchema,
  UploadIdParamsSchema,
  UploadPartParamsSchema,
  UploadPartResponseSchema,
} from '../schemas.js';
import { StorageError, type ManagedStorageAdapter } from '../storage/adapter.js';
import { sanitizeNodeName } from '../storage/mime.js';
import { withFileTransaction } from '../storage/tree.js';
import { cleanPendingUpload, stageUpload } from '../storage/uploads.js';
import { getUploadDestination, publishManagedUpload } from '../storage/publish-upload.js';

const SEQUENTIAL_CHUNK_MAX = 4 * 1024 * 1024;
const DEFAULT_MULTIPART_PART_SIZE = 8 * 1024 * 1024;
const DEFAULT_MAX_CONCURRENCY = 4;

interface UploadRecord {
  id: string;
  user_id: string;
  location_id: string;
  parent_id: string | null;
  replace_id: string | null;
  name: string;
  mime_type: string;
  size_bytes: string;
  uploaded_bytes: string;
  expires_at: Date;
  completed_node_id: string | null;
  publish_token: string | null;
  publish_until: Date | null;
  mode: 'sequential' | 'multipart';
  part_size: number | null;
  max_concurrency: number | null;
  conflict_policy: 'ask' | 'keepBoth' | 'skip' | 'replace';
  expected_etag: string | null;
  storage_upload_id: string | null;
  storage_key: string | null;
}

interface UploadPartRow {
  part_index: number;
  size_bytes: string;
  sha256: string;
  etag: string | null;
  temp_key: string | null;
}

async function readBoundedBuffer(stream: Readable, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.byteLength;
    if (total > maxBytes) {
      stream.destroy();
      throw new StorageError('PAYLOAD_TOO_LARGE', 'Upload chunk exceeds maximum chunk size', 413);
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks, total);
}

function drainStreamQuietly(body: unknown): void {
  if (body instanceof Readable && !body.destroyed) {
    body.resume();
  }
}

async function findExistingActiveSibling(
  db: PoolClient,
  locationId: string,
  parentId: string | null,
  name: string,
  category: string,
  userId: string,
  userLogin: string
): Promise<{ id: string; kind: 'file' | 'folder' } | null> {
  const { rows: [row] } = await db.query<{ id: string; kind: 'file' | 'folder' }>(
    `SELECT n.id, n.kind
     FROM fs_nodes n
     WHERE n.location_id = $1
       AND n.parent_id IS NOT DISTINCT FROM $2::uuid
       AND n.name = $3
       AND n.status = 'active'
       AND ($4 <> 'personal' OR ${personalOwnerMatchSql('n', '$5', '$6')})
     LIMIT 1`,
    [locationId, parentId, name, category, userId, userLogin]
  );
  return row ?? null;
}

export function registerResumableUploads(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient,
  adapter: ManagedStorageAdapter,
  eventBus?: FileEventBus
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireReadSession = createFileSessionGuard(pool, config, platformClient);
  const requireMutationSession = createFileSessionGuard(pool, config, platformClient, {
    requireTrustedOrigin: true,
  });

  // Pass raw Readable stream through with zero RAM buffering so PUT /parts/:partIndex streams directly to disk/S3.
  app.addContentTypeParser('application/octet-stream', (_request, payload, done) => {
    done(null, payload);
  });

  typedApp.post(
    '/api/v1/uploads',
    {
      schema: {
        tags: ['Uploads'],
        summary: 'Initialize a resumable sequential or parallel multipart upload session',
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

      const mode: 'sequential' | 'multipart' = input.mode ?? 'sequential';
      const partSize =
        mode === 'multipart' ? (input.partSize ?? DEFAULT_MULTIPART_PART_SIZE) : SEQUENTIAL_CHUNK_MAX;
      const maxConcurrency = mode === 'multipart' ? DEFAULT_MAX_CONCURRENCY : 1;
      const conflictPolicy = input.conflictPolicy ?? 'ask';
      const ifMatch = extractIfMatchHeader(request) ?? input.ifMatch;
      const lockToken = extractEditLockTokenHeader(request);

      return runIdempotentJson(
        pool,
        request,
        reply,
        {
          actorUserId: session.user.id,
          route: '/api/v1/uploads',
          requestPayload: { ...input, name, mode, partSize, conflictPolicy, ifMatch },
        },
        async () => {
          const id = randomUUID();
          const objectId = randomUUID();
          let initializedMultipart: { storageUploadId: string | null; storageKey: string } | null = null;
          try {
            // Verify destination permissions before initializing multipart storage resources
            const destOk = await withFileTransaction(pool, async (db) => {
              return Boolean(await getUploadDestination(db, session, { ...input, ifMatch, lockToken }));
            });
            if (!destOk) {
              sendError(reply, 403, 'FORBIDDEN', 'Invalid upload destination', request.id);
              return null;
            }

            let storageUploadId: string | null = null;
            let storageKey: string | null = null;
            if (mode === 'multipart') {
              if (input.sizeBytes > 0) {
                initializedMultipart = await adapter.initMultipartUpload(id, objectId, input.mime);
                storageUploadId = initializedMultipart.storageUploadId;
                storageKey = initializedMultipart.storageKey;
              } else {
                storageKey = `objects/${objectId.slice(0, 2)}/${objectId}`;
              }
            }

            return await withFileTransaction(pool, async (db) => {
              if (!(await getUploadDestination(db, session, { ...input, ifMatch, lockToken }))) {
                sendError(reply, 403, 'FORBIDDEN', 'Invalid upload destination', request.id);
                return null;
              }
              const { rows: [inserted] } = await db.query<{ expires_at: Date }>(
                `INSERT INTO fs_resumable_uploads (
                   id, user_id, location_id, parent_id, replace_id, name, mime_type, size_bytes,
                   mode, part_size, max_concurrency, conflict_policy, expected_etag, storage_upload_id, storage_key
                 )
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
                 RETURNING expires_at`,
                [
                  id,
                  session.user.id,
                  input.locationId,
                  input.parentId,
                  input.replaceId ?? null,
                  name,
                  input.mime,
                  input.sizeBytes,
                  mode,
                  partSize,
                  maxConcurrency,
                  conflictPolicy,
                  ifMatch ?? null,
                  storageUploadId,
                  storageKey,
                ]
              );
              return {
                statusCode: 201,
                body: {
                  id,
                  offset: 0,
                  mode,
                  partSize,
                  maxConcurrency,
                  expiresAt: inserted!.expires_at.toISOString(),
                  resumable: true,
                },
              };
            });
          } catch (error) {
            if (initializedMultipart) {
              await adapter
                .abortMultipartUpload(id, initializedMultipart.storageKey, initializedMultipart.storageUploadId)
                .catch(() => {});
            }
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
        summary: 'Inspect current progress, uploaded parts, and resumability of an upload session',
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

      const mode = record.mode ?? 'sequential';
      const partSize = record.part_size ?? (mode === 'multipart' ? DEFAULT_MULTIPART_PART_SIZE : SEQUENTIAL_CHUNK_MAX);
      const maxConcurrency = record.max_concurrency ?? (mode === 'multipart' ? DEFAULT_MAX_CONCURRENCY : 1);

      let uploadedParts: Array<{ partIndex: number; sizeBytes: number; etag: string | null }> = [];
      let acknowledgedBytes = Number(record.uploaded_bytes);
      let restartRequired = false;
      let resumable = !record.completed_node_id;

      if (mode === 'multipart') {
        const { rows: partRows } = await pool.query<UploadPartRow>(
          'SELECT part_index, size_bytes, sha256, etag, temp_key FROM fs_upload_parts WHERE upload_id = $1 ORDER BY part_index ASC',
          [record.id]
        );
        uploadedParts = partRows.map((p) => ({
          partIndex: p.part_index,
          sizeBytes: Number(p.size_bytes),
          etag: p.etag,
        }));
        acknowledgedBytes = uploadedParts.reduce((sum, p) => sum + p.sizeBytes, 0);

        if (!record.completed_node_id && partRows.length > 0) {
          const present = await adapter.verifyMultipartPartsPresent(
            record.id,
            record.storage_key ?? '',
            record.storage_upload_id,
            partRows.map((p) => ({
              partIndex: p.part_index,
              sizeBytes: Number(p.size_bytes),
              tempKey: p.temp_key,
            }))
          );
          if (!present) {
            restartRequired = true;
            resumable = false;
          }
        }
      } else if (!record.completed_node_id && acknowledgedBytes > 0) {
        const present = await adapter.hasResumableUpload(record.id, acknowledgedBytes);
        if (!present) {
          restartRequired = true;
          resumable = false;
        }
      }

      return reply.code(200).send({
        id: record.id,
        offset: acknowledgedBytes,
        nodeId: record.completed_node_id,
        mode,
        partSize,
        maxConcurrency,
        expiresAt: record.expires_at.toISOString(),
        resumable,
        restartRequired,
        acknowledgedBytes,
        uploadedParts,
      });
    }
  );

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

      try {
        const uploaded = await adapter.uploadPartStream({
          uploadId: record.id,
          storageKey: record.storage_key ?? `objects/${record.id.slice(0, 2)}/${record.id}`,
          storageUploadId: record.storage_upload_id,
          partIndex,
          source: bodyStream,
          maxBytes: partSize,
          expectedSize,
          signal: abortController.signal,
        });

        // Short atomic DB upsert (does NOT lock during streaming!)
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

  // Cancel active upload session and clean up temporary parts / S3 multipart upload immediately
  typedApp.delete(
    '/api/v1/uploads/:id',
    {
      schema: {
        tags: ['Uploads'],
        summary: 'Cancel an active resumable or multipart upload session and purge staged parts',
        operationId: 'cancelResumableUpload',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: UploadIdParamsSchema,
        response: {
          200: DeleteResumableUploadResponseSchema,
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

      const record = await withFileTransaction(pool, async (db) => {
        const { rows: [existing] } = await db.query<UploadRecord>(
          'SELECT * FROM fs_resumable_uploads WHERE id = $1 AND user_id = $2 FOR UPDATE',
          [id, session.user.id]
        );
        if (!existing) return null;
        if (existing.completed_node_id) {
          return 'completed' as const;
        }
        await db.query('DELETE FROM fs_resumable_uploads WHERE id = $1', [id]);
        await db.query(
          `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
           VALUES ($1, $2, 'files.upload.cancel', 'upload', $3, 'success', $4, $5::jsonb)`,
          [
            session.user.id,
            session.user.login,
            id,
            request.id,
            JSON.stringify({
              locationId: existing.location_id,
              name: existing.name,
              mode: existing.mode,
              sizeBytes: Number(existing.size_bytes),
            }),
          ]
        );
        return existing;
      });

      if (!record) {
        return sendError(reply, 404, 'UPLOAD_EXPIRED', 'Upload session is unavailable', request.id);
      }
      if (record === 'completed') {
        return sendError(reply, 409, 'CONFLICT', 'Completed upload session cannot be canceled', request.id);
      }

      if (record.mode === 'multipart') {
        await adapter
          .abortMultipartUpload(record.id, record.storage_key, record.storage_upload_id)
          .catch((err: unknown) => request.log.warn({ err, uploadId: id }, 'Could not abort multipart upload'));
      }
      await adapter
        .removeResumableUpload(record.id)
        .catch((err: unknown) => request.log.warn({ err, uploadId: id }, 'Could not clear canceled upload data'));

      return reply.code(200).send({ ok: true, canceled: true });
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
        summary: 'Finalize a fully uploaded sequential or multipart session and publish the file node',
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
      const bodyConflict = request.body?.conflict;
      const headerIfMatch = extractIfMatchHeader(request);
      const lockToken = extractEditLockTokenHeader(request);

      return runIdempotentJson(
        pool,
        request,
        reply,
        {
          actorUserId: session.user.id,
          route: '/api/v1/uploads/:id/complete',
          requestPayload: { id, conflict: bodyConflict ?? null, ifMatch: headerIfMatch ?? null },
        },
        async () => {
          const objectId = randomUUID();
          const claim = await withFileTransaction(pool, async (db) => {
            const { rows: [record] } = await db.query<UploadRecord>(
              'SELECT * FROM fs_resumable_uploads WHERE id = $1 AND user_id = $2 AND expires_at > now() FOR UPDATE',
              [id, session.user.id]
            );
            if (!record || record.completed_node_id) return { record, parts: [] as UploadPartRow[] };
            if (record.publish_until && record.publish_until > new Date()) {
              return { busy: true as const };
            }

            const totalSize = Number(record.size_bytes);
            let parts: UploadPartRow[] = [];

            if (record.mode === 'multipart') {
              const partRes = await db.query<UploadPartRow>(
                'SELECT part_index, size_bytes, sha256, etag, temp_key FROM fs_upload_parts WHERE upload_id = $1 ORDER BY part_index ASC',
                [id]
              );
              parts = partRes.rows;
              const partSize = record.part_size ?? DEFAULT_MULTIPART_PART_SIZE;
              const expectedParts = totalSize === 0 ? 0 : Math.ceil(totalSize / partSize);
              if (parts.length !== expectedParts) {
                return { incomplete: true as const };
              }
              let sumBytes = 0;
              for (let i = 0; i < expectedParts; i++) {
                const p = parts[i];
                if (!p || p.part_index !== i) {
                  return { incomplete: true as const };
                }
                sumBytes += Number(p.size_bytes);
              }
              if (sumBytes !== totalSize) {
                return { incomplete: true as const };
              }
            } else if (Number(record.uploaded_bytes) !== totalSize) {
              return { incomplete: true as const };
            }

            await db.query(
              "UPDATE fs_resumable_uploads SET publish_token = $2, publish_until = now() + interval '5 minutes' WHERE id = $1",
              [id, objectId]
            );
            await db.query('INSERT INTO fs_pending_uploads (id) VALUES ($1)', [objectId]);
            return { record, parts };
          });

          if ('busy' in claim) {
            sendError(reply, 409, 'UPLOAD_PENDING', 'Upload finalization is already in progress', request.id);
            return null;
          }
          if ('incomplete' in claim) {
            sendError(reply, 409, 'CONFLICT', 'Upload parts or bytes are incomplete', request.id);
            return null;
          }
          if (!claim.record) {
            sendError(reply, 404, 'UPLOAD_EXPIRED', 'Upload session is unavailable', request.id);
            return null;
          }
          if (claim.record.completed_node_id) {
            return { statusCode: 200, body: { nodeId: claim.record.completed_node_id } };
          }

          const record = claim.record;
          const ifMatch = headerIfMatch ?? record.expected_etag ?? undefined;
          const rawConflict = bodyConflict ?? record.conflict_policy ?? 'fail';
          const effectiveConflict: 'fail' | 'keepBoth' | 'skip' | 'replace' =
            rawConflict === 'ask' ? 'fail' : rawConflict;

          let completedStorageKey: string | null = null;
          let publishedSuccessfully = false;
          try {
            const size = Number(record.size_bytes);
            setCurrentUploadFileName(record.name);
            const object =
              record.mode === 'multipart'
                ? await adapter.completeMultipartUpload({
                    uploadId: record.id,
                    objectId,
                    storageKey: record.storage_key ?? `objects/${objectId.slice(0, 2)}/${objectId}`,
                    storageUploadId: record.storage_upload_id,
                    parts: claim.parts.map((p) => ({
                      partIndex: p.part_index,
                      sizeBytes: Number(p.size_bytes),
                      sha256: p.sha256,
                      etag: p.etag,
                      tempKey: p.temp_key,
                    })),
                    totalSize: size,
                  })
                : await stageUpload(pool, adapter, size === 0 ? Readable.from([]) : adapter.readResumableUpload(id), size, objectId);
            completedStorageKey = object.storageKey;

            if (object.sizeBytes !== size) {
              sendError(reply, 409, 'SIZE_MISMATCH', 'Upload data is incomplete', request.id);
              return null;
            }
            if (!(await requireFileSession(request, reply, pool, config, platformClient))) return null;

            let publishedMeta: { nodeId: string; locationCategory: string; skipped?: boolean } | null = null;
            const outboxRows: Array<OutboxRecordRow | null> = [];

            const result = await withFileTransaction(pool, async (db) => {
              const held = await db.query(
                'SELECT 1 FROM fs_resumable_uploads WHERE id = $1 AND publish_token = $2 FOR UPDATE',
                [id, objectId]
              );
              if (!held.rowCount) return null;
              const pending = await db.query('SELECT 1 FROM fs_pending_uploads WHERE id = $1 FOR UPDATE', [objectId]);
              if (!pending.rowCount) return null;

              const locInfo = await resolveLocationPermission(db, session.user, record.location_id);
              const locationCategory = locInfo.location?.category ?? 'personal';

              let targetReplaceId = record.replace_id;
              const publishConflict: 'fail' | 'keepBoth' = effectiveConflict === 'keepBoth' ? 'keepBoth' : 'fail';

              if (!targetReplaceId && (effectiveConflict === 'skip' || effectiveConflict === 'replace')) {
                const sibling = await findExistingActiveSibling(
                  db,
                  record.location_id,
                  record.parent_id,
                  record.name,
                  locationCategory,
                  session.user.id,
                  session.user.login
                );
                if (sibling) {
                  if (effectiveConflict === 'skip') {
                    await db.query('UPDATE fs_resumable_uploads SET completed_node_id = $2 WHERE id = $1', [
                      id,
                      sibling.id,
                    ]);
                    await db.query('DELETE FROM fs_pending_uploads WHERE id = $1', [objectId]);
                    return { nodeId: sibling.id, locationCategory, skipped: true };
                  }
                  if (effectiveConflict === 'replace' && sibling.kind === 'file') {
                    targetReplaceId = sibling.id;
                  }
                }
              }

              const publishedNodeId = await publishManagedUpload(
                db,
                session,
                objectId,
                {
                  locationId: record.location_id,
                  parentId: record.parent_id,
                  replaceId: targetReplaceId,
                  ifMatch,
                  lockToken,
                  conflict: publishConflict,
                  name: record.name,
                  mime: record.mime_type,
                },
                object,
                request.id,
                outboxRows
              );
              if (!publishedNodeId) return null;
              await db.query('UPDATE fs_resumable_uploads SET completed_node_id = $2 WHERE id = $1', [
                id,
                publishedNodeId,
              ]);
              await db.query('DELETE FROM fs_pending_uploads WHERE id = $1', [objectId]);
              return { nodeId: publishedNodeId, locationCategory, skipped: false };
            });

            publishedMeta = result;
            if (!publishedMeta) {
              sendError(reply, 403, 'FORBIDDEN', 'Cannot publish to the destination', request.id);
              return null;
            }
            publishedSuccessfully = !publishedMeta.skipped;

            if (publishedMeta.skipped) {
              // Discard the unused staged object because we skipped overwriting the existing node
              await adapter.deleteObject(object.storageKey).catch(() => {});
            }

            if (record.mode === 'multipart' && adapter.backendKind === 'posix') {
              await adapter.abortMultipartUpload(id).catch((error: unknown) =>
                request.log.warn({ err: error, uploadId: id }, 'Could not clear multipart staging directory')
              );
            }
            await adapter.removeResumableUpload(id).catch((error: unknown) =>
              request.log.warn({ err: error, uploadId: id }, 'Could not clear uploaded chunks')
            );

            if (!publishedMeta.skipped && eventBus) {
              if (eventBus instanceof PostgresOutboxEventBus && outboxRows.length > 0) {
                eventBus.dispatchCommittedRows(outboxRows);
              } else {
                eventBus.publish({
                  type: 'node.changed',
                  locationId: record.location_id,
                  parentId: record.parent_id,
                  nodeId: publishedMeta.nodeId,
                  action: record.replace_id ? 'version.upload' : 'file.upload',
                  at: new Date().toISOString(),
                  visibility: {
                    locationCategory: publishedMeta.locationCategory,
                    ownerUserId: session.user.id,
                    ownerLogin: session.user.login,
                  },
                });
              }
            }

            return { statusCode: 200, body: { nodeId: publishedMeta.nodeId } };
          } catch (error) {
            if (error instanceof StorageError) {
              sendError(reply, error.statusCode, error.code, error.message, request.id);
              return null;
            }
            throw error;
          } finally {
            if (
              !publishedSuccessfully &&
              completedStorageKey &&
              completedStorageKey !== `objects/${objectId.slice(0, 2)}/${objectId}`
            ) {
              await adapter.deleteObject(completedStorageKey).catch(() => {});
            }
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
  );
}
