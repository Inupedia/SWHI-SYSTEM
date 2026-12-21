import { randomUUID } from 'node:crypto';
import {
  buildFileAttachmentKey,
  FileAttachmentItemSchema,
  FileVersionSummarySchema,
  ProjectFileSpaceSchema,
  type FileAttachmentItem,
  type FileRef,
} from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import { checkNodeAccess } from '../auth/scope.js';
import { sendError } from '../auth/session.js';
import { checkVersionReadAccess } from '../auth/version-access.js';
import type { FileApiConfig } from '../config/env.js';
import type { FileEventBus } from '../events/node-events.js';
import { enqueueOutboxEvent, PostgresOutboxEventBus, type OutboxRecordRow } from '../events/outbox.js';
import { ApiErrorEnvelopeSchema } from '../schemas.js';
import { parseHttpRangeHeader, StorageError } from '../storage/adapter.js';
import { enterStorageActorContext } from '../storage/actor-context.js';
import { safeInlineMime, sanitizeNodeName } from '../storage/mime.js';
import { ensureProjectFileSpace, getProjectFileSpace } from '../storage/project-spaces.js';
import { publishManagedUpload } from '../storage/publish-upload.js';
import { resolveAdapter, type FileRouteAdapters } from '../storage/registry.js';
import { createSubmissionHold, type VersionRetentionState } from '../storage/retention.js';
import { withFileTransaction } from '../storage/tree.js';
import { cleanPendingUpload, stageUpload } from '../storage/uploads.js';
import { extractWgOssId } from '../storage/wg-oss-adapter.js';
import { encodeContentDisposition } from './files/shared.js';
import {
  buildSyntheticSession,
  EnsureProjectSpaceBodySchema,
  InternalContentQuerySchema,
  InternalProjectSpaceQuerySchema,
  InternalResolveBatchBodySchema,
  InternalUploadQuerySchema,
  parseInternalActorRolesHeader,
  requireInternalActor,
  resolveSingleRefForActor,
  type InternalVersionRow,
} from './internal-bridge-helpers.js';
import { registerInternalCollaborationFileRoutes } from './internal-collaboration-routes.js';
import { requireProviderToken } from './providers.js';

export function registerInternalBridgeRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  adapters: FileRouteAdapters,
  eventBus?: FileEventBus
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  registerInternalCollaborationFileRoutes(app, pool, config, adapters);
  const providerGuard = async (request: Parameters<typeof requireProviderToken>[0], reply: FastifyReply) => {
    if (!requireProviderToken(request, reply, config)) return reply;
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
          isolateMembers: body.isolateMembers,
          category: body.category,
        })
      );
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

      const part = await request.file();
      if (!part) return sendError(reply, 400, 'NO_FILE', 'Multipart file field is required', request.id);
      const cleanName = sanitizeNodeName(query.fileName?.trim() || part.filename);
      if (!cleanName) {
        part.file.resume();
        return sendError(reply, 400, 'INVALID_FILENAME', 'Filename contains forbidden characters', request.id);
      }

      const uploadId = randomUUID();
      enterStorageActorContext({ userId: actor.id, userLogin: actor.login, uploadFileName: cleanName });
      await pool.query('INSERT INTO fs_pending_uploads (id) VALUES ($1)', [uploadId]);
      const outboxRows: Array<OutboxRecordRow | null> = [];
      try {
        const stored = await stageUpload(pool, adapters.managed, part.file, config.maxUploadBytes, uploadId);
        if (part.file.truncated) {
          throw new StorageError('PAYLOAD_TOO_LARGE', 'File exceeds maximum upload size', 413);
        }

        const published = await withFileTransaction(pool, async (db) => {
          let locationId = query.locationId ?? '';
          let parentId: string | null = query.parentId ?? null;
          let projectSpace = undefined;

          if (query.projectId) {
            const existing = await getProjectFileSpace(db, actor, query.projectId, query.category);
            projectSpace =
              existing.status === 'ok'
                ? existing.space
                : await ensureProjectFileSpace(db, {
                    projectId: query.projectId,
                    projectName: query.projectName?.trim() || `项目 ${query.projectId}`,
                    projectCode: query.projectCode,
                    actor,
                    category: query.category,
                  });
            locationId = projectSpace.locationId;
            parentId = projectSpace.targetNodeId ?? projectSpace.rootNodeId;
          } else if (!locationId) {
            const personalLoc = await db.query<{ id: string }>(
              `SELECT id FROM fs_locations WHERE category = 'personal' AND enabled = true ORDER BY sort_order ASC LIMIT 1`
            );
            locationId = personalLoc.rows[0]?.id ?? 'space.personal';
          }

          const nodeId = await publishManagedUpload(
            db,
            buildSyntheticSession(actor),
            uploadId,
            { locationId, parentId, conflict: 'keepBoth', name: cleanName, mime: part.mimetype },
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
          await cleanPendingUpload(pool, adapters.managed, uploadId).catch(() => {});
          return sendError(reply, 403, 'FORBIDDEN', 'Actor is not permitted to upload to target folder', request.id);
        }
        if (eventBus instanceof PostgresOutboxEventBus) {
          eventBus.dispatchCommittedRows(outboxRows);
        }
        return reply.code(201).send(published);
      } catch (err) {
        await cleanPendingUpload(pool, adapters.managed, uploadId).catch(() => {});
        if (err instanceof StorageError) {
          return sendError(reply, err.statusCode, err.code, err.message, request.id);
        }
        throw err;
      }
    }
  );

  typedApp.get(
    '/api/v1/internal/files/:id/versions',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        params: z.object({ id: z.string().uuid() }),
        querystring: z.object({
          actorUserId: z.string().uuid(),
          actorLogin: z.string().trim().max(120).optional(),
        }),
        response: {
          200: z.object({ versions: z.array(FileVersionSummarySchema) }),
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
      const access = await checkNodeAccess(pool, actor, request.params.id, 'read', { allowTrash: false });
      if (!access.allowed || !access.node) {
        return sendError(
          reply,
          access.reason === 'NOT_FOUND' ? 404 : 403,
          access.reason ?? 'FORBIDDEN',
          access.reason === 'NOT_FOUND' ? 'File not found' : 'Access denied',
          request.id
        );
      }
      const { rows } = await pool.query<InternalVersionRow>(
        `SELECT id, version, storage_key, size_bytes, mime_type, etag, retention_state, author_login, created_at
         FROM fs_file_versions WHERE node_id = $1 ORDER BY version DESC`,
        [request.params.id]
      );
      return reply.code(200).send({
        versions: rows.map((row) => ({
          versionId: row.id,
          version: row.version,
          sizeBytes: Number(row.size_bytes),
          mimeType: row.mime_type,
          etag: row.etag,
          retentionState: row.retention_state,
          ...(row.author_login ? { authorLogin: row.author_login } : {}),
          createdAt: row.created_at.toISOString(),
        })),
      });
    }
  );

  typedApp.get(
    '/api/v1/internal/files/:id/content',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        params: z.object({ id: z.string().uuid() }),
        querystring: InternalContentQuerySchema,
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
      enterStorageActorContext({ userId: actor.id, userLogin: actor.login });

      let storageKey: string;
      let fileName: string;
      let mimeType: string;
      let etag: string | null;
      let adapterKind: string;
      let locationId: string;
      let externalFingerprint: string | null = null;
      let externalIdentity: string | null = null;
      const wantsDownload = request.query.download === '1';

      if (request.query.versionId) {
        const versionAccess = await checkVersionReadAccess(pool, actor, request.params.id, request.query.versionId);
        if (!versionAccess.allowed) {
          const status =
            versionAccess.reason === 'VERSION_GONE' ? 410 : versionAccess.reason === 'NOT_FOUND' ? 404 : 403;
          return sendError(reply, status, versionAccess.reason, 'Cannot read requested file version', request.id);
        }
        if (wantsDownload && !versionAccess.canDownload) {
          return sendError(reply, 403, 'FORBIDDEN', 'Download permission denied for this file', request.id);
        }
        if (!wantsDownload && !versionAccess.canPreview) {
          return sendError(reply, 403, 'FORBIDDEN', 'Preview permission denied for this file', request.id);
        }
        storageKey = versionAccess.version.storage_key;
        fileName = versionAccess.node.name;
        mimeType = versionAccess.version.mime_type;
        etag = versionAccess.version.etag;
        adapterKind = versionAccess.node.location_adapter_kind;
        locationId = versionAccess.node.location_id;
      } else {
        const requiredAction = wantsDownload ? 'download' : 'preview';
        const access = await checkNodeAccess(pool, actor, request.params.id, requiredAction, { allowTrash: false });
        if (!access.allowed || !access.node || access.node.kind !== 'file' || !access.node.storage_key) {
          return sendError(
            reply,
            access.reason === 'NOT_FOUND' ? 404 : 403,
            access.reason ?? 'FORBIDDEN',
            wantsDownload ? 'Download permission denied for this file' : 'Cannot read requested file',
            request.id
          );
        }
        storageKey = access.node.storage_key;
        fileName = access.node.name;
        mimeType = access.node.mime_type;
        etag = access.node.etag;
        adapterKind = access.node.location_adapter_kind;
        locationId = access.node.location_id;
        externalFingerprint = access.node.external_fingerprint;
        externalIdentity = access.node.external_identity;
      }

      try {
        const adapter = resolveAdapter(adapterKind, locationId, adapters);
        const st = await adapter.stat(storageKey);
        if (!st.exists) return sendError(reply, 410, 'VERSION_GONE', 'Underlying file object is missing', request.id);
        const parsedRange = parseHttpRangeHeader(request.headers.range, st.sizeBytes);
        if (parsedRange === 'invalid') {
          reply.header('Content-Range', `bytes */${st.sizeBytes}`);
          return sendError(reply, 416, 'INVALID_RANGE', 'Requested range not satisfiable', request.id);
        }
        const readRes = await adapter.openReadStream(
          storageKey,
          parsedRange ?? undefined,
          externalFingerprint ? { fingerprint: externalFingerprint, identity: externalIdentity } : undefined
        );
        const inlineMime = wantsDownload ? null : safeInlineMime(fileName, mimeType);
        const disposition = inlineMime ? 'inline' : 'attachment';
        reply.header('Content-Type', inlineMime ?? 'application/octet-stream');
        reply.header('Accept-Ranges', 'bytes');
        reply.header('X-Content-Type-Options', 'nosniff');
        reply.header('Content-Disposition', encodeContentDisposition(disposition, fileName));
        if (etag) reply.header('ETag', etag);

        if (readRes.isPartial) {
          reply.code(206);
          reply.header('Content-Range', `bytes ${readRes.start}-${readRes.end}/${readRes.totalSize}`);
          reply.header('Content-Length', String(readRes.end - readRes.start + 1));
        } else {
          reply.code(200);
          reply.header('Content-Length', String(readRes.totalSize));
        }
        return reply.send(readRes.stream);
      } catch (err) {
        if (err instanceof StorageError) {
          if (err.code === 'NOT_FOUND' && request.query.versionId) {
            return sendError(reply, 410, 'VERSION_GONE', 'Requested file version content is missing from storage', request.id);
          }
          return sendError(reply, err.statusCode, err.code, err.message, request.id);
        }
        throw err;
      }
    }
  );
}
