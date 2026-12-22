import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../../auth/platform-client.js';
import { sendError, watchFileStream, type AuthenticatedFileSession } from '../../auth/session.js';
import { parseHttpRangeHeader, StorageError } from '../../storage/adapter.js';
import { safeInlineMime } from '../../storage/mime.js';
import type { RemoteStorageService } from '../../storage/remote/remote-service.js';
import { RemoteAuthError } from '../../storage/remote/types.js';
import type { TrackDownload } from '../downloads.js';
import { encodeContentDisposition } from './shared.js';

export async function serveRemoteLocationFileContent(params: {
  id: string;
  download: string | undefined;
  request: FastifyRequest;
  reply: FastifyReply;
  pool: Pool;
  platformClient: PlatformAuthClient;
  session: AuthenticatedFileSession;
  remoteStorage: RemoteStorageService;
  tracked: Exclude<ReturnType<TrackDownload>, false>;
}): Promise<FastifyReply | void> {
  const { id, download, request, reply, pool, platformClient, session, remoteStorage, tracked } =
    params;
  try {
    const remoteInfo = await remoteStorage.statById(id, session);
    if (!remoteInfo) {
      return sendError(reply, 404, 'NOT_FOUND', 'File not found', request.id);
    }
    const ifRange = request.headers['if-range'];
    const etag = remoteInfo.record.etag;
    const rangeHeader =
      !ifRange || (etag && !etag.startsWith('W/') && ifRange === etag)
        ? request.headers.range
        : undefined;
    const parsedRange = parseHttpRangeHeader(rangeHeader, remoteInfo.sizeBytes);
    if (parsedRange === 'invalid') {
      reply.header('Content-Range', `bytes */${remoteInfo.sizeBytes}`);
      return sendError(reply, 416, 'INVALID_RANGE', 'Requested range not satisfiable', request.id);
    }

    const { record, result: readRes } = await remoteStorage.openReadStreamById(
      id,
      session,
      parsedRange ?? undefined
    );
    const inlineMime = download === '1' ? null : safeInlineMime(record.name, record.mime_type);
    const disposition = inlineMime ? 'inline' : 'attachment';
    reply.header('Content-Security-Policy', "sandbox; default-src 'none'; frame-ancestors 'none'");
    reply.header('Content-Type', inlineMime ?? 'application/octet-stream');
    reply.header('Accept-Ranges', 'bytes');
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Content-Disposition', encodeContentDisposition(disposition, record.name));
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
      const found = await remoteStorage.findNodeById(id, session);
      return Boolean(found);
    });
    return streamReply.send(tracked.stream(readRes.stream, readRes.totalSize, readRes.start));
  } catch (err) {
    if (err instanceof RemoteAuthError) {
      return sendError(reply, err.statusCode, err.code, err.message, request.id);
    }
    if (err instanceof StorageError) {
      return sendError(reply, err.statusCode, err.code, err.message, request.id);
    }
    throw err;
  }
}
