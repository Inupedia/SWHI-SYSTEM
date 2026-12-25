import {
  AdminBlobLookupQuerySchema,
  AdminBlobLookupResponseSchema,
  AdminDestroyBlobInputSchema,
  AdminDestroyBlobResultSchema,
  AdminLocateBlobsInputSchema,
  AdminLocateBlobsResultSchema,
  AdminReconcileOrphansInputSchema,
  AdminReconcileOrphansResultSchema,
  SYSTEM_STORAGE_PERMISSIONS,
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

const BlobIdParamsSchema = z.object({
  blobId: z.string().uuid(),
});

export function registerStorageBlobAdminRoutes(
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
        if (
          !requireSystemPermission(
            request,
            reply,
            config,
            false,
            SYSTEM_STORAGE_PERMISSIONS.manageBlobs
          )
        )
          return reply;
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
        summary:
          'Permanently destroy a content-addressed physical blob across all versions (platform_admin only)',
        operationId: 'destroyAdminStorageBlob',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: BlobIdParamsSchema,
        body: AdminDestroyBlobInputSchema,
        response: { 200: AdminDestroyBlobResultSchema, ...adminMutationResponses },
      },
      preValidation: async (request, reply) => {
        if (
          !requireSystemPermission(
            request,
            reply,
            config,
            true,
            SYSTEM_STORAGE_PERMISSIONS.manageBlobs
          )
        )
          return reply;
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

  typedApp.post(
    '/api/v1/admin/storage/blobs/locate',
    {
      schema: {
        tags: ['Admin'],
        summary:
          'Batch-locate registered storage backend ownership for historical unlocated physical blobs (platform_admin only)',
        operationId: 'locateAdminStorageBlobs',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: AdminLocateBlobsInputSchema,
        response: { 200: AdminLocateBlobsResultSchema, ...adminMutationResponses },
      },
      preValidation: async (request, reply) => {
        if (
          !requireSystemPermission(
            request,
            reply,
            config,
            true,
            SYSTEM_STORAGE_PERMISSIONS.manageBlobs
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
        path: '/api/v1/internal/storage/blobs/locate',
        body: request.body,
        schema: AdminLocateBlobsResultSchema,
        timeoutMs: 30_000,
      });
      if (!data) return;
      await recordAuditEvent(pool, {
        actorId,
        action: 'admin.storage.blob.locate',
        targetType: 'storage_blob_pool',
        targetId: 'locate',
        outcome: 'success',
        requestId: request.id,
        metadata: {
          dryRun: data.dryRun,
          scannedCount: data.scannedCount,
          locatedCount: data.locatedCount,
          ambiguousCount: data.ambiguousCount,
          missingCount: data.missingCount,
        },
      });
      return reply.code(200).send(data);
    }
  );

  typedApp.post(
    '/api/v1/admin/storage/blobs/reconcile',
    {
      schema: {
        tags: ['Admin'],
        summary:
          'Scan or clean up untracked physical orphan objects older than grace window across POSIX/S3 backends (platform_admin only)',
        operationId: 'reconcileAdminStorageOrphans',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: AdminReconcileOrphansInputSchema,
        response: { 200: AdminReconcileOrphansResultSchema, ...adminMutationResponses },
      },
      preValidation: async (request, reply) => {
        if (
          !requireSystemPermission(
            request,
            reply,
            config,
            true,
            SYSTEM_STORAGE_PERMISSIONS.manageBlobs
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
        path: '/api/v1/internal/storage/blobs/reconcile',
        body: request.body,
        schema: AdminReconcileOrphansResultSchema,
        timeoutMs: 30_000,
      });
      if (!data) return;
      await recordAuditEvent(pool, {
        actorId,
        action: 'admin.storage.blob.reconcile',
        targetType: 'storage_blob_pool',
        targetId: 'reconcile',
        outcome: 'success',
        requestId: request.id,
        metadata: {
          dryRun: data.dryRun,
          totalOrphansFound: data.totalOrphansFound,
          totalDeleted: data.totalDeleted,
        },
      });
      return reply.code(200).send(data);
    }
  );
}
