import { FileVersionSummarySchema } from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import { checkNodeAccess } from '../auth/scope.js';
import { sendError } from '../auth/session.js';
import { checkVersionReadAccess } from '../auth/version-access.js';
import type { FileApiConfig } from '../config/env.js';
import { ApiErrorEnvelopeSchema } from '../schemas.js';
import { enterStorageActorContext } from '../storage/actor-context.js';
import { parseHttpRangeHeader, StorageError } from '../storage/adapter.js';
import { safeInlineMime } from '../storage/mime.js';
import type { FileRouteAdapters } from '../storage/registry.js';
import { resolveReadableTarget } from '../storage/resolve-readable.js';
import {
  recordContentAccessAudit,
  sendWatermarkedContentBuffer,
} from '../storage/watermarked-delivery.js';
import { encodeContentDisposition } from './files/shared.js';
import {
  InternalContentQuerySchema,
  parseInternalActorRolesHeader,
  requireInternalActor,
  type InternalVersionRow,
} from './internal-bridge-helpers.js';
import { requireProviderToken } from './providers.js';

export function registerInternalFileStreamRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  adapters: FileRouteAdapters
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const providerGuard = async (
    request: Parameters<typeof requireProviderToken>[0],
    reply: FastifyReply
  ) => {
    if (!requireProviderToken(request, reply, config)) return reply;
  };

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
      let extension: string;
      let mimeType: string;
      let etag: string | null;
      let adapterKind: string;
      let locationId: string;
      let externalFingerprint: string | null = null;
      let externalIdentity: string | null = null;
      let canDownload = true;
      let effectiveTier: 'full' | 'download_watermarked' | 'preview_only' | 'preview_only_timed' = 'full';
      let watermark = false;
      let watermarkText: string | null = null;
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
        extension = versionAccess.node.extension;
        mimeType = versionAccess.version.mime_type;
        etag = versionAccess.version.etag;
        adapterKind = versionAccess.node.location_adapter_kind;
        locationId = versionAccess.node.location_id;
        canDownload = versionAccess.canDownload;
        effectiveTier = versionAccess.effectiveTier;
        watermark = versionAccess.watermark;
        watermarkText = versionAccess.watermarkText;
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
        extension = access.node.extension;
        mimeType = access.node.mime_type;
        etag = access.node.etag;
        adapterKind = access.node.location_adapter_kind;
        locationId = access.node.location_id;
        externalFingerprint = access.node.external_fingerprint;
        externalIdentity = access.node.external_identity;
        canDownload = Boolean(access.effectiveActions?.has('download'));
        effectiveTier = access.effectiveTier ?? 'full';
        watermark = Boolean(access.watermark);
        watermarkText = access.watermarkText ?? null;
      }

      try {
        const readable = await resolveReadableTarget({
          db: pool,
          adapters,
          locationAdapterKind: adapterKind,
          locationId,
          storageKey,
          nodeId: request.params.id,
          versionId: request.query.versionId ?? null,
        });
        const adapter = readable.adapter;
        const targetKey = readable.storageKey;
        const st = await adapter.stat(targetKey);
        if (!st.exists) return sendError(reply, 410, 'VERSION_GONE', 'Underlying file object is missing', request.id);
        if (watermark && watermarkText) {
          recordContentAccessAudit(pool, {
            actorUserId: actor.id,
            actorLogin: actor.login,
            action: wantsDownload ? 'files.file.download' : 'files.file.preview',
            resourceId: request.params.id,
            versionId: request.query.versionId ?? null,
            requestId: request.id,
            accessTier: effectiveTier,
            watermark: true,
            watermarkText,
            via: [],
          });
          return sendWatermarkedContentBuffer({
            reply,
            requestId: request.id,
            openFullStream: async () =>
              (
                await adapter.openReadStream(
                  targetKey,
                  undefined,
                  externalFingerprint ? { fingerprint: externalFingerprint, identity: externalIdentity } : undefined
                )
              ).stream,
            fileName,
            extension,
            mimeType,
            sizeBytes: st.sizeBytes,
            wantsDownload,
            canDownload,
            accessTier: effectiveTier,
            watermarkText,
          });
        }
        const parsedRange = parseHttpRangeHeader(request.headers.range, st.sizeBytes);
        if (parsedRange === 'invalid') {
          reply.header('Content-Range', `bytes */${st.sizeBytes}`);
          return sendError(reply, 416, 'INVALID_RANGE', 'Requested range not satisfiable', request.id);
        }
        const readRes = await adapter.openReadStream(
          targetKey,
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
