import { randomUUID } from 'node:crypto';
import { sendError } from '../../auth/session.js';
import {
  extractEditLockTokenHeader,
  extractIfMatchHeader,
  runIdempotentJson,
} from '../../http/idempotency.js';
import {
  ApiErrorEnvelopeSchema,
  CreateResumableUploadBodySchema,
  CreateResumableUploadResponseSchema,
  DeleteResumableUploadResponseSchema,
  GetResumableUploadResponseSchema,
  UploadIdParamsSchema,
} from '../../schemas.js';
import { StorageError } from '../../storage/adapter.js';
import {
  assertDestinationStorageQuotas,
  resolveDestinationStorageBackend,
} from '../../storage/destination-backend.js';
import { sanitizeNodeName } from '../../storage/mime.js';
import { getUploadDestination } from '../../storage/publish-upload.js';
import { withFileTransaction } from '../../storage/tree.js';
import {
  DEFAULT_MAX_CONCURRENCY,
  DEFAULT_MULTIPART_PART_SIZE,
  resolveUploadSessionBackend,
  SEQUENTIAL_CHUNK_MAX,
  type ResumableRouteContext,
  type UploadPartRow,
  type UploadRecord,
} from './shared.js';

export function registerResumableSessionRoutes(ctx: ResumableRouteContext): void {
  const { typedApp, pool, config, adapters, requireReadSession, requireMutationSession } = ctx;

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
          const { backend: targetBackend, adapter: targetAdapter } =
            await resolveDestinationStorageBackend(pool, adapters, {
              locationId: input.locationId,
              parentId: input.parentId,
            });
          try {
            const destOk = await withFileTransaction(pool, async (db) => {
              const dest = await getUploadDestination(db, session, { ...input, ifMatch, lockToken });
              if (!dest) return false;
              await assertDestinationStorageQuotas(db, config, {
                locationId: input.locationId,
                parentId: input.parentId,
                locationCategory: dest.category,
                ownerUserId: dest.replacementOwnerUserId ?? session.user.id,
                incomingBytes: input.sizeBytes,
                replaceNodeId: input.replaceId ?? null,
              });
              return true;
            });
            if (!destOk) {
              sendError(reply, 403, 'FORBIDDEN', 'Invalid upload destination', request.id);
              return null;
            }

            let storageUploadId: string | null = null;
            let storageKey: string | null = null;
            if (mode === 'multipart') {
              if (input.sizeBytes > 0) {
                initializedMultipart = await targetAdapter.initMultipartUpload(id, objectId, input.mime);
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
                   mode, part_size, max_concurrency, conflict_policy, expected_etag,
                   storage_upload_id, storage_key, storage_backend_id
                 )
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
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
                  targetBackend?.id ?? null,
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
              await targetAdapter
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

      const { adapter: sessionAdapter } = await resolveUploadSessionBackend(ctx, record);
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
          const present = await sessionAdapter.verifyMultipartPartsPresent(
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
        const present = await sessionAdapter.hasResumableUpload(record.id, acknowledgedBytes);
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

      const { adapter: cancelAdapter } = await resolveUploadSessionBackend(ctx, record);
      if (record.mode === 'multipart') {
        await cancelAdapter
          .abortMultipartUpload(record.id, record.storage_key, record.storage_upload_id)
          .catch((err: unknown) => request.log.warn({ err, uploadId: id }, 'Could not abort multipart upload'));
      }
      await cancelAdapter
        .removeResumableUpload(record.id)
        .catch((err: unknown) => request.log.warn({ err, uploadId: id }, 'Could not clear canceled upload data'));

      return reply.code(200).send({ ok: true, canceled: true });
    }
  );
}
