import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { FileApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { createFileSessionGuard, requireFileSession, sendError, watchFileStream } from '../auth/session.js';
import type { FileEventBus } from '../events/node-events.js';
import {
  ApiErrorEnvelopeSchema,
  ArchiveDownloadQuerySchema,
  CreateArchiveBodySchema,
  CreateArchiveResponseSchema,
} from '../schemas.js';
import { ArchiveError, checkArchiveRoots, createArchiveStream, listArchiveEntries } from '../storage/archive-writer.js';
import { resolveDestinationStorageBackend } from '../storage/destination-backend.js';
import { sanitizeNodeName } from '../storage/mime.js';
import type { FileRouteAdapters } from '../storage/registry.js';
import { getUploadDestination, publishManagedUpload } from '../storage/publish-upload.js';
import { withFileTransaction } from '../storage/tree.js';
import { cleanPendingUpload, stageUpload } from '../storage/uploads.js';
import { setCurrentUploadFileName } from '../storage/actor-context.js';
import { StorageError } from '../storage/adapter.js';
import type { TrackDownload } from './downloads.js';

function reportArchiveError(reply: FastifyReply, requestId: string, error: unknown) {
  if (error instanceof ArchiveError || error instanceof StorageError) {
    return sendError(reply, error.statusCode, error.code, error.message, requestId);
  }
  throw error;
}

export function registerArchiveRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient,
  adapters: FileRouteAdapters,
  trackDownload: TrackDownload,
  eventBus?: FileEventBus
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireReadSession = createFileSessionGuard(pool, config, platformClient);
  const requireMutationSession = createFileSessionGuard(pool, config, platformClient, {
    requireTrustedOrigin: true,
  });

  // Streaming ZIP archive download (non-JSON 200 application/zip stream enriched in OpenAPI transformObject)
  typedApp.get(
    '/api/v1/files/archive',
    {
      schema: {
        tags: ['Archives'],
        summary: 'Stream a ZIP archive containing up to 100 selected files or folders',
        operationId: 'downloadArchive',
        security: [{ sessionCookie: [] }],
        querystring: ArchiveDownloadQuerySchema,
        response: {
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          410: ApiErrorEnvelopeSchema,
          413: ApiErrorEnvelopeSchema,
          422: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireReadSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;

      const { ids, transfer } = request.query;
      const tracked = trackDownload(transfer, session.id, { kind: 'archive', ids }, request, reply);
      if (!tracked) return;
      try {
        const entries = await listArchiveEntries(pool, session.user, ids);
        const output = createArchiveStream(pool, session.user, adapters, entries, false);
        watchFileStream(output, reply, pool, platformClient, session, () => checkArchiveRoots(pool, session.user, ids));
        const streamReply: FastifyReply = reply;
        streamReply.header('Content-Type', 'application/zip');
        streamReply.header('Content-Disposition', 'attachment; filename="SWHI-Files.zip"');
        return streamReply.send(tracked.stream(output, null));
      } catch (error) {
        return reportArchiveError(reply, request.id, error);
      }
    }
  );

  typedApp.post(
    '/api/v1/files/archive',
    {
      schema: {
        tags: ['Archives'],
        summary: 'Create a ZIP archive from selected nodes and store it in a managed folder',
        operationId: 'createArchiveFile',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: CreateArchiveBodySchema,
        response: {
          201: CreateArchiveResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          410: ApiErrorEnvelopeSchema,
          413: ApiErrorEnvelopeSchema,
          422: ApiErrorEnvelopeSchema,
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
      if (!name) return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid archive destination', request.id);
      const { ids } = input;
      const id = randomUUID();
      let destinationCategory = 'personal';
      const leased = await withFileTransaction(pool, async (db) => {
        const dest = await getUploadDestination(db, session, input);
        if (!dest) return false;
        destinationCategory = dest.category;
        await db.query('INSERT INTO fs_pending_uploads (id) VALUES ($1)', [id]);
        return true;
      });
      if (!leased) return sendError(reply, 403, 'FORBIDDEN', 'Destination cannot accept the archive', request.id);
      const { backend: destBackend, adapter: destAdapter } = await resolveDestinationStorageBackend(
        pool,
        adapters,
        {
          locationId: input.locationId,
          parentId: input.parentId,
        }
      );

      try {
        const entries = await listArchiveEntries(pool, session.user, ids);
        const output = createArchiveStream(pool, session.user, adapters, entries, true);
        const close = () => output.destroy();
        reply.raw.once('close', close);
        watchFileStream(output, reply, pool, platformClient, session, () => checkArchiveRoots(pool, session.user, ids));
        let object;
        try {
          setCurrentUploadFileName(name);
          object = await stageUpload(pool, destAdapter, output, config.maxUploadBytes, id);
        } finally {
          reply.raw.removeListener('close', close);
        }
        if (!(await requireFileSession(request, reply, pool, config, platformClient))) return;
        if (!(await checkArchiveRoots(pool, session.user, ids))) {
          return sendError(reply, 403, 'FORBIDDEN', 'Archive source permissions changed', request.id);
        }
        const nodeId = await withFileTransaction(pool, async (db) => {
          if (!(await db.query('SELECT id FROM fs_pending_uploads WHERE id = $1 FOR UPDATE', [id])).rowCount) return null;
          const saved = await publishManagedUpload(
            db,
            session,
            id,
            {
              ...input,
              name,
              mime: 'application/zip',
              quota: config,
              explicitBackendId: destBackend?.id ?? null,
            },
            object,
            request.id
          );
          if (saved) await db.query('DELETE FROM fs_pending_uploads WHERE id = $1', [id]);
          return saved;
        });
        if (!nodeId) return sendError(reply, 403, 'FORBIDDEN', 'Destination cannot accept the archive', request.id);
        eventBus?.publish({
          type: 'node.changed',
          locationId: input.locationId,
          parentId: input.parentId,
          nodeId,
          action: 'archive.create',
          at: new Date().toISOString(),
          visibility: {
            locationCategory: destinationCategory,
            ownerUserId: session.user.id,
            ownerLogin: session.user.login,
          },
        });
        return reply.code(201).send({ nodeId });
      } catch (error) {
        return reportArchiveError(reply, request.id, error);
      } finally {
        await cleanPendingUpload(pool, destAdapter, id).catch((error: unknown) =>
          request.log.warn({ err: error }, 'Could not clean up the pending archive')
        );
      }
    }
  );
}
