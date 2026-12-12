import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';
import {
  FactoryPublishRequestSchema,
  FactoryUnpublishRequestSchema,
  validateFactoryManifest,
} from './factory-schemas.js';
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
  config: PlatformApiConfig
): void {
  app.post('/api/v1/internal/app-factory/publish', async (request, reply) => {
    const publisher = requireFactoryPublisher(request, reply, config);
    if (!publisher) return;

    const parsed = FactoryPublishRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendApiError(
        reply,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid factory publish payload',
        request.id
      );
    }
    if (parsed.data.manifest.id !== parsed.data.appId) {
      return sendApiError(
        reply,
        400,
        'ID_MISMATCH',
        'appId must match manifest.id',
        request.id
      );
    }

    const validation = validateFactoryManifest(
      parsed.data.appId,
      parsed.data.manifest,
      config.allowedAppOrigins
    );
    if (!validation.ok) {
      return sendApiError(reply, 400, validation.code, validation.message, request.id);
    }

    try {
      const result = await applyFactoryPublish(pool, parsed.data, request.id);
      return reply.code(200).send(result);
    } catch (error) {
      return sendPublishFailure(reply, error, request.id);
    }
  });

  app.post('/api/v1/internal/app-factory/unpublish', async (request, reply) => {
    const publisher = requireFactoryPublisher(request, reply, config);
    if (!publisher) return;

    const parsed = FactoryUnpublishRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendApiError(
        reply,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid factory unpublish payload',
        request.id
      );
    }

    try {
      const result = await applyFactoryUnpublish(pool, parsed.data, request.id);
      return reply.code(200).send({ ...result, enabled: false });
    } catch (error) {
      return sendPublishFailure(reply, error, request.id);
    }
  });

  app.get('/api/v1/internal/app-factory/operations/:operationId', async (request, reply) => {
    const publisher = requireFactoryPublisher(request, reply, config);
    if (!publisher) return;

    const operationId = (request.params as { operationId?: string }).operationId?.trim() ?? '';
    if (operationId.length < 8 || operationId.length > 128) {
      return sendApiError(reply, 400, 'VALIDATION_ERROR', 'Invalid operationId', request.id);
    }
    const query = request.query as { appId?: string };
    const appId = typeof query.appId === 'string' && query.appId.trim().length > 0
      ? query.appId.trim()
      : undefined;

    const lookup = await lookupFactoryPublishOperation(pool, operationId, appId);
    return reply.code(200).send(lookup);
  });
}
