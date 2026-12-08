import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { FileApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { checkNodeAccess, type FileQueries } from '../auth/scope.js';
import { requireFileSession, sendError, verifyTrustedOrigin, type AuthenticatedFileSession } from '../auth/session.js';
import { lockNodeLocation, withFileTransaction } from '../storage/tree.js';

const idSchema = z.uuid();
const GrantSchema = z.object({ recipientId: idSchema, permission: z.literal('read').default('read') });
const DirectoryQuerySchema = z.object({ q: z.string().trim().max(80).default('') });

interface DirectoryUser {
  id: string;
  login: string;
  displayName: string;
}

async function authorizeSharing(
  db: FileQueries, session: AuthenticatedFileSession, id: string, request: FastifyRequest, reply: FastifyReply
): Promise<boolean> {
  const access = await checkNodeAccess(db, session.user, id, 'share');
  if (access.allowed) return true;
  sendError(reply, access.reason === 'NOT_FOUND' ? 404 : 403,
    access.reason ?? 'FORBIDDEN', 'Cannot manage sharing for this file', request.id);
  return false;
}

export function registerShareRoutes(
  app: FastifyInstance, pool: Pool, config: FileApiConfig, platformClient: PlatformAuthClient
): void {
  app.get<{ Params: { id: string } }>('/api/v1/nodes/:id/share', async (request, reply) => {
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;
    const id = request.params.id;
    const query = DirectoryQuerySchema.safeParse(request.query);
    if (!idSchema.safeParse(id).success || !query.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid sharing query', request.id);
    }
    if (!(await authorizeSharing(pool, session, id, request, reply))) return;

    const [recipients, grants] = await Promise.all([
      pool.query<DirectoryUser>(
        `SELECT u.platform_user_id AS id, u.user_login AS login, s.user_display_name AS "displayName"
         FROM fs_platform_users u
         JOIN LATERAL (
           SELECT user_display_name FROM fs_business_sessions
           WHERE user_id::text = u.platform_user_id AND user_login = u.user_login
           ORDER BY created_at DESC LIMIT 1
         ) s ON true
         WHERE u.platform_user_id <> $1
           AND (strpos(lower(u.user_login), lower($2)) > 0 OR strpos(lower(s.user_display_name), lower($2)) > 0 OR $2 = '')
         ORDER BY u.user_login, u.platform_user_id LIMIT 50`,
        [session.user.id, query.data.q]
      ),
      pool.query(
        `SELECT s.id, s.shared_with_login AS login, s.shared_by_login AS "sharedBy",
                s.created_at AS "createdAt", (active.id IS NOT NULL) AS active
         FROM fs_shares s LEFT JOIN fs_readable_shares active ON active.id = s.id
         WHERE s.node_id = $1 ORDER BY s.created_at DESC`, [id]
      ),
    ]);
    return { recipients: recipients.rows, grants: grants.rows };
  });

  app.post<{ Params: { id: string } }>('/api/v1/nodes/:id/share', async (request, reply) => {
    if (!verifyTrustedOrigin(request, reply, config)) return;
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;
    const id = request.params.id;
    const parsed = GrantSchema.safeParse(request.body);
    if (!idSchema.safeParse(id).success || !parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid share payload', request.id);
    }
    const { recipientId } = parsed.data;

    return withFileTransaction(pool, async (db) => {
      await lockNodeLocation(db, id);
      if (!(await authorizeSharing(db, session, id, request, reply))) return;

      const { rows: [recipient] } = await db.query<{ user_login: string }>(
        `SELECT user_login FROM fs_platform_users u WHERE platform_user_id = $1 AND platform_user_id <> $2
         AND EXISTS (SELECT 1 FROM fs_business_sessions s WHERE s.user_id = $1::text::uuid AND s.user_login = u.user_login)`,
        [recipientId, session.user.id]
      );
      if (!recipient) {
        return sendError(reply, 400, 'INVALID_RECIPIENT', 'Choose a different, verified Files user', request.id);
      }

      await db.query(
        `INSERT INTO fs_shares (id, node_id, shared_by_login, shared_with_login, permission, recipient_user_id)
         VALUES ($1, $2, $3, $4, 'read', $5)
         ON CONFLICT (node_id, recipient_user_id) DO UPDATE
         SET permission = 'read', shared_by_login = EXCLUDED.shared_by_login,
             shared_with_login = EXCLUDED.shared_with_login, created_at = now()`,
        [randomUUID(), id, session.user.login, recipient.user_login, recipientId]
      );
      await db.query(
        `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
         VALUES ($1, $2, 'files.node.share', 'file', $3, 'success', $4, $5::jsonb)`,
        [session.user.id, session.user.login, id, request.id, JSON.stringify({ recipientId })]
      );
      reply.code(201);
      return { ok: true };
    });
  });

  app.delete<{ Params: { id: string; grantId: string } }>('/api/v1/nodes/:id/share/:grantId', async (request, reply) => {
    if (!verifyTrustedOrigin(request, reply, config)) return;
    const session = await requireFileSession(request, reply, pool, config, platformClient);
    if (!session) return;
    const { id, grantId } = request.params;
    if (!idSchema.safeParse(id).success || !idSchema.safeParse(grantId).success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid share identifier', request.id);
    }
    return withFileTransaction(pool, async (db) => {
      await lockNodeLocation(db, id);
      if (!(await authorizeSharing(db, session, id, request, reply))) return;

      const removed = await db.query('DELETE FROM fs_shares WHERE node_id = $1 AND id = $2', [id, grantId]);
      if (removed.rowCount) {
        await db.query(
          `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
           VALUES ($1, $2, 'files.node.share.revoke', 'file', $3, 'success', $4, $5::jsonb)`,
          [session.user.id, session.user.login, id, request.id, JSON.stringify({ grantId })]
        );
      }
      return { ok: true };
    });
  });
}
