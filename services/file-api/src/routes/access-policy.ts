import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { authorize, explainResourceAccess } from '../auth/authorize.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { ownsPersonalOrChatNode } from '../auth/scope.js';
import { createFileSessionGuard, sendError } from '../auth/session.js';
import type { FileApiConfig } from '../config/env.js';
import { ApiErrorEnvelopeSchema, NodeIdParamsSchema } from '../schemas.js';
import {
  AccessExplainQuerySchema,
  FileAccessExplanationSchema,
  NodeSecurityPolicyResponseSchema,
  NodeStoragePolicyResponseSchema,
  PutNodeSecurityPolicyBodySchema,
  UpdateNodeStoragePolicyInputSchema,
} from '../schemas-permissions.js';
import { StorageError } from '../storage/adapter.js';
import { listStorageBackends } from '../storage/blobs.js';
import { getNodeStoragePolicySummary } from '../storage/destination-backend.js';
import { updateNodeStoragePolicy } from '../storage/domain-bucket-manager.js';
import { lockNodeLocation, withFileTransaction } from '../storage/tree.js';

export function registerAccessPolicyRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireReadSession = createFileSessionGuard(pool, config, platformClient);
  const requireMutationSession = createFileSessionGuard(pool, config, platformClient, {
    requireTrustedOrigin: true,
  });

  // GET /api/v1/resources/:id/access-explain — Explain why the caller can or cannot access a resource/version
  typedApp.get(
    '/api/v1/resources/:id/access-explain',
    {
      schema: {
        tags: ['ACL'],
        summary: 'Explain effective permission paths (ownership, container ACL, grants) and active MAC constraints',
        operationId: 'explainResourceAccess',
        security: [{ sessionCookie: [] }],
        params: NodeIdParamsSchema,
        querystring: AccessExplainQuerySchema,
        response: {
          200: FileAccessExplanationSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireReadSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const explanation = await explainResourceAccess(
        pool,
        session.user,
        request.params.id,
        request.query.versionId ?? null
      );
      if (!explanation) {
        return sendError(reply, 404, 'NOT_FOUND', 'Resource not found', request.id);
      }
      return reply.code(200).send(explanation);
    }
  );

  // PUT /api/v1/nodes/:id/policy — Update resource sensitivity level, external share restriction, and max access tier
  typedApp.put(
    '/api/v1/nodes/:id/policy',
    {
      schema: {
        tags: ['ACL'],
        summary: 'Configure resource security policy (sensitivity level, external share lock, max access tier)',
        operationId: 'updateNodeSecurityPolicy',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: NodeIdParamsSchema,
        body: PutNodeSecurityPolicyBodySchema,
        response: {
          200: NodeSecurityPolicyResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireMutationSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const { id } = request.params;
      const body = request.body;

      const updated = await withFileTransaction(pool, async (db) => {
        await lockNodeLocation(db, id);
        const decision = await authorize(db, session.user, 'manage', { resourceId: id });
        const isOwner = decision.node ? ownsPersonalOrChatNode(decision.node, session.user) : false;
        if ((!decision.allowed && !isOwner) || !decision.node) {
          sendError(
            reply,
            decision.reason === 'NOT_FOUND' ? 404 : 403,
            decision.reason ?? 'FORBIDDEN',
            'Manage permission required to update security policy',
            request.id
          );
          return null;
        }

        const nextSensitivity =
          body.sensitivityLevel ?? decision.node.sensitivity_level ?? 'internal';
        const nextNoExternal =
          body.noExternalShare ?? Boolean(decision.node.no_external_share);
        const nextMaxTier = body.maxAccessTier ?? decision.node.max_access_tier ?? 'full';

        await db.query(
          `UPDATE fs_nodes
           SET sensitivity_level = $2,
               no_external_share = $3,
               max_access_tier = $4,
               updated_at = now()
           WHERE id = $1`,
          [id, nextSensitivity, nextNoExternal, nextMaxTier]
        );

        await db.query(
          `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
           VALUES ($1::uuid, $2, 'files.node.policy.update', $3, $4, 'success', $5, $6::jsonb)`,
          [
            session.user.id,
            session.user.login,
            decision.node.kind,
            id,
            request.id,
            JSON.stringify({
              sensitivityLevel: nextSensitivity,
              noExternalShare: nextNoExternal,
              maxAccessTier: nextMaxTier,
            }),
          ]
        );

        return {
          nodeId: id,
          policy: {
            sensitivityLevel: nextSensitivity,
            noExternalShare: nextNoExternal,
            maxAccessTier: nextMaxTier,
          },
        };
      });

      if (!updated) return;
      return reply.code(200).send(updated);
    }
  );

  // GET /api/v1/nodes/:id/storage-policy — Inspect folder subtree storage bucket & quota policy
  typedApp.get(
    '/api/v1/nodes/:id/storage-policy',
    {
      schema: {
        tags: ['ACL'],
        summary: 'Inspect effective and explicit storage bucket routing & quota policy for a folder node',
        operationId: 'getNodeStoragePolicy',
        security: [{ sessionCookie: [] }],
        params: NodeIdParamsSchema,
        response: {
          200: NodeStoragePolicyResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireReadSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const { id } = request.params;

      const decision = await authorize(pool, session.user, 'read', { resourceId: id });
      if (!decision.allowed || !decision.node) {
        return sendError(
          reply,
          decision.reason === 'NOT_FOUND' ? 404 : 403,
          decision.reason ?? 'FORBIDDEN',
          decision.reason === 'NOT_FOUND' ? 'Resource not found' : 'Access denied',
          request.id
        );
      }

      const storagePolicy = await getNodeStoragePolicySummary(pool, id);
      if (!storagePolicy) {
        return sendError(reply, 404, 'NOT_FOUND', 'Resource not found', request.id);
      }

      const isPlatformAdmin = session.user.roles.includes('platform_admin');
      const canConfigureStorage =
        isPlatformAdmin &&
        decision.node.kind === 'folder' &&
        decision.node.location_adapter_kind === 'managed_posix' &&
        !decision.node.location_read_only;

      const backends = canConfigureStorage
        ? (await listStorageBackends(pool).catch(() => []))
            .filter((b) => b.state === 'active')
            .map((b) => ({
              id: b.id,
              kind: b.kind,
              label: b.label,
              bucket:
                typeof b.configRef.bucket === 'string' && b.configRef.bucket.trim()
                  ? b.configRef.bucket.trim()
                  : null,
              isDefault: b.isDefault,
            }))
        : [];

      return reply.code(200).send({
        nodeId: id,
        canConfigureStorage,
        storagePolicy,
        availableBackends: backends,
      });
    }
  );

  // PUT /api/v1/nodes/:id/storage-policy — Bind a folder subtree to a dedicated MinIO bucket & quota (platform_admin only)
  typedApp.put(
    '/api/v1/nodes/:id/storage-policy',
    {
      schema: {
        tags: ['ACL'],
        summary: 'Bind a folder subtree to a dedicated managed storage bucket and optional capacity quota (platform_admin)',
        operationId: 'updateNodeStoragePolicy',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: NodeIdParamsSchema,
        body: UpdateNodeStoragePolicyInputSchema,
        response: {
          200: NodeStoragePolicyResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireMutationSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      if (!session.user.roles.includes('platform_admin')) {
        return sendError(
          reply,
          403,
          'FORBIDDEN',
          'Only platform administrators may bind folder storage buckets or quotas',
          request.id
        );
      }

      const { id } = request.params;
      try {
        const storagePolicy = await updateNodeStoragePolicy(pool, id, request.body);
        await pool.query(
          `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
           VALUES ($1::uuid, $2, 'files.node.storage_policy.update', 'folder', $3, 'success', $4, $5::jsonb)`,
          [
            session.user.id,
            session.user.login,
            id,
            request.id,
            JSON.stringify({
              storageBackendId: request.body.storageBackendId ?? null,
              quotaBytes: request.body.quotaBytes ?? null,
            }),
          ]
        );
        const backends = (await listStorageBackends(pool).catch(() => []))
          .filter((b) => b.state === 'active')
          .map((b) => ({
            id: b.id,
            kind: b.kind,
            label: b.label,
            bucket:
              typeof b.configRef.bucket === 'string' && b.configRef.bucket.trim()
                ? b.configRef.bucket.trim()
                : null,
            isDefault: b.isDefault,
          }));
        return reply.code(200).send({
          nodeId: id,
          canConfigureStorage: true,
          storagePolicy,
          availableBackends: backends,
        });
      } catch (err) {
        if (err instanceof StorageError) {
          return sendError(reply, err.statusCode, err.code, err.message, request.id);
        }
        throw err;
      }
    }
  );
}
