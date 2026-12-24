import http, { type IncomingMessage } from 'node:http';
import { pipeline } from 'node:stream/promises';
import type { Readable } from 'node:stream';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { authorize } from '../auth/authorize.js';
import type { FileApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { createFileSessionGuard, requireFileSession, sendError, watchFileStream } from '../auth/session.js';
import { checkVersionReadAccess } from '../auth/version-access.js';
import {
  ApiErrorEnvelopeSchema,
  FilePreviewParamsSchema,
  FileVersionPreviewParamsSchema,
} from '../schemas.js';
import { StorageError } from '../storage/adapter.js';
import { inferMimeType } from '../storage/mime.js';
import type { FileRouteAdapters } from '../storage/registry.js';
import { isTargetBlobLive, resolveReadableTarget } from '../storage/resolve-readable.js';
import type { RemoteStorageService } from '../storage/remote/remote-service.js';
import { RemoteAuthError } from '../storage/remote/types.js';
import {
  applyServerWatermark,
  watermarkDxfBuffer,
  watermarkPdfBuffer,
  watermarkWorksheetJsonBuffer,
} from '../storage/watermark.js';
import {
  readStreamToBuffer,
  recordContentAccessAudit,
} from '../storage/watermarked-delivery.js';

export type PreviewRepresentation = 'office' | 'drawing' | 'worksheet' | 'pdf' | 'image' | 'text';

const officeFormats = new Set(['doc', 'docx', 'odt', 'xls', 'xlsx', 'ods', 'ppt', 'pptx', 'odp']);
const spreadsheets = new Set(['xls', 'xlsx', 'ods']);
const imageFormats = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp']);
const textFormats = new Set(['txt', 'md', 'csv', 'json', 'log', 'xml', 'yaml', 'yml']);

export function inferPreviewRepresentation(filename: string): PreviewRepresentation | null {
  const extension = filename.split('.').at(-1)?.toLowerCase() ?? '';
  if (extension === 'dwg' || extension === 'dxf') return 'drawing';
  if (spreadsheets.has(extension)) return 'worksheet';
  if (officeFormats.has(extension)) return 'office';
  if (extension === 'pdf') return 'pdf';
  if (imageFormats.has(extension)) return 'image';
  if (textFormats.has(extension)) return 'text';
  return null;
}

export function isSupportedRepresentation(
  filename: string,
  representation: PreviewRepresentation
): { supported: boolean; extension: string } {
  const extension = filename.split('.').at(-1)?.toLowerCase() ?? '';
  const supported =
    representation === 'drawing'
      ? extension === 'dwg' || extension === 'dxf'
      : representation === 'worksheet'
        ? spreadsheets.has(extension)
        : representation === 'office'
          ? officeFormats.has(extension)
          : representation === 'pdf'
            ? extension === 'pdf'
            : representation === 'image'
              ? imageFormats.has(extension)
              : representation === 'text' && textFormats.has(extension);
  return { supported, extension };
}

export async function convert(
  socketPath: string,
  extension: string,
  source: Readable,
  signal: AbortSignal
): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const outgoing = http.request({ socketPath, path: `/${extension}`, method: 'POST', signal }, resolve);
    outgoing.once('error', reject);
    void pipeline(source, outgoing, { signal }).catch(reject);
  });
}

export async function serveDirectOrSidecarPreview(params: {
  reply: FastifyReply;
  requestId: string;
  representation: PreviewRepresentation;
  extension: string;
  fileName: string;
  sourceStream: Readable;
  officePreviewSocket?: string | null;
  signal: AbortSignal;
  watermark: boolean;
  watermarkText: string | null;
  accessTier: string;
  recheckBeforeSend?: () => Promise<boolean>;
  bindStreamWatcher?: (stream: Readable) => void;
}): Promise<FastifyReply | void> {
  const {
    reply,
    requestId,
    representation,
    extension,
    fileName,
    sourceStream,
    officePreviewSocket,
    signal,
    watermark,
    watermarkText,
    accessTier,
    recheckBeforeSend,
    bindStreamWatcher,
  } = params;

  const isDirect =
    representation === 'pdf' ||
    representation === 'image' ||
    representation === 'text' ||
    (representation === 'drawing' && extension === 'dxf');

  if (isDirect) {
    const rawBuf = await readStreamToBuffer(sourceStream);
    if (recheckBeforeSend && !(await recheckBeforeSend())) {
      return sendError(reply, 403, 'FORBIDDEN', 'Preview access was revoked', requestId);
    }
    const contentType =
      representation === 'pdf'
        ? 'application/pdf'
        : representation === 'drawing'
          ? 'application/dxf'
          : representation === 'text'
            ? 'text/plain; charset=utf-8'
            : inferMimeType(fileName, 'image/png');
    const outBuf =
      watermark && watermarkText
        ? applyServerWatermark(rawBuf, {
            extension,
            mimeType: contentType,
            watermarkText,
          })
        : rawBuf;
    reply.header('Content-Type', contentType);
    reply.header('Content-Length', String(outBuf.length));
    reply.header('Content-Security-Policy', "sandbox; default-src 'none'; frame-ancestors 'none'");
    reply.header('X-Swhi-Access-Tier', accessTier);
    if (watermark && watermarkText) {
      reply.header('X-Swhi-Watermark', encodeURIComponent(watermarkText));
    }
    return reply.code(200).send(outBuf);
  }

  if (!officePreviewSocket) {
    sourceStream.destroy();
    return sendError(reply, 503, 'PREVIEW_OFFLINE', 'The Office preview service is not configured', requestId);
  }

  const drawing = representation === 'drawing';
  const worksheet = representation === 'worksheet';
  const preview = await convert(
    officePreviewSocket,
    drawing ? 'drawing/dwg' : worksheet ? `worksheet/${extension}` : extension,
    sourceStream,
    signal
  );
  if (preview.statusCode !== 200) {
    preview.resume();
    const code = preview.statusCode === 429 ? 503 : preview.statusCode === 504 ? 504 : 422;
    return sendError(reply, code, 'PREVIEW_UNAVAILABLE', 'The file preview could not be prepared', requestId);
  }

  if (recheckBeforeSend && !(await recheckBeforeSend())) {
    preview.destroy();
    return sendError(reply, 409, 'RESOURCE_CHANGED', 'File or authorization changed during conversion', requestId);
  }

  const contentType = drawing
    ? 'application/dxf'
    : worksheet
      ? 'application/json; charset=utf-8'
      : 'application/pdf';

  if (watermark && watermarkText) {
    const convertedBuf = await readStreamToBuffer(preview);
    const watermarkedBuf = drawing
      ? watermarkDxfBuffer(convertedBuf, watermarkText)
      : worksheet
        ? watermarkWorksheetJsonBuffer(convertedBuf, watermarkText)
        : watermarkPdfBuffer(convertedBuf, watermarkText);
    reply.header('Content-Type', contentType);
    reply.header('Content-Length', String(watermarkedBuf.length));
    reply.header('Content-Security-Policy', "sandbox; default-src 'none'; frame-ancestors 'none'");
    reply.header('X-Swhi-Access-Tier', accessTier);
    reply.header('X-Swhi-Watermark', encodeURIComponent(watermarkText));
    return reply.code(200).send(watermarkedBuf);
  }

  bindStreamWatcher?.(preview);
  reply.header('Content-Type', contentType);
  reply.header('Content-Security-Policy', "sandbox; default-src 'none'; frame-ancestors 'none'");
  reply.header('X-Swhi-Access-Tier', accessTier);
  if (preview.headers['content-length']) reply.header('Content-Length', preview.headers['content-length']);
  return reply.send(preview);
}

export function registerOfficePreview(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient,
  adapters: FileRouteAdapters,
  remoteStorage?: RemoteStorageService
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireReadSession = createFileSessionGuard(pool, config, platformClient);

  typedApp.get(
    '/api/v1/files/:id/preview/:representation',
    {
      schema: {
        tags: ['Files'],
        summary: 'Stream a controlled preview representation (office PDF, drawing DXF, worksheet JSON, native PDF, image, text)',
        operationId: 'getFilePreview',
        security: [{ sessionCookie: [] }],
        params: FilePreviewParamsSchema,
        response: {
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          410: ApiErrorEnvelopeSchema,
          413: ApiErrorEnvelopeSchema,
          415: ApiErrorEnvelopeSchema,
          422: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
          504: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireReadSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const { id, representation } = request.params;

      const access = await authorize(pool, session.user, 'preview', { resourceId: id });
      const node = access.node;
      const isLiveNode = node && (node.status === 'active' || node.status === 'detached');
      const remote =
        !isLiveNode && access.reason === 'NOT_FOUND' && remoteStorage
          ? await remoteStorage.findNodeById(id, session)
          : null;

      if ((!access.allowed || !isLiveNode || !node.storage_key) && (!remote || remote.record.kind !== 'file')) {
        return sendError(
          reply,
          access.reason === 'FORBIDDEN' ? 403 : 404,
          access.reason ?? 'NOT_FOUND',
          'File is unavailable',
          request.id
        );
      }
      const fileName = node?.name ?? remote!.record.name;
      const { supported, extension } = isSupportedRepresentation(fileName, representation);
      if (!supported) {
        return sendError(reply, 415, 'NOT_SUPPORTED', 'No conversion preview for this format', request.id);
      }

      const controller = new AbortController();
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(66_000)]);
      reply.raw.once('close', () => controller.abort());

      try {
        let originalStream: Readable;
        let resolvedBlobId: string | null = null;
        if (isLiveNode && node.storage_key) {
          const readable = await resolveReadableTarget({
            db: pool,
            adapters,
            locationAdapterKind: node.location_adapter_kind,
            locationId: node.location_id,
            storageKey: node.storage_key,
            nodeId: node.id,
            versionId: node.current_version_id ?? null,
          });
          resolvedBlobId = readable.blobId;
          const storage = readable.adapter;
          const stat = await storage.stat(readable.storageKey);
          if (stat.sizeBytes > 32 * 1024 * 1024) {
            return sendError(reply, 413, 'PREVIEW_TOO_LARGE', 'This preview supports files up to 32 MiB', request.id);
          }
          const original = await storage.openReadStream(
            readable.storageKey,
            undefined,
            node.external_fingerprint
              ? { fingerprint: node.external_fingerprint, identity: node.external_identity }
              : undefined
          );
          originalStream = original.stream;
          recordContentAccessAudit(pool, {
            actorUserId: session.user.id,
            actorLogin: session.user.login,
            action: 'files.file.preview',
            resourceId: node.id,
            versionId: node.current_version_id ?? null,
            requestId: request.id,
            accessTier: access.effectiveTier,
            watermark: access.watermark,
            watermarkText: access.watermarkText,
            via: access.via,
          });
        } else {
          const remoteStat = await remoteStorage!.statById(id, session);
          if (!remoteStat) return sendError(reply, 404, 'NOT_FOUND', 'File is unavailable', request.id);
          if (remoteStat.sizeBytes > 32 * 1024 * 1024) {
            return sendError(reply, 413, 'PREVIEW_TOO_LARGE', 'This preview supports files up to 32 MiB', request.id);
          }
          const opened = await remoteStorage!.openReadStreamById(id, session, undefined, signal);
          originalStream = opened.result.stream;
        }

        const recheck = async () => {
          const stillAuthorized = await requireFileSession(request, reply, pool, config, platformClient);
          if (!stillAuthorized || stillAuthorized.id !== session.id) return false;
          if (node && node.storage_key) {
            const checked = await authorize(pool, session.user, 'preview', { resourceId: id });
            return (
              checked.allowed &&
              (checked.node?.status === 'active' || checked.node?.status === 'detached') &&
              checked.node.storage_key === node.storage_key &&
              (await isTargetBlobLive(
                pool,
                resolvedBlobId ? { blobId: resolvedBlobId } : { nodeId: id }
              ))
            );
          }
          return Boolean(await remoteStorage!.findNodeById(id, session));
        };

        return await serveDirectOrSidecarPreview({
          reply,
          requestId: request.id,
          representation,
          extension,
          fileName,
          sourceStream: originalStream,
          officePreviewSocket: config.officePreviewSocket,
          signal,
          watermark: access.watermark,
          watermarkText: access.watermarkText,
          accessTier: access.effectiveTier,
          recheckBeforeSend: recheck,
          bindStreamWatcher: (stream) => watchFileStream(stream, reply, pool, platformClient, session, recheck),
        });
      } catch (error) {
        if (error instanceof RemoteAuthError) {
          return sendError(reply, error.statusCode, error.code, error.message, request.id);
        }
        if (error instanceof StorageError) {
          return sendError(reply, error.statusCode, error.code, error.message, request.id);
        }
        request.log.warn({ err: error }, 'File preview worker failed');
        return sendError(reply, 503, 'PREVIEW_UNAVAILABLE', 'File preview service is unavailable', request.id);
      }
    }
  );

  typedApp.get(
    '/api/v1/files/:id/versions/:versionId/preview/:representation',
    {
      schema: {
        tags: ['Versions'],
        summary: 'Stream a controlled preview representation for a specific immutable file versionId',
        operationId: 'getFileVersionPreview',
        security: [{ sessionCookie: [] }],
        params: FileVersionPreviewParamsSchema,
        response: {
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          410: ApiErrorEnvelopeSchema,
          413: ApiErrorEnvelopeSchema,
          415: ApiErrorEnvelopeSchema,
          422: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
          504: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireReadSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const { id, versionId, representation } = request.params;

      const versionAccess = await checkVersionReadAccess(pool, session.user, id, versionId);
      if (!versionAccess.allowed) {
        if (versionAccess.reason === 'VERSION_GONE') {
          return sendError(reply, 410, 'VERSION_GONE', 'Requested file version is no longer available', request.id, undefined, { retryable: false });
        }
        if (versionAccess.reason === 'NOT_A_FILE') {
          return sendError(reply, 404, 'NOT_FOUND', 'Versioned file is unavailable', request.id);
        }
        return sendError(reply, versionAccess.reason === 'NOT_FOUND' ? 404 : 403, versionAccess.reason, versionAccess.reason === 'NOT_FOUND' ? 'File not found' : 'Access denied', request.id);
      }
      if (!versionAccess.canPreview) {
        return sendError(reply, 403, 'FORBIDDEN', 'Preview permission denied for this file version', request.id);
      }
      const { node, version: revision } = versionAccess;

      const { supported, extension } = isSupportedRepresentation(node.name, representation);
      if (!supported) {
        return sendError(reply, 415, 'NOT_SUPPORTED', 'No conversion preview for this format', request.id);
      }

      const controller = new AbortController();
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(66_000)]);
      reply.raw.once('close', () => controller.abort());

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
        const storage = readable.adapter;
        const stat = await storage.stat(readable.storageKey);
        if (!stat.exists) {
          return sendError(reply, 410, 'VERSION_GONE', 'Requested file version content is missing from storage', request.id, undefined, { retryable: false });
        }
        if (stat.sizeBytes > 32 * 1024 * 1024) {
          return sendError(reply, 413, 'PREVIEW_TOO_LARGE', 'This preview supports files up to 32 MiB', request.id);
        }

        const original = await storage.openReadStream(readable.storageKey);
        recordContentAccessAudit(pool, {
          actorUserId: session.user.id,
          actorLogin: session.user.login,
          action: 'files.file.preview',
          resourceId: node.id,
          versionId: revision.id,
          requestId: request.id,
          accessTier: versionAccess.effectiveTier,
          watermark: versionAccess.watermark,
          watermarkText: versionAccess.watermarkText,
          via: versionAccess.via,
        });
        const recheck = async () => {
          const stillAuthorized = await requireFileSession(request, reply, pool, config, platformClient);
          if (!stillAuthorized || stillAuthorized.id !== session.id) return false;
          const checked = await checkVersionReadAccess(pool, session.user, id, versionId);
          return (
            checked.allowed &&
            checked.canPreview &&
            (await isTargetBlobLive(
              pool,
              readable.blobId ? { blobId: readable.blobId } : { versionId }
            ))
          );
        };
        return await serveDirectOrSidecarPreview({
          reply,
          requestId: request.id,
          representation,
          extension,
          fileName: node.name,
          sourceStream: original.stream,
          officePreviewSocket: config.officePreviewSocket,
          signal,
          watermark: versionAccess.watermark,
          watermarkText: versionAccess.watermarkText,
          accessTier: versionAccess.effectiveTier,
          recheckBeforeSend: recheck,
          bindStreamWatcher: (stream) => watchFileStream(stream, reply, pool, platformClient, session, recheck),
        });
      } catch (error) {
        if (error instanceof StorageError) {
          if (error.code === 'NOT_FOUND') {
            return sendError(reply, 410, 'VERSION_GONE', 'Requested file version content is missing from storage', request.id, undefined, { retryable: false });
          }
          return sendError(reply, error.statusCode, error.code, error.message, request.id);
        }
        request.log.warn({ err: error }, 'File version preview worker failed');
        return sendError(reply, 503, 'PREVIEW_UNAVAILABLE', 'File preview service is unavailable', request.id);
      }
    }
  );
}
