import {
  NodeStoragePolicySchema,
  RegisterDomainS3BackendInputSchema,
  SYSTEM_STORAGE_PERMISSIONS,
  StorageAdminOverviewSchema,
  UpdateLocationStoragePolicyInputSchema,
  UpdateNodeStoragePolicyInputSchema,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import { recordAuditEvent } from '../audit/audit-service.js';
import type { PlatformApiConfig } from '../config/env.js';
import { requireSystemPermission } from '../middleware/session.js';
import { ApiErrorEnvelopeSchema } from '../schemas.js';
import { forwardFileAdminJson } from './storage-admin-proxy.js';

const LocationIdParamsSchema = z.object({
  locationId: z.string().trim().min(1).max(80),
});

const NodeIdParamsSchema = z.object({
  nodeId: z.string().uuid(),
});

export function registerStorageRoutingAdminRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  const adminMutationResponses = {
    400: ApiErrorEnvelopeSchema,
    401: ApiErrorEnvelopeSchema,
    403: ApiErrorEnvelopeSchema,
    404: ApiErrorEnvelopeSchema,
    409: ApiErrorEnvelopeSchema,
    423: ApiErrorEnvelopeSchema,
    502: ApiErrorEnvelopeSchema,
    503: ApiErrorEnvelopeSchema,
  } as const;

  typedApp.post(
    '/api/v1/admin/storage/backends/s3',
    {
      schema: {
        tags: ['Admin'],
        summary:
          'Provision (if missing) and register an active domain S3/MinIO bucket for space or folder subtree storage routing',
        operationId: 'registerAdminDomainS3Backend',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: RegisterDomainS3BackendInputSchema,
        response: { 201: StorageAdminOverviewSchema, ...adminMutationResponses },
      },
      preValidation: async (request, reply) => {
        if (
          !requireSystemPermission(
            request,
            reply,
            config,
            true,
            SYSTEM_STORAGE_PERMISSIONS.switchBackend
          )
        )
          return reply;
      },
    },
    async (request, reply) => {
      const actorId = request.activeSession?.userId ?? null;
      const data = await forwardFileAdminJson({
        config,
        reply,
        requestId: request.id,
        method: 'POST',
        path: '/api/v1/internal/storage/backends/s3',
        body: { ...request.body, actorUserId: actorId },
        schema: StorageAdminOverviewSchema,
        timeoutMs: 15_000,
      });
      if (!data) return;
      await recordAuditEvent(pool, {
        actorId,
        action: 'admin.storage.domain_bucket.register',
        targetType: 'storage_backend',
        targetId: request.body.bucket,
        outcome: 'success',
        requestId: request.id,
        metadata: {
          bucket: request.body.bucket,
          label: request.body.label ?? null,
          setAsDefault: request.body.setAsDefault,
        },
      });
      return reply.code(201).send(data);
    }
  );

  typedApp.put(
    '/api/v1/admin/storage/locations/:locationId/policy',
    {
      schema: {
        tags: ['Admin'],
        summary: 'Bind a managed VFS space (e.g. space.project, space.personal) to a domain storage bucket and optional quota',
        operationId: 'updateAdminLocationStoragePolicy',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: LocationIdParamsSchema,
        body: UpdateLocationStoragePolicyInputSchema,
        response: { 200: StorageAdminOverviewSchema, ...adminMutationResponses },
      },
      preValidation: async (request, reply) => {
        if (
          !requireSystemPermission(
            request,
            reply,
            config,
            true,
            SYSTEM_STORAGE_PERMISSIONS.switchBackend
          )
        )
          return reply;
      },
    },
    async (request, reply) => {
      const actorId = request.activeSession?.userId ?? null;
      const { locationId } = request.params;
      const data = await forwardFileAdminJson({
        config,
        reply,
        requestId: request.id,
        method: 'PUT',
        path: `/api/v1/internal/storage/locations/${encodeURIComponent(locationId)}/policy`,
        body: request.body,
        schema: StorageAdminOverviewSchema,
      });
      if (!data) return;
      await recordAuditEvent(pool, {
        actorId,
        action: 'admin.storage.location_policy.update',
        targetType: 'storage_location',
        targetId: locationId,
        outcome: 'success',
        requestId: request.id,
        metadata: {
          storageBackendId: request.body.storageBackendId,
          quotaBytes: request.body.quotaBytes ?? null,
        },
      });
      return reply.code(200).send(data);
    }
  );

  typedApp.put(
    '/api/v1/admin/storage/nodes/:nodeId/policy',
    {
      schema: {
        tags: ['Admin'],
        summary: 'Bind a folder subtree (e.g. 项目空间/数据中台) to a dedicated domain storage bucket and optional directory quota',
        operationId: 'updateAdminNodeStoragePolicy',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: NodeIdParamsSchema,
        body: UpdateNodeStoragePolicyInputSchema,
        response: { 200: NodeStoragePolicySchema, ...adminMutationResponses },
      },
      preValidation: async (request, reply) => {
        if (
          !requireSystemPermission(
            request,
            reply,
            config,
            true,
            SYSTEM_STORAGE_PERMISSIONS.switchBackend
          )
        )
          return reply;
      },
    },
    async (request, reply) => {
      const actorId = request.activeSession?.userId ?? null;
      const { nodeId } = request.params;
      const data = await forwardFileAdminJson({
        config,
        reply,
        requestId: request.id,
        method: 'PUT',
        path: `/api/v1/internal/storage/nodes/${encodeURIComponent(nodeId)}/policy`,
        body: request.body,
        schema: NodeStoragePolicySchema,
      });
      if (!data) return;
      await recordAuditEvent(pool, {
        actorId,
        action: 'admin.storage.node_policy.update',
        targetType: 'file_node',
        targetId: nodeId,
        outcome: 'success',
        requestId: request.id,
        metadata: {
          storageBackendId: request.body.storageBackendId ?? null,
          quotaBytes: request.body.quotaBytes ?? null,
        },
      });
      return reply.code(200).send(data);
    }
  );
}
