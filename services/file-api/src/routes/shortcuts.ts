import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { FileApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { checkNodeAccess } from '../auth/scope.js';
import { createFileSessionGuard, sendError } from '../auth/session.js';
import {
  ApiErrorEnvelopeSchema,
  FolderShortcutsResponseSchema,
  NodeIdParamsSchema,
  OkResponseSchema,
} from '../schemas.js';
import { lockNodeLocation, withFileTransaction } from '../storage/tree.js';

export function registerFolderShortcuts(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireReadSession = createFileSessionGuard(pool, config, platformClient);
  const requireMutationSession = createFileSessionGuard(pool, config, platformClient, {
    requireTrustedOrigin: true,
  });

  typedApp.get(
    '/api/v1/folder-shortcuts',
    {
      schema: {
        tags: ['Shortcuts'],
        summary: 'List pinned folder shortcuts for the current user',
        operationId: 'listFolderShortcuts',
        security: [{ sessionCookie: [] }],
        response: {
          200: FolderShortcutsResponseSchema,
          401: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireReadSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;

      const { rows } = await pool.query<{
        id: string;
        name: string;
        locationId: string;
        virtualPath: string;
      }>(
        `SELECT n.id, n.name, n.location_id AS "locationId", n.virtual_path AS "virtualPath"
         FROM fs_folder_shortcuts s
         JOIN fs_nodes n ON n.id = s.node_id
         JOIN fs_locations l ON l.id = n.location_id AND l.enabled
         WHERE s.user_id = $1
           AND n.kind = 'folder'
           AND n.status = 'active'
           AND NOT fs_hidden_by_parent(n.parent_id)
         ORDER BY s.created_at DESC, n.id
         LIMIT 100`,
        [session.user.id]
      );
      const checks = await Promise.all(
        rows.map(async (row) => {
          const access = await checkNodeAccess(pool, session.user, row.id, 'browse');
          return access.allowed ? row : null;
        })
      );
      return reply.code(200).send({
        shortcuts: checks.filter((row): row is NonNullable<typeof row> => row !== null),
      });
    }
  );

  typedApp.put(
    '/api/v1/folder-shortcuts/:id',
    {
      schema: {
        tags: ['Shortcuts'],
        summary: 'Pin a folder as a personal shortcut',
        operationId: 'addFolderShortcut',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: NodeIdParamsSchema,
        response: {
          200: OkResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireMutationSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const { id } = request.params;

      const pinned = await withFileTransaction(pool, async (db) => {
        await lockNodeLocation(db, id);
        const access = await checkNodeAccess(db, session.user, id, 'read');
        if (access.node?.kind !== 'folder' || access.node.status !== 'active') {
          sendError(reply, 403, 'FORBIDDEN', 'Folder is unavailable', request.id);
          return false;
        }
        await db.query(
          'INSERT INTO fs_folder_shortcuts (user_id, node_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [session.user.id, id]
        );
        return true;
      });
      if (!pinned) return;
      return reply.code(200).send({ ok: true });
    }
  );

  typedApp.delete(
    '/api/v1/folder-shortcuts/:id',
    {
      schema: {
        tags: ['Shortcuts'],
        summary: 'Remove a folder from personal shortcuts',
        operationId: 'removeFolderShortcut',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: NodeIdParamsSchema,
        response: {
          200: OkResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireMutationSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const { id } = request.params;

      await pool.query(
        'DELETE FROM fs_folder_shortcuts WHERE user_id = $1 AND node_id = $2',
        [session.user.id, id]
      );
      return reply.code(200).send({ ok: true });
    }
  );
}
