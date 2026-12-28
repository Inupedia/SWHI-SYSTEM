import { getFileApiConfig } from '../files/system-files-routes.js';
import {
  BusinessResourceSearchQuerySchema,
  BusinessResourceSearchResultSchema,
  CreateResourceRelationInputSchema,
  ResolveBusinessResourcesInputSchema,
  ResolveBusinessResourcesResponseSchema,
  ResourceRelationSchema,
  type ResourceRelation,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { PlatformApiConfig } from '../config/env.js';
import type { PlatformEventBus } from '../events/bus.js';
import { sendApiError } from '../middleware/security.js';
import { requireUnlockedSession } from '../middleware/session.js';
import { ApiErrorEnvelopeSchema } from '../schemas.js';
import {
  createDefaultCollaborationRegistry,
  resolveUnifiedResources,
  searchUnifiedResourcesWithStatus,
} from './resource-aggregator.js';
import { registerCollaborationTaskRoutes } from './task-routes.js';

interface RelationRow {
  id: string;
  source_provider: string;
  source_type: string;
  source_id: string;
  source_version_id: string | null;
  source_label: string | null;
  relation_type: ResourceRelation['relationType'];
  target_provider: string;
  target_type: string;
  target_id: string;
  target_version_id: string | null;
  target_label: string | null;
  project_id: string | null;
  created_by_user_id: string;
  metadata: Record<string, unknown> | null;
  created_at: Date;
}

function mapRelationRow(row: RelationRow): ResourceRelation {
  return {
    id: row.id,
    source: {
      v: 1,
      provider: row.source_provider,
      type: row.source_type,
      id: row.source_id,
      ...(row.source_version_id ? { versionId: row.source_version_id } : {}),
      ...(row.source_label ? { label: row.source_label } : {}),
    },
    relationType: row.relation_type,
    target: {
      v: 1,
      provider: row.target_provider,
      type: row.target_type,
      id: row.target_id,
      ...(row.target_version_id ? { versionId: row.target_version_id } : {}),
      ...(row.target_label ? { label: row.target_label } : {}),
    },
    projectId: row.project_id,
    createdByUserId: row.created_by_user_id,
    metadata: row.metadata ?? {},
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : new Date(row.created_at).toISOString(),
  };
}

export function registerCollaborationRoutes(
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
    '/api/v1/collaboration/resources/search',
    {
      schema: {
        tags: ['Collaboration'],
        summary: 'Search unified business resources across users, apps, and collaboration tasks',
        operationId: 'searchCollaborationResources',
        body: BusinessResourceSearchQuerySchema,
        response: {
          200: BusinessResourceSearchResultSchema,
          401: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const session = requireUnlockedSession(request, reply, config, false);
      if (!session) return;
      const outcome = await searchUnifiedResourcesWithStatus(
        pool,
        request.body,
        {
          userId: session.user.id,
          login: session.user.enterpriseLogin ?? session.user.login,
          authRealm,
          roles: session.user.roles,
        },
        {
          registry,
          fileService,
          remoteServices,
          onProviderError: (providerId, op, err) => {
            request.log.warn({ providerId, op, err }, 'Collaboration resource provider failed');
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
    '/api/v1/collaboration/resources/resolve',
    {
      schema: {
        tags: ['Collaboration'],
        summary: 'Batch resolve canonical BusinessResourceRef objects into display metadata',
        operationId: 'resolveCollaborationResources',
        body: ResolveBusinessResourcesInputSchema,
        response: {
          200: ResolveBusinessResourcesResponseSchema,
          401: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const session = requireUnlockedSession(request, reply, config, false);
      if (!session) return;
      const items = await resolveUnifiedResources(
        pool,
        request.body.refs,
        {
          userId: session.user.id,
          login: session.user.enterpriseLogin ?? session.user.login,
          authRealm,
          roles: session.user.roles,
        },
        {
          registry,
          fileService,
          remoteServices,
          onProviderError: (providerId, op, err) => {
            request.log.warn({ providerId, op, err }, 'Collaboration resource resolve failed');
          },
        }
      );
      return reply.code(200).send({ items });
    }
  );

  typedApp.get(
    '/api/v1/collaboration/relations',
    {
      schema: {
        tags: ['Collaboration'],
        summary: 'List cross-app resource relations',
        operationId: 'listCollaborationRelations',
        querystring: z.object({
          resourceId: z.string().trim().max(160).optional(),
          resourceType: z.string().trim().max(64).optional(),
          projectId: z.string().trim().max(128).optional(),
        }),
        response: {
          200: z.object({ items: z.array(ResourceRelationSchema) }),
          401: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const session = requireUnlockedSession(request, reply, config, false);
      if (!session) return;

      const params: unknown[] = [];
      const where: string[] = [];
      if (request.query.resourceId) {
        params.push(request.query.resourceId);
        where.push(`(source_id = $${params.length} OR target_id = $${params.length})`);
      }
      if (request.query.resourceType) {
        params.push(request.query.resourceType);
        where.push(`(source_type = $${params.length} OR target_type = $${params.length})`);
      }
      if (request.query.projectId) {
        params.push(request.query.projectId);
        where.push(`project_id = $${params.length}`);
      }
      const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const { rows } = await pool.query<RelationRow>(
        `SELECT * FROM collab_resource_relations ${clause} ORDER BY created_at DESC LIMIT 100`,
        params
      );
      return reply.code(200).send({ items: rows.map(mapRelationRow) });
    }
  );

  typedApp.post(
    '/api/v1/collaboration/relations',
    {
      schema: {
        tags: ['Collaboration'],
        summary: 'Create a directed relation between two BusinessResourceRef objects',
        operationId: 'createCollaborationRelation',
        body: CreateResourceRelationInputSchema,
        response: {
          201: z.object({ item: ResourceRelationSchema }),
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const session = requireUnlockedSession(request, reply, config, true);
      if (!session) return;
      const { source, relationType, target, projectId, metadata } = request.body;
      const { rows } = await pool.query<RelationRow>(
        `INSERT INTO collab_resource_relations
           (source_provider, source_type, source_id, source_version_id, source_label,
            relation_type, target_provider, target_type, target_id, target_version_id, target_label,
            project_id, created_by_user_id, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb)
         RETURNING *`,
        [
          source.provider,
          source.type,
          source.id,
          source.versionId ?? null,
          source.label ?? null,
          relationType,
          target.provider,
          target.type,
          target.id,
          target.versionId ?? null,
          target.label ?? null,
          projectId ?? source.projectId ?? target.projectId ?? null,
          session.user.id,
          JSON.stringify(metadata ?? {}),
        ]
      );
      return reply.code(201).send({ item: mapRelationRow(rows[0]!) });
    }
  );

  typedApp.delete(
    '/api/v1/collaboration/relations/:id',
    {
      schema: {
        tags: ['Collaboration'],
        summary: 'Delete a resource relation created by the current user or admin',
        operationId: 'deleteCollaborationRelation',
        params: z.object({ id: z.string().uuid() }),
        response: {
          204: z.undefined(),
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const session = requireUnlockedSession(request, reply, config, true);
      if (!session) return;
      const isAdmin = session.user.roles.includes('platform_admin');
      const res = await pool.query(
        isAdmin
          ? `DELETE FROM collab_resource_relations WHERE id = $1`
          : `DELETE FROM collab_resource_relations WHERE id = $1 AND created_by_user_id = $2`,
        isAdmin ? [request.params.id] : [request.params.id, session.user.id]
      );
      if ((res.rowCount ?? 0) === 0) {
        return sendApiError(reply, 404, 'NOT_FOUND', 'Resource relation not found', request.id);
      }
      return reply.code(204).send();
    }
  );

  registerCollaborationTaskRoutes(app, pool, config, eventBus);
}
