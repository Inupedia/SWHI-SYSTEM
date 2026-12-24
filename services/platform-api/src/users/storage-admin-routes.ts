import {
  AdminBlobLookupQuerySchema,
  AdminBlobLookupResponseSchema,
  AdminDestroyBlobInputSchema,
  AdminDestroyBlobResultSchema,
  AdminNasLocationMutationResponseSchema,
  DeleteAdminNasLocationResponseSchema,
  StorageAdminOverviewSchema,
  StorageConnectionTestResultSchema,
  TestAdminNasLocationInputSchema,
  TestManagedStorageBackendInputSchema,
  UpdateManagedStorageBackendInputSchema,
  UpsertAdminNasLocationInputSchema,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import { recordAuditEvent } from '../audit/audit-service.js';
import type { PlatformApiConfig } from '../config/env.js';
import { requireAdminSession } from '../middleware/session.js';
import { ApiErrorEnvelopeSchema } from '../schemas.js';
import {
  buildUnavailableStorageOverview,
  forwardFileAdminJson,
} from './storage-admin-proxy.js';

const LocationIdParamsSchema = z.object({
  locationId: z.string().trim().min(1).max(80),
});

const BlobIdParamsSchema = z.object({
  blobId: z.string().uuid(),
});

export function registerStorageAdminRoutes(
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
    503: ApiErrorEnvelopeSchema,
  } as const;

  typedApp.get(
    '/api/v1/admin/storage/overview',
    {
      schema: {
        tags: ['Admin'],
        summary:
          'Inspect unified Files storage backend mode, configured NAS servers, location capacity/health, project spaces, and retention metrics (platform_admin only)',
        operationId: 'getAdminStorageOverview',
        security: [{ sessionCookie: [] }],
        response: {
          200: StorageAdminOverviewSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireAdminSession(request, reply, config, false)) return reply;
      },
    },
    async (_request, reply) => {
      if (!config.fileApiInternalUrl || !config.fileApiProviderToken) {
        return reply
          .code(200)
          .send(
            buildUnavailableStorageOverview(
              '统一文件服务（file-api）内部提供者端点尚未启用或未配置。'
            )
          );
      }
      try {
        const res = await fetch(`${config.fileApiInternalUrl}/api/v1/internal/storage/overview`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${config.fileApiProviderToken}`,
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(6_000),
        });
        if (!res.ok) {
          return reply
            .code(200)
            .send(
              buildUnavailableStorageOverview(`文件存储服务返回状态异常（HTTP ${res.status}）`)
            );
        }
        const parsed = StorageAdminOverviewSchema.safeParse(await res.json());
        if (!parsed.success) {
          return reply
            .code(200)
            .send(buildUnavailableStorageOverview('文件存储服务返回的数据结构与平台契约不匹配'));
        }
        return reply.code(200).send(parsed.data);
      } catch {
        return reply
          .code(200)
          .send(
            buildUnavailableStorageOverview('无法连接统一文件服务（file-api），请检查容器运行状态')
          );
      }
    }
  );

  typedApp.put(
    '/api/v1/admin/storage/backend',
    {
      schema: {
        tags: ['Admin'],
        summary: 'Switch active managed storage backend (wg_oss / s3 / posix) and persist S3 settings',
        operationId: 'updateAdminStorageBackend',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: UpdateManagedStorageBackendInputSchema,
        response: { 200: StorageAdminOverviewSchema, ...adminMutationResponses },
      },
      preValidation: async (request, reply) => {
        if (!requireAdminSession(request, reply, config, true)) return reply;
      },
    },
    async (request, reply) => {
      const actorId = request.activeSession?.userId ?? null;
      const data = await forwardFileAdminJson({
        config,
        reply,
        requestId: request.id,
        method: 'PUT',
        path: '/api/v1/internal/storage/backend',
        body: { ...request.body, actorUserId: actorId },
        schema: StorageAdminOverviewSchema,
      });
      if (!data) return;
      await recordAuditEvent(pool, {
        actorId,
        action: 'admin.storage.backend.update',
        targetType: 'storage_backend',
        targetId: request.body.activeBackend,
        outcome: 'success',
        requestId: request.id,
        metadata: {
          activeBackend: request.body.activeBackend,
          s3Bucket: request.body.s3?.bucket ?? null,
        },
      });
      return reply.code(200).send(data);
    }
  );

  typedApp.post(
    '/api/v1/admin/storage/backend/test',
    {
      schema: {
        tags: ['Admin'],
        summary: 'Test connectivity for a candidate managed storage backend before or after switching',
        operationId: 'testAdminStorageBackend',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: TestManagedStorageBackendInputSchema,
        response: { 200: StorageConnectionTestResultSchema, ...adminMutationResponses },
      },
      preValidation: async (request, reply) => {
        if (!requireAdminSession(request, reply, config, true)) return reply;
      },
    },
    async (request, reply) => {
      const data = await forwardFileAdminJson({
        config,
        reply,
        requestId: request.id,
        method: 'POST',
        path: '/api/v1/internal/storage/backend/test',
        body: request.body,
        schema: StorageConnectionTestResultSchema,
      });
      if (!data) return;
      return reply.code(200).send(data);
    }
  );

  typedApp.post(
    '/api/v1/admin/storage/remote-locations',
    {
      schema: {
        tags: ['Admin'],
        summary: 'Register a new external NAS server (Synology DSM or SMB) for per-user login in Files',
        operationId: 'createAdminNasLocation',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: UpsertAdminNasLocationInputSchema,
        response: { 201: AdminNasLocationMutationResponseSchema, ...adminMutationResponses },
      },
      preValidation: async (request, reply) => {
        if (!requireAdminSession(request, reply, config, true)) return reply;
      },
    },
    async (request, reply) => {
      const actorId = request.activeSession?.userId ?? null;
      const data = await forwardFileAdminJson({
        config,
        reply,
        requestId: request.id,
        method: 'POST',
        path: '/api/v1/internal/storage/remote-locations',
        body: { ...request.body, actorUserId: actorId },
        schema: AdminNasLocationMutationResponseSchema,
      });
      if (!data) return;
      await recordAuditEvent(pool, {
        actorId,
        action: 'admin.storage.nas.create',
        targetType: 'nas_location',
        targetId: data.location.id,
        outcome: 'success',
        requestId: request.id,
        metadata: { name: data.location.name, protocol: data.location.protocol },
      });
      return reply.code(201).send(data);
    }
  );

  typedApp.put(
    '/api/v1/admin/storage/remote-locations/:locationId',
    {
      schema: {
        tags: ['Admin'],
        summary: 'Update an existing external NAS server configuration or enabled status',
        operationId: 'updateAdminNasLocation',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: LocationIdParamsSchema,
        body: UpsertAdminNasLocationInputSchema,
        response: { 200: AdminNasLocationMutationResponseSchema, ...adminMutationResponses },
      },
      preValidation: async (request, reply) => {
        if (!requireAdminSession(request, reply, config, true)) return reply;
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
        path: `/api/v1/internal/storage/remote-locations/${encodeURIComponent(locationId)}`,
        body: { ...request.body, actorUserId: actorId },
        schema: AdminNasLocationMutationResponseSchema,
      });
      if (!data) return;
      await recordAuditEvent(pool, {
        actorId,
        action: 'admin.storage.nas.update',
        targetType: 'nas_location',
        targetId: locationId,
        outcome: 'success',
        requestId: request.id,
        metadata: {
          name: data.location.name,
          protocol: data.location.protocol,
          enabled: data.location.enabled,
        },
      });
      return reply.code(200).send(data);
    }
  );

  typedApp.delete(
    '/api/v1/admin/storage/remote-locations/:locationId',
    {
      schema: {
        tags: ['Admin'],
        summary: 'Remove an external NAS server configuration and purge cached bindings',
        operationId: 'deleteAdminNasLocation',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: LocationIdParamsSchema,
        response: { 200: DeleteAdminNasLocationResponseSchema, ...adminMutationResponses },
      },
      preValidation: async (request, reply) => {
        if (!requireAdminSession(request, reply, config, true)) return reply;
      },
    },
    async (request, reply) => {
      const actorId = request.activeSession?.userId ?? null;
      const { locationId } = request.params;
      const data = await forwardFileAdminJson({
        config,
        reply,
        requestId: request.id,
        method: 'DELETE',
        path: `/api/v1/internal/storage/remote-locations/${encodeURIComponent(locationId)}`,
        schema: DeleteAdminNasLocationResponseSchema,
      });
      if (!data) return;
      await recordAuditEvent(pool, {
        actorId,
        action: 'admin.storage.nas.delete',
        targetType: 'nas_location',
        targetId: locationId,
        outcome: 'success',
        requestId: request.id,
      });
      return reply.code(200).send(data);
    }
  );

  typedApp.post(
    '/api/v1/admin/storage/remote-locations/test',
    {
      schema: {
        tags: ['Admin'],
        summary: 'Test connectivity (and optional credentials without storing them) against a NAS server',
        operationId: 'testAdminNasLocation',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: TestAdminNasLocationInputSchema,
        response: { 200: StorageConnectionTestResultSchema, ...adminMutationResponses },
      },
      preValidation: async (request, reply) => {
        if (!requireAdminSession(request, reply, config, true)) return reply;
      },
    },
    async (request, reply) => {
      const data = await forwardFileAdminJson({
        config,
        reply,
        requestId: request.id,
        method: 'POST',
        path: '/api/v1/internal/storage/remote-locations/test',
        body: request.body,
        schema: StorageConnectionTestResultSchema,
        timeoutMs: 12_000,
      });
      if (!data) return;
      return reply.code(200).send(data);
    }
  );

  typedApp.get(
    '/api/v1/admin/storage/blobs/lookup',
    {
      schema: {
        tags: ['Admin'],
        summary:
          'Search managed physical blobs by file node UUID, file name, SHA-256 prefix, or blob UUID for compliance destruction (platform_admin only)',
        operationId: 'lookupAdminStorageBlobs',
        security: [{ sessionCookie: [] }],
        querystring: AdminBlobLookupQuerySchema,
        response: {
          200: AdminBlobLookupResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireAdminSession(request, reply, config, false)) return reply;
      },
    },
    async (request, reply) => {
      const data = await forwardFileAdminJson({
        config,
        reply,
        requestId: request.id,
        method: 'GET',
        path: `/api/v1/internal/storage/blobs/lookup?query=${encodeURIComponent(request.query.query)}`,
        schema: AdminBlobLookupResponseSchema,
      });
      if (!data) return;
      return reply.code(200).send(data);
    }
  );

  typedApp.post(
    '/api/v1/admin/storage/blobs/:blobId/destroy',
    {
      schema: {
        tags: ['Admin'],
        summary: 'Permanently destroy a content-addressed physical blob across all versions (platform_admin only)',
        operationId: 'destroyAdminStorageBlob',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: BlobIdParamsSchema,
        body: AdminDestroyBlobInputSchema,
        response: { 200: AdminDestroyBlobResultSchema, ...adminMutationResponses },
      },
      preValidation: async (request, reply) => {
        if (!requireAdminSession(request, reply, config, true)) return reply;
      },
    },
    async (request, reply) => {
      const actorId = request.activeSession?.userId ?? null;
      const actorLogin = request.activeSession?.user.login ?? null;
      const { blobId } = request.params;
      const data = await forwardFileAdminJson({
        config,
        reply,
        requestId: request.id,
        method: 'POST',
        path: `/api/v1/internal/storage/blobs/${encodeURIComponent(blobId)}/destroy`,
        body: { ...request.body, actorUserId: actorId, actorLogin },
        schema: AdminDestroyBlobResultSchema,
        timeoutMs: 20_000,
      });
      if (!data) return;
      await recordAuditEvent(pool, {
        actorId,
        action: 'admin.storage.blob.destroy',
        targetType: 'file_blob',
        targetId: blobId,
        outcome: 'success',
        requestId: request.id,
        metadata: {
          reason: request.body.reason,
          overrideRetention: request.body.overrideRetention,
          physicalDeleted: data.physicalDeleted,
          affectedVersions: data.affectedVersions,
        },
      });
      return reply.code(200).send(data);
    }
  );
}
