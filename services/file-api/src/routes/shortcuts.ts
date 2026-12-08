import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { FileApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { checkNodeAccess } from '../auth/scope.js';
import { requireFileSession, sendError, verifyTrustedOrigin } from '../auth/session.js';
import { lockNodeLocation, withFileTransaction } from '../storage/tree.js';

export function registerFolderShortcuts(
  app: FastifyInstance, pool: Pool, config: FileApiConfig, platformClient: PlatformAuthClient
): void {
  app.get('/api/v1/folder-shortcuts', async (request, reply) => {
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;
    const { rows } = await pool.query(
      `SELECT n.id, n.name, n.location_id AS "locationId", n.virtual_path AS "virtualPath"
       FROM fs_folder_shortcuts s
       JOIN fs_nodes n ON n.id = s.node_id
       JOIN fs_locations l ON l.id = n.location_id AND l.enabled
       WHERE s.user_id = $1 AND n.kind = 'folder' AND n.status = 'active' AND NOT fs_hidden_by_parent(n.parent_id)
         AND ((l.category = 'personal' AND n.owner_login = $2) OR (l.category <> 'personal' AND EXISTS (
           SELECT 1 FROM fs_space_memberships m WHERE m.location_id = l.id AND m.user_login = $2 AND m.active
         )))
       ORDER BY s.created_at DESC, n.id`,
      [session.user.id, session.user.login]
    );
    return { shortcuts: rows };
  });

  app.put<{ Params: { id: string } }>('/api/v1/folder-shortcuts/:id', async (request, reply) => {
    if (!verifyTrustedOrigin(request, reply, config)) return;
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;
    const id = z.uuid().safeParse(request.params.id);
    if (!id.success) return sendError(reply, 400, 'INVALID_ID', 'Invalid folder ID', request.id);
    return withFileTransaction(pool, async (db) => {
      await lockNodeLocation(db, id.data);
      const access = await checkNodeAccess(db, session.user, id.data, 'read');
      if (access.node?.kind !== 'folder' || access.node.status !== 'active') {
        return sendError(reply, 403, 'FORBIDDEN', 'Folder is unavailable', request.id);
      }
      await db.query('INSERT INTO fs_folder_shortcuts (user_id, node_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [session.user.id, id.data]);
      return { ok: true };
    });
  });

  app.delete<{ Params: { id: string } }>('/api/v1/folder-shortcuts/:id', async (request, reply) => {
    if (!verifyTrustedOrigin(request, reply, config)) return;
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;
    const id = z.uuid().safeParse(request.params.id);
    if (!id.success) return sendError(reply, 400, 'INVALID_ID', 'Invalid folder ID', request.id);
    await pool.query('DELETE FROM fs_folder_shortcuts WHERE user_id = $1 AND node_id = $2', [session.user.id, id.data]);
    return { ok: true };
  });
}
