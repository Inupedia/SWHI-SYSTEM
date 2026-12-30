import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { checkNodeAccess } from '../auth/scope.js';
import { createFileSessionGuard, requireFileSession, sendError } from '../auth/session.js';
import type { FileEventBus } from '../events/node-events.js';
import type { FileApiConfig } from '../config/env.js';
import {
  ApiErrorEnvelopeSchema,
  ExtractZipBodySchema,
  ExtractZipResponseSchema,
  NodeIdParamsSchema,
} from '../schemas.js';
import { StorageError, type StoredObjectResult } from '../storage/adapter.js';
import { openZipDirectory, openZipFileEntry } from '../storage/archive-reader.js';
import { ArchiveError } from '../storage/archive-writer.js';
import { acquireOrCreateManagedBlob } from '../storage/blobs.js';
import {
  assertDestinationStorageQuotas,
  resolveDestinationStorageBackend,
} from '../storage/destination-backend.js';
import { extractExtension, inferMimeType, sanitizeNodeName } from '../storage/mime.js';
import { getUploadDestination } from '../storage/publish-upload.js';
import type { FileRouteAdapters } from '../storage/registry.js';
import { resolveReadableTarget } from '../storage/resolve-readable.js';
import { availableSiblingName, lockFileLocation, withFileTransaction } from '../storage/tree.js';
import { cleanPendingUpload, stageUpload } from '../storage/uploads.js';
import { setCurrentUploadFileName } from '../storage/actor-context.js';

export function registerZipExtraction(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platform: PlatformAuthClient,
  adapters: FileRouteAdapters,
  eventBus?: FileEventBus
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireMutationSession = createFileSessionGuard(pool, config, platform, {
    requireTrustedOrigin: true,
  });
  let extracting = 0;

  typedApp.post(
    '/api/v1/files/:id/extract',
    {
      schema: {
        tags: ['Archives'],
        summary: 'Extract a ZIP archive node into a managed destination folder',
        operationId: 'extractZipArchive',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: NodeIdParamsSchema,
        body: ExtractZipBodySchema,
        response: {
          201: ExtractZipResponseSchema,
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
          429: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
          504: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireMutationSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const { id } = request.params;
      const destination = request.body;
      const name = sanitizeNodeName(destination.name);
      if (!name) {
        return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid ZIP destination', request.id);
      }

      const access = await checkNodeAccess(pool, session.user, id, 'read');
      const node = access.node;
      if (
        (node?.status !== 'active' && node?.status !== 'detached') ||
        node.kind !== 'file' ||
        !node.storage_key
      ) {
        return sendError(
          reply,
          access.reason === 'FORBIDDEN' ? 403 : 404,
          access.reason ?? 'NOT_FOUND',
          'ZIP source is unavailable',
          request.id
        );
      }
      if (extractExtension(node.name) !== 'zip') {
        return sendError(reply, 415, 'NOT_SUPPORTED', 'Select a ZIP file', request.id);
      }
      if (!(await withFileTransaction(pool, (db) => getUploadDestination(db, session, destination)))) {
        return sendError(reply, 403, 'FORBIDDEN', 'Destination cannot accept extracted files', request.id);
      }
      if (extracting >= 2) {
        return sendError(reply, 429, 'EXTRACTION_BUSY', 'Two ZIP extractions are already in progress', request.id);
      }
      extracting += 1;

      const { backend: destBackend, adapter: destAdapter } = await resolveDestinationStorageBackend(
        pool,
        adapters,
        {
          locationId: destination.locationId,
          parentId: destination.parentId,
        }
      );
      const controller = new AbortController();
      const timeout = AbortSignal.timeout(270_000);
      const signal = AbortSignal.any([controller.signal, timeout]);
      const cancel = () => controller.abort();
      reply.raw.once('close', cancel);
      const staged = new Map<string, StoredObjectResult>();
      const attempted = new Set<string>();
      let leaseIds: string[] = [];
      let published = false;
      try {
        const readable = await resolveReadableTarget({
          db: pool,
          adapters,
          locationAdapterKind: node.location_adapter_kind,
          locationId: node.location_id,
          storageKey: node.storage_key,
          nodeId: node.id,
          versionId: node.current_version_id ?? null,
        });
        const storage = readable.adapter;
        const stat = await storage.stat(readable.storageKey);
        if (!stat.exists) return sendError(reply, 404, 'RESOURCE_MISSING', 'ZIP is no longer on disk', request.id);
        if (stat.sizeBytes > config.maxUploadBytes) {
          return sendError(reply, 413, 'ARCHIVE_TOO_LARGE', 'ZIP exceeds the file size limit', request.id);
        }
        const { zip, entries } = await openZipDirectory(
          {
            adapter: storage,
            key: readable.storageKey,
            fingerprint: node.external_fingerprint ?? undefined,
            identity: node.external_identity,
          },
          stat.sizeBytes,
          config.maxUploadBytes,
          signal
        );
        try {
          const totalUncompressedBytes = entries.reduce(
            (sum, entry) => sum + (entry.file?.uncompressedSize ?? 0),
            0
          );
          if (totalUncompressedBytes > 0) {
            await withFileTransaction(pool, async (db) => {
              const dest = await getUploadDestination(db, session, destination);
              if (dest) {
                await assertDestinationStorageQuotas(db, config, {
                  locationId: destination.locationId,
                  parentId: destination.parentId,
                  locationCategory: dest.category,
                  ownerUserId: session.user.id,
                  incomingBytes: totalUncompressedBytes,
                });
              }
            });
          }
          leaseIds = entries.flatMap((entry) => (entry.file ? [entry.id] : []));
          if (leaseIds.length) {
            await pool.query('INSERT INTO fs_pending_uploads (id) SELECT unnest($1::uuid[])', [leaseIds]);
          }
          for (const entry of entries) {
            if (!entry.file) continue;
            signal.throwIfAborted();
            const source = await openZipFileEntry(zip, entry.file, signal);
            attempted.add(entry.id);
            setCurrentUploadFileName(entry.name);
            staged.set(
              entry.id,
              await stageUpload(pool, destAdapter, source, entry.file.uncompressedSize, entry.id)
            );
          }
        } finally {
          zip.close();
        }

        signal.throwIfAborted();
        if (!(await requireFileSession(request, reply, pool, config, platform))) return;
        const current = await checkNodeAccess(pool, session.user, id, 'read');
        if (
          (current.node?.status !== 'active' && current.node?.status !== 'detached') ||
          current.node.storage_key !== node.storage_key ||
          current.node.external_fingerprint !== node.external_fingerprint ||
          current.node.etag !== node.etag
        ) {
          return sendError(
            reply,
            409,
            'RESOURCE_CHANGED',
            'ZIP content or permissions changed during extraction',
            request.id
          );
        }
        const rootId = randomUUID();
        let extractedCategory = 'personal';
        const saved = await withFileTransaction(pool, async (db) => {
          await lockFileLocation(db, destination.locationId);
          const target = await getUploadDestination(db, session, destination);
          if (!target) return false;
          extractedCategory = target.category;
          const publishedBytes = [...staged.values()].reduce((sum, item) => sum + item.sizeBytes, 0);
          await assertDestinationStorageQuotas(db, config, {
            locationId: destination.locationId,
            parentId: destination.parentId,
            locationCategory: target.category,
            ownerUserId: session.user.id,
            incomingBytes: publishedBytes,
          });
          const leases = await db.query(
            'SELECT id FROM fs_pending_uploads WHERE id = ANY($1::uuid[]) FOR UPDATE',
            [leaseIds]
          );
          if (leases.rowCount !== leaseIds.length) {
            throw new ArchiveError('UPLOAD_EXPIRED', 'Extracted files have expired', 409);
          }
          const effectiveKeys = new Map<string, string>();
          if (destBackend) {
            for (const [entryId, file] of staged.entries()) {
              const acquired = await acquireOrCreateManagedBlob(db, {
                backendId: destBackend.id,
                storageKey: file.storageKey,
                sha256: file.sha256,
                sizeBytes: file.sizeBytes,
              });
              effectiveKeys.set(entryId, acquired.blob.storageKey);
            }
          }
          const rootName =
            destination.conflict === 'keepBoth'
              ? await availableSiblingName(
                  db,
                  {
                    ...destination,
                    owner:
                      target.category === 'personal'
                        ? { userId: session.user.id, login: session.user.login }
                        : null,
                  },
                  name,
                  false
                )
              : name;
          const rootPath = `${target.parentPath}/${rootName}`;
          const records = [
            { id: rootId, name: rootName, parent_id: destination.parentId, virtual_path: rootPath, kind: 'folder' },
            ...entries.map((entry) => {
              const file = staged.get(entry.id);
              return {
                id: entry.id,
                name: entry.name,
                parent_id: entry.parent?.id ?? rootId,
                virtual_path: `${rootPath}/${entry.path}`,
                kind: file ? 'file' : 'folder',
                mime_type: file ? inferMimeType(entry.name) : undefined,
                extension: file ? extractExtension(entry.name) : undefined,
                storage_key: file ? (effectiveKeys.get(entry.id) ?? file.storageKey) : undefined,
                size_bytes: file?.sizeBytes,
                sha256: file?.sha256,
                etag: file?.etag,
              };
            }),
          ];
          await db.query(
            `INSERT INTO fs_nodes (id, location_id, parent_id, kind, name, virtual_path, storage_key,
               mime_type, extension, size_bytes, sha256, etag, owner_login, owner_user_id)
             SELECT id, $2, parent_id, kind, name, virtual_path, storage_key, coalesce(mime_type, 'inode/directory'),
                    coalesce(extension, ''), coalesce(size_bytes, 0), sha256, etag, $3, $4::uuid
             FROM jsonb_to_recordset($1::jsonb) AS r(id uuid, parent_id uuid, kind text, name text, virtual_path text,
                   storage_key text, mime_type text, extension text, size_bytes bigint, sha256 text, etag text)`,
            [JSON.stringify(records), destination.locationId, session.user.login, session.user.id]
          );
          await db.query('DELETE FROM fs_pending_uploads WHERE id = ANY($1::uuid[])', [leaseIds]);
          await db.query(
            `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
             VALUES ($1,$2,'files.archive.extract','folder',$3,'success',$4,$5)`,
            [session.user.id, session.user.login, rootId, request.id, JSON.stringify({ archiveId: id, entries: entries.length })]
          );
          return true;
        });
        if (!saved) {
          return sendError(reply, 403, 'FORBIDDEN', 'Destination cannot accept extracted files', request.id);
        }
        published = true;
        eventBus?.publish({
          type: 'node.changed',
          locationId: destination.locationId,
          parentId: destination.parentId,
          nodeId: rootId,
          action: 'archive.extract',
          at: new Date().toISOString(),
          visibility: {
            locationCategory: extractedCategory,
            ownerUserId: session.user.id,
            ownerLogin: session.user.login,
          },
        });
        return reply.code(201).send({ nodeId: rootId, entries: entries.length });
      } catch (error) {
        if (controller.signal.aborted) return;
        if (timeout.aborted) {
          return sendError(reply, 504, 'EXTRACTION_TIMEOUT', 'ZIP extraction took too long', request.id);
        }
        if (error instanceof ArchiveError || error instanceof StorageError) {
          return sendError(reply, error.statusCode, error.code, error.message, request.id);
        }
        throw error;
      } finally {
        reply.raw.removeListener('close', cancel);
        extracting -= 1;
        if (!published && leaseIds.length) {
          const unstarted = leaseIds.filter((leaseId) => !attempted.has(leaseId));
          if (unstarted.length) {
            await pool
              .query('DELETE FROM fs_pending_uploads WHERE id = ANY($1::uuid[])', [unstarted])
              .catch((err: unknown) => request.log.warn({ err }, 'Could not clear unused extraction leases'));
          }
          for (const leaseId of attempted) {
            await cleanPendingUpload(pool, destAdapter, leaseId).catch((err: unknown) =>
              request.log.warn({ err }, 'Could not clear a pending ZIP entry')
            );
          }
        }
      }
    }
  );
}
