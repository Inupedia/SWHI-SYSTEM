import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { FileApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { requireFileSession, sendError, verifyTrustedOrigin, watchFileStream } from '../auth/session.js';
import { ArchiveError, checkArchiveRoots, createArchiveStream, listArchiveEntries } from '../storage/archive-writer.js';
import { sanitizeNodeName } from '../storage/mime.js';
import type { FileRouteAdapters } from '../storage/registry.js';
import { getUploadDestination, publishManagedUpload } from '../storage/publish-upload.js';
import { withFileTransaction } from '../storage/tree.js';
import { cleanPendingUpload, stageUpload } from '../storage/uploads.js';
import { StorageError } from '../storage/adapter.js';
import type { TrackDownload } from './downloads.js';

const ArchiveIds = z.array(z.uuid()).min(1).max(100).transform((ids) => [...new Set(ids)]);
const ArchiveQuery = z.object({
  ids: z.string().max(3800).transform((ids) => ids.split(',')).pipe(ArchiveIds),
  transfer: z.uuid().optional(),
});
const ArchiveDestination = z.object({
  ids: ArchiveIds, locationId: z.string().min(1).max(80), parentId: z.uuid().nullable(),
  name: z.string().max(200).regex(/\.zip$/i), conflict: z.enum(['fail', 'keepBoth']).default('fail'),
});

function reportArchiveError(reply: FastifyReply, requestId: string, error: unknown) {
  if (error instanceof ArchiveError || error instanceof StorageError) {
    return sendError(reply, error.statusCode, error.code, error.message, requestId);
  }
  throw error;
}

export function registerArchiveRoutes(
  app: FastifyInstance, pool: Pool, config: FileApiConfig, platformClient: PlatformAuthClient, adapters: FileRouteAdapters,
  trackDownload: TrackDownload,
): void {
  app.get('/api/v1/files/archive', async (request, reply) => {
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;
    const parsed = ArchiveQuery.safeParse(request.query);
    if (!parsed.success) return sendError(reply, 400, 'VALIDATION_ERROR', 'Select up to 100 project roots', request.id);

    const { ids, transfer } = parsed.data;
    const tracked = trackDownload(transfer, session.id, { kind: 'archive', ids }, request, reply);
    if (!tracked) return;
    try {
      const entries = await listArchiveEntries(pool, session.user, ids);
      const output = createArchiveStream(pool, session.user, adapters, entries, false);
      watchFileStream(output, reply, pool, platformClient, session, () => checkArchiveRoots(pool, session.user, ids));
      reply.header('Content-Type', 'application/zip');
      reply.header('Content-Disposition', 'attachment; filename="SWHI-Files.zip"');
      return reply.send(tracked.stream(output, null));
    } catch (error) {
      return reportArchiveError(reply, request.id, error);
    }
  });

  app.post('/api/v1/files/archive', async (request, reply) => {
    if (!verifyTrustedOrigin(request, reply, config)) return;
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;
    const input = ArchiveDestination.safeParse(request.body);
    const name = input.success && sanitizeNodeName(input.data.name);
    if (!input.success || !name) return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid archive destination', request.id);
    const { ids } = input.data;
    const id = randomUUID();
    const leased = await withFileTransaction(pool, async (db) => {
      if (!(await getUploadDestination(db, session, input.data))) return false;
      await db.query('INSERT INTO fs_pending_uploads (id) VALUES ($1)', [id]);
      return true;
    });
    if (!leased) return sendError(reply, 403, 'FORBIDDEN', 'Destination cannot accept the archive', request.id);

    try {
      const entries = await listArchiveEntries(pool, session.user, ids);
      const output = createArchiveStream(pool, session.user, adapters, entries, true);
      const close = () => output.destroy();
      reply.raw.once('close', close);
      watchFileStream(output, reply, pool, platformClient, session, () => checkArchiveRoots(pool, session.user, ids));
      let object;
      try {
        object = await stageUpload(pool, adapters.managed, output, config.maxUploadBytes, id);
      } finally {
        reply.raw.removeListener('close', close);
      }
      if (!(await requireFileSession(request, reply, pool, config, platformClient))) return;
      if (!(await checkArchiveRoots(pool, session.user, ids))) {
        return sendError(reply, 403, 'FORBIDDEN', 'Archive source permissions changed', request.id);
      }
      const nodeId = await withFileTransaction(pool, async (db) => {
        if (!(await db.query('SELECT id FROM fs_pending_uploads WHERE id = $1 FOR UPDATE', [id])).rowCount) return null;
        const saved = await publishManagedUpload(db, session, id, { ...input.data, name, mime: 'application/zip' }, object, request.id);
        if (saved) await db.query('DELETE FROM fs_pending_uploads WHERE id = $1', [id]);
        return saved;
      });
      if (!nodeId) return sendError(reply, 403, 'FORBIDDEN', 'Destination cannot accept the archive', request.id);
      return reply.code(201).send({ nodeId });
    } catch (error) {
      return reportArchiveError(reply, request.id, error);
    } finally {
      await cleanPendingUpload(pool, adapters.managed, id)
        .catch((error: unknown) => request.log.warn({ err: error }, 'Could not clean up the pending archive'));
    }
  });
}
