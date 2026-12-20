import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import { sendError, timingSafeEqualString } from '../auth/session.js';
import type { ProductionApiConfig } from '../config/env.js';
import { reconcilePendingAttachmentLinks } from '../files-bridge/commit-links.js';

function requireInternalToken(
  request: FastifyRequest,
  reply: FastifyReply,
  config: ProductionApiConfig
): boolean {
  const auth = request.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    sendError(reply, 401, 'UNAUTHORIZED_PROVIDER', 'Missing Bearer provider token', request.id);
    return false;
  }
  if (!timingSafeEqualString(auth.slice('Bearer '.length), config.providerToken)) {
    sendError(reply, 401, 'UNAUTHORIZED_PROVIDER', 'Invalid Bearer provider token', request.id);
    return false;
  }
  return true;
}

const ReconcileBodySchema = z
  .object({
    limit: z.number().int().min(1).max(200).optional(),
    maxRetries: z.number().int().min(1).max(50).optional(),
  })
  .default({});

export function registerInternalFilesBridgeRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: ProductionApiConfig
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/api/v1/internal/files-bridge/reconcile',
    {
      schema: {
        hide: true,
        body: ReconcileBodySchema,
      },
      preValidation: async (request, reply) => {
        if (!requireInternalToken(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      if (!config.fileApi) {
        return sendError(
          reply,
          503,
          'FILE_SERVICE_NOT_CONFIGURED',
          'FILE_API_PROVIDER_TOKEN is not configured',
          request.id
        );
      }
      const result = await reconcilePendingAttachmentLinks({
        pool,
        fileApi: config.fileApi,
        limit: request.body.limit,
        maxRetries: request.body.maxRetries,
      });
      return reply.code(200).send(result);
    }
  );
}
