import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { FileApiConfig } from '../config/env.js';
import {
  favoriteActorMatchSql,
  membershipActorMatchSql,
  personalOwnerMatchSql,
  type FileActor,
} from '../auth/scope.js';
import { sendError, timingSafeEqualString } from '../auth/session.js';
import {
  ApiErrorEnvelopeSchema,
  ProviderWidgetSummaryBodySchema,
  WidgetMetricDataSchema,
} from '../schemas.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

export function requireProviderToken(
  request: FastifyRequest,
  reply: FastifyReply,
  config: FileApiConfig
): boolean {
  const auth = request.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    sendError(reply, 401, 'UNAUTHORIZED_PROVIDER', 'Missing Bearer provider token', request.id);
    return false;
  }
  const token = auth.slice('Bearer '.length);
  if (!timingSafeEqualString(token, config.providerToken)) {
    sendError(reply, 401, 'UNAUTHORIZED_PROVIDER', 'Invalid Bearer provider token', request.id);
    return false;
  }
  return true;
}

export interface ProviderActorInput {
  userId?: string;
  userLogin?: string;
  userRoles?: string[];
}

export async function resolveProviderActor(
  pool: Pool,
  body: ProviderActorInput
): Promise<{ id: string | null; login: string } | null> {
  const userId = body.userId?.trim() || null;
  const validUserId = isUuid(userId) ? userId : null;
  const bodyLogin = body.userLogin?.trim() || null;
  const bodyRoles = Array.isArray(body.userRoles) ? body.userRoles : null;

  if (bodyLogin) {
    const roles = bodyRoles ?? [];
    if (userId) {
      await pool
        .query(
          `INSERT INTO fs_platform_users (platform_user_id, user_login, user_roles, updated_at)
           VALUES ($1, $2, $3::jsonb, now())
           ON CONFLICT (platform_user_id)
           DO UPDATE SET user_login = EXCLUDED.user_login,
                         user_roles = EXCLUDED.user_roles,
                         updated_at = now()`,
          [userId, bodyLogin, JSON.stringify(roles)]
        )
        .catch(() => {});
    }
    return { id: validUserId, login: bodyLogin };
  }

  if (userId) {
    const res = await pool.query<{ user_login: string; user_roles: string[] }>(
      `SELECT user_login, user_roles FROM fs_platform_users WHERE platform_user_id = $1`,
      [userId]
    );
    const row = res.rows[0];
    if (row) {
      return { id: validUserId, login: row.user_login };
    }
    if (validUserId) {
      const sess = await pool.query<{ user_login: string }>(
        `SELECT user_login FROM fs_business_sessions WHERE user_id = $1::uuid ORDER BY created_at DESC LIMIT 1`,
        [validUserId]
      );
      if (sess.rows[0]) {
        return { id: validUserId, login: sess.rows[0].user_login };
      }
      // Valid UUID without prior Files login can still be checked by UUID-only identity
      return { id: validUserId, login: '' };
    }
  }
  return null;
}

export function toFileActor(actor: { id: string | null; login: string }): FileActor | null {
  if (!actor.id || !isUuid(actor.id)) return null;
  return { id: actor.id, login: actor.login };
}

function formatCompactBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/**
 * ADR-012 Remote Widget Provider for InupediaOS Desktop (`files.workspace.summary`).
 * Strictly user-scoped; fail-closed for unknown user identities.
 */
export function registerProviderRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/api/v1/internal/providers/widget-summary',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'ADR-012 internal files workspace widget summary provider',
        operationId: 'getInternalFilesWidgetSummary',
        body: ProviderWidgetSummaryBodySchema,
        response: {
          200: WidgetMetricDataSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireProviderToken(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const actor = await resolveProviderActor(pool, request.body);
      if (!actor) {
        return reply.code(200).send({
          kind: 'metric',
          headline: '企业文件资源',
          value: '0',
          unit: '个文件',
          delta: '暂无已授权文件',
          status: 'neutral',
          updatedAt: new Date().toISOString(),
        });
      }

      const ownerCond = actor.id
        ? personalOwnerMatchSql('n', '$1', '$2')
        : '(n.owner_user_id IS NULL AND n.owner_login = $2)';
      const memberCond = actor.id
        ? membershipActorMatchSql('m', '$1', '$2')
        : '(m.user_id IS NULL AND m.user_login = $2)';
      const favCond = actor.id
        ? favoriteActorMatchSql('f', '$1', '$2')
        : '(f.user_id IS NULL AND f.user_login = $2)';

      const stats = await pool.query<{ file_count: string; total_bytes: string; fav_count: string }>(
        `SELECT
           COUNT(*) FILTER (WHERE n.kind = 'file' AND n.status = 'active')::text AS file_count,
           COALESCE(SUM(n.size_bytes) FILTER (WHERE n.kind = 'file' AND n.status = 'active'), 0)::text AS total_bytes,
           (SELECT COUNT(*) FROM fs_favorites f WHERE ${favCond})::text AS fav_count
         FROM fs_nodes n
         JOIN fs_locations l ON l.id = n.location_id AND l.enabled = true
         WHERE NOT fs_hidden_by_parent(n.parent_id) AND (
           (l.category = 'personal' AND ${ownerCond})
           OR (l.category <> 'personal' AND (
             EXISTS (
               SELECT 1 FROM fs_space_memberships m
               WHERE m.location_id = l.id AND ${memberCond} AND m.active = true
             )
           ))
         )`,
        [actor.id, actor.login]
      );

      const fileCount = Number(stats.rows[0]?.file_count ?? 0);
      const totalBytes = Number(stats.rows[0]?.total_bytes ?? 0);
      const favCount = Number(stats.rows[0]?.fav_count ?? 0);

      return reply.code(200).send({
        kind: 'metric',
        headline: '企业文件资源',
        value: String(fileCount),
        unit: '个文件',
        delta: `${formatCompactBytes(totalBytes)} · ${favCount} 项收藏`,
        status: fileCount > 0 ? 'positive' : 'neutral',
        updatedAt: new Date().toISOString(),
      });
    }
  );
}
