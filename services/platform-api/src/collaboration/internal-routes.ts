import { getFileApiConfig } from '../files/system-files-routes.js';
import {
  BusinessResourceRefSchema,
  BusinessResourceSearchQuerySchema,
  CreateCollaborationTaskInputSchema,
  UpdateCollaborationTaskInputSchema,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import { authenticateService } from '../auth/service-credentials.js';
import type { PlatformApiConfig } from '../config/env.js';
import type { PlatformEventBus } from '../events/bus.js';
import { publishCollabTaskInvalidation } from '../events/routes.js';
import { sendApiError } from '../middleware/security.js';
import {
  createDefaultCollaborationRegistry,
  resolveUnifiedResources,
  searchUnifiedResourcesWithStatus,
} from './resource-aggregator.js';
import {
  createCollaborationTaskIdempotent,
  getCollaborationTaskAuthorized,
  updateCollaborationTaskAuthorized,
} from './task-routes.js';

const InternalActorSchema = z.object({
  userId: z.string().uuid(),
  login: z.string().trim().min(1).max(80),
  roles: z.array(z.string()).default([]),
});

export function registerInternalCollaborationRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig,
  eventBus?: PlatformEventBus
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const fileService = getFileApiConfig(config) ?? undefined;
  const remoteServices = config.collaborationServices;
  const registry = createDefaultCollaborationRegistry(config);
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
      const outcome = await searchUnifiedResourcesWithStatus(
        pool,
        request.body.query,
        {
          userId: request.body.actor.userId,
          login: request.body.actor.login,
          authRealm,
          roles: request.body.actor.roles,
        },
        {
          registry,
          fileService,
          remoteServices,
          onProviderError: (providerId, op, err) => {
            request.log.warn(
              { providerId, op, err },
              'Internal collaboration resource provider failed'
            );
          },
        }
      );
      return reply.code(200).send({
        items: outcome.items,
        total: outcome.items.length,
        ...(outcome.partial
          ? { partial: true, failedProviders: outcome.failedProviders }
          : {}),
      });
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
          authorizedTaskIds: z.array(z.string().uuid()).max(100).optional(),
        }),
      },
    },
    async (request, reply) => {
      const svc = authenticateService(request, config.serviceCredentials);
      if (!svc) {
        return sendApiError(reply, 401, 'UNAUTHORIZED_SERVICE', 'Invalid service credentials', request.id);
      }
      const items = await resolveUnifiedResources(
        pool,
        request.body.refs,
        {
          userId: request.body.actor.userId,
          login: request.body.actor.login,
          authRealm,
          roles: request.body.actor.roles,
        },
        {
          registry,
          fileService,
          remoteServices,
          authorizedTaskIds: request.body.authorizedTaskIds,
          onProviderError: (providerId, op, err) => {
            request.log.warn(
              { providerId, op, err },
              'Internal collaboration resource resolve failed'
            );
          },
        }
      );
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
            participantUserIds: z.array(z.string().uuid()).max(200).optional(),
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
      if (created) {
        publishCollabTaskInvalidation(
          eventBus,
          task,
          request.body.task.participantUserIds ?? [request.body.actor.userId]
        );
      }
      return reply.code(created ? 201 : 200).send({ item: task });
    }
  );

  typedApp.post(
    '/api/v1/internal/collaboration/tasks/get',
    {
      schema: {
        hide: true,
        body: z.object({
          actor: InternalActorSchema,
          taskId: z.string().uuid(),
          authorizedTaskIds: z.array(z.string().uuid()).max(20).optional(),
        }),
      },
    },
    async (request, reply) => {
      const svc = authenticateService(request, config.serviceCredentials);
      if (!svc) {
        return sendApiError(reply, 401, 'UNAUTHORIZED_SERVICE', 'Invalid service credentials', request.id);
      }
      const found = await getCollaborationTaskAuthorized({
        pool,
        taskId: request.body.taskId,
        actorUserId: request.body.actor.userId,
        isAdmin: request.body.actor.roles.includes('platform_admin'),
        authorizedTaskIds: request.body.authorizedTaskIds,
      });
      if (!found) {
        return sendApiError(reply, 404, 'NOT_FOUND', 'Collaboration task not found or access denied', request.id);
      }
      return reply.code(200).send({
        item: found.task,
        creatorDisplayName: found.creatorDisplayName,
      });
    }
  );

  typedApp.post(
    '/api/v1/internal/collaboration/tasks/update',
    {
      schema: {
        hide: true,
        body: z.object({
          actor: InternalActorSchema,
          taskId: z.string().uuid(),
          authorizedTaskIds: z.array(z.string().uuid()).max(20).optional(),
          patch: UpdateCollaborationTaskInputSchema,
        }),
      },
    },
    async (request, reply) => {
      const svc = authenticateService(request, config.serviceCredentials);
      if (!svc) {
        return sendApiError(reply, 401, 'UNAUTHORIZED_SERVICE', 'Invalid service credentials', request.id);
      }
      const updated = await updateCollaborationTaskAuthorized({
        pool,
        taskId: request.body.taskId,
        actorUserId: request.body.actor.userId,
        isAdmin: request.body.actor.roles.includes('platform_admin'),
        authorizedTaskIds: request.body.authorizedTaskIds,
        body: request.body.patch,
        correlationId: request.id,
      });
      if (!updated) {
        return sendApiError(reply, 404, 'NOT_FOUND', 'Collaboration task not found or access denied', request.id);
      }
      publishCollabTaskInvalidation(eventBus, updated.task, [request.body.actor.userId]);
      return reply.code(200).send({
        item: updated.task,
        previousStatus: updated.previousStatus,
        creatorDisplayName: updated.creatorDisplayName,
      });
    }
  );
}
