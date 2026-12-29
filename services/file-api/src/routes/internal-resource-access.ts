import {
  FileAccessExplanationSchema,
  FileAccessTierSchema,
  FileGrantSourceTypeSchema,
} from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import { authorize, explainResourceAccess } from '../auth/authorize.js';
import type { FileQueries } from '../auth/scope.js';
import { sendError } from '../auth/session.js';
import type { FileApiConfig } from '../config/env.js';
import { ApiErrorEnvelopeSchema } from '../schemas.js';
import { StorageError } from '../storage/adapter.js';
import { purgeDetachedNodeIfUnreferenced } from '../storage/detached-nodes.js';
import { sanitizeNodeName } from '../storage/mime.js';
import { assertBlobLiveForMutation } from '../storage/resolve-readable.js';
import {
  availableSiblingName,
  withFileTransaction,
} from '../storage/tree.js';
import {
  parseInternalActorRolesHeader,
  requireInternalActor,
} from './internal-bridge-helpers.js';
import { verifyCallerGrantSourceAllowed } from './provider-caller-policy.js';
import { requireProviderToken } from './providers.js';

const ResourceIdParamsSchema = z.object({
  id: z.uuid(),
});

const InternalAccessExplainQuerySchema = z.object({
  actorUserId: z.uuid(),
  actorLogin: z.string().trim().max(120).optional(),
  versionId: z.uuid().optional(),
});

const InternalAccessRequestBodySchema = z.object({
  actorUserId: z.uuid(),
  actorLogin: z.string().trim().max(120).optional(),
  actorDisplayName: z.string().trim().min(1).max(120),
  versionId: z.uuid().optional(),
  requestedTier: FileAccessTierSchema.default('download_watermarked'),
  reason: z.string().trim().max(240).optional(),
});

const InternalSaveToPersonalBodySchema = z.object({
  actorUserId: z.uuid(),
  actorLogin: z.string().trim().max(120).optional(),
  actorRoles: z.array(z.string().trim().min(1).max(80)).max(16).optional(),
  versionId: z.uuid().optional(),
});

const InternalRevokeGrantBySourceBodySchema = z.object({
  actorUserId: z.uuid(),
  sourceType: FileGrantSourceTypeSchema,
  sourceId: z.string().trim().min(1).max(192),
});

async function resolveApproverUserIds(
  db: FileQueries,
  node: {
    id: string;
    location_id: string;
    owner_user_id: string | null;
    owning_project_id: string | null;
    owning_dept_id: string | null;
  },
  requesterUserId: string
): Promise<string[]> {
  const candidates = new Set<string>();
  if (node.owner_user_id && node.owner_user_id !== requesterUserId) {
    candidates.add(node.owner_user_id);
  }

  const adminRows = await db.query<{ user_id: string }>(
    `SELECT user_id::text AS user_id
     FROM fs_space_memberships
     WHERE location_id = $1 AND active = true AND permission = 'admin' AND user_id IS NOT NULL`,
    [node.location_id]
  );
  for (const r of adminRows.rows) {
    if (r.user_id && r.user_id !== requesterUserId) candidates.add(r.user_id);
  }

  if (node.owning_project_id) {
    const projLeads = await db.query<{ user_id: string }>(
      `SELECT user_id::text AS user_id
       FROM fs_principal_members
       WHERE principal_type = 'project_role'
         AND principal_id IN ($1, $2)
         AND valid_to IS NULL`,
      [`${node.owning_project_id}#lead`, `${node.owning_project_id}#design_chief`]
    );
    for (const r of projLeads.rows) {
      if (r.user_id && r.user_id !== requesterUserId) candidates.add(r.user_id);
    }
  }

  if (node.owning_dept_id) {
    const deptLeads = await db.query<{ user_id: string }>(
      `SELECT user_id::text AS user_id
       FROM fs_principal_members
       WHERE principal_type = 'dept_lead'
         AND principal_id = $1
         AND valid_to IS NULL`,
      [node.owning_dept_id]
    );
    for (const r of deptLeads.rows) {
      if (r.user_id && r.user_id !== requesterUserId) candidates.add(r.user_id);
    }
  }

  return Array.from(candidates).slice(0, 20);
}

export function registerInternalResourceAccessRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const providerGuard = async (
    request: Parameters<typeof requireProviderToken>[0],
    reply: FastifyReply
  ) => {
    if (!requireProviderToken(request, reply, config)) return reply;
  };

  typedApp.get(
    '/api/v1/internal/resources/:id/access-explain',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        params: ResourceIdParamsSchema,
        querystring: InternalAccessExplainQuerySchema,
        response: {
          200: FileAccessExplanationSchema.extend({ canRequestAccess: z.boolean() }),
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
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
      if (!actor) {
        return sendError(reply, 400, 'VALIDATION_ERROR', 'Valid actorUserId is required', request.id);
      }

      const explanation = await explainResourceAccess(
        pool,
        actor,
        request.params.id,
        request.query.versionId ?? null
      );
      if (!explanation) {
        return sendError(reply, 404, 'NOT_FOUND', 'Resource not found', request.id);
      }

      const canRequestAccess =
        !explanation.allowed &&
        explanation.deniedBy?.constraint !== 'trashed' &&
        explanation.deniedBy?.constraint !== 'clearance';

      return reply.code(200).send({ ...explanation, canRequestAccess });
    }
  );

  typedApp.post(
    '/api/v1/internal/resources/:id/access-request',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        params: ResourceIdParamsSchema,
        body: InternalAccessRequestBodySchema,
        response: {
          200: z.object({
            ok: z.literal(true),
            approverUserIds: z.array(z.uuid()),
            fileRoute: z.string(),
            resourceLabel: z.string(),
          }),
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: providerGuard,
    },
    async (request, reply) => {
      const b = request.body;
      const actor = await requireInternalActor(pool, {
        userId: b.actorUserId,
        userLogin: b.actorLogin,
      });
      if (!actor) {
        return sendError(reply, 400, 'VALIDATION_ERROR', 'Valid actorUserId is required', request.id);
      }

      const nodeRes = await pool.query<{
        id: string;
        location_id: string;
        name: string;
        status: string;
        owner_user_id: string | null;
        owning_project_id: string | null;
        owning_dept_id: string | null;
      }>(
        `WITH RECURSIVE anc AS (
           SELECT id, parent_id FROM fs_nodes WHERE id = $1
           UNION ALL
           SELECT p.id, p.parent_id FROM fs_nodes p JOIN anc ON p.id = anc.parent_id
         )
         SELECT n.id, n.location_id, n.name, n.status, n.owner_user_id::text AS owner_user_id,
                (SELECT ps.project_id FROM fs_project_spaces ps JOIN anc ON anc.id = ps.root_node_id LIMIT 1) AS owning_project_id,
                (SELECT fd.dept_id FROM fs_departments fd JOIN anc ON anc.id = fd.root_node_id LIMIT 1) AS owning_dept_id
         FROM fs_nodes n
         WHERE n.id = $1`,
        [request.params.id]
      );
      const node = nodeRes.rows[0];
      if (!node || node.status !== 'active') {
        return sendError(reply, 404, 'NOT_FOUND', 'Resource not found', request.id);
      }

      const approverUserIds = await resolveApproverUserIds(pool, node, actor.id);
      await pool.query(
        `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
         VALUES ($1::uuid, $2, 'files.access_request', 'file', $3, 'success', $4, $5::jsonb)`,
        [
          actor.id,
          actor.login || actor.id,
          node.id,
          request.id,
          JSON.stringify({
            versionId: b.versionId ?? null,
            requestedTier: b.requestedTier,
            reason: b.reason ?? '',
            approverCount: approverUserIds.length,
          }),
        ]
      );

      const fileRoute = `/location/${encodeURIComponent(node.location_id)}?node=${encodeURIComponent(node.id)}`;
      return reply.code(200).send({
        ok: true,
        approverUserIds,
        fileRoute,
        resourceLabel: node.name,
      });
    }
  );

  typedApp.post(
    '/api/v1/internal/files/:id/save-to-personal',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        params: ResourceIdParamsSchema,
        body: InternalSaveToPersonalBodySchema,
        response: {
          201: z.object({ ok: z.literal(true), nodeId: z.uuid(), name: z.string() }),
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          410: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: providerGuard,
    },
    async (request, reply) => {
      const b = request.body;
      const actor = await requireInternalActor(pool, {
        userId: b.actorUserId,
        userLogin: b.actorLogin,
        userRoles: b.actorRoles,
      });
      if (!actor) {
        return sendError(reply, 400, 'VALIDATION_ERROR', 'Valid actorUserId is required', request.id);
      }

      let outcome:
        | { error: { status: 403 | 404 | 409 | 410; code: string; message: string } }
        | { ok: true; nodeId: string; name: string };
      try {
        outcome = await withFileTransaction(pool, async (db) => {
        const source = await authorize(db, actor, 'read', {
          resourceId: request.params.id,
          versionId: b.versionId ?? null,
        });
        const node = source.node;
        if (
          !source.allowed ||
          !node ||
          node.kind !== 'file' ||
          (node.status !== 'active' &&
            node.status !== 'detached' &&
            !source.accessibleViaRetention)
        ) {
          return {
            error: {
              status: source.reason === 'FORBIDDEN' ? (403 as const) : (404 as const),
              code: source.reason ?? 'NOT_FOUND',
              message: source.deniedBy?.reason ?? '文件不存在或无权保存',
            },
          };
        }
        if (!source.effectiveActions.has('download')) {
          return {
            error: {
              status: 403 as const,
              code: 'COPY_FORBIDDEN',
              message: '当前访问档位为仅预览，禁止转存副本到个人空间',
            },
          };
        }
        if (node.location_adapter_kind !== 'managed_posix') {
          return {
            error: {
              status: 409 as const,
              code: 'NOT_SUPPORTED',
              message: '外部挂载文件暂不支持零拷贝转存',
            },
          };
        }

        const storageKey = source.version?.storage_key ?? node.storage_key;
        if (!storageKey) {
          return {
            error: { status: 404 as const, code: 'NOT_FOUND', message: '底层文件对象缺失' },
          };
        }
        await assertBlobLiveForMutation(
          db,
          source.version ? { versionId: source.version.id } : { nodeId: node.id }
        );
        const validName = sanitizeNodeName(node.name);
        if (!validName) {
          return {
            error: { status: 409 as const, code: 'INVALID_NAME', message: '文件名不合法' },
          };
        }

        const ownerLogin = actor.login || `user-${actor.id.slice(0, 8)}`;
        const name = await availableSiblingName(
          db,
          { locationId: 'space.personal', parentId: null, owner: { userId: actor.id, login: ownerLogin } },
          validName,
          true
        );
        const mimeType = source.version?.mime_type ?? node.mime_type;
        const sizeBytes = source.version?.size_bytes ?? node.size_bytes;
        const sha256 = source.version?.sha256 ?? node.sha256;
        const etag = source.version?.etag ?? node.etag;

        const {
          rows: [created],
        } = await db.query<{ id: string }>(
          `INSERT INTO fs_nodes (
             id, location_id, parent_id, kind, name, virtual_path, storage_key,
             mime_type, extension, size_bytes, sha256, etag, owner_login, owner_user_id
           )
           VALUES (gen_random_uuid(), 'space.personal', NULL, 'file', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10::uuid)
           RETURNING id`,
          [
            name,
            `/${name}`,
            storageKey,
            mimeType,
            node.extension,
            sizeBytes,
            sha256,
            etag,
            ownerLogin,
            actor.id,
          ]
        );

        await db.query(
          `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
           VALUES ($1::uuid, $2, 'files.node.copy', 'file', $3, 'success', $4, $5::jsonb)`,
          [
            actor.id,
            ownerLogin,
            created!.id,
            request.id,
            JSON.stringify({ sourceId: node.id, versionId: source.version?.id ?? null, zeroCopy: true }),
          ]
        );
        return { ok: true as const, nodeId: created!.id, name };
      });
      } catch (err) {
        if (err instanceof StorageError) {
          return sendError(reply, err.statusCode, err.code, err.message, request.id);
        }
        throw err;
      }

      if ('error' in outcome) {
        return sendError(reply, outcome.error.status, outcome.error.code, outcome.error.message, request.id);
      }
      return reply.code(201).send(outcome);
    }
  );

  typedApp.post(
    '/api/v1/internal/grants/revoke-by-source',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        body: InternalRevokeGrantBySourceBodySchema,
        response: {
          200: z.object({ ok: z.literal(true), revokedCount: z.number().int().nonnegative() }),
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: providerGuard,
    },
    async (request, reply) => {
      const { actorUserId, sourceType, sourceId } = request.body;
      if (!verifyCallerGrantSourceAllowed(request, reply, config, sourceType)) {
        return;
      }
      const callerService = request.internalCallerId ?? 'unknown';
      const revokedCount = await withFileTransaction(pool, async (db) => {
        const res = await db.query<{ resource_id: string }>(
          `UPDATE fs_grants
           SET revoked_at = now(), revoked_by_user_id = $1::uuid
           WHERE source_type = $2 AND source_id = $3 AND revoked_at IS NULL
           RETURNING resource_id`,
          [actorUserId, sourceType, sourceId]
        );
        if (res.rowCount && res.rowCount > 0) {
          const uniqueResourceIds = [...new Set(res.rows.map((r) => r.resource_id))];
          for (const resourceId of uniqueResourceIds) {
            await purgeDetachedNodeIfUnreferenced(db, resourceId);
          }
          await db.query(
            `INSERT INTO fs_audit_events (actor_user_id, action, target_type, target_id, outcome, request_id, metadata)
             VALUES ($1::uuid, 'files.grant.revoke_source', $2, $3, 'success', $4, $5::jsonb)`,
            [
              actorUserId,
              sourceType,
              sourceId,
              request.id,
              JSON.stringify({ revokedCount: res.rowCount, callerService }),
            ]
          );
        }
        return res.rowCount ?? 0;
      });
      return reply.code(200).send({ ok: true, revokedCount });
    }
  );
}
