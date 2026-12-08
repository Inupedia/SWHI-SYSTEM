import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { FileApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { checkNodeAccess, resolveLocationPermission } from '../auth/scope.js';
import { requireFileSession, sendError, verifyTrustedOrigin } from '../auth/session.js';
import { sanitizeNodeName } from '../storage/mime.js';
import { availableSiblingName, lockStorageReferences, subtreeSql, withFileTransaction } from '../storage/tree.js';

const CopySchema = z.object({
  locationId: z.string().min(1).max(80),
  parentId: z.uuid().nullable(),
  conflict: z.enum(['fail', 'keepBoth']).default('fail'),
});

export function registerCopyRoutes(
  app: FastifyInstance, pool: Pool, config: FileApiConfig, platformClient: PlatformAuthClient
): void {
  app.post<{ Params: { id: string } }>('/api/v1/nodes/:id/copy', async (request, reply) => {
    if (!verifyTrustedOrigin(request, reply, config)) return;
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;
    const parsed = CopySchema.safeParse(request.body);
    const id = request.params.id;
    if (!parsed.success || !z.uuid().safeParse(id).success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid copy destination', request.id);
    }
    const { locationId, parentId, conflict } = parsed.data;

    return withFileTransaction(pool, async (db) => {
      await lockStorageReferences(db);
      // Lock both locations in a consistent order before reading source or destination metadata.
      await db.query(
        `SELECT id FROM fs_locations
         WHERE id = $1 OR id = (SELECT location_id FROM fs_nodes WHERE id = $2)
         ORDER BY id FOR UPDATE`,
        [locationId, id]
      );
      const source = await checkNodeAccess(db, session.user, id, 'read');
      const node = source.node;
      if (!node || node.status !== 'active') {
        return sendError(reply, source.reason === 'FORBIDDEN' ? 403 : 404, source.reason ?? 'NOT_FOUND',
          'Source is not available to copy', request.id);
      }
      if (node.location_adapter_kind !== 'managed_posix') {
        return sendError(reply, 409, 'NOT_SUPPORTED', 'Copying from an external mount requires a file transfer', request.id);
      }
      const { location, permission } = await resolveLocationPermission(db, session.user, locationId);
      if (!location || location.adapterKind !== 'managed_posix' || location.readOnly ||
          (permission !== 'write' && permission !== 'admin')) {
        return sendError(reply, 403, 'FORBIDDEN', 'Cannot write to the copy destination', request.id);
      }

      let parentPath = '';
      if (parentId) {
        const parent = await checkNodeAccess(db, session.user, parentId, 'write');
        if (parent.node?.kind !== 'folder' || parent.node.location_id !== locationId || parent.node.status !== 'active') {
          return sendError(reply, 403, 'FORBIDDEN', 'Invalid copy destination folder', request.id);
        }
        if (node.kind === 'folder') {
          const descendant = await db.query(`${subtreeSql} SELECT 1 FROM subtree WHERE id = $2`, [id, parentId]);
          if (descendant.rowCount) {
            return sendError(reply, 409, 'INVALID_DESTINATION', 'Cannot copy a folder into itself', request.id);
          }
        }
        parentPath = parent.node.virtual_path;
      }

      const validName = sanitizeNodeName(node.name);
      if (!validName) return sendError(reply, 409, 'INVALID_NAME', 'Source name is invalid', request.id);
      const name = conflict === 'keepBoth'
        ? await availableSiblingName(db, { locationId, parentId, owner: location.category === 'personal' ? session.user.login : null }, validName, node.kind === 'file')
        : validName;
      const { rows: [created] } = await db.query<{ id: string }>(
        `WITH RECURSIVE copies AS (
           SELECT n.id AS original_id, gen_random_uuid() AS copy_id, $2::uuid AS copy_parent,
                  $3::text AS name, $4::text AS virtual_path, 0 AS depth
           FROM fs_nodes n WHERE n.id = $1
           UNION ALL
           SELECT n.id, gen_random_uuid(), p.copy_id, n.name, p.virtual_path || '/' || n.name, p.depth + 1
           FROM fs_nodes n JOIN copies p ON n.parent_id = p.original_id WHERE n.status = 'active'
         ), inserted AS (
           INSERT INTO fs_nodes (id, location_id, parent_id, kind, name, virtual_path, storage_key,
             mime_type, extension, size_bytes, sha256, etag, owner_login)
           SELECT p.copy_id, $5, p.copy_parent, n.kind, p.name, p.virtual_path, n.storage_key,
                  n.mime_type, n.extension, n.size_bytes, n.sha256, n.etag, $6
           FROM copies p JOIN fs_nodes n ON n.id = p.original_id ORDER BY p.depth
           RETURNING id
         )
         SELECT id FROM inserted WHERE id = (SELECT copy_id FROM copies WHERE depth = 0)`,
        [id, parentId, name, `${parentPath}/${name}`, locationId, session.user.login]
      );
      await db.query(
        `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
         VALUES ($1, $2, 'files.node.copy', $3, $4, 'success', $5, $6::jsonb)`,
        [session.user.id, session.user.login, node.kind, created!.id, request.id, JSON.stringify({ sourceId: id })]
      );
      reply.code(201);
      return { nodeId: created!.id, name };
    });
  });
}
