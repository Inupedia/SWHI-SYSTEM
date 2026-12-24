import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../../auth/platform-client.js';
import { authorize } from '../../auth/authorize.js';
import { checkNodeAccess, resolveLocationPermission } from '../../auth/scope.js';
import {
  createFileSessionGuard,
  requireFileSession,
  sendError,
  watchFileStream,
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
  FileContentQuerySchema,
  NodeIdParamsSchema,
  NodeResponseSchema,
  UploadFileQuerySchema,
} from '../../schemas.js';
import { parseHttpRangeHeader, StorageError } from '../../storage/adapter.js';
import { setCurrentUploadFileName } from '../../storage/actor-context.js';
import { safeInlineMime, sanitizeNodeName } from '../../storage/mime.js';
import { publishManagedUpload } from '../../storage/publish-upload.js';
import type { FileRouteAdapters } from '../../storage/registry.js';
import { isTargetBlobLive, resolveReadableTarget } from '../../storage/resolve-readable.js';
import type { RemoteStorageService } from '../../storage/remote/remote-service.js';
import { withFileTransaction } from '../../storage/tree.js';
import { cleanPendingUpload, stageUpload } from '../../storage/uploads.js';
import {
  recordContentAccessAudit,
  sendWatermarkedContentBuffer,
} from '../../storage/watermarked-delivery.js';
import type { FileRevision } from '../../storage/versions.js';
import type { TrackDownload } from '../downloads.js';
import { serveRemoteLocationFileContent } from './remote-content.js';
import {
  encodeContentDisposition,
  mapFileNode,
  nodeAuthorityColumns,
  publishFileEvents,
  type RawNodeRow,
} from './shared.js';

export function registerFileContentRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient,
  adapters: FileRouteAdapters,
  trackDownload: TrackDownload,
  remoteStorage?: RemoteStorageService,
  eventBus?: FileEventBus
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireReadSession = createFileSessionGuard(pool, config, platformClient);
  const requireMutationSession = createFileSessionGuard(pool, config, platformClient, {
    requireTrustedOrigin: true,
  });

  // Streaming file upload (multipart/form-data -> ManagedPosixStorageAdapter, zero full-file RAM buffer)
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
      const parentId = request.query.parentId ?? null;
      const ifMatch = extractIfMatchHeader(request);
      const lockToken = extractEditLockTokenHeader(request);

      const { location, permission } = await resolveLocationPermission(pool, session.user, locationId);
      if (!location) {
        return sendError(reply, 404, 'LOCATION_NOT_FOUND', 'Storage location not found', request.id);
      }
      if (location.readOnly || location.category === 'chat') {
        return sendError(reply, 403, 'READ_ONLY_MOUNT', 'Cannot upload files directly to this space', request.id);
      }
      if (permission === 'none' || (!parentId && permission !== 'write' && permission !== 'admin')) {
        return sendError(reply, 403, 'FORBIDDEN', 'Write permission required to upload', request.id);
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

      const part = await request.file();
      if (!part) {
        return sendError(reply, 400, 'NO_FILE', 'Multipart file field is required', request.id);
      }

      const cleanName = sanitizeNodeName(part.filename);
      if (!cleanName) {
        part.file.resume();
        return sendError(reply, 400, 'INVALID_FILENAME', 'Filename contains forbidden characters', request.id);
      }

      const id = randomUUID();
      setCurrentUploadFileName(cleanName);
      await pool.query('INSERT INTO fs_pending_uploads (id) VALUES ($1)', [id]);
      let idempotencyAcquired: { key: string; actorUserId: string } | null = null;
      try {
        const stored = await stageUpload(pool, adapters.managed, part.file, config.maxUploadBytes, id);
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
          await failIdempotentOperation(pool, idempotencyAcquired.actorUserId, idempotencyAcquired.key, 403).catch(() => {});
        }
        if (reply.sent) return;
        return sendError(reply, 403, 'FORBIDDEN', 'Upload destination is no longer writable', request.id);
      } catch (err) {
        if (idempotencyAcquired) {
          const status = err instanceof StorageError ? err.statusCode : 500;
          await failIdempotentOperation(pool, idempotencyAcquired.actorUserId, idempotencyAcquired.key, status).catch(() => {});
        }
        if (err instanceof StorageError) {
          return sendError(reply, err.statusCode, err.code, err.message, request.id);
        }
        throw err;
      } finally {
        await cleanPendingUpload(pool, adapters.managed, id).catch((err: unknown) =>
          request.log.error({ err, uploadId: id }, 'Upload cleanup will be retried')
        );
      }
    }
  );

  // Streaming file download & Quick Look preview with RFC 9110 Range (206 Partial Content) support
  typedApp.get(
    '/api/v1/files/:id/content',
    {
      schema: {
        tags: ['Files'],
        summary: 'Stream file binary content with RFC 9110 HTTP Range (206 Partial Content) support',
        operationId: 'getFileContent',
        security: [{ sessionCookie: [] }],
        params: NodeIdParamsSchema,
        querystring: FileContentQuerySchema,
        response: {
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          410: ApiErrorEnvelopeSchema,
          416: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireReadSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;

      const { id } = request.params;
      const { version, transfer, download, recordRecent } = request.query;
      if (transfer && download !== '1') {
        return sendError(reply, 400, 'VALIDATION_ERROR', 'Download task requires an attachment request', request.id);
      }
      const tracked = trackDownload(transfer, session.id, { kind: 'file', id, version }, request, reply);
      if (!tracked) return;
      const required = version === undefined ? (download === '1' ? 'download' : 'preview') : 'write';
      const access = await authorize(pool, session.user, required, { resourceId: id });
      if (!access.allowed || !access.node) {
        if (access.reason === 'NOT_FOUND' && version === undefined && remoteStorage) {
          return serveRemoteLocationFileContent({
            id,
            download,
            request,
            reply,
            pool,
            platformClient,
            session,
            remoteStorage,
            tracked,
          });
        }
        return sendError(
          reply,
          access.reason === 'NOT_FOUND' ? 404 : 403,
          access.reason ?? 'FORBIDDEN',
          access.reason === 'NOT_FOUND' ? 'File not found' : 'Access denied',
          request.id
        );
      }
      const node = access.node;
      if (node.status !== 'active' && node.status !== 'detached') {
        return sendError(reply, 404, 'RESOURCE_MISSING', 'File content is unavailable', request.id);
      }
      if (node.kind !== 'file' || !node.storage_key) {
        return sendError(reply, 400, 'NOT_A_FILE', 'Requested resource is not a file', request.id);
      }

      const revision =
        version === undefined
          ? undefined
          : (
              await pool.query<FileRevision>(
                'SELECT id, version, storage_key, size_bytes, sha256, etag, mime_type FROM fs_file_versions WHERE node_id = $1 AND version = $2',
                [id, version]
              )
            ).rows[0];
      if (version !== undefined && !revision) {
        return sendError(reply, 404, 'NOT_FOUND', 'File version not found', request.id);
      }
      const rawKey = revision?.storage_key ?? node.storage_key;
      const etag = revision?.etag ?? node.etag;

      try {
        const readable = await resolveReadableTarget({
          db: pool,
          adapters,
          locationAdapterKind: node.location_adapter_kind,
          locationId: node.location_id,
          storageKey: rawKey,
          nodeId: node.id,
          versionId: revision?.id ?? node.current_version_id ?? null,
          versionNumber: revision?.version,
        });
        const adapter = readable.adapter;
        const key = readable.storageKey;
        const st = await adapter.stat(key);
        if (!st.exists) {
          if (adapter.mode === 'managed' && !revision) {
            await pool.query(
              `UPDATE fs_nodes SET status = 'missing', updated_at = now()
               WHERE id = $1 AND status = 'active' AND etag IS NOT DISTINCT FROM $2`,
              [node.id, node.etag]
            );
          }
          return sendError(
            reply,
            404,
            'RESOURCE_MISSING',
            '底层文件已从存储位置移除或移动，请刷新目录或联系管理员。',
            request.id
          );
        }

        if (access.watermark && access.watermarkText) {
          recordContentAccessAudit(pool, {
            actorUserId: session.user.id,
            actorLogin: session.user.login,
            action: download === '1' ? 'files.file.download' : 'files.file.preview',
            resourceId: node.id,
            versionId: node.current_version_id ?? null,
            requestId: request.id,
            accessTier: access.effectiveTier,
            watermark: true,
            watermarkText: access.watermarkText,
            via: access.via,
          });
          return sendWatermarkedContentBuffer({
            reply,
            requestId: request.id,
            openFullStream: async () => {
              const full = await adapter.openReadStream(
                key,
                undefined,
                node.external_fingerprint
                  ? { fingerprint: node.external_fingerprint, identity: node.external_identity }
                  : undefined
              );
              return full.stream;
            },
            fileName: node.name,
            extension: node.extension,
            mimeType: revision?.mime_type ?? node.mime_type,
            sizeBytes: st.sizeBytes,
            wantsDownload: download === '1',
            canDownload: access.effectiveActions.has('download'),
            accessTier: access.effectiveTier,
            watermarkText: access.watermarkText,
          });
        }

        const ifRange = request.headers['if-range'];
        const rangeHeader =
          !ifRange || (etag && !etag.startsWith('W/') && ifRange === etag) ? request.headers.range : undefined;
        const parsedRange = parseHttpRangeHeader(rangeHeader, st.sizeBytes);
        if (parsedRange === 'invalid') {
          reply.header('Content-Range', `bytes */${st.sizeBytes}`);
          return sendError(reply, 416, 'INVALID_RANGE', 'Requested range not satisfiable', request.id);
        }

        const readRes = await adapter.openReadStream(
          key,
          parsedRange ?? undefined,
          node.external_fingerprint
            ? { fingerprint: node.external_fingerprint, identity: node.external_identity }
            : undefined
        );

        if (!readRes.isPartial || readRes.start === 0) {
          recordContentAccessAudit(pool, {
            actorUserId: session.user.id,
            actorLogin: session.user.login,
            action: download === '1' ? 'files.file.download' : 'files.file.preview',
            resourceId: node.id,
            versionId: node.current_version_id ?? null,
            requestId: request.id,
            accessTier: access.effectiveTier,
            watermark: false,
            watermarkText: null,
            via: access.via,
          });
        }

        if (recordRecent !== '0' && node.status === 'active') {
          void pool
            .query(
              `INSERT INTO fs_user_recent_resources (user_id, node_id) VALUES ($1, $2)
               ON CONFLICT (user_id, node_id) DO UPDATE SET accessed_at = now()
               WHERE fs_user_recent_resources.accessed_at < now() - interval '30 seconds'`,
              [session.user.id, node.id]
            )
            .catch((err: unknown) => request.log.debug({ err }, 'Could not record file access'));
        }

        const inlineMime =
          download === '1' ? null : safeInlineMime(node.name, revision?.mime_type ?? node.mime_type);
        const disposition = inlineMime ? 'inline' : 'attachment';
        reply.header('Content-Security-Policy', "sandbox; default-src 'none'; frame-ancestors 'none'");
        reply.header('Content-Type', inlineMime ?? 'application/octet-stream');
        reply.header('Accept-Ranges', 'bytes');
        reply.header('X-Content-Type-Options', 'nosniff');
        reply.header('Content-Disposition', encodeContentDisposition(disposition, node.name));
        if (etag) reply.header('ETag', etag);

        const streamReply: FastifyReply = reply;
        if (readRes.isPartial) {
          const chunkLen = readRes.end - readRes.start + 1;
          streamReply.code(206);
          streamReply.header('Content-Range', `bytes ${readRes.start}-${readRes.end}/${readRes.totalSize}`);
          streamReply.header('Content-Length', String(chunkLen));
        } else {
          streamReply.code(200);
          streamReply.header('Content-Length', String(readRes.totalSize));
        }

        watchFileStream(readRes.stream, streamReply, pool, platformClient, session, async () => {
          const current = await checkNodeAccess(pool, session.user, id, required);
          if (
            !current.allowed ||
            (current.node?.status !== 'active' && current.node?.status !== 'detached')
          ) {
            return false;
          }
          return isTargetBlobLive(
            pool,
            readable.blobId
              ? { blobId: readable.blobId }
              : revision
                ? { versionId: revision.id }
                : { nodeId: id }
          );
        });
        return streamReply.send(tracked.stream(readRes.stream, readRes.totalSize, readRes.start));
      } catch (err) {
        if (err instanceof StorageError) {
          return sendError(reply, err.statusCode, err.code, err.message, request.id);
        }
        throw err;
      }
    }
  );
}
