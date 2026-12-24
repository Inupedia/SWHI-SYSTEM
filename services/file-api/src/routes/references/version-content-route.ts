import type { FastifyReply } from 'fastify';
import { sendError, watchFileStream } from '../../auth/session.js';
import { checkVersionReadAccess } from '../../auth/version-access.js';
import {
  ApiErrorEnvelopeSchema,
  FileVersionContentParamsSchema,
  FileVersionContentQuerySchema,
} from '../../schemas.js';
import { parseHttpRangeHeader, StorageError } from '../../storage/adapter.js';
import { safeInlineMime } from '../../storage/mime.js';
import { isTargetBlobLive, resolveReadableTarget } from '../../storage/resolve-readable.js';
import {
  recordContentAccessAudit,
  sendWatermarkedContentBuffer,
} from '../../storage/watermarked-delivery.js';
import { encodeContentDisposition } from '../files/shared.js';
import type { ReferenceRouteContext } from './shared.js';

export function registerVersionContentRoute(ctx: ReferenceRouteContext): void {
  const { typedApp, pool, platformClient, adapters, requireReadSession } = ctx;

  // 3. GET /api/v1/files/:id/versions/:versionId/content — Immutable versionId binary stream with Range 206/416 & 5s revalidation
  // P0-1: Uses `checkVersionReadAccess` so authorized formal submissions remain downloadable even when original node is trashed.
  typedApp.get(
    '/api/v1/files/:id/versions/:versionId/content',
    {
      schema: {
        tags: ['Versions'],
        summary: 'Stream a specific immutable file version by UUID versionId with RFC 9110 Range (206/416) support',
        operationId: 'getFileVersionContent',
        security: [{ sessionCookie: [] }],
        params: FileVersionContentParamsSchema,
        querystring: FileVersionContentQuerySchema,
        response: {
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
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
      const { id, versionId } = request.params;
      const { download, recordRecent } = request.query;

      const versionAccess = await checkVersionReadAccess(pool, session.user, id, versionId);
      if (!versionAccess.allowed) {
        if (versionAccess.reason === 'VERSION_GONE') {
          return sendError(
            reply,
            410,
            'VERSION_GONE',
            'Requested file version is no longer available',
            request.id,
            undefined,
            { retryable: false }
          );
        }
        if (versionAccess.reason === 'NOT_A_FILE') {
          return sendError(
            reply,
            400,
            'NOT_A_FILE',
            'Requested resource does not support versioned content',
            request.id
          );
        }
        return sendError(
          reply,
          versionAccess.reason === 'NOT_FOUND' ? 404 : 403,
          versionAccess.reason,
          versionAccess.reason === 'NOT_FOUND' ? 'File not found' : 'Access denied',
          request.id
        );
      }

      const { node, version: revision, canDownload, canPreview } = versionAccess;
      if (download === '1' && !canDownload) {
        return sendError(reply, 403, 'FORBIDDEN', 'Download permission denied for this file', request.id);
      }
      if (download !== '1' && !canPreview && !canDownload) {
        return sendError(reply, 403, 'FORBIDDEN', 'Preview/download permission denied', request.id);
      }

      try {
        const readable = await resolveReadableTarget({
          db: pool,
          adapters,
          locationAdapterKind: node.location_adapter_kind,
          locationId: node.location_id,
          storageKey: revision.storage_key,
          nodeId: node.id,
          versionId: revision.id,
        });
        const adapter = readable.adapter;
        const targetKey = readable.storageKey;
        const st = await adapter.stat(targetKey);
        if (!st.exists) {
          return sendError(
            reply,
            410,
            'VERSION_GONE',
            'Requested file version content is missing from storage',
            request.id,
            undefined,
            { retryable: false }
          );
        }

        if (versionAccess.watermark && versionAccess.watermarkText) {
          recordContentAccessAudit(pool, {
            actorUserId: session.user.id,
            actorLogin: session.user.login,
            action: download === '1' ? 'files.file.download' : 'files.file.preview',
            resourceId: node.id,
            versionId: revision.id,
            requestId: request.id,
            accessTier: versionAccess.effectiveTier,
            watermark: true,
            watermarkText: versionAccess.watermarkText,
            via: versionAccess.via,
          });
          return sendWatermarkedContentBuffer({
            reply,
            requestId: request.id,
            openFullStream: async () => (await adapter.openReadStream(targetKey)).stream,
            fileName: node.name,
            extension: node.extension,
            mimeType: revision.mime_type,
            sizeBytes: st.sizeBytes,
            wantsDownload: download === '1',
            canDownload,
            accessTier: versionAccess.effectiveTier,
            watermarkText: versionAccess.watermarkText,
          });
        }

        const etag = revision.etag;
        const ifRange = request.headers['if-range'];
        const rangeHeader =
          !ifRange || (etag && !etag.startsWith('W/') && ifRange === etag) ? request.headers.range : undefined;
        const parsedRange = parseHttpRangeHeader(rangeHeader, st.sizeBytes);
        if (parsedRange === 'invalid') {
          reply.header('Content-Range', `bytes */${st.sizeBytes}`);
          return sendError(reply, 416, 'INVALID_RANGE', 'Requested range not satisfiable', request.id);
        }

        const readRes = await adapter.openReadStream(targetKey, parsedRange ?? undefined);
        if (!readRes.isPartial || readRes.start === 0) {
          recordContentAccessAudit(pool, {
            actorUserId: session.user.id,
            actorLogin: session.user.login,
            action: download === '1' ? 'files.file.download' : 'files.file.preview',
            resourceId: node.id,
            versionId: revision.id,
            requestId: request.id,
            accessTier: versionAccess.effectiveTier,
            watermark: false,
            watermarkText: null,
            via: versionAccess.via,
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
            .catch((err: unknown) => request.log.debug({ err }, 'Could not record file version access'));
        }

        const inlineMime = download === '1' ? null : safeInlineMime(node.name, revision.mime_type);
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
          const current = await checkVersionReadAccess(pool, session.user, id, versionId);
          return (
            current.allowed &&
            (await isTargetBlobLive(
              pool,
              readable.blobId ? { blobId: readable.blobId } : { versionId }
            ))
          );
        });
        return streamReply.send(readRes.stream);
      } catch (err) {
        if (err instanceof StorageError) {
          if (err.code === 'NOT_FOUND') {
            return sendError(
              reply,
              410,
              'VERSION_GONE',
              'Requested file version content is missing from storage',
              request.id,
              undefined,
              { retryable: false }
            );
          }
          return sendError(reply, err.statusCode, err.code, err.message, request.id);
        }
        throw err;
      }
    }
  );
}
