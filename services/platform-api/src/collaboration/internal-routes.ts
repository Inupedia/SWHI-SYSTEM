import { getFileApiConfig } from '../files/system-files-routes.js';
import {
  BusinessResourceRefSchema,
  BusinessResourceSearchQuerySchema,
  CreateCollaborationTaskInputSchema,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import { authenticateService } from '../auth/service-credentials.js';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';
import { resolveUnifiedResources, searchUnifiedResources } from './resource-aggregator.js';
import { createCollaborationTaskIdempotent } from './task-routes.js';

const InternalActorSchema = z.object({
  userId: z.string().uuid(),
  login: z.string().trim().min(1).max(80),
  roles: z.array(z.string()).default([]),
});

export function registerInternalCollaborationRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const fileService = getFileApiConfig(config) ?? undefined;
  const authRealm = config.enterprise?.realm ?? 'local';

  typedApp.post(
    '/api/v1/internal/collaboration/resources/search',
    {
      schema: {
        hide: true,
        body: z.object({
          actor: InternalActorSchema,
          query: BusinessResourceSearchQuerySchema,
        }),
      },
    },
    async (request, reply) => {
      const svc = authenticateService(request, config.serviceCredentials);
      if (!svc) {
        return sendApiError(reply, 401, 'UNAUTHORIZED_SERVICE', 'Invalid service credentials', request.id);
      }
      const items = await searchUnifiedResources(pool, request.body.query, {
        userId: request.body.actor.userId,
        login: request.body.actor.login,
        authRealm,
        roles: request.body.actor.roles,
      }, undefined, fileService);
      return reply.code(200).send({ items, total: items.length });
    }
  );

  typedApp.post(
    '/api/v1/internal/collaboration/resources/resolve',
    {
      schema: {
        hide: true,
        body: z.object({
          actor: InternalActorSchema,
          refs: z.array(BusinessResourceRefSchema).max(100),
        }),
      },
    },
    async (request, reply) => {
      const svc = authenticateService(request, config.serviceCredentials);
      if (!svc) {
        return sendApiError(reply, 401, 'UNAUTHORIZED_SERVICE', 'Invalid service credentials', request.id);
      }
      const items = await resolveUnifiedResources(pool, request.body.refs, {
        userId: request.body.actor.userId,
        login: request.body.actor.login,
        authRealm,
        roles: request.body.actor.roles,
      }, { fileService });
      return reply.code(200).send({ items });
    }
  );

  typedApp.post(
    '/api/v1/internal/collaboration/tasks',
    {
      schema: {
        hide: true,
        body: z.object({
          actor: InternalActorSchema,
          task: CreateCollaborationTaskInputSchema.extend({
            operationId: z.string().trim().min(4).max(128).optional(),
          }),
        }),
      },
    },
    async (request, reply) => {
      const svc = authenticateService(request, config.serviceCredentials);
      if (!svc) {
        return sendApiError(reply, 401, 'UNAUTHORIZED_SERVICE', 'Invalid service credentials', request.id);
      }
      const { task, created } = await createCollaborationTaskIdempotent({
        pool,
        actorUserId: request.body.actor.userId,
        body: request.body.task,
        correlationId: request.id,
      });
      return reply.code(created ? 201 : 200).send({ item: task });
    }
  );
}
