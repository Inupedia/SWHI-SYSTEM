import http, { type IncomingMessage } from 'node:http';
import { pipeline } from 'node:stream/promises';
import type { Readable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { FileApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { checkNodeAccess } from '../auth/scope.js';
import { requireFileSession, sendError, watchFileStream } from '../auth/session.js';
import { resolveAdapter, type FileRouteAdapters } from '../storage/registry.js';
import { StorageError } from '../storage/adapter.js';

const officeFormats = new Set(['doc', 'docx', 'odt', 'xls', 'xlsx', 'ods', 'ppt', 'pptx', 'odp']);
const spreadsheets = new Set(['xls', 'xlsx', 'ods']);

async function convert(socketPath: string, extension: string, source: Readable, signal: AbortSignal): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const outgoing = http.request({ socketPath, path: `/${extension}`, method: 'POST', signal }, resolve);
    outgoing.once('error', reject);
    void pipeline(source, outgoing, { signal }).catch(reject);
  });
}

export function registerOfficePreview(
  app: FastifyInstance, pool: Pool, config: FileApiConfig, platformClient: PlatformAuthClient, adapters: FileRouteAdapters
): void {
  app.get<{ Params: { id: string; representation: string } }>('/api/v1/files/:id/preview/:representation', async (request, reply) => {
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;
    const id = z.uuid().safeParse(request.params.id);
    if (!id.success) return sendError(reply, 400, 'INVALID_ID', 'Invalid file ID', request.id);

    const access = await checkNodeAccess(pool, session.user, id.data, 'read');
    const node = access.node;
    if (node?.status !== 'active' || !node.storage_key) {
      return sendError(reply, access.reason === 'FORBIDDEN' ? 403 : 404, access.reason ?? 'NOT_FOUND',
        'File is unavailable', request.id);
    }
    const extension = node.name.split('.').at(-1)?.toLowerCase() ?? '';
    const { representation } = request.params;
    const worksheet = representation === 'worksheet';
    const drawing = representation === 'drawing';
    const supported = drawing ? extension === 'dwg' : worksheet ? spreadsheets.has(extension) : representation === 'office' && officeFormats.has(extension);
    if (!supported) {
      return sendError(reply, 415, 'NOT_SUPPORTED', 'No conversion preview for this format', request.id);
    }
    const socket = config.officePreviewSocket;
    if (!socket) return sendError(reply, 503, 'PREVIEW_OFFLINE', 'The Office preview service is not configured', request.id);

    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(66_000)]);
    reply.raw.once('close', () => controller.abort());

    try {
      const storage = resolveAdapter(node.location_adapter_kind, node.location_id, adapters);
      const stat = await storage.stat(node.storage_key);
      if (stat.sizeBytes > 32 * 1024 * 1024) {
        return sendError(reply, 413, 'PREVIEW_TOO_LARGE', 'This preview supports files up to 32 MiB', request.id);
      }
      const original = await storage.openReadStream(node.storage_key, undefined, node.external_fingerprint
        ? { fingerprint: node.external_fingerprint, identity: node.external_identity } : undefined);
      const preview = await convert(socket, drawing ? 'drawing/dwg' : worksheet ? `worksheet/${extension}` : extension, original.stream, signal);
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
        const checked = await checkNodeAccess(pool, session.user, id.data, 'read');
        return checked.node?.status === 'active' && checked.node.storage_key === node.storage_key;
      };
      if (!(await recheck())) {
        preview.destroy();
        return sendError(reply, 409, 'RESOURCE_CHANGED', 'File was changed during conversion', request.id);
      }
      watchFileStream(preview, reply, pool, platformClient, session, recheck);
      reply.header('Content-Type', drawing ? 'application/dxf' : worksheet ? 'application/json; charset=utf-8' : 'application/pdf');
      reply.header('Content-Security-Policy', "sandbox; default-src 'none'; frame-ancestors 'none'");
      if (preview.headers['content-length']) reply.header('Content-Length', preview.headers['content-length']);
      return reply.send(preview);
    } catch (error) {
      if (error instanceof StorageError) return sendError(reply, error.statusCode, error.code, error.message, request.id);
      request.log.warn({ err: error }, 'File preview worker failed');
      return sendError(reply, 503, 'PREVIEW_UNAVAILABLE', 'File preview service is unavailable', request.id);
    }
  });
}
