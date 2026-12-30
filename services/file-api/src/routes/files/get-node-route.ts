import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../../auth/platform-client.js';
import {
  checkNodeAccess,
  favoriteActorMatchSql,
  resolveLocationPermission,
} from '../../auth/scope.js';
import { createFileSessionGuard, sendError } from '../../auth/session.js';
import { canTraverseAncestorFolder } from '../../auth/subfolder-traversal.js';
import type { FileApiConfig } from '../../config/env.js';
import {
  ApiErrorEnvelopeSchema,
  NodeIdParamsSchema,
  NodeResponseSchema,
} from '../../schemas.js';
import type { RemoteStorageService } from '../../storage/remote/remote-service.js';
import {
  mapFileNode,
  nodeAuthorityColumns,
  type RawNodeRow,
} from './shared.js';

export function registerGetNodeRoute(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient,
  remoteStorage?: RemoteStorageService
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireReadSession = createFileSessionGuard(pool, config, platformClient);

  typedApp.get(
    '/api/v1/nodes/:id',
    {
      schema: {
        tags: ['Nodes'],
        summary: 'Get metadata and ResourceRef for a single file or folder node',
        operationId: 'getNode',
        security: [{ sessionCookie: [] }],
        params: NodeIdParamsSchema,
        response: {
          200: NodeResponseSchema,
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
      const { id } = request.params;

      const access = await checkNodeAccess(pool, session.user, id, 'read', {
        allowPinnedMetadataOnLatest: true,
      });
      let allowTraverseOpen = false;
      if (!access.allowed) {
        if (access.reason === 'NOT_FOUND' && remoteStorage) {
          const remote = await remoteStorage.findNodeById(id, session);
          if (remote) return reply.code(200).send({ node: remote.node });
        }
        const folderMeta = await pool.query<{ location_id: string; kind: string }>(
          `SELECT location_id, kind FROM fs_nodes WHERE id = $1 AND status = 'active' LIMIT 1`,
          [id]
        );
        const fRow = folderMeta.rows[0];
        if (fRow && fRow.kind === 'folder') {
          const locPerm = await resolveLocationPermission(pool, session.user, fRow.location_id);
          if (locPerm.permission !== 'none') {
            const trav = await canTraverseAncestorFolder(pool, session.user, id, fRow.location_id);
            if (trav.allowed) allowTraverseOpen = true;
          }
        }
        if (!allowTraverseOpen) {
          return sendError(
            reply,
            access.reason === 'NOT_FOUND' ? 404 : 403,
            access.reason ?? 'FORBIDDEN',
            access.reason === 'NOT_FOUND' ? 'Resource not found' : 'Access denied',
            request.id
          );
        }
      }

      const res = await pool.query<RawNodeRow>(
        `SELECT n.*, ${nodeAuthorityColumns('$2', '$3')},
                EXISTS (SELECT 1 FROM fs_favorites f WHERE ${favoriteActorMatchSql('f', '$2', '$3')} AND f.node_id = n.id) AS is_favorite
         FROM fs_nodes n
         JOIN fs_locations l ON l.id = n.location_id
         WHERE n.id = $1`,
        [id, session.user.id, session.user.login]
      );
      const row = res.rows[0];
      if (!row) return sendError(reply, 404, 'NOT_FOUND', 'Resource not found', request.id);
      return reply
        .code(200)
        .send({ node: mapFileNode(row, config.appId, session.user, { allowTraverseOpen }) });
    }
  );
}
