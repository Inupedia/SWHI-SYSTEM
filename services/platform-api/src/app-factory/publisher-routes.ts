import type { FastifyInstance, FastifyReply } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { PlatformApiConfig } from '../config/env.js';
import type { PlatformEventBus } from '../events/bus.js';
import { sendApiError } from '../middleware/security.js';
import {
  ApiErrorEnvelopeSchema,
  FactoryOperationLookupParamsSchema,
  FactoryOperationLookupQuerySchema,
  FactoryOperationLookupResponseSchema,
  FactoryPublishConflictErrorSchema,
  FactoryPublishRequestSchema,
  FactoryPublishResultSchema,
  FactoryUnpublishRequestSchema,
  FactoryUnpublishResultSchema,
} from '../schemas.js';
import { validateFactoryManifest } from './factory-schemas.js';
import {
  FactoryPublishError,
  applyFactoryPublish,
  applyFactoryUnpublish,
  lookupFactoryPublishOperation,
} from './publisher-service.js';
import { requireFactoryPublisher } from './service-auth.js';

function sendPublishFailure(
  reply: FastifyReply,
  error: unknown,
  requestId: string
): FastifyReply {
  if (error instanceof FactoryPublishError) {
    return reply.code(error.statusCode).send({
      error: {
        code: error.code,
        message: error.message,
        requestId,
      },
      ...(error.currentRevision !== undefined
        ? { currentRevision: error.currentRevision }
        : {}),
    });
  }
  throw error;
}

/**
 * Trusted publisher channel (server-to-server only). Creates/updates generated
 * catalog entries, owner grants, and audit records atomically. Browser admin
 * routes retain their existing session + CSRF contract.
 */
export function registerAppFactoryPublisherRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig,
  eventBus?: PlatformEventBus
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/api/v1/internal/app-factory/publish',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'Atomically publish or update a generated app manifest and owner grant',
        operationId: 'publishInternalAppFactoryApp',
        body: FactoryPublishRequestSchema,
        response: {
          200: FactoryPublishResultSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          409: FactoryPublishConflictErrorSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireFactoryPublisher(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const payload = request.body;

      const validation = validateFactoryManifest(
        payload.appId,
        payload.manifest,
        config.allowedAppOrigins
      );
      if (!validation.ok) {
        return sendApiError(reply, 400, validation.code, validation.message, request.id);
      }

      try {
        const result = await applyFactoryPublish(pool, payload, request.id);
        eventBus?.publishSync({
          topic: 'catalog.apps.changed',
          scope: { kind: 'broadcast' },
          sourceAppId: 'factory.workspace',
        });
        eventBus?.publishSync({
          topic: 'catalog.widgets.changed',
          scope: { kind: 'broadcast' },
          sourceAppId: 'factory.workspace',
        });
        return reply.code(200).send(result);
      } catch (error) {
        return sendPublishFailure(reply, error, request.id);
      }
    }
  );

  typedApp.post(
    '/api/v1/internal/app-factory/unpublish',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'Atomically disable a generated app and revoke its owner grant',
        operationId: 'unpublishInternalAppFactoryApp',
        body: FactoryUnpublishRequestSchema,
        response: {
          200: FactoryUnpublishResultSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: FactoryPublishConflictErrorSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireFactoryPublisher(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      try {
        const result = await applyFactoryUnpublish(pool, request.body, request.id);
        eventBus?.publishSync({
          topic: 'catalog.apps.changed',
          scope: { kind: 'broadcast' },
          sourceAppId: 'factory.workspace',
        });
        eventBus?.publishSync({
          topic: 'catalog.widgets.changed',
          scope: { kind: 'broadcast' },
          sourceAppId: 'factory.workspace',
        });
        return reply.code(200).send({ ...result, enabled: false });
      } catch (error) {
        return sendPublishFailure(reply, error, request.id);
      }
    }
  );

  typedApp.get(
    '/api/v1/internal/app-factory/operations/:operationId',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'Look up a committed App Factory publish/unpublish operation for reconciliation',
        operationId: 'getInternalAppFactoryOperation',
        params: FactoryOperationLookupParamsSchema,
        querystring: FactoryOperationLookupQuerySchema,
        response: {
          200: FactoryOperationLookupResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireFactoryPublisher(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const { operationId } = request.params;
      const appId = request.query.appId;

      const lookup = await lookupFactoryPublishOperation(pool, operationId, appId);
      return reply.code(200).send(lookup);
    }
  );
}
