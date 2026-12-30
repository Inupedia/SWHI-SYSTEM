import { randomUUID } from 'node:crypto';
import {
  buildFileAttachmentKey,
  FileAttachmentItemSchema,
  ProjectFileSpaceSchema,
  type FileAttachmentItem,
  type FileRef,
} from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import { sendError } from '../auth/session.js';
import type { FileApiConfig } from '../config/env.js';
import type { PlatformEventPublisher } from '@swhi/service-kit';
import type { FileEventBus } from '../events/node-events.js';
import { enqueueOutboxEvent, PostgresOutboxEventBus, type OutboxRecordRow } from '../events/outbox.js';
import { notifyProjectSpaceChanged } from '../events/platform-sync-forwarder.js';
import { ApiErrorEnvelopeSchema } from '../schemas.js';
import { StorageError } from '../storage/adapter.js';
import { enterStorageActorContext } from '../storage/actor-context.js';
import { sanitizeNodeName } from '../storage/mime.js';
import { ensureProjectFileSpace, getProjectFileSpace } from '../storage/project-spaces.js';
import { registerExternalRefByStorageKey } from '../storage/blobs.js';
import { resolveDestinationStorageBackend } from '../storage/destination-backend.js';
import { publishManagedUpload } from '../storage/publish-upload.js';
import type { FileRouteAdapters } from '../storage/registry.js';
import { createSubmissionHold, type VersionRetentionState } from '../storage/retention.js';
import { withFileTransaction } from '../storage/tree.js';
import { cleanPendingUpload, stageUpload } from '../storage/uploads.js';
import { extractWgOssId } from '../storage/wg-oss-adapter.js';
import {
  buildSyntheticSession,
  EnsureProjectSpaceBodySchema,
  InternalProjectSpaceQuerySchema,
  InternalResolveBatchBodySchema,
  InternalUploadQuerySchema,
  parseInternalActorRolesHeader,
  requireInternalActor,
  resolveSingleRefForActor,
  type InternalVersionRow,
} from './internal-bridge-helpers.js';
import { registerInternalCollaborationFileRoutes } from './internal-collaboration-routes.js';
import { registerInternalFileStreamRoutes } from './internal-file-streams.js';
import { registerInternalPermissionRoutes } from './internal-permissions.js';
import { registerInternalResourceAccessRoutes } from './internal-resource-access.js';
import { requireProviderToken } from './providers.js';

export function registerInternalBridgeRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  adapters: FileRouteAdapters,
  eventBus?: FileEventBus,
  eventPublisher?: PlatformEventPublisher
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  registerInternalCollaborationFileRoutes(app, pool, config, adapters);
  registerInternalPermissionRoutes(app, pool, config, eventPublisher);
  registerInternalResourceAccessRoutes(app, pool, config);
  registerInternalFileStreamRoutes(app, pool, config, adapters);
  const providerGuard = async (request: Parameters<typeof requireProviderToken>[0], reply: FastifyReply) => {
    if (!requireProviderToken(request, reply, config, ['production.management', 'platform'])) return reply;
  };

  typedApp.post(
    '/api/v1/internal/project-spaces/ensure',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        body: EnsureProjectSpaceBodySchema,
        response: { 200: ProjectFileSpaceSchema, 400: ApiErrorEnvelopeSchema, 401: ApiErrorEnvelopeSchema },
      },
      preValidation: providerGuard,
    },
    async (request, reply) => {
      const body = request.body;
      const actor = await requireInternalActor(pool, {
        userId: body.actorUserId,
        userLogin: body.actorLogin,
        userRoles: body.actorRoles,
      });
      if (!actor) return sendError(reply, 400, 'VALIDATION_ERROR', 'Valid actorUserId is required', request.id);
      const space = await withFileTransaction(pool, (db) =>
        ensureProjectFileSpace(db, {
          projectId: body.projectId,
          projectName: body.projectName,
          projectCode: body.projectCode,
          status: body.status,
          actor,
          memberUserIds: body.memberUserIds,
          memberRoles: body.memberRoles,
          isolateMembers: body.isolateMembers,
          category: body.category,
        })
      );
      void notifyProjectSpaceChanged(pool, eventPublisher, {
        projectId: body.projectId,
        actorUserId: actor.id,
        memberUserIds: body.memberUserIds,
      });
      return reply.code(200).send(space);
    }
  );

  typedApp.get(
    '/api/v1/internal/project-spaces/:projectId',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        params: z.object({ projectId: z.string().trim().min(1).max(128) }),
        querystring: InternalProjectSpaceQuerySchema,
        response: {
          200: ProjectFileSpaceSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: providerGuard,
    },
    async (request, reply) => {
      const actor = await requireInternalActor(pool, {
        userId: request.query.actorUserId,
        userLogin: request.query.actorLogin,
        userRoles: parseInternalActorRolesHeader(request.headers['x-swhi-actor-roles']),
      });
      if (!actor) return sendError(reply, 400, 'VALIDATION_ERROR', 'Valid actorUserId is required', request.id);
      const res = await getProjectFileSpace(pool, actor, request.params.projectId, request.query.category);
      if (res.status === 'not_found') return sendError(reply, 404, 'NOT_FOUND', 'Project file space not found', request.id);
      if (res.status === 'forbidden') return sendError(reply, 403, 'FORBIDDEN', 'Access denied to project file space', request.id);
      return reply.code(200).send(res.space);
    }
  );

  typedApp.post(
    '/api/v1/internal/references/resolve-batch',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        body: InternalResolveBatchBodySchema,
        response: {
          200: z.object({ items: z.array(FileAttachmentItemSchema) }),
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: providerGuard,
    },
    async (request, reply) => {
      const actor = await requireInternalActor(pool, {
        userId: request.body.actorUserId,
        userLogin: request.body.actorLogin,
        userRoles: request.body.actorRoles,
      });
      if (!actor) return sendError(reply, 400, 'VALIDATION_ERROR', 'Valid actorUserId is required', request.id);
      enterStorageActorContext({ userId: actor.id, userLogin: actor.login });
      const items = await Promise.all(
        request.body.refs.map((ref) => resolveSingleRefForActor(pool, adapters, actor, ref))
      );
      return reply.code(200).send({ items });
    }
  );

  typedApp.post(
    '/api/v1/internal/files/upload',
    {
      schema: { hide: true, tags: ['Internal'], querystring: InternalUploadQuerySchema },
      preValidation: providerGuard,
    },
    async (request, reply) => {
      const query = request.query;
      const actor = await requireInternalActor(pool, {
        userId: query.actorUserId,
        userLogin: query.actorLogin,
        userRoles: parseInternalActorRolesHeader(request.headers['x-swhi-actor-roles']),
      });
      if (!actor) return sendError(reply, 400, 'VALIDATION_ERROR', 'Valid actorUserId is required', request.id);

      let preLocationId = query.locationId ?? '';
      let preParentId: string | null = query.parentId ?? null;
      let preProjectSpace: Awaited<ReturnType<typeof ensureProjectFileSpace>> | undefined;
      if (query.projectId) {
        preProjectSpace = await withFileTransaction(pool, async (db) => {
          const existing = await getProjectFileSpace(db, actor, query.projectId!, query.category);
          return existing.status === 'ok'
            ? existing.space
            : ensureProjectFileSpace(db, {
                projectId: query.projectId!,
                projectName: query.projectName?.trim() || `项目 ${query.projectId}`,
                projectCode: query.projectCode,
                actor,
                category: query.category,
              });
        });
        preLocationId = preProjectSpace.locationId;
        preParentId = preProjectSpace.targetNodeId ?? preProjectSpace.rootNodeId;
      } else if (!preLocationId) {
        const personalLoc = await pool.query<{ id: string }>(
          `SELECT id FROM fs_locations WHERE category = 'personal' AND enabled = true ORDER BY sort_order ASC LIMIT 1`
        );
        preLocationId = personalLoc.rows[0]?.id ?? 'space.personal';
      }

      const uploadId = randomUUID();
      const { backend: targetBackend, adapter: targetAdapter } =
        await resolveDestinationStorageBackend(pool, adapters, {
          locationId: preLocationId,
          parentId: preParentId,
        });
      await pool.query('INSERT INTO fs_pending_uploads (id) VALUES ($1)', [uploadId]);

      const part = await request.file();
      if (!part) {
        await pool.query('DELETE FROM fs_pending_uploads WHERE id = $1', [uploadId]).catch(() => {});
        return sendError(reply, 400, 'NO_FILE', 'Multipart file field is required', request.id);
      }
      const cleanName = sanitizeNodeName(query.fileName?.trim() || part.filename);
      if (!cleanName) {
        part.file.resume();
        await pool.query('DELETE FROM fs_pending_uploads WHERE id = $1', [uploadId]).catch(() => {});
        return sendError(reply, 400, 'INVALID_FILENAME', 'Filename contains forbidden characters', request.id);
      }
      enterStorageActorContext({ userId: actor.id, userLogin: actor.login, uploadFileName: cleanName });
      const outboxRows: Array<OutboxRecordRow | null> = [];
      try {
        const stored = await stageUpload(pool, targetAdapter, part.file, config.maxUploadBytes, uploadId);
        if (part.file.truncated) {
          throw new StorageError('PAYLOAD_TOO_LARGE', 'File exceeds maximum upload size', 413);
        }

        const published = await withFileTransaction(pool, async (db) => {
          const locationId = preLocationId;
          const parentId = preParentId;
          const projectSpace = preProjectSpace;

          const nodeId = await publishManagedUpload(
            db,
            buildSyntheticSession(actor),
            uploadId,
            {
              locationId,
              parentId,
              conflict: 'keepBoth',
              name: cleanName,
              mime: part.mimetype,
              explicitBackendId: targetBackend?.id ?? null,
            },
            stored,
            request.id,
            outboxRows
          );
          if (!nodeId) return null;
          await db.query('DELETE FROM fs_pending_uploads WHERE id = $1', [uploadId]);

          const verRes = await db.query<InternalVersionRow>(
            `SELECT id, version, storage_key, size_bytes, mime_type, etag, retention_state, author_login, created_at
             FROM fs_file_versions WHERE node_id = $1 ORDER BY version DESC LIMIT 1 FOR UPDATE`,
            [nodeId]
          );
          const ver = verRes.rows[0]!;
          const nodeRes = await db.query<{ name: string; extension: string; mime_type: string }>(
            `SELECT name, extension, mime_type FROM fs_nodes WHERE id = $1`,
            [nodeId]
          );
          const nodeMeta = nodeRes.rows[0]!;

          let holdId: string | undefined;
          let holdExpiresAt: string | undefined;
          let retentionState: VersionRetentionState = ver.retention_state;
          let ref: FileRef;
          if (query.purpose === 'submission') {
            const staged = await createSubmissionHold(db, { nodeId, versionId: ver.id, actorUserId: actor.id });
            holdId = staged.hold.id;
            holdExpiresAt = staged.hold.expires_at.toISOString();
            retentionState = staged.retentionState;
            ref = { v: 1, resourceId: nodeId, revision: { mode: 'pinned', versionId: ver.id } };
            outboxRows.push(
              await enqueueOutboxEvent(db, {
                eventType: 'submission.held',
                locationId,
                parentId,
                nodeId,
                versionId: ver.id,
                action: 'submission.held',
                actorUserId: actor.id,
                visibility: {
                  locationCategory: query.projectId ? 'project' : 'personal',
                  ownerUserId: actor.id,
                  ownerLogin: actor.login,
                },
                payload: { holdId, holdExpiresAt, version: ver.version, retentionState },
              })
            );
          } else {
            ref = { v: 1, resourceId: nodeId, revision: { mode: 'latest' } };
          }

          const wgOssId = extractWgOssId(ver.storage_key);
          if (wgOssId) {
            await registerExternalRefByStorageKey(db, {
              storageKey: ver.storage_key,
              system: 'internal_bridge',
              externalId: wgOssId,
            }).catch(() => {});
          }
          const item: FileAttachmentItem = {
            key: buildFileAttachmentKey({ ref }),
            ref,
            ...(holdId ? { holdId } : {}),
            ...(holdExpiresAt ? { holdExpiresAt } : {}),
            ...(wgOssId ? { ossId: wgOssId, syncStatus: 'synced' as const } : {}),
            name: nodeMeta.name,
            mimeType: nodeMeta.mime_type,
            extension: nodeMeta.extension,
            sizeBytes: Number(ver.size_bytes),
            version: ver.version,
            versionId: ver.id,
            retentionState,
            accessibleViaRetention: false,
            status: 'available',
            updatedAt: ver.created_at.toISOString(),
            actions: ['open', 'preview', 'download', 'reveal', 'versions'],
          };
          return { item, projectSpace };
        });

        if (!published) {
          await cleanPendingUpload(pool, targetAdapter, uploadId).catch(() => {});
          return sendError(reply, 403, 'FORBIDDEN', 'Actor is not permitted to upload to target folder', request.id);
        }
        if (eventBus instanceof PostgresOutboxEventBus) {
          eventBus.dispatchCommittedRows(outboxRows);
        }
        return reply.code(201).send(published);
      } catch (err) {
        await cleanPendingUpload(pool, targetAdapter, uploadId).catch(() => {});
        if (err instanceof StorageError) {
          return sendError(reply, err.statusCode, err.code, err.message, request.id);
        }
        throw err;
      }
    }
  );
}
