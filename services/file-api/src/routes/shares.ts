import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { FileApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { checkNodeAccess, type FileQueries } from '../auth/scope.js';
import { createFileSessionGuard, sendError, type AuthenticatedFileSession } from '../auth/session.js';
import {
  ApiErrorEnvelopeSchema,
  GrantNodeShareBodySchema,
  NodeIdParamsSchema,
  NodeShareGrantParamsSchema,
  NodeSharesResponseSchema,
  OkResponseSchema,
  ShareDirectoryQuerySchema,
} from '../schemas.js';
import { lockNodeLocation, withFileTransaction } from '../storage/tree.js';

interface DirectoryUser {
  id: string;
  login: string;
  displayName: string;
}

interface ShareGrantRow {
  id: string;
  login: string;
  sharedBy: string;
  createdAt: Date | string;
  active: boolean;
}

async function authorizeSharing(
  db: FileQueries,
  session: AuthenticatedFileSession,
  id: string,
  request: FastifyRequest,
  reply: FastifyReply
): Promise<boolean> {
  const access = await checkNodeAccess(db, session.user, id, 'share');
  if (access.allowed) return true;
  sendError(
    reply,
    access.reason === 'NOT_FOUND' ? 404 : 403,
    access.reason ?? 'FORBIDDEN',
    'Cannot manage sharing for this file',
    request.id
  );
  return false;
}

export function registerShareRoutes(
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
    '/api/v1/nodes/:id/share',
    {
      schema: {
        tags: ['Shares'],
        summary: 'Search share recipients and list existing read share grants for a node',
        operationId: 'getNodeShares',
        security: [{ sessionCookie: [] }],
        params: NodeIdParamsSchema,
        querystring: ShareDirectoryQuerySchema,
        response: {
          200: NodeSharesResponseSchema,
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
          [session.user.id, request.query.q]
        ),
        pool.query<ShareGrantRow>(
          `SELECT s.id, s.shared_with_login AS login, s.shared_by_login AS "sharedBy",
                  s.created_at AS "createdAt", (active.id IS NOT NULL) AS active
           FROM fs_shares s LEFT JOIN fs_readable_shares active ON active.id = s.id
           WHERE s.node_id = $1 ORDER BY s.created_at DESC`,
          [id]
        ),
      ]);
      return reply.code(200).send({
        recipients: recipients.rows,
        grants: grants.rows.map((row) => ({
          id: row.id,
          login: row.login,
          sharedBy: row.sharedBy,
          createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
          active: Boolean(row.active),
        })),
      });
    }
  );

  typedApp.post(
    '/api/v1/nodes/:id/share',
    {
      schema: {
        tags: ['Shares'],
        summary: 'Grant read-only share access on a node to a verified Files user',
        operationId: 'grantNodeShare',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: NodeIdParamsSchema,
        body: GrantNodeShareBodySchema,
        response: {
          201: OkResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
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
      const { recipientId } = request.body;

      const granted = await withFileTransaction(pool, async (db) => {
        await lockNodeLocation(db, id);
        if (!(await authorizeSharing(db, session, id, request, reply))) return false;

        const { rows: [recipient] } = await db.query<{ user_login: string }>(
          `SELECT user_login FROM fs_platform_users u WHERE platform_user_id = $1 AND platform_user_id <> $2
           AND EXISTS (SELECT 1 FROM fs_business_sessions s WHERE s.user_id = $1::text::uuid AND s.user_login = u.user_login)`,
          [recipientId, session.user.id]
        );
        if (!recipient) {
          sendError(reply, 400, 'INVALID_RECIPIENT', 'Choose a different, verified Files user', request.id);
          return false;
        }

        await db.query(
          `INSERT INTO fs_shares (id, node_id, shared_by_login, shared_by_user_id, shared_with_login, permission, recipient_user_id)
           VALUES ($1, $2, $3, $4, $5, 'read', $6)
           ON CONFLICT (node_id, recipient_user_id) DO UPDATE
           SET permission = 'read', shared_by_login = EXCLUDED.shared_by_login,
               shared_by_user_id = EXCLUDED.shared_by_user_id,
               shared_with_login = EXCLUDED.shared_with_login, created_at = now()`,
          [randomUUID(), id, session.user.login, session.user.id, recipient.user_login, recipientId]
        );
        await db.query(
          `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
           VALUES ($1, $2, 'files.node.share', 'file', $3, 'success', $4, $5::jsonb)`,
          [session.user.id, session.user.login, id, request.id, JSON.stringify({ recipientId })]
        );
        return true;
      });
      if (!granted) return;
      return reply.code(201).send({ ok: true });
    }
  );

  typedApp.delete(
    '/api/v1/nodes/:id/share/:grantId',
    {
      schema: {
        tags: ['Shares'],
        summary: 'Revoke a read share grant on a node',
        operationId: 'revokeNodeShare',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: NodeShareGrantParamsSchema,
        response: {
          200: OkResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireMutationSession,
    },
    async (request, reply) => {
      const session = request.fileSession;
      if (!session) return;
      const { id, grantId } = request.params;

      const revoked = await withFileTransaction(pool, async (db) => {
        await lockNodeLocation(db, id);
        if (!(await authorizeSharing(db, session, id, request, reply))) return false;

        const removed = await db.query('DELETE FROM fs_shares WHERE node_id = $1 AND id = $2', [id, grantId]);
        if (removed.rowCount) {
          await db.query(
            `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
             VALUES ($1, $2, 'files.node.share.revoke', 'file', $3, 'success', $4, $5::jsonb)`,
            [session.user.id, session.user.login, id, request.id, JSON.stringify({ grantId })]
          );
        }
        return true;
      });
      if (!revoked) return;
      return reply.code(200).send({ ok: true });
    }
  );
}
