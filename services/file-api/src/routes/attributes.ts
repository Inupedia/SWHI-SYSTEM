import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { FileTagSchema } from '@swhi/system-contracts';
import { checkNodeAccess } from '../auth/scope.js';
import { requireFileSession, sendError, verifyTrustedOrigin } from '../auth/session.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import type { FileApiConfig } from '../config/env.js';
import { lockNodeLocation, withFileTransaction } from '../storage/tree.js';
import { appendFileRevision, type FileRevision } from '../storage/versions.js';

const VersionParams = z.object({ id: z.uuid(), version: z.coerce.number().int().positive() });
const NodeParams = z.object({ id: z.uuid() });

export function registerAttributeRoutes(
  app: FastifyInstance, pool: Pool, config: FileApiConfig, platformClient: PlatformAuthClient
): void {
  app.get('/api/v1/nodes/:id/versions', async (request, reply) => {
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;
    const parsed = NodeParams.safeParse(request.params);
    if (!parsed.success) return sendError(reply, 400, 'INVALID_ID', 'Invalid node ID', request.id);
    const { id } = parsed.data;
    const access = await checkNodeAccess(pool, session.user, id, 'write');
    if (access.node?.kind !== 'file' || access.node.location_adapter_kind !== 'managed_posix' || access.node.status !== 'active') {
      return sendError(reply, 403, 'FORBIDDEN', 'Version history requires write permission on an active managed file', request.id);
    }
    const { rows } = await pool.query<{ version: number; size_bytes: string; author_login: string; created_at: Date }>(
      `SELECT version, size_bytes, author_login, created_at FROM fs_file_versions
       WHERE node_id = $1 ORDER BY version DESC`, [id]
    );
    return { versions: rows.map((row) => ({
      version: row.version, sizeBytes: Number(row.size_bytes),
      authorLogin: row.author_login, createdAt: row.created_at.toISOString(),
    })) };
  });

  app.post('/api/v1/nodes/:id/versions/:version/restore', async (request, reply) => {
    if (!verifyTrustedOrigin(request, reply, config)) return;
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;
    const parsed = VersionParams.safeParse(request.params);
    if (!parsed.success) return sendError(reply, 400, 'INVALID_VERSION', 'Invalid file version', request.id);
    const { id, version } = parsed.data;
    return withFileTransaction(pool, async (db) => {
      await lockNodeLocation(db, id);
      const access = await checkNodeAccess(db, session.user, id, 'write');
      if (access.node?.kind !== 'file' || access.node.location_adapter_kind !== 'managed_posix' || access.node.status !== 'active') {
        return sendError(reply, 403, 'FORBIDDEN', 'Cannot restore this file version', request.id);
      }
      const { rows: [revision] } = await db.query<FileRevision>(
        `SELECT version, storage_key, size_bytes, sha256, etag, mime_type FROM fs_file_versions
         WHERE node_id = $1 AND version = $2`, [id, version]
      );
      if (!revision) return sendError(reply, 404, 'NOT_FOUND', 'Version not found', request.id);
      const created = await appendFileRevision(db, id, session.user.login, revision);
      await db.query(
        `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
         VALUES ($1, $2, 'files.version.restore', 'file', $3, 'success', $4, $5::jsonb)`,
        [session.user.id, session.user.login, id, request.id, JSON.stringify({ from: version, to: created })]
      );
      return { version: created };
    });
  });

  app.put('/api/v1/nodes/:id/tags', async (request, reply) => {
    if (!verifyTrustedOrigin(request, reply, config)) return;
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;
    const path = NodeParams.safeParse(request.params);
    const body = z.object({ tags: z.array(FileTagSchema).max(20) }).safeParse(request.body);
    if (!path.success || !body.success) return sendError(reply, 400, 'INVALID_TAG', 'Invalid file tags', request.id);
    const { id } = path.data;
    const tags = [...new Map(body.data.tags.map((tag) => [tag.name.toLowerCase(), tag])).values()];
    return withFileTransaction(pool, async (db) => {
      await lockNodeLocation(db, id);
      const access = await checkNodeAccess(db, session.user, id, 'write');
      if (access.node?.status !== 'active') return sendError(reply, 403, 'FORBIDDEN', 'Cannot edit file tags', request.id);
      await db.query('DELETE FROM fs_node_tags WHERE node_id = $1', [id]);
      await db.query(
        'INSERT INTO fs_node_tags (node_id, name, color) SELECT $1, name, color FROM jsonb_to_recordset($2::jsonb) AS x(name text, color text)',
        [id, JSON.stringify(tags)]
      );
      await db.query(
        `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id)
         VALUES ($1, $2, 'files.node.tags', $3, $4, 'success', $5)`,
        [session.user.id, session.user.login, access.node.kind, id, request.id]
      );
      return { tags };
    });
  });
}
