import {
  BusinessResourceRefSchema,
  type BusinessResourceRef,
  type FileRef,
  type ResolvedBusinessResource,
} from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import { activeGrantSubjectMatchSql } from '../auth/principals.js';
import { checkNodeAccess, membershipActorMatchSql } from '../auth/scope.js';
import { sendError } from '../auth/session.js';
import { checkVersionReadAccess } from '../auth/version-access.js';
import type { FileApiConfig } from '../config/env.js';
import { StorageError } from '../storage/adapter.js';
import { enterStorageActorContext } from '../storage/actor-context.js';
import type { FileRouteAdapters } from '../storage/registry.js';
import { resolveReadableTarget } from '../storage/resolve-readable.js';
import {
  parseInternalActorRolesHeader,
  requireInternalActor,
  resolveSingleRefForActor,
} from './internal-bridge-helpers.js';
import {
  isSupportedRepresentation,
  serveDirectOrSidecarPreview,
  inferPreviewRepresentation,
} from './previews.js';
import { requireProviderToken } from './providers.js';

const InternalPreviewParamsSchema = z.object({
  id: z.string().uuid(),
  representation: z.enum(['office', 'drawing', 'worksheet', 'pdf', 'image', 'text']),
});

const InternalPreviewQuerySchema = z.object({
  actorUserId: z.string().uuid(),
  actorLogin: z.string().trim().max(120).optional(),
  versionId: z.string().uuid().optional(),
});

const InternalCollabActorSchema = z.object({
  userId: z.string().uuid(),
  login: z.string().trim().max(120).optional(),
  roles: z.array(z.string().trim().max(80)).max(16).optional(),
});

const InternalCollabSearchBodySchema = z.object({
  actor: InternalCollabActorSchema,
  query: z.string().max(200).default(''),
  projectId: z.string().trim().max(128).optional(),
  limit: z.number().int().min(1).max(50).default(20),
});

const InternalCollabResolveBodySchema = z.object({
  actor: InternalCollabActorSchema,
  refs: z.array(BusinessResourceRefSchema).max(100),
});

function formatBytesBrief(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export function registerInternalCollaborationFileRoutes(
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

  // Internal converted preview stream (backed by files-preview Unix socket sidecar)
  typedApp.get(
    '/api/v1/internal/files/:id/preview/:representation',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        params: InternalPreviewParamsSchema,
        querystring: InternalPreviewQuerySchema,
      },
      preValidation: providerGuard,
    },
    async (request, reply) => {
      const actor = await requireInternalActor(pool, {
        userId: request.query.actorUserId,
        userLogin: request.query.actorLogin,
        userRoles: parseInternalActorRolesHeader(request.headers['x-swhi-actor-roles']),
      });
      if (!actor) {
        return sendError(reply, 400, 'VALIDATION_ERROR', 'Valid actorUserId is required', request.id);
      }
      enterStorageActorContext({ userId: actor.id, userLogin: actor.login });

      const { id, representation } = request.params;
      let storageKey: string;
      let fileName: string;
      let adapterKind: string;
      let locationId: string;
      let externalFingerprint: string | null = null;
      let externalIdentity: string | null = null;
      let watermark = false;
      let watermarkText: string | null = null;
      let accessTier = 'full';

      if (request.query.versionId) {
        const versionAccess = await checkVersionReadAccess(pool, actor, id, request.query.versionId);
        if (!versionAccess.allowed) {
          const status =
            versionAccess.reason === 'VERSION_GONE'
              ? 410
              : versionAccess.reason === 'NOT_FOUND'
                ? 404
                : 403;
          return sendError(reply, status, versionAccess.reason, 'Cannot preview requested file version', request.id);
        }
        if (!versionAccess.canPreview) {
          return sendError(reply, 403, 'FORBIDDEN', 'Preview permission denied for this file version', request.id);
        }
        storageKey = versionAccess.version.storage_key;
        fileName = versionAccess.node.name;
        adapterKind = versionAccess.node.location_adapter_kind;
        locationId = versionAccess.node.location_id;
        watermark = versionAccess.watermark;
        watermarkText = versionAccess.watermarkText;
        accessTier = versionAccess.effectiveTier;
      } else {
        const access = await checkNodeAccess(pool, actor, id, 'preview', { allowTrash: false });
        if (!access.allowed || !access.node || access.node.kind !== 'file' || !access.node.storage_key) {
          return sendError(
            reply,
            access.reason === 'NOT_FOUND' ? 404 : 403,
            access.reason ?? 'FORBIDDEN',
            access.reason === 'NOT_FOUND' ? 'Cannot preview requested file' : 'Preview permission denied for this file',
            request.id
          );
        }
        storageKey = access.node.storage_key;
        fileName = access.node.name;
        adapterKind = access.node.location_adapter_kind;
        locationId = access.node.location_id;
        externalFingerprint = access.node.external_fingerprint;
        externalIdentity = access.node.external_identity;
        watermark = Boolean(access.watermark);
        watermarkText = access.watermarkText ?? null;
        accessTier = access.effectiveTier ?? 'full';
      }

      const { supported, extension } = isSupportedRepresentation(fileName, representation);
      if (!supported) {
        return sendError(reply, 415, 'NOT_SUPPORTED', 'No conversion preview for this format', request.id);
      }

      const controller = new AbortController();
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(66_000)]);
      reply.raw.once('close', () => controller.abort());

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
        const stat = await adapter.stat(readable.storageKey);
        if (!stat.exists) {
          return sendError(reply, 410, 'VERSION_GONE', 'Underlying file object is missing', request.id);
        }
        if (stat.sizeBytes > 32 * 1024 * 1024) {
          return sendError(reply, 413, 'PREVIEW_TOO_LARGE', 'This preview supports files up to 32 MiB', request.id);
        }
        const original = await adapter.openReadStream(
          readable.storageKey,
          undefined,
          externalFingerprint ? { fingerprint: externalFingerprint, identity: externalIdentity } : undefined
        );
        return await serveDirectOrSidecarPreview({
          reply,
          requestId: request.id,
          representation,
          extension,
          fileName,
          sourceStream: original.stream,
          officePreviewSocket: config.officePreviewSocket,
          signal,
          watermark,
          watermarkText,
          accessTier,
        });
      } catch (err) {
        if (err instanceof StorageError) {
          return sendError(reply, err.statusCode, err.code, err.message, request.id);
        }
        request.log.warn({ err }, 'Internal file preview worker failed');
        return sendError(reply, 503, 'PREVIEW_UNAVAILABLE', 'File preview service is unavailable', request.id);
      }
    }
  );

  // Internal Collaboration Provider: search authorized managed files
  typedApp.post(
    '/api/v1/internal/collaboration/search',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        body: InternalCollabSearchBodySchema,
      },
      preValidation: providerGuard,
    },
    async (request, reply) => {
      const actor = await requireInternalActor(pool, {
        userId: request.body.actor.userId,
        userLogin: request.body.actor.login,
        userRoles: request.body.actor.roles,
      });
      if (!actor) {
        return sendError(reply, 400, 'VALIDATION_ERROR', 'Valid actor is required', request.id);
      }

      enterStorageActorContext({ userId: actor.id, userLogin: actor.login });
      const q = request.body.query.trim();
      const likePattern = q ? `%${escapeLike(q)}%` : '%';
      const limit = Math.min(50, Math.max(1, request.body.limit));
      const candidateLimit = Math.min(80, limit * 2);

      const params: unknown[] = [actor.id, actor.login, likePattern];
      const where = [
        `n.kind = 'file'`,
        `n.status = 'active'`,
        `l.enabled = true`,
        `l.adapter_kind = 'managed_posix'`,
        `n.name ILIKE $3 ESCAPE '\\'`,
        `(
          (l.category = 'personal' AND (n.owner_user_id = $1 OR (n.owner_user_id IS NULL AND n.owner_login = $2)))
          OR (l.category NOT IN ('personal', 'chat') AND EXISTS (
            SELECT 1 FROM fs_space_memberships m WHERE m.location_id = l.id AND m.active
              AND ${membershipActorMatchSql('m', '$1', '$2')}
          ))
          OR EXISTS (
            SELECT 1 FROM fs_grants g WHERE g.resource_id = n.id
              AND ${activeGrantSubjectMatchSql({ alias: 'g', userIdParam: '$1', loginParam: '$2' })}
          )
        )`,
      ];

      if (request.body.projectId) {
        params.push(request.body.projectId);
        where.push(
          `n.parent_id IN (
            WITH RECURSIVE folders(id, location_id) AS (
              SELECT root_node_id, location_id FROM fs_project_spaces
              WHERE project_id = $${params.length} AND status = 'active'
              UNION
              SELECT f.id, f.location_id FROM fs_nodes f
              JOIN folders p ON p.id = f.parent_id AND p.location_id = f.location_id
              WHERE f.kind = 'folder' AND f.status = 'active'
            ) SELECT id FROM folders
          )`
        );
      }
      params.push(candidateLimit);

      const { rows } = await pool.query<{
        id: string;
        location_id: string;
        location_name: string;
        name: string;
        extension: string;
        mime_type: string;
        size_bytes: string;
        version: number;
        updated_at: Date;
        latest_version_id: string | null;
      }>(
        `SELECT n.id, n.location_id, l.name AS location_name, n.name, n.extension, n.mime_type,
                n.size_bytes, n.version, n.updated_at,
                (SELECT v.id FROM fs_file_versions v WHERE v.node_id = n.id ORDER BY (v.version = n.version) DESC, v.version DESC LIMIT 1) AS latest_version_id
         FROM fs_nodes n
         JOIN fs_locations l ON l.id = n.location_id
         WHERE ${where.join(' AND ')}
         ORDER BY n.updated_at DESC
         LIMIT $${params.length}`,
        params
      );

      const items: ResolvedBusinessResource[] = [];
      for (const row of rows) {
        if (items.length >= limit) break;
        const access = await checkNodeAccess(pool, actor, row.id, 'read', { allowTrash: false });
        if (!access.allowed) continue;
        const sizeBytes = Number(row.size_bytes);
        const previewRep = inferPreviewRepresentation(row.name);
        const ref: BusinessResourceRef = {
          v: 1,
          type: 'file',
          id: row.id,
          provider: 'files.workspace',
          label: row.name,
        };
        const effective = access.effectiveActions;
        const canPreview = !effective || effective.has('preview');
        const actions: ResolvedBusinessResource['actions'] = [];
        if (canPreview) actions.push({ id: 'preview', label: '快速预览', kind: 'preview' });
        actions.push({ id: 'open', label: '在文件中打开', kind: 'open' });
        items.push({
          ref,
          title: row.name,
          subtitle: [row.location_name, formatBytesBrief(sizeBytes), `V${row.version}`]
            .filter(Boolean)
            .join(' · '),
          status: 'available',
          icon: 'icon:file',
          mimeType: row.mime_type,
          updatedAt: row.updated_at.toISOString(),
          actions,
          metadata: {
            sizeBytes,
            extension: row.extension,
            version: row.version,
            versionId: row.latest_version_id,
            locationId: row.location_id,
            locationName: row.location_name,
            previewRepresentation: previewRep,
          },
        });
      }

      return reply.code(200).send({ items });
    }
  );

  // Internal Collaboration Provider: batch resolve File / Drawing / Submission refs with real metadata
  typedApp.post(
    '/api/v1/internal/collaboration/resolve',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        body: InternalCollabResolveBodySchema,
      },
      preValidation: providerGuard,
    },
    async (request, reply) => {
      const actor = await requireInternalActor(pool, {
        userId: request.body.actor.userId,
        userLogin: request.body.actor.login,
        userRoles: request.body.actor.roles,
      });
      if (!actor) {
        return sendError(reply, 400, 'VALIDATION_ERROR', 'Valid actor is required', request.id);
      }
      enterStorageActorContext({ userId: actor.id, userLogin: actor.login });

      const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const items: ResolvedBusinessResource[] = await Promise.all(
        request.body.refs.map(async (ref) => {
          if (!uuidRe.test(ref.id) || (ref.versionId && !uuidRe.test(ref.versionId))) {
            return {
              ref,
              title: ref.label || `文件 ${ref.id.slice(0, 8)}`,
              status: 'not_found' as const,
              actions: [],
            };
          }
          const fileRef: FileRef =
            ref.versionId && uuidRe.test(ref.versionId)
              ? { v: 1, resourceId: ref.id, revision: { mode: 'pinned', versionId: ref.versionId } }
              : { v: 1, resourceId: ref.id, revision: { mode: 'latest' } };
          const resolved = await resolveSingleRefForActor(pool, adapters, actor, fileRef);
          if (resolved.status !== 'available') {
            const status =
              resolved.unavailableReason === 'FORBIDDEN'
                ? ('forbidden' as const)
                : resolved.unavailableReason === 'NOT_FOUND'
                  ? ('not_found' as const)
                  : ('unavailable' as const);
            return {
              ref,
              title: resolved.name || ref.label || `文件 ${ref.id.slice(0, 8)}`,
              status,
              icon: 'icon:file',
              actions: [],
              metadata: {
                unavailableReason: resolved.unavailableReason ?? 'UNAVAILABLE',
                ...(resolved.deniedBy
                  ? {
                      deniedReason: resolved.deniedBy.reason,
                      deniedConstraint: resolved.deniedBy.constraint,
                    }
                  : {}),
              },
            };
          }
          const previewRep = inferPreviewRepresentation(resolved.name);
          const subtitle = [
            resolved.sizeBytes !== undefined ? formatBytesBrief(resolved.sizeBytes) : '',
            resolved.version !== undefined
              ? ref.versionId
                ? `固定 V${resolved.version}`
                : `V${resolved.version}`
              : '',
          ]
            .filter(Boolean)
            .join(' · ');
          const resolvedActions: ResolvedBusinessResource['actions'] = [];
          const canPreview = Boolean(resolved.actions?.includes('preview'));
          const canDownload = Boolean(resolved.actions?.includes('download'));
          const canReveal = Boolean(resolved.actions?.includes('reveal'));
          if (canPreview) {
            resolvedActions.push({ id: 'preview', label: '快速预览', kind: 'preview' as const });
          }
          if (canDownload) {
            resolvedActions.push({ id: 'download', label: '下载文件', kind: 'download' as const });
          }
          if (canReveal) {
            resolvedActions.push({ id: 'reveal', label: '在文件中心定位', kind: 'reveal' as const });
          }
          resolvedActions.push({ id: 'open', label: '在文件中打开', kind: 'open' as const });
          return {
            ref: { ...ref, label: resolved.name },
            title: resolved.name,
            subtitle: subtitle || undefined,
            status: 'available' as const,
            icon: 'icon:file',
            mimeType: resolved.mimeType,
            updatedAt: resolved.updatedAt,
            actions: resolvedActions,
            metadata: {
              sizeBytes: resolved.sizeBytes,
              extension: resolved.extension,
              mimeType: resolved.mimeType,
              version: resolved.version,
              versionId: resolved.versionId,
              retentionState: resolved.retentionState,
              previewRepresentation: previewRep,
              canPreview,
              canDownload,
              canReveal,
              accessTier: resolved.accessTier,
              watermark: resolved.watermark,
            },
          };
        })
      );

      return reply.code(200).send({ items });
    }
  );
}
