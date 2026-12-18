import { ProjectFileCategorySchema, ProjectFileSpaceSchema } from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { createFileSessionGuard, sendError } from '../auth/session.js';
import type { FileApiConfig } from '../config/env.js';
import { ApiErrorEnvelopeSchema } from '../schemas.js';
import { getProjectFileSpace } from '../storage/project-spaces.js';

const ProjectSpaceParamsSchema = z.object({
  projectId: z.string().trim().min(1).max(128),
});

const ProjectSpaceQuerySchema = z.object({
  category: ProjectFileCategorySchema.optional(),
});

export function registerProjectSpaceRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireReadSession = createFileSessionGuard(pool, config, platformClient);

  typedApp.get(
    '/api/v1/project-spaces/:projectId',
    {
      schema: {
        tags: ['Locations'],
        summary: 'Resolve the dedicated VFS folder space and category subfolder for a business project',
        operationId: 'getProjectFileSpace',
        security: [{ sessionCookie: [] }],
        params: ProjectSpaceParamsSchema,
        querystring: ProjectSpaceQuerySchema,
        response: {
          200: ProjectFileSpaceSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireReadSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const { projectId } = request.params;
      const { category } = request.query;

      const resolved = await getProjectFileSpace(pool, session.user, projectId, category);
      if (resolved.status === 'not_found') {
        return sendError(reply, 404, 'NOT_FOUND', 'Project file space not found', request.id);
      }
      if (resolved.status === 'forbidden') {
        return sendError(reply, 403, 'FORBIDDEN', 'Access denied to project file space', request.id);
      }
      return reply.code(200).send(resolved.space);
    }
  );
}
