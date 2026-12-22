import {
  checkNodeAccess,
  ownsPersonalNode,
  type FileActor,
} from '../../auth/scope.js';
import { requireFileSession, sendError } from '../../auth/session.js';
import {
  ApiErrorEnvelopeSchema,
  ResourceLinksParamsSchema,
  ResourceLinksQuerySchema,
  ResourceLinksResponseSchema,
} from '../../schemas.js';
import { requireProviderToken, resolveProviderActor, toFileActor } from '../providers.js';
import {
  mapResourceLink,
  type ReferenceRouteContext,
  type ResourceLinkRow,
} from './shared.js';

export function registerListReferenceLinksRoute(ctx: ReferenceRouteContext): void {
  const { typedApp, pool, config, platformClient } = ctx;

  // 6. GET /api/v1/references/:resourceId/links — Dual-auth (PROVIDER_TOKEN+userId OR user session cookie) with visibility filtering
  typedApp.get(
    '/api/v1/references/:resourceId/links',
    {
      schema: {
        tags: ['References'],
        summary: 'List business resource links visible to the authenticated user for a file resource',
        operationId: 'listReferenceLinks',
        security: [{ sessionCookie: [] }],
        params: ResourceLinksParamsSchema,
        querystring: ResourceLinksQuerySchema,
        response: {
          200: ResourceLinksResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const { resourceId } = request.params;
      const { userId, userLogin, projectId } = request.query;

      let actor: FileActor;
      const hasAuthHeader =
        typeof request.headers.authorization === 'string' && request.headers.authorization.length > 0;
      if (hasAuthHeader) {
        if (!requireProviderToken(request, reply, config)) return;
        if (!userId) {
          return sendError(
            reply,
            400,
            'VALIDATION_ERROR',
            'userId query parameter is required when using Bearer provider authentication',
            request.id
          );
        }
        const resolved = await resolveProviderActor(pool, { userId, userLogin });
        const fileActor = resolved ? toFileActor(resolved) : null;
        if (!fileActor) {
          return sendError(reply, 400, 'VALIDATION_ERROR', 'Valid userId is required', request.id);
        }
        actor = fileActor;
      } else {
        const session = await requireFileSession(request, reply, pool, config, platformClient);
        if (!session) return;
        actor = session.user;
      }

      const access = await checkNodeAccess(pool, actor, resourceId, 'read', { allowTrash: false });
      if (!access.allowed || !access.node) {
        return sendError(
          reply,
          access.reason === 'NOT_FOUND' ? 404 : 403,
          access.reason ?? 'FORBIDDEN',
          access.reason === 'NOT_FOUND' ? 'Resource not found' : 'Access denied',
          request.id
        );
      }

      const node = access.node;
      const hasSpaceAccess =
        node.location_category === 'personal'
          ? ownsPersonalNode(node, actor)
          : node.membership !== null && node.membership !== undefined && node.membership !== 'none';

      const params: unknown[] = [resourceId];
      const conditions: string[] = ['node_id = $1'];
      if (projectId) {
        params.push(projectId);
        conditions.push(`project_id = $${params.length}`);
      }
      // Direct-share recipients without space membership only see links they themselves created.
      if (!hasSpaceAccess) {
        params.push(actor.id);
        conditions.push(`created_by_user_id = $${params.length}::uuid`);
      }

      const { rows } = await pool.query<ResourceLinkRow>(
        `SELECT * FROM fs_resource_links
         WHERE ${conditions.join(' AND ')}
         ORDER BY created_at DESC, id`,
        params
      );

      return reply.code(200).send({
        links: rows.map(mapResourceLink),
      });
    }
  );
}
