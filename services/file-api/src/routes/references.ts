import type { FastifyInstance, FastifyReply } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { FileApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import {
  checkNodeAccess,
  ownsPersonalNode,
  type FileActor,
} from '../auth/scope.js';
import {
  createFileSessionGuard,
  requireFileSession,
  sendError,
  watchFileStream,
} from '../auth/session.js';
import { runIdempotentJson } from '../http/idempotency.js';
import {
  ApiErrorEnvelopeSchema,
  CreateInternalLinkBodySchema,
  CreateInternalLinkResponseSchema,
  CreateReferenceBodySchema,
  CreateReferenceResponseSchema,
  DeleteInternalLinkParamsSchema,
  DeleteInternalLinkQuerySchema,
  DeleteInternalLinkResponseSchema,
  FileVersionContentParamsSchema,
  FileVersionContentQuerySchema,
  ResolveReferenceBodySchema,
  ResolveReferenceResponseSchema,
  ResourceLinksParamsSchema,
  ResourceLinksQuerySchema,
  ResourceLinksResponseSchema,
} from '../schemas.js';
import { parseHttpRangeHeader, StorageError } from '../storage/adapter.js';
import { safeInlineMime } from '../storage/mime.js';
import { resolveAdapter, type FileRouteAdapters } from '../storage/registry.js';
import { lockNodeLocation, withFileTransaction } from '../storage/tree.js';
import { encodeContentDisposition } from './files.js';
import { inferPreviewRepresentation } from './previews.js';
import { requireProviderToken, resolveProviderActor, toFileActor } from './providers.js';

interface VersionRow {
  id: string;
  version: number;
  storage_key: string;
  size_bytes: string;
  sha256: string | null;
  etag: string | null;
  mime_type: string;
  retention_state: 'standard' | 'pinned_submission' | 'archived';
  created_at: Date;
}

interface ResourceLinkRow {
  id: string;
  node_id: string;
  version_id: string | null;
  target_type: string;
  target_id: string;
  project_id: string | null;
  purpose: 'reference' | 'submission';
  created_by_user_id: string;
  created_at: Date;
}

function mapResourceLink(row: ResourceLinkRow) {
  return {
    id: row.id,
    nodeId: row.node_id,
    versionId: row.version_id,
    targetType: row.target_type,
    targetId: row.target_id,
    projectId: row.project_id,
    purpose: row.purpose,
    createdByUserId: row.created_by_user_id,
    createdAt: row.created_at.toISOString(),
  };
}

export function registerReferenceRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient,
  adapters: FileRouteAdapters
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireReadSession = createFileSessionGuard(pool, config, platformClient);
  const requireMutationSession = createFileSessionGuard(pool, config, platformClient, {
    requireTrustedOrigin: true,
  });

  // 1. POST /api/v1/references — Mint a latest or pinned FileRef (submission forces pinned + retention lock)
  typedApp.post(
    '/api/v1/references',
    {
      schema: {
        tags: ['References'],
        summary: 'Create a latest or pinned FileRef for an active managed file (submission forces pinned retention lock)',
        operationId: 'createFileReference',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: CreateReferenceBodySchema,
        response: {
          201: CreateReferenceResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          410: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireMutationSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const body = request.body;

      return runIdempotentJson(
        pool,
        request,
        reply,
        {
          actorUserId: session.user.id,
          route: '/api/v1/references',
          requestPayload: body,
        },
        () =>
          withFileTransaction(pool, async (db) => {
            await lockNodeLocation(db, body.nodeId);
            const access = await checkNodeAccess(db, session.user, body.nodeId, 'read', { allowTrash: false });
            if (!access.allowed || !access.node) {
              // If the ID is a remote NAS ref, reject explicitly with 400 rather than leaking/allowing submission
              if (access.reason === 'NOT_FOUND') {
                const remoteCheck = await db.query(
                  'SELECT 1 FROM fs_remote_node_refs WHERE id = $1 LIMIT 1',
                  [body.nodeId]
                );
                if (remoteCheck.rowCount) {
                  sendError(
                    reply,
                    400,
                    'UNSUPPORTED_SOURCE',
                    'Only active managed files can be turned into FileRefs (NAS/local files are rejected)',
                    request.id
                  );
                  return null;
                }
              }
              sendError(
                reply,
                access.reason === 'NOT_FOUND' ? 404 : 403,
                access.reason ?? 'FORBIDDEN',
                access.reason === 'NOT_FOUND' ? 'Referenced file not found or inactive' : 'Access denied',
                request.id
              );
              return null;
            }

            const node = access.node;
            if (node.kind !== 'file') {
              sendError(
                reply,
                400,
                'NOT_A_FILE',
                'Only active files can be referenced; folders are not supported',
                request.id
              );
              return null;
            }
            if (node.status !== 'active') {
              sendError(
                reply,
                409,
                'CONFLICT',
                'Only active files can be referenced',
                request.id
              );
              return null;
            }
            if (node.location_adapter_kind !== 'managed_posix') {
              sendError(
                reply,
                400,
                'UNSUPPORTED_SOURCE',
                'Only active managed space files are eligible for references and submissions',
                request.id
              );
              return null;
            }

            const effectiveMode = body.purpose === 'submission' ? 'pinned' : body.mode;
            if (effectiveMode === 'latest') {
              await db.query(
                `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
                 VALUES ($1, $2, 'files.reference.create', 'file', $3, 'success', $4, $5::jsonb)`,
                [
                  session.user.id,
                  session.user.login,
                  node.id,
                  request.id,
                  JSON.stringify({ mode: 'latest', purpose: body.purpose }),
                ]
              );
              return {
                statusCode: 201,
                body: {
                  ref: {
                    v: 1 as const,
                    resourceId: node.id,
                    revision: { mode: 'latest' as const },
                  },
                },
              };
            }

            // Pinned reference (or submission -> forced pinned + retention_state='pinned_submission')
            const verQuery = body.versionId
              ? await db.query<VersionRow>(
                  `SELECT id, version, storage_key, size_bytes, sha256, etag, mime_type, retention_state, created_at
                   FROM fs_file_versions
                   WHERE node_id = $1 AND id = $2
                   FOR UPDATE`,
                  [node.id, body.versionId]
                )
              : await db.query<VersionRow>(
                  `SELECT id, version, storage_key, size_bytes, sha256, etag, mime_type, retention_state, created_at
                   FROM fs_file_versions
                   WHERE node_id = $1
                   ORDER BY (version = $2) DESC, version DESC
                   LIMIT 1
                   FOR UPDATE`,
                  [node.id, node.version]
                );
            const ver = verQuery.rows[0];
            if (!ver) {
              sendError(
                reply,
                410,
                'VERSION_GONE',
                'Target file version does not exist',
                request.id,
                undefined,
                { retryable: false }
              );
              return null;
            }

            const stat = await adapters.managed.stat(ver.storage_key);
            if (!stat.exists) {
              sendError(
                reply,
                410,
                'VERSION_GONE',
                'Target file version object is missing from storage',
                request.id,
                undefined,
                { retryable: false }
              );
              return null;
            }

            let retentionState = ver.retention_state;
            if (body.purpose === 'submission' && retentionState === 'standard') {
              await db.query(
                `UPDATE fs_file_versions SET retention_state = 'pinned_submission' WHERE id = $1`,
                [ver.id]
              );
              retentionState = 'pinned_submission';
            }

            await db.query(
              `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
               VALUES ($1, $2, 'files.reference.create', 'file', $3, 'success', $4, $5::jsonb)`,
              [
                session.user.id,
                session.user.login,
                node.id,
                request.id,
                JSON.stringify({
                  mode: 'pinned',
                  purpose: body.purpose,
                  versionId: ver.id,
                  retentionState,
                }),
              ]
            );

            return {
              statusCode: 201,
              body: {
                ref: {
                  v: 1 as const,
                  resourceId: node.id,
                  revision: { mode: 'pinned' as const, versionId: ver.id },
                },
                retentionState,
              },
            };
          })
      );
    }
  );

  // 2. POST /api/v1/references/resolve — Live per-user permission verification and sanitized metadata resolution
  typedApp.post(
    '/api/v1/references/resolve',
    {
      schema: {
        tags: ['References'],
        summary: 'Resolve a FileRef against the current user live permissions without silently downgrading missing versions',
        operationId: 'resolveFileReference',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: ResolveReferenceBodySchema,
        response: {
          200: ResolveReferenceResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireMutationSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const { ref } = request.body;

      // Always verify live read permission for the current user — references never grant access.
      const access = await checkNodeAccess(pool, session.user, ref.resourceId, 'read', { allowTrash: false });
      if (!access.allowed || !access.node) {
        const reason = access.reason === 'FORBIDDEN' ? 'FORBIDDEN' : 'NOT_FOUND';
        return reply.code(200).send({
          status: 'unavailable' as const,
          ref,
          reason,
          message:
            reason === 'FORBIDDEN'
              ? 'You do not have permission to access this referenced file'
              : 'Referenced file was not found or is no longer active',
          actions: [],
        });
      }

      const node = access.node;
      if (node.kind !== 'file' || node.status !== 'active' || !node.storage_key) {
        return reply.code(200).send({
          status: 'unavailable' as const,
          ref,
          reason: 'NOT_FOUND' as const,
          message: 'Referenced resource is unavailable',
          actions: [],
        });
      }

      const adapter = resolveAdapter(node.location_adapter_kind, node.location_id, adapters);
      const previewRep = inferPreviewRepresentation(node.name);
      const canBrowse =
        node.location_category === 'personal'
          ? ownsPersonalNode(node, session.user)
          : node.membership !== null && node.membership !== undefined && node.membership !== 'none';
      const canShare =
        !node.location_read_only &&
        (ownsPersonalNode(node, session.user) || node.membership === 'admin');

      const actions: Array<'open' | 'preview' | 'download' | 'reveal' | 'versions' | 'copy' | 'share'> = [
        'open',
        'preview',
        'download',
      ];
      if (canBrowse) actions.push('reveal');
      if (node.location_adapter_kind === 'managed_posix') {
        actions.push('versions', 'copy');
      }
      if (canShare) actions.push('share');

      if (ref.revision.mode === 'pinned') {
        if (node.location_adapter_kind !== 'managed_posix') {
          return reply.code(200).send({
            status: 'unavailable' as const,
            ref,
            reason: 'VERSION_GONE' as const,
            message: 'Pinned versions are only supported for managed files',
            actions: [],
          });
        }

        const { rows: [ver] } = await pool.query<VersionRow>(
          `SELECT id, version, storage_key, size_bytes, sha256, etag, mime_type, retention_state, created_at
           FROM fs_file_versions
           WHERE node_id = $1 AND id = $2`,
          [node.id, ref.revision.versionId]
        );
        if (!ver) {
          return reply.code(200).send({
            status: 'unavailable' as const,
            ref,
            reason: 'VERSION_GONE' as const,
            message: 'Pinned file version record is no longer available',
            actions: [],
          });
        }

        const stat = await adapter.stat(ver.storage_key);
        if (!stat.exists) {
          return reply.code(200).send({
            status: 'unavailable' as const,
            ref,
            reason: 'VERSION_GONE' as const,
            message: 'Pinned file version object is missing from storage',
            actions: [],
          });
        }

        return reply.code(200).send({
          status: 'available' as const,
          ref,
          resolvedRevision: { mode: 'pinned' as const, versionId: ver.id },
          metadata: {
            id: node.id,
            locationId: node.location_id,
            name: node.name,
            mimeType: ver.mime_type,
            extension: node.extension,
            sizeBytes: Number(ver.size_bytes),
            sha256: ver.sha256,
            etag: ver.etag,
            version: ver.version,
            versionId: ver.id,
            retentionState: ver.retention_state,
            createdAt: ver.created_at.toISOString(),
            updatedAt: ver.created_at.toISOString(),
            contentUrl: `/api/v1/files/${node.id}/versions/${ver.id}/content`,
            previewRepresentation: previewRep,
            previewUrl: previewRep
              ? `/api/v1/files/${node.id}/versions/${ver.id}/preview/${previewRep}`
              : null,
          },
          actions,
        });
      }

      // mode === 'latest'
      const stat = await adapter.stat(node.storage_key);
      if (!stat.exists) {
        return reply.code(200).send({
          status: 'unavailable' as const,
          ref,
          reason: 'NOT_FOUND' as const,
          message: 'Underlying file content is missing from storage',
          actions: [],
        });
      }

      let latestVer: VersionRow | undefined;
      if (node.location_adapter_kind === 'managed_posix') {
        const { rows } = await pool.query<VersionRow>(
          `SELECT id, version, storage_key, size_bytes, sha256, etag, mime_type, retention_state, created_at
           FROM fs_file_versions
           WHERE node_id = $1
           ORDER BY (version = $2) DESC, version DESC
           LIMIT 1`,
          [node.id, node.version]
        );
        latestVer = rows[0];
      }

      return reply.code(200).send({
        status: 'available' as const,
        ref,
        resolvedRevision: latestVer
          ? { mode: 'pinned' as const, versionId: latestVer.id }
          : { mode: 'latest' as const },
        metadata: {
          id: node.id,
          locationId: node.location_id,
          name: node.name,
          mimeType: node.mime_type,
          extension: node.extension,
          sizeBytes: Number(node.size_bytes),
          sha256: node.sha256,
          etag: node.etag,
          version: node.version,
          versionId: latestVer?.id ?? null,
          retentionState: latestVer?.retention_state ?? null,
          createdAt: node.created_at.toISOString(),
          updatedAt: node.updated_at.toISOString(),
          contentUrl: `/api/v1/files/${node.id}/content`,
          previewRepresentation: previewRep,
          previewUrl: previewRep ? `/api/v1/files/${node.id}/preview/${previewRep}` : null,
        },
        actions,
      });
    }
  );

  // 3. GET /api/v1/files/:id/versions/:versionId/content — Immutable versionId binary stream with Range 206/416 & 5s revalidation
  typedApp.get(
    '/api/v1/files/:id/versions/:versionId/content',
    {
      schema: {
        tags: ['Versions'],
        summary: 'Stream a specific immutable file version by UUID versionId with RFC 9110 Range (206/416) support',
        operationId: 'getFileVersionContent',
        security: [{ sessionCookie: [] }],
        params: FileVersionContentParamsSchema,
        querystring: FileVersionContentQuerySchema,
        response: {
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          410: ApiErrorEnvelopeSchema,
          416: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireReadSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const { id, versionId } = request.params;
      const { download, recordRecent } = request.query;

      // Read permission or valid share grant is sufficient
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
      if (node.status !== 'active') {
        return sendError(reply, 404, 'RESOURCE_MISSING', 'File content is unavailable', request.id);
      }
      if (node.kind !== 'file' || node.location_adapter_kind !== 'managed_posix') {
        return sendError(reply, 400, 'NOT_A_FILE', 'Requested resource does not support versioned content', request.id);
      }

      const { rows: [revision] } = await pool.query<VersionRow>(
        `SELECT id, version, storage_key, size_bytes, sha256, etag, mime_type, retention_state, created_at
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

      try {
        const adapter = resolveAdapter(node.location_adapter_kind, node.location_id, adapters);
        const st = await adapter.stat(revision.storage_key);
        if (!st.exists) {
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

        const etag = revision.etag;
        const ifRange = request.headers['if-range'];
        const rangeHeader =
          !ifRange || (etag && !etag.startsWith('W/') && ifRange === etag) ? request.headers.range : undefined;
        const parsedRange = parseHttpRangeHeader(rangeHeader, st.sizeBytes);
        if (parsedRange === 'invalid') {
          reply.header('Content-Range', `bytes */${st.sizeBytes}`);
          return sendError(reply, 416, 'INVALID_RANGE', 'Requested range not satisfiable', request.id);
        }

        const readRes = await adapter.openReadStream(revision.storage_key, parsedRange ?? undefined);

        if (recordRecent !== '0') {
          void pool
            .query(
              `INSERT INTO fs_user_recent_resources (user_id, node_id) VALUES ($1, $2)
               ON CONFLICT (user_id, node_id) DO UPDATE SET accessed_at = now()
               WHERE fs_user_recent_resources.accessed_at < now() - interval '30 seconds'`,
              [session.user.id, node.id]
            )
            .catch((err: unknown) => request.log.debug({ err }, 'Could not record file version access'));
        }

        const inlineMime = download === '1' ? null : safeInlineMime(node.name, revision.mime_type);
        const disposition = inlineMime ? 'inline' : 'attachment';
        reply.header('Content-Security-Policy', "sandbox; default-src 'none'; frame-ancestors 'none'");
        reply.header('Content-Type', inlineMime ?? 'application/octet-stream');
        reply.header('Accept-Ranges', 'bytes');
        reply.header('X-Content-Type-Options', 'nosniff');
        reply.header('Content-Disposition', encodeContentDisposition(disposition, node.name));
        if (etag) reply.header('ETag', etag);

        const streamReply: FastifyReply = reply;
        if (readRes.isPartial) {
          const chunkLen = readRes.end - readRes.start + 1;
          streamReply.code(206);
          streamReply.header('Content-Range', `bytes ${readRes.start}-${readRes.end}/${readRes.totalSize}`);
          streamReply.header('Content-Length', String(chunkLen));
        } else {
          streamReply.code(200);
          streamReply.header('Content-Length', String(readRes.totalSize));
        }

        watchFileStream(readRes.stream, streamReply, pool, platformClient, session, async () => {
          const current = await checkNodeAccess(pool, session.user, id, 'read');
          if (!current.allowed || current.node?.status !== 'active') return false;
          const verExists = await pool.query(
            'SELECT 1 FROM fs_file_versions WHERE node_id = $1 AND id = $2',
            [id, versionId]
          );
          return Boolean(verExists.rowCount);
        });
        return streamReply.send(readRes.stream);
      } catch (err) {
        if (err instanceof StorageError) {
          if (err.code === 'NOT_FOUND') {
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
          return sendError(reply, err.statusCode, err.code, err.message, request.id);
        }
        throw err;
      }
    }
  );

  // 4. POST /api/v1/internal/links — Internal business service registration of fs_resource_links (hidden from public OpenAPI)
  typedApp.post(
    '/api/v1/internal/links',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'Register a business resource link against a FileRef with dual-side actor verification',
        operationId: 'createInternalResourceLink',
        body: CreateInternalLinkBodySchema,
        response: {
          200: CreateInternalLinkResponseSchema,
          201: CreateInternalLinkResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          410: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireProviderToken(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const body = request.body;
      const resolved = await resolveProviderActor(pool, {
        userId: body.actorUserId,
        userLogin: body.actorLogin,
      });
      const actor = resolved ? toFileActor(resolved) : null;
      if (!actor) {
        return sendError(reply, 400, 'VALIDATION_ERROR', 'Valid actorUserId is required', request.id);
      }

      if (body.purpose === 'submission' && body.ref.revision.mode !== 'pinned') {
        return sendError(
          reply,
          400,
          'VALIDATION_ERROR',
          'Submission links require a pinned FileRef',
          request.id
        );
      }

      const result = await withFileTransaction(pool, async (db) => {
        await lockNodeLocation(db, body.ref.resourceId);
        const access = await checkNodeAccess(db, actor, body.ref.resourceId, 'read', { allowTrash: false });
        if (!access.allowed || !access.node) {
          sendError(
            reply,
            access.reason === 'NOT_FOUND' ? 404 : 403,
            access.reason ?? 'FORBIDDEN',
            access.reason === 'NOT_FOUND' ? 'Referenced file not found' : 'Actor cannot access referenced file',
            request.id
          );
          return null;
        }
        const node = access.node;
        if (node.kind !== 'file' || node.status !== 'active' || node.location_adapter_kind !== 'managed_posix') {
          sendError(
            reply,
            400,
            'UNSUPPORTED_SOURCE',
            'Only active managed files can be linked to business records',
            request.id
          );
          return null;
        }

        let versionId: string | null = null;
        if (body.ref.revision.mode === 'pinned') {
          const { rows: [ver] } = await db.query<VersionRow>(
            `SELECT id, version, storage_key, size_bytes, sha256, etag, mime_type, retention_state, created_at
             FROM fs_file_versions
             WHERE node_id = $1 AND id = $2
             FOR UPDATE`,
            [node.id, body.ref.revision.versionId]
          );
          if (!ver) {
            sendError(
              reply,
              410,
              'VERSION_GONE',
              'Pinned file version does not exist',
              request.id,
              undefined,
              { retryable: false }
            );
            return null;
          }
          const stat = await adapters.managed.stat(ver.storage_key);
          if (!stat.exists) {
            sendError(
              reply,
              410,
              'VERSION_GONE',
              'Pinned file version content is missing from storage',
              request.id,
              undefined,
              { retryable: false }
            );
            return null;
          }
          if (body.purpose === 'submission' && ver.retention_state === 'standard') {
            await db.query(
              `UPDATE fs_file_versions SET retention_state = 'pinned_submission' WHERE id = $1`,
              [ver.id]
            );
          }
          versionId = ver.id;
        }

        // Check dedup unique key first
        const existing = await db.query<ResourceLinkRow>(
          `SELECT * FROM fs_resource_links
           WHERE node_id = $1
             AND COALESCE(version_id, '00000000-0000-0000-0000-000000000000'::uuid)
               = COALESCE($2::uuid, '00000000-0000-0000-0000-000000000000'::uuid)
             AND target_type = $3
             AND target_id = $4`,
          [node.id, versionId, body.targetType, body.targetId]
        );
        if (existing.rows[0]) {
          return {
            statusCode: 200 as const,
            body: {
              link: mapResourceLink(existing.rows[0]),
              created: false,
            },
          };
        }

        const inserted = await db.query<ResourceLinkRow>(
          `INSERT INTO fs_resource_links
             (node_id, version_id, target_type, target_id, project_id, purpose, created_by_user_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING *`,
          [
            node.id,
            versionId,
            body.targetType,
            body.targetId,
            body.projectId ?? null,
            body.purpose,
            actor.id,
          ]
        );

        await db.query(
          `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
           VALUES ($1, $2, 'files.link.create', 'file', $3, 'success', $4, $5::jsonb)`,
          [
            actor.id,
            actor.login || null,
            node.id,
            request.id,
            JSON.stringify({
              linkId: inserted.rows[0]!.id,
              versionId,
              targetType: body.targetType,
              targetId: body.targetId,
              purpose: body.purpose,
            }),
          ]
        );

        return {
          statusCode: 201 as const,
          body: {
            link: mapResourceLink(inserted.rows[0]!),
            created: true,
          },
        };
      });
      if (!result) return;
      return reply.code(result.statusCode).send(result.body);
    }
  );

  // 5. DELETE /api/v1/internal/links/:id — Internal unlink (never deletes underlying file node/version)
  typedApp.delete(
    '/api/v1/internal/links/:id',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'Remove a business resource link without deleting the underlying file or version',
        operationId: 'deleteInternalResourceLink',
        params: DeleteInternalLinkParamsSchema,
        querystring: DeleteInternalLinkQuerySchema,
        response: {
          200: DeleteInternalLinkResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireProviderToken(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const { id } = request.params;
      const resolved = await resolveProviderActor(pool, {
        userId: request.query.actorUserId,
        userLogin: request.query.actorLogin,
      });
      const actor = resolved ? toFileActor(resolved) : null;
      if (!actor) {
        return sendError(reply, 400, 'VALIDATION_ERROR', 'Valid actorUserId is required', request.id);
      }

      const deleted = await withFileTransaction(pool, async (db) => {
        const { rows: [link] } = await db.query<ResourceLinkRow>(
          'SELECT * FROM fs_resource_links WHERE id = $1 FOR UPDATE',
          [id]
        );
        if (!link) {
          sendError(reply, 404, 'NOT_FOUND', 'Resource link not found', request.id);
          return false;
        }

        const isCreator = link.created_by_user_id === actor.id;
        if (!isCreator) {
          const access = await checkNodeAccess(db, actor, link.node_id, 'write', { allowTrash: true });
          if (!access.allowed) {
            sendError(
              reply,
              403,
              'FORBIDDEN',
              'Actor is not authorized to remove this resource link',
              request.id
            );
            return false;
          }
        }

        await db.query('DELETE FROM fs_resource_links WHERE id = $1', [id]);
        await db.query(
          `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
           VALUES ($1, $2, 'files.link.delete', 'file', $3, 'success', $4, $5::jsonb)`,
          [
            actor.id,
            actor.login || null,
            link.node_id,
            request.id,
            JSON.stringify({ linkId: id, targetType: link.target_type, targetId: link.target_id }),
          ]
        );

        return true;
      });
      if (!deleted) return;
      return reply.code(200).send({ ok: true as const, deleted: true as const });
    }
  );

  // 6. GET /api/v1/references/:resourceId/links — Dual-auth (PROVIDER_TOKEN+userId OR user session cookie) with visibility filtering
  typedApp.get(
    '/api/v1/references/:resourceId/links',
    {
      schema: {
        tags: ['References'],
        summary: 'List business resource links visible to the authenticated user for a file resource',
        operationId: 'listReferenceLinks',
        security: [{ sessionCookie: [] }],
        params: ResourceLinksParamsSchema,
        querystring: ResourceLinksQuerySchema,
        response: {
          200: ResourceLinksResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const { resourceId } = request.params;
      const { userId, userLogin, projectId } = request.query;

      let actor: FileActor;
      const hasAuthHeader = typeof request.headers.authorization === 'string' && request.headers.authorization.length > 0;
      if (hasAuthHeader) {
        if (!requireProviderToken(request, reply, config)) return;
        if (!userId) {
          return sendError(
            reply,
            400,
            'VALIDATION_ERROR',
            'userId query parameter is required when using Bearer provider authentication',
            request.id
          );
        }
        const resolved = await resolveProviderActor(pool, { userId, userLogin });
        const fileActor = resolved ? toFileActor(resolved) : null;
        if (!fileActor) {
          return sendError(reply, 400, 'VALIDATION_ERROR', 'Valid userId is required', request.id);
        }
        actor = fileActor;
      } else {
        const session = await requireFileSession(request, reply, pool, config, platformClient);
        if (!session) return;
        actor = session.user;
      }

      const access = await checkNodeAccess(pool, actor, resourceId, 'read', { allowTrash: false });
      if (!access.allowed || !access.node) {
        return sendError(
          reply,
          access.reason === 'NOT_FOUND' ? 404 : 403,
          access.reason ?? 'FORBIDDEN',
          access.reason === 'NOT_FOUND' ? 'Resource not found' : 'Access denied',
          request.id
        );
      }

      const node = access.node;
      const hasSpaceAccess =
        node.location_category === 'personal'
          ? ownsPersonalNode(node, actor)
          : node.membership !== null && node.membership !== undefined && node.membership !== 'none';

      const params: unknown[] = [resourceId];
      const conditions: string[] = ['node_id = $1'];
      if (projectId) {
        params.push(projectId);
        conditions.push(`project_id = $${params.length}`);
      }
      // Direct-share recipients without space membership only see links they themselves created.
      if (!hasSpaceAccess) {
        params.push(actor.id);
        conditions.push(`created_by_user_id = $${params.length}::uuid`);
      }

      const { rows } = await pool.query<ResourceLinkRow>(
        `SELECT * FROM fs_resource_links
         WHERE ${conditions.join(' AND ')}
         ORDER BY created_at DESC, id`,
        params
      );

      return reply.code(200).send({
        links: rows.map(mapResourceLink),
      });
    }
  );
}
