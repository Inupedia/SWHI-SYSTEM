import { PassThrough, Readable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { ZipFile } from 'yazl';
import { z } from 'zod';
import type { FileApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { checkNodeAccess } from '../auth/scope.js';
import { requireFileSession, sendError, watchFileStream } from '../auth/session.js';
import { sanitizeNodeName } from '../storage/mime.js';
import { resolveAdapter, type FileRouteAdapters } from '../storage/registry.js';

const ArchiveQuery = z.object({
  ids: z.string().max(3800).transform((ids) => [...new Set(ids.split(','))]).pipe(z.array(z.uuid()).min(1).max(100)),
});
const archiveLimit = 10_000;

interface ArchiveEntry {
  id: string;
  kind: 'file' | 'folder';
  segments: string[];
}

export function registerArchiveRoutes(
  app: FastifyInstance, pool: Pool, config: FileApiConfig, platformClient: PlatformAuthClient, adapters: FileRouteAdapters
): void {
  app.get('/api/v1/files/archive', async (request, reply) => {
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;
    const parsed = ArchiveQuery.safeParse(request.query);
    if (!parsed.success) return sendError(reply, 400, 'VALIDATION_ERROR', 'Select up to 100 project roots', request.id);

    const { ids } = parsed.data;
    for (const id of ids) {
      const access = await checkNodeAccess(pool, session.user, id, 'read');
      if (access.node?.status !== 'active') {
        return sendError(reply, access.reason === 'FORBIDDEN' ? 403 : 404, access.reason ?? 'NOT_FOUND',
          'An archive source is unavailable', request.id);
      }
    }

    const { rows } = await pool.query<ArchiveEntry>(
      `WITH RECURSIVE nodes AS (
         SELECT id, id AS root_id, kind, ARRAY[name] AS segments FROM fs_nodes
         WHERE id = ANY($1::uuid[]) AND status = 'active'
         UNION ALL
         SELECT n.id, p.root_id, n.kind, p.segments || n.name
         FROM fs_nodes n JOIN nodes p ON n.parent_id = p.id
         WHERE n.status = 'active' AND NOT n.id = ANY($1::uuid[])
       )
       SELECT id, kind, segments FROM nodes ORDER BY root_id, array_length(segments, 1), id
       LIMIT $2`,
      [ids, archiveLimit + 1]
    );
    if (rows.length > archiveLimit) {
      return sendError(reply, 413, 'ARCHIVE_TOO_LARGE', 'Select fewer than 10,001 files and folders', request.id);
    }
    if (rows.some((entry) => entry.segments.some((segment) => !sanitizeNodeName(segment)))) {
      return sendError(reply, 409, 'INVALID_ARCHIVE_NAME', 'An item has a name that cannot be archived', request.id);
    }

    const zip = new ZipFile();
    const output = new PassThrough();
    const zipStream = zip.outputStream as Readable;
    zipStream.pipe(output);
    zip.on('error', (error) => output.destroy(error));

    const rootNames = new Set<string>();
    let rootName = '';
    let activeSource: Readable | undefined;
    output.on('close', () => {
      activeSource?.destroy();
      zipStream.destroy();
    });

    for (const entry of rows) {
      const [originalRoot, ...segments] = entry.segments;
      if (!segments.length) {
        rootName = originalRoot!;
        let number = 2;
        while (rootNames.has(rootName.toLowerCase())) {
          rootName = `${originalRoot} (${number})`;
          number += 1;
        }
        rootNames.add(rootName.toLowerCase());
      }
      const archivePath = [rootName, ...segments].join('/');
      if (entry.kind === 'folder') {
        zip.addEmptyDirectory(archivePath);
        continue;
      }

      zip.addReadStreamLazy(archivePath, { compress: false }, (ready) => {
        void (async () => {
          const access = await checkNodeAccess(pool, session.user, entry.id, 'read');
          const node = access.node;
          if (output.destroyed || node?.status !== 'active' || !node.storage_key) {
            throw new Error('Archive source is no longer available');
          }
          const opened = await resolveAdapter(node.location_adapter_kind, node.location_id, adapters).openReadStream(
            node.storage_key, undefined, node.external_fingerprint
              ? { fingerprint: node.external_fingerprint, identity: node.external_identity }
              : undefined
          );
          if (output.destroyed) {
            opened.stream.destroy();
            throw new Error('Archive download canceled');
          }
          activeSource = opened.stream;
          ready(null, opened.stream);
        })().catch((error: unknown) => ready(error instanceof Error ? error : new Error('Archive could not be read'), Readable.from([])));
      });
    }

    watchFileStream(output, reply, pool, platformClient, session, async () => {
      for (const id of ids) {
        if ((await checkNodeAccess(pool, session.user, id, 'read')).node?.status !== 'active') return false;
      }
      return true;
    });

    reply.header('Content-Type', 'application/zip');
    reply.header('Content-Disposition', 'attachment; filename="SWHI-Files.zip"');
    zip.end();
    return reply.send(output);
  });
}
