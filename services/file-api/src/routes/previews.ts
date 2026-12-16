import http, { type IncomingMessage } from 'node:http';
import { pipeline } from 'node:stream/promises';
import type { Readable } from 'node:stream';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { FileApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { checkNodeAccess } from '../auth/scope.js';
import { createFileSessionGuard, requireFileSession, sendError, watchFileStream } from '../auth/session.js';
import {
  ApiErrorEnvelopeSchema,
  FilePreviewParamsSchema,
  FileVersionPreviewParamsSchema,
} from '../schemas.js';
import { resolveAdapter, type FileRouteAdapters } from '../storage/registry.js';
import { StorageError } from '../storage/adapter.js';
import type { RemoteStorageService } from '../storage/remote/remote-service.js';
import { RemoteAuthError } from '../storage/remote/types.js';

const officeFormats = new Set(['doc', 'docx', 'odt', 'xls', 'xlsx', 'ods', 'ppt', 'pptx', 'odp']);
const spreadsheets = new Set(['xls', 'xlsx', 'ods']);

export function inferPreviewRepresentation(
  filename: string
): 'office' | 'drawing' | 'worksheet' | null {
  const extension = filename.split('.').at(-1)?.toLowerCase() ?? '';
  if (extension === 'dwg') return 'drawing';
  if (spreadsheets.has(extension)) return 'worksheet';
  if (officeFormats.has(extension)) return 'office';
  return null;
}

function isSupportedRepresentation(
  filename: string,
  representation: 'office' | 'drawing' | 'worksheet'
): { supported: boolean; extension: string } {
  const extension = filename.split('.').at(-1)?.toLowerCase() ?? '';
  const worksheet = representation === 'worksheet';
  const drawing = representation === 'drawing';
  const supported = drawing
    ? extension === 'dwg'
    : worksheet
      ? spreadsheets.has(extension)
      : representation === 'office' && officeFormats.has(extension);
  return { supported, extension };
}

async function convert(socketPath: string, extension: string, source: Readable, signal: AbortSignal): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const outgoing = http.request({ socketPath, path: `/${extension}`, method: 'POST', signal }, resolve);
    outgoing.once('error', reject);
    void pipeline(source, outgoing, { signal }).catch(reject);
  });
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

  // Polymorphic sidecar preview stream (non-JSON 200 PDF/DXF/JSON stream enriched in OpenAPI transformObject)
  typedApp.get(
    '/api/v1/files/:id/preview/:representation',
    {
      schema: {
        tags: ['Files'],
        summary: 'Stream a converted preview representation (office PDF, drawing DXF, or worksheet JSON)',
        operationId: 'getFilePreview',
        security: [{ sessionCookie: [] }],
        params: FilePreviewParamsSchema,
        response: {
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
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

      const access = await checkNodeAccess(pool, session.user, id, 'read');
      const node = access.node;
      const remote =
        (!node || node.status !== 'active') && access.reason === 'NOT_FOUND' && remoteStorage
          ? await remoteStorage.findNodeById(id, session)
          : null;

      if ((!node || node.status !== 'active' || !node.storage_key) && (!remote || remote.record.kind !== 'file')) {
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
      const worksheet = representation === 'worksheet';
      const drawing = representation === 'drawing';
      if (!supported) {
        return sendError(reply, 415, 'NOT_SUPPORTED', 'No conversion preview for this format', request.id);
      }
      const socket = config.officePreviewSocket;
      if (!socket) {
        return sendError(reply, 503, 'PREVIEW_OFFLINE', 'The Office preview service is not configured', request.id);
      }

      const controller = new AbortController();
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(66_000)]);
      reply.raw.once('close', () => controller.abort());

      try {
        let originalStream: Readable;
        if (node && node.status === 'active' && node.storage_key) {
          const storage = resolveAdapter(node.location_adapter_kind, node.location_id, adapters);
          const stat = await storage.stat(node.storage_key);
          if (stat.sizeBytes > 32 * 1024 * 1024) {
            return sendError(reply, 413, 'PREVIEW_TOO_LARGE', 'This preview supports files up to 32 MiB', request.id);
          }
          const original = await storage.openReadStream(
            node.storage_key,
            undefined,
            node.external_fingerprint
              ? { fingerprint: node.external_fingerprint, identity: node.external_identity }
              : undefined
          );
          originalStream = original.stream;
        } else {
          const remoteStat = await remoteStorage!.statById(id, session);
          if (!remoteStat) return sendError(reply, 404, 'NOT_FOUND', 'File is unavailable', request.id);
          if (remoteStat.sizeBytes > 32 * 1024 * 1024) {
            return sendError(reply, 413, 'PREVIEW_TOO_LARGE', 'This preview supports files up to 32 MiB', request.id);
          }
          const opened = await remoteStorage!.openReadStreamById(id, session, undefined, signal);
          originalStream = opened.result.stream;
        }
        const preview = await convert(
          socket,
          drawing ? 'drawing/dwg' : worksheet ? `worksheet/${extension}` : extension,
          originalStream,
          signal
        );
        if (preview.statusCode !== 200) {
          preview.resume();
          const code = preview.statusCode === 429 ? 503 : preview.statusCode === 504 ? 504 : 422;
          return sendError(reply, code, 'PREVIEW_UNAVAILABLE', 'The file preview could not be prepared', request.id);
        }
        const stillAuthorized = await requireFileSession(request, reply, pool, config, platformClient);
        if (!stillAuthorized || stillAuthorized.id !== session.id) {
          preview.destroy();
          return;
        }
        const recheck = async () => {
          if (node && node.storage_key) {
            const checked = await checkNodeAccess(pool, session.user, id, 'read');
            return checked.node?.status === 'active' && checked.node.storage_key === node.storage_key;
          }
          return Boolean(await remoteStorage!.findNodeById(id, session));
        };
        if (!(await recheck())) {
          preview.destroy();
          return sendError(reply, 409, 'RESOURCE_CHANGED', 'File was changed during conversion', request.id);
        }
        watchFileStream(preview, reply, pool, platformClient, session, recheck);
        const streamReply: FastifyReply = reply;
        streamReply.header(
          'Content-Type',
          drawing ? 'application/dxf' : worksheet ? 'application/json; charset=utf-8' : 'application/pdf'
        );
        streamReply.header('Content-Security-Policy', "sandbox; default-src 'none'; frame-ancestors 'none'");
        if (preview.headers['content-length']) streamReply.header('Content-Length', preview.headers['content-length']);
        return streamReply.send(preview);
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

  // Polymorphic sidecar preview stream for a specific immutable versionId (UUID).
  // Strictly returns 410 VERSION_GONE if the version row or underlying object is missing; never falls back to latest.
  typedApp.get(
    '/api/v1/files/:id/versions/:versionId/preview/:representation',
    {
      schema: {
        tags: ['Versions'],
        summary: 'Stream a converted preview representation for a specific immutable file versionId',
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

      const access = await checkNodeAccess(pool, session.user, id, 'read');
      if (!access.allowed || !access.node) {
        return sendError(
          reply,
          access.reason === 'NOT_FOUND' ? 404 : 403,
          access.reason ?? 'FORBIDDEN',
          access.reason === 'NOT_FOUND' ? 'File not found' : 'Access denied',
          request.id
        );
      }
      const node = access.node;
      if (node.status !== 'active' || node.kind !== 'file' || node.location_adapter_kind !== 'managed_posix') {
        return sendError(reply, 404, 'NOT_FOUND', 'Versioned file is unavailable', request.id);
      }

      const { rows: [revision] } = await pool.query<{
        id: string;
        storage_key: string;
        mime_type: string;
      }>(
        `SELECT id, storage_key, mime_type
         FROM fs_file_versions
         WHERE node_id = $1 AND id = $2`,
        [id, versionId]
      );
      if (!revision) {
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

      const storage = resolveAdapter(node.location_adapter_kind, node.location_id, adapters);
      const stat = await storage.stat(revision.storage_key);
      if (!stat.exists) {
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

      const { supported, extension } = isSupportedRepresentation(node.name, representation);
      const worksheet = representation === 'worksheet';
      const drawing = representation === 'drawing';
      if (!supported) {
        return sendError(reply, 415, 'NOT_SUPPORTED', 'No conversion preview for this format', request.id);
      }
      if (stat.sizeBytes > 32 * 1024 * 1024) {
        return sendError(reply, 413, 'PREVIEW_TOO_LARGE', 'This preview supports files up to 32 MiB', request.id);
      }
      const socket = config.officePreviewSocket;
      if (!socket) {
        return sendError(reply, 503, 'PREVIEW_OFFLINE', 'The Office preview service is not configured', request.id);
      }

      const controller = new AbortController();
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(66_000)]);
      reply.raw.once('close', () => controller.abort());

      try {
        const original = await storage.openReadStream(revision.storage_key);
        const preview = await convert(
          socket,
          drawing ? 'drawing/dwg' : worksheet ? `worksheet/${extension}` : extension,
          original.stream,
          signal
        );
        if (preview.statusCode !== 200) {
          preview.resume();
          const code = preview.statusCode === 429 ? 503 : preview.statusCode === 504 ? 504 : 422;
          return sendError(reply, code, 'PREVIEW_UNAVAILABLE', 'The file preview could not be prepared', request.id);
        }
        const stillAuthorized = await requireFileSession(request, reply, pool, config, platformClient);
        if (!stillAuthorized || stillAuthorized.id !== session.id) {
          preview.destroy();
          return;
        }
        const recheck = async () => {
          const checked = await checkNodeAccess(pool, session.user, id, 'read');
          if (!checked.allowed || checked.node?.status !== 'active') return false;
          const verExists = await pool.query(
            'SELECT 1 FROM fs_file_versions WHERE node_id = $1 AND id = $2',
            [id, versionId]
          );
          return Boolean(verExists.rowCount);
        };
        if (!(await recheck())) {
          preview.destroy();
          return sendError(reply, 403, 'FORBIDDEN', 'Access to file version was revoked during conversion', request.id);
        }
        watchFileStream(preview, reply, pool, platformClient, session, recheck);
        const streamReply: FastifyReply = reply;
        streamReply.header(
          'Content-Type',
          drawing ? 'application/dxf' : worksheet ? 'application/json; charset=utf-8' : 'application/pdf'
        );
        streamReply.header('Content-Security-Policy', "sandbox; default-src 'none'; frame-ancestors 'none'");
        if (preview.headers['content-length']) streamReply.header('Content-Length', preview.headers['content-length']);
        return streamReply.send(preview);
      } catch (error) {
        if (error instanceof StorageError) {
          if (error.code === 'NOT_FOUND') {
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
          return sendError(reply, error.statusCode, error.code, error.message, request.id);
        }
        request.log.warn({ err: error }, 'File version preview worker failed');
        return sendError(reply, 503, 'PREVIEW_UNAVAILABLE', 'File preview service is unavailable', request.id);
      }
    }
  );
}
