import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { FileApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { checkNodeAccess, resolveLocationPermission } from '../auth/scope.js';
import { requireFileSession, sendError, verifyTrustedOrigin } from '../auth/session.js';
import { availableSiblingName, lockStorageReferences, subtreeSql, withFileTransaction } from '../storage/tree.js';

const Relocation = z.object({
  locationId: z.string().min(1).max(80),
  parentId: z.uuid().nullable(),
  conflict: z.enum(['fail', 'keepBoth']).default('fail'),
});

export function registerMoveRoutes(
  app: FastifyInstance, pool: Pool, config: FileApiConfig, platformClient: PlatformAuthClient
): void {
  app.post<{ Params: { id: string } }>('/api/v1/nodes/:id/relocate', async (request, reply) => {
    if (!verifyTrustedOrigin(request, reply, config)) return;
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;

    const parsed = Relocation.safeParse(request.body);
    const { id } = request.params;
    if (!parsed.success || !z.uuid().safeParse(id).success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid move destination', request.id);
    }
    const { locationId, parentId, conflict } = parsed.data;

    return withFileTransaction(pool, async (db) => {
      await lockStorageReferences(db);
      await db.query(
        `SELECT id FROM fs_locations WHERE id = $1 OR id = (SELECT location_id FROM fs_nodes WHERE id = $2)
         ORDER BY id FOR UPDATE`,
        [locationId, id]
      );

      const source = await checkNodeAccess(db, session.user, id, 'write');
      const node = source.node;
      if (!node || node.status !== 'active' || node.location_adapter_kind !== 'managed_posix') {
        return sendError(reply, source.reason === 'NOT_FOUND' ? 404 : 403,
          source.reason ?? 'FORBIDDEN', 'Cannot move this file to another space', request.id);
      }
      if (node.location_id === locationId) {
        return sendError(reply, 400, 'VALIDATION_ERROR', 'Use a directory move within the existing space', request.id);
      }
      const crossSpacePermission = await resolveLocationPermission(db, session.user, node.location_id);
      if (node.location_category !== 'personal' && crossSpacePermission.permission !== 'admin') {
        return sendError(reply, 403, 'FORBIDDEN', 'Source space administrator permission is required', request.id);
      }

      const { location, permission } = await resolveLocationPermission(db, session.user, locationId);
      if (!location || location.readOnly || location.adapterKind !== 'managed_posix' ||
          (permission !== 'write' && permission !== 'admin')) {
        return sendError(reply, 403, 'FORBIDDEN', 'Move destination is not writable', request.id);
      }
      let basePath = '';
      if (parentId) {
        const target = await checkNodeAccess(db, session.user, parentId, 'write');
        if (target.node?.kind !== 'folder' || target.node.status !== 'active' || target.node.location_id !== locationId) {
          return sendError(reply, 403, 'FORBIDDEN', 'Invalid destination directory', request.id);
        }
        basePath = target.node.virtual_path;
      }
      const owner = location.category === 'personal' ? session.user.login : null;
      const name = conflict === 'keepBoth'
        ? await availableSiblingName(db, { locationId, parentId, owner }, node.name, node.kind === 'file')
        : node.name;
      const path = `${basePath}/${name}`;
      await db.query('SET CONSTRAINTS fs_nodes_validate_hierarchy DEFERRED');
      await db.query(
        `WITH RECURSIVE paths(id, destination) AS (
           SELECT id, $2::text FROM fs_nodes WHERE id = $1
           UNION ALL
           SELECT n.id, p.destination || '/' || n.name
           FROM fs_nodes n JOIN paths p ON n.parent_id = p.id
         )
         UPDATE fs_nodes n
         SET location_id = $3, virtual_path = p.destination, updated_at = now(),
             parent_id = CASE WHEN n.id = $1 THEN $4 ELSE n.parent_id END,
             name = CASE WHEN n.id = $1 THEN $5 ELSE n.name END,
             owner_login = COALESCE($6, n.owner_login)
         FROM paths p WHERE n.id = p.id`,
        [id, path, locationId, parentId, name, owner]
      );
      await db.query(`${subtreeSql} DELETE FROM fs_shares WHERE node_id IN (SELECT id FROM subtree)`, [id]);
      await db.query(
        `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
         VALUES ($1, $2, 'files.node.relocate', $3, $4, 'success', $5, $6::jsonb)`,
        [session.user.id, session.user.login, node.kind, id, request.id,
          JSON.stringify({ sourceLocation: node.location_id, destinationLocation: locationId })]
      );
      return { nodeId: id, name };
    });
  });
}
