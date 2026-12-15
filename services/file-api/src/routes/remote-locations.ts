import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { createFileSessionGuard, sendError } from '../auth/session.js';
import type { FileApiConfig } from '../config/env.js';
import {
  ApiErrorEnvelopeSchema,
  ConnectNasBodySchema,
  DisconnectLocationResponseSchema,
  LocationIdParamsSchema,
  StorageLocationResponseSchema,
} from '../schemas.js';
import type { RemoteStorageService } from '../storage/remote/remote-service.js';

export function registerRemoteLocationRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient,
  remoteStorage: RemoteStorageService
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireMutationSession = createFileSessionGuard(pool, config, platformClient, {
    requireTrustedOrigin: true,
  });

  // Bind per-user NAS credentials (verified live before saving encrypted or session-only)
  typedApp.post(
    '/api/v1/locations/:locationId/connect',
    {
      schema: {
        tags: ['Locations'],
        summary: 'Bind and verify per-user credentials for a remote NAS location',
        operationId: 'connectRemoteLocation',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: LocationIdParamsSchema,
        body: ConnectNasBodySchema,
        response: {
          200: StorageLocationResponseSchema,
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

      const result = await remoteStorage.connect(
        request.params.locationId,
        session,
        request.body,
        request.id
      );
      if (!result.ok) {
        return sendError(reply, result.statusCode, result.code, result.message, request.id);
      }
      return reply.code(200).send({ location: result.location });
    }
  );

  // Disconnect & purge user's NAS credentials + cached refs
  typedApp.delete(
    '/api/v1/locations/:locationId/connect',
    {
      schema: {
        tags: ['Locations'],
        summary: 'Disconnect from a remote NAS location and purge cached credentials',
        operationId: 'disconnectRemoteLocation',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: LocationIdParamsSchema,
        response: {
          200: DisconnectLocationResponseSchema,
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

      const ok = await remoteStorage.disconnect(request.params.locationId, session, request.id);
      if (!ok) {
        return sendError(reply, 404, 'LOCATION_NOT_FOUND', '未找到该远程存储位置', request.id);
      }
      return reply.code(200).send({ disconnected: true });
    }
  );

  // Force re-probe remote NAS connectivity & capacity
  typedApp.post(
    '/api/v1/locations/:locationId/test',
    {
      schema: {
        tags: ['Locations'],
        summary: 'Re-probe connectivity and capacity for a remote NAS location',
        operationId: 'testRemoteLocationConnection',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: LocationIdParamsSchema,
        response: {
          200: StorageLocationResponseSchema,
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

      const location = await remoteStorage.testConnection(request.params.locationId, session);
      if (!location) {
        return sendError(reply, 404, 'LOCATION_NOT_FOUND', '未找到该远程存储位置', request.id);
      }
      return reply.code(200).send({ location });
    }
  );
}
