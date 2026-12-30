import {
  NodeStoragePolicySchema,
  RegisterDomainS3BackendInputSchema,
  StorageAdminOverviewSchema,
  UpdateLocationStoragePolicyInputSchema,
  UpdateNodeStoragePolicyInputSchema,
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
import {
  updateLocationStoragePolicy,
  updateNodeStoragePolicy,
} from '../storage/domain-bucket-manager.js';
import type { FileRouteAdapters } from '../storage/registry.js';
import { requireProviderToken } from './providers.js';

const InternalRegisterDomainS3BodySchema = RegisterDomainS3BackendInputSchema.extend({
  actorUserId: z.string().uuid().nullable().optional(),
});

const LocationIdParamsSchema = z.object({
  locationId: z.string().trim().min(1).max(80),
});

const NodeIdParamsSchema = z.object({
  nodeId: z.string().uuid(),
});

export function registerInternalStorageRoutingRoutes(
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
    if (!requireProviderToken(request, reply, config, ['platform'])) return reply;
  };

  typedApp.post(
    '/api/v1/internal/storage/backends/s3',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        body: InternalRegisterDomainS3BodySchema,
        response: {
          201: StorageAdminOverviewSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          502: ApiErrorEnvelopeSchema,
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
          '当前存储注册表未启用运行时动态多存储桶注册',
          request.id
        );
      }
      try {
        const { actorUserId, ...input } = request.body;
        await adapters.dynamicManaged.registerDomainS3Bucket(input, actorUserId ?? null);
        const overview = await buildStorageAdminOverview(pool, config, adapters);
        return reply.code(201).send(overview);
      } catch (err) {
        if (err instanceof StorageError) {
          return sendError(reply, err.statusCode, err.code, err.message, request.id);
        }
        throw err;
      }
    }
  );

  typedApp.put(
    '/api/v1/internal/storage/locations/:locationId/policy',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        params: LocationIdParamsSchema,
        body: UpdateLocationStoragePolicyInputSchema,
        response: {
          200: StorageAdminOverviewSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: providerGuard,
    },
    async (request, reply) => {
      try {
        await updateLocationStoragePolicy(pool, request.params.locationId, request.body);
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

  typedApp.put(
    '/api/v1/internal/storage/nodes/:nodeId/policy',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        params: NodeIdParamsSchema,
        body: UpdateNodeStoragePolicyInputSchema,
        response: {
          200: NodeStoragePolicySchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: providerGuard,
    },
    async (request, reply) => {
      try {
        const policy = await updateNodeStoragePolicy(pool, request.params.nodeId, request.body);
        return reply.code(200).send(policy);
      } catch (err) {
        if (err instanceof StorageError) {
          return sendError(reply, err.statusCode, err.code, err.message, request.id);
        }
        throw err;
      }
    }
  );
}
