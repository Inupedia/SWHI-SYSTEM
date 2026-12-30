import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { resolveLocationPermission } from '../../auth/scope.js';
import { requireFileSession, sendError } from '../../auth/session.js';
import { PostgresOutboxEventBus, type OutboxRecordRow } from '../../events/outbox.js';
import {
  extractEditLockTokenHeader,
  extractIfMatchHeader,
  runIdempotentJson,
} from '../../http/idempotency.js';
import {
  ApiErrorEnvelopeSchema,
  CompleteResumableUploadBodySchema,
  CompleteResumableUploadResponseSchema,
  UploadIdParamsSchema,
} from '../../schemas.js';
import { setCurrentUploadFileName } from '../../storage/actor-context.js';
import { StorageError } from '../../storage/adapter.js';
import {
  getActiveStorageBackend,
  getStorageBackendByIdentity,
  recordOrphanedBlob,
} from '../../storage/blobs.js';
import { runBlobHasherCycle } from '../../storage/blob-hasher.js';
import { publishManagedUpload } from '../../storage/publish-upload.js';
import { WG_OSS_KEY_PREFIX } from '../../storage/wg-oss-adapter.js';
import { withFileTransaction } from '../../storage/tree.js';
import { cleanPendingUpload, stageUpload } from '../../storage/uploads.js';
import {
  DEFAULT_MULTIPART_PART_SIZE,
  findExistingActiveSibling,
  resolveUploadSessionBackend,
  type ResumableRouteContext,
  type UploadPartRow,
  type UploadRecord,
} from './shared.js';

export function registerResumableCompleteRoute(ctx: ResumableRouteContext): void {
  const { typedApp, pool, config, platformClient, adapters, eventBus, requireMutationSession } = ctx;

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

          const { backend: sessionBackend, adapter: sessionAdapter } =
            await resolveUploadSessionBackend(ctx, record);
          let completedStorageKey: string | null = null;
          let completedSizeBytes = 0;
          let completedSha256: string | null = null;
          let publishedSuccessfully = false;
          try {
            const size = Number(record.size_bytes);
            setCurrentUploadFileName(record.name);
            const object =
              record.mode === 'multipart'
                ? await sessionAdapter.completeMultipartUpload({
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
                : await stageUpload(pool, sessionAdapter, size === 0 ? Readable.from([]) : sessionAdapter.readResumableUpload(id), size, objectId);
            completedStorageKey = object.storageKey;
            completedSizeBytes = object.sizeBytes;
            completedSha256 = object.sha256;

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
                  quota: config,
                  explicitBackendId: sessionBackend?.id ?? null,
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
              const targetBackend = object.storageKey.startsWith(WG_OSS_KEY_PREFIX)
                ? await getStorageBackendByIdentity(pool, 'wg_oss:default').catch(() => null)
                : sessionBackend ?? (await getActiveStorageBackend(pool).catch(() => null));
              await recordOrphanedBlob(pool, {
                backendId: targetBackend?.id ?? null,
                storageKey: object.storageKey,
                sizeBytes: object.sizeBytes,
                sha256: object.sha256,
              }).catch(() => {});
            }

            if (record.mode === 'multipart' && sessionAdapter.backendKind === 'posix') {
              await sessionAdapter.abortMultipartUpload(id).catch((error: unknown) =>
                request.log.warn({ err: error, uploadId: id }, 'Could not clear multipart staging directory')
              );
            }
            await sessionAdapter.removeResumableUpload(id).catch((error: unknown) =>
              request.log.warn({ err: error, uploadId: id }, 'Could not clear uploaded chunks')
            );

            if (!publishedMeta.skipped && object.sha256 === null) {
              void runBlobHasherCycle(pool, adapters, { batchSize: 4 }).catch((err: unknown) =>
                request.log.warn({ err, uploadId: id }, 'Opportunistic S3 blob hash pass deferred')
              );
            }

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
              const targetBackend = completedStorageKey.startsWith(WG_OSS_KEY_PREFIX)
                ? await getStorageBackendByIdentity(pool, 'wg_oss:default').catch(() => null)
                : sessionBackend ?? (await getActiveStorageBackend(pool).catch(() => null));
              await recordOrphanedBlob(pool, {
                backendId: targetBackend?.id ?? null,
                storageKey: completedStorageKey,
                sizeBytes: completedSizeBytes,
                sha256: completedSha256,
              }).catch(() => {});
            }
            await pool
              .query(
                'UPDATE fs_resumable_uploads SET publish_token = NULL, publish_until = NULL WHERE id = $1 AND publish_token = $2',
                [id, objectId]
              )
              .catch((error: unknown) => request.log.warn({ err: error }, 'Could not release upload lease'));
            await cleanPendingUpload(pool, sessionAdapter, objectId).catch((error: unknown) =>
              request.log.warn({ err: error }, 'Resumable upload cleanup will retry')
            );
          }
        }
      );
    }
  );
}
