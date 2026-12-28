import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import {
  parseUserAvatarSpec,
  type UserRole,
  type UserStatus,
} from '@swhi/system-contracts';
import { recordAuditEvent } from '../audit/audit-service.js';
import type { PlatformApiConfig } from '../config/env.js';
import type { PlatformEventBus } from '../events/bus.js';
import { sendApiError } from '../middleware/security.js';
import { requireUnlockedSession } from '../middleware/session.js';
import {
  ApiErrorEnvelopeSchema,
  UpdateMyAvatarRequestSchema,
  UpdateMyAvatarResponseSchema,
} from '../schemas.js';

export function registerMeProfileRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig,
  eventBus?: PlatformEventBus
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.patch(
    '/api/v1/me/avatar',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Update the current signed-in user avatar configuration',
        operationId: 'updateMyAvatar',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: UpdateMyAvatarRequestSchema,
        response: {
          200: UpdateMyAvatarResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireUnlockedSession(request, reply, config, true)) return reply;
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;
      const { avatar } = request.body;
      const persistedAvatar = avatar.kind === 'monogram' ? null : avatar;

      const updated = await pool.query<{
        id: string;
        login: string;
        external_login: string | null;
        display_name: string;
        status: UserStatus;
        system_permissions?: string[] | null;
        avatar_config: unknown;
        avatar_revision: number;
        roles: UserRole[] | null;
      }>(
        `WITH updated_user AS (
           UPDATE users
           SET avatar_config = $1::jsonb,
               avatar_revision = COALESCE(avatar_revision, 0) + 1,
               updated_at = now()
           WHERE id = $2 AND status = 'active'
           RETURNING id, login, external_login, display_name, status, system_permissions, avatar_config, avatar_revision
         )
         SELECT u.id, u.login, u.external_login, u.display_name, u.status,
                u.system_permissions, u.avatar_config, u.avatar_revision,
                COALESCE(array_agg(ur.role_name) FILTER (WHERE ur.role_name IS NOT NULL), '{}') AS roles
         FROM updated_user u
         LEFT JOIN user_roles ur ON ur.user_id = u.id
         GROUP BY u.id, u.login, u.external_login, u.display_name, u.status, u.system_permissions, u.avatar_config, u.avatar_revision`,
        [persistedAvatar ? JSON.stringify(persistedAvatar) : null, session.userId]
      );

      const row = updated.rows[0];
      if (!row) {
        return sendApiError(reply, 404, 'NOT_FOUND', 'User not found', request.id);
      }

      await recordAuditEvent(pool, {
        actorId: session.userId,
        action: 'user.avatar.update',
        targetType: 'user',
        targetId: session.userId,
        outcome: 'success',
        requestId: request.id,
        metadata: {
          kind: avatar.kind,
          revision: row.avatar_revision,
        },
      });

      eventBus?.publishSync({
        topic: 'session.profile.changed',
        scope: { kind: 'users', userIds: [session.userId] },
      });

      const parsedAvatar = parseUserAvatarSpec(row.avatar_config);
      return reply.code(200).send({
        user: {
          id: row.id,
          login: row.login,
          ...(row.external_login ? { enterpriseLogin: row.external_login } : {}),
          displayName: row.display_name,
          status: row.status,
          roles: row.roles ?? [],
          ...(Array.isArray(row.system_permissions)
            ? { systemPermissions: row.system_permissions }
            : {}),
          avatar: parsedAvatar,
          avatarRevision: Number(row.avatar_revision ?? 0),
        },
      });
    }
  );
}
