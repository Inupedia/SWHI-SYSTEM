import {
  AdminBlobLookupQuerySchema,
  AdminBlobLookupResponseSchema,
  AdminDestroyBlobInputSchema,
  AdminDestroyBlobResultSchema,
  AdminLocateBlobsInputSchema,
  AdminLocateBlobsResultSchema,
  AdminNasLocationMutationResponseSchema,
  AdminReconcileOrphansInputSchema,
  AdminReconcileOrphansResultSchema,
  DeleteAdminNasLocationResponseSchema,
  StorageAdminOverviewSchema,
  StorageConnectionTestResultSchema,
  TestAdminNasLocationInputSchema,
  TestManagedStorageBackendInputSchema,
  UpdateManagedStorageBackendInputSchema,
  UpsertAdminNasLocationInputSchema,
} from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import { sendError } from '../auth/session.js';
import type { FileApiConfig } from '../config/env.js';
import { ApiErrorEnvelopeSchema } from '../schemas.js';
import { StorageError } from '../storage/adapter.js';
import { buildStorageAdminOverview } from '../storage/admin-overview.js';
import { destroyManagedBlob, lookupManagedBlobs } from '../storage/blob-destroy.js';
import { locateUnassignedBlobs } from '../storage/blob-locate.js';
import { reconcileOrphanObjects } from '../storage/orphan-reconcile.js';
import type { FileRouteAdapters } from '../storage/registry.js';
import {
  createAdminRemoteLocation,
  deleteAdminRemoteLocation,
  testAdminRemoteLocation,
  updateAdminRemoteLocation,
} from '../storage/remote/location-store.js';
import type { RemoteStorageService } from '../storage/remote/remote-service.js';
import { registerInternalStorageRoutingRoutes } from './internal-storage-routing.js';
import { requireProviderToken } from './providers.js';

const InternalUpdateBackendBodySchema = UpdateManagedStorageBackendInputSchema.extend({
  actorUserId: z.string().uuid().nullable().optional(),
});

const InternalUpsertNasBodySchema = z.intersection(
  UpsertAdminNasLocationInputSchema,
  z.object({
    actorUserId: z.string().uuid().nullable().optional(),
  })
);

const LocationIdParamsSchema = z.object({
  locationId: z.string().trim().min(1).max(80),
});

const BlobIdParamsSchema = z.object({
  blobId: z.string().uuid(),
});

const InternalDestroyBlobBodySchema = AdminDestroyBlobInputSchema.extend({
  actorUserId: z.string().uuid().nullable().optional(),
  actorLogin: z.string().trim().max(120).nullable().optional(),
});

export function registerInternalStorageAdminRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  adapters: FileRouteAdapters,
  remoteStorage: RemoteStorageService
): void {
  registerInternalStorageRoutingRoutes(app, pool, config, adapters);
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const providerGuard = async (
    request: Parameters<typeof requireProviderToken>[0],
    reply: FastifyReply
  ) => {
    if (!requireProviderToken(request, reply, config, ['platform'])) return reply;
  };

  typedApp.get(
    '/api/v1/internal/storage/overview',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        response: { 200: StorageAdminOverviewSchema, 401: ApiErrorEnvelopeSchema },
      },
      preValidation: providerGuard,
    },
    async (_request, reply) =>
      reply.code(200).send(await buildStorageAdminOverview(pool, config, adapters))
  );

  typedApp.post(
    '/api/v1/internal/storage/blobs/locate',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        body: AdminLocateBlobsInputSchema.partial().optional(),
        response: {
          200: AdminLocateBlobsResultSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: providerGuard,
    },
    async (request, reply) => {
      const result = await locateUnassignedBlobs(pool, adapters, {
        limit: request.body?.limit,
        dryRun: request.body?.dryRun,
        cursor: request.body?.cursor ?? null,
      });
      return reply.code(200).send(result);
    }
  );

  typedApp.post(
    '/api/v1/internal/storage/blobs/reconcile',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        body: AdminReconcileOrphansInputSchema.partial().optional(),
        response: {
          200: AdminReconcileOrphansResultSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: providerGuard,
    },
    async (request, reply) => {
      const report = await reconcileOrphanObjects(pool, config.managedStorageRoot, adapters, {
        dryRun: request.body?.dryRun ?? true,
        minAgeMs: request.body?.minAgeMs,
        backendIdentityKey: request.body?.backendIdentityKey,
        maxDeletes: request.body?.maxDeletes,
      });
      return reply.code(200).send(report);
    }
  );

  typedApp.get(
    '/api/v1/internal/storage/blobs/lookup',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        querystring: AdminBlobLookupQuerySchema,
        response: {
          200: AdminBlobLookupResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: providerGuard,
    },
    async (request, reply) => {
      const items = await lookupManagedBlobs(pool, request.query.query);
      return reply.code(200).send({ items });
    }
  );

  typedApp.post(
    '/api/v1/internal/storage/blobs/:blobId/destroy',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        params: BlobIdParamsSchema,
        body: InternalDestroyBlobBodySchema,
        response: {
          200: AdminDestroyBlobResultSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: providerGuard,
    },
    async (request, reply) => {
      try {
        const result = await destroyManagedBlob(pool, adapters, {
          blobId: request.params.blobId,
          reason: request.body.reason,
          overrideRetention: request.body.overrideRetention,
          actorUserId: request.body.actorUserId ?? null,
          actorLogin: request.body.actorLogin ?? null,
          requestId: request.id,
        });
        return reply.code(200).send(result);
      } catch (err) {
        if (err instanceof StorageError) {
          return sendError(reply, err.statusCode, err.code, err.message, request.id);
        }
        throw err;
      }
    }
  );

  typedApp.put(
    '/api/v1/internal/storage/backend',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        body: InternalUpdateBackendBodySchema,
        response: {
          200: StorageAdminOverviewSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: providerGuard,
    },
    async (request, reply) => {
      if (!adapters.dynamicManaged) {
        return sendError(
          reply,
          503,
          'DYNAMIC_STORAGE_DISABLED',
          '当前存储注册表未启用运行时动态引擎切换',
          request.id
        );
      }
      try {
        await adapters.dynamicManaged.updateBackendSettings(
          {
            activeBackend: request.body.activeBackend,
            ...(request.body.s3Profile ? { s3Profile: request.body.s3Profile } : {}),
            ...(request.body.backendId ? { backendId: request.body.backendId } : {}),
            ...(request.body.s3 ? { s3: request.body.s3 } : {}),
          },
          request.body.actorUserId ?? null
        );
        const overview = await buildStorageAdminOverview(pool, config, adapters);
        return reply.code(200).send(overview);
      } catch (err) {
        if (err instanceof StorageError) {
          return sendError(reply, err.statusCode, err.code, err.message, request.id);
        }
        throw err;
      }
    }
  );

  typedApp.post(
    '/api/v1/internal/storage/backend/test',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        body: TestManagedStorageBackendInputSchema,
        response: {
          200: StorageConnectionTestResultSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: providerGuard,
    },
    async (request, reply) => {
      if (!adapters.dynamicManaged) {
        return sendError(
          reply,
          503,
          'DYNAMIC_STORAGE_DISABLED',
          '当前存储注册表未启用运行时动态引擎探测',
          request.id
        );
      }
      try {
        const result = await adapters.dynamicManaged.testCandidateBackend(request.body);
        return reply.code(200).send(result);
      } catch (err) {
        if (err instanceof StorageError) {
          return sendError(reply, err.statusCode, err.code, err.message, request.id);
        }
        throw err;
      }
    }
  );

  typedApp.post(
    '/api/v1/internal/storage/remote-locations',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        body: InternalUpsertNasBodySchema,
        response: {
          201: AdminNasLocationMutationResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: providerGuard,
    },
    async (request, reply) => {
      try {
        const { actorUserId, ...nasInput } = request.body;
        const location = await createAdminRemoteLocation(
          pool,
          remoteStorage,
          nasInput,
          actorUserId ?? null
        );
        return reply.code(201).send({ location });
      } catch (err) {
        if (err instanceof StorageError) {
          return sendError(reply, err.statusCode, err.code, err.message, request.id);
        }
        throw err;
      }
    }
  );

  typedApp.put(
    '/api/v1/internal/storage/remote-locations/:locationId',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        params: LocationIdParamsSchema,
        body: InternalUpsertNasBodySchema,
        response: {
          200: AdminNasLocationMutationResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: providerGuard,
    },
    async (request, reply) => {
      try {
        const { actorUserId: _actor, ...nasInput } = request.body;
        const location = await updateAdminRemoteLocation(
          pool,
          remoteStorage,
          request.params.locationId,
          nasInput
        );
        if (!location) {
          return sendError(reply, 404, 'LOCATION_NOT_FOUND', '未找到该外部 NAS 配置', request.id);
        }
        return reply.code(200).send({ location });
      } catch (err) {
        if (err instanceof StorageError) {
          return sendError(reply, err.statusCode, err.code, err.message, request.id);
        }
        throw err;
      }
    }
  );

  typedApp.delete(
    '/api/v1/internal/storage/remote-locations/:locationId',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        params: LocationIdParamsSchema,
        response: {
          200: DeleteAdminNasLocationResponseSchema,
          401: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: providerGuard,
    },
    async (request, reply) => {
      const deleted = await deleteAdminRemoteLocation(
        pool,
        remoteStorage,
        request.params.locationId
      );
      if (!deleted) {
        return sendError(reply, 404, 'LOCATION_NOT_FOUND', '未找到该外部 NAS 配置', request.id);
      }
      return reply.code(200).send({ deleted: true });
    }
  );

  typedApp.post(
    '/api/v1/internal/storage/remote-locations/test',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        body: TestAdminNasLocationInputSchema,
        response: {
          200: StorageConnectionTestResultSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: providerGuard,
    },
    async (request, reply) => {
      try {
        const result = await testAdminRemoteLocation(request.body);
        return reply.code(200).send(result);
      } catch (err) {
        if (err instanceof StorageError) {
          return sendError(reply, err.statusCode, err.code, err.message, request.id);
        }
        throw err;
      }
    }
  );
}
