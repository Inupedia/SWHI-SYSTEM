import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import {
  parseUserAvatarSpec,
  type UserRole,
  type UserStatus,
} from '@swhi/system-contracts';
import { recordAuditEvent } from '../audit/audit-service.js';
import { hashPassword } from '../auth/crypto.js';
import type { PlatformApiConfig } from '../config/env.js';
import type { PlatformEventBus } from '../events/bus.js';
import { sendApiError } from '../middleware/security.js';
import { requireAdminSession } from '../middleware/session.js';
import {
  AdminCreateUserRequestSchema,
  AdminUpdateUserRequestSchema,
  AdminUsersListResponseSchema,
  ApiErrorEnvelopeSchema,
  OkResponseSchema,
  UserSummarySchema,
  UuidIdParamsSchema,
} from '../schemas.js';

export function registerUserAdminRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig,
  eventBus?: PlatformEventBus
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    '/api/v1/admin/users',
    {
      schema: {
        tags: ['Admin'],
        summary: 'List all platform user accounts',
        operationId: 'listAdminUsers',
        security: [{ sessionCookie: [] }],
        response: {
          200: AdminUsersListResponseSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireAdminSession(request, reply, config, false)) return reply;
      },
    },
    async (_request, reply) => {
      const res = await pool.query<{
        id: string;
        login: string;
        display_name: string;
        status: UserStatus;
        avatar_config?: unknown;
        avatar_revision?: number | null;
        roles: UserRole[] | null;
      }>(
        `SELECT u.id, u.login, u.display_name, u.status, u.avatar_config, u.avatar_revision,
                COALESCE(array_agg(ur.role_name) FILTER (WHERE ur.role_name IS NOT NULL), '{}') AS roles
         FROM users u
         LEFT JOIN user_roles ur ON ur.user_id = u.id
         GROUP BY u.id
         ORDER BY u.created_at ASC`
      );

      return reply.code(200).send({
        users: res.rows.map((r) => {
          const avatar = parseUserAvatarSpec(r.avatar_config);
          const avatarRevision =
            typeof r.avatar_revision === 'number' && Number.isFinite(r.avatar_revision)
              ? r.avatar_revision
              : undefined;
          return {
            id: r.id,
            login: r.login,
            displayName: r.display_name,
            status: r.status,
            roles: r.roles ?? [],
            ...(avatar
              ? { avatar, ...(avatarRevision !== undefined ? { avatarRevision } : {}) }
              : avatarRevision && avatarRevision > 0
                ? { avatar: null, avatarRevision }
                : {}),
          };
        }),
      });
    }
  );

  typedApp.post(
    '/api/v1/admin/users',
    {
      schema: {
        tags: ['Admin'],
        summary: 'Create a new local platform user account',
        operationId: 'createAdminUser',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: AdminCreateUserRequestSchema,
        response: {
          201: UserSummarySchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireAdminSession(request, reply, config, true)) return reply;
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;
      const { login, displayName, password, roles } = request.body;

      const passwordHash = await hashPassword(password);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const inserted = await client.query<{ id: string }>(
          `INSERT INTO users (login, display_name, password_hash, status)
           VALUES ($1, $2, $3, 'active')
           RETURNING id`,
          [login, displayName, passwordHash]
        );
        const userId = inserted.rows[0]!.id;
        for (const role of roles) {
          await client.query(
            `INSERT INTO user_roles (user_id, role_name) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            [userId, role]
          );
        }
        await recordAuditEvent(client, {
          actorId: session.userId,
          action: 'admin.user.create',
          targetType: 'user',
          targetId: userId,
          outcome: 'success',
          requestId: request.id,
          metadata: { login, roleCount: roles.length },
        });
        await client.query('COMMIT');

        return reply.code(201).send({
          id: userId,
          login,
          displayName,
          status: 'active',
          roles,
        });
      } catch (err: unknown) {
        await client.query('ROLLBACK');
        const pgCode = (err as { code?: string })?.code;
        if (pgCode === '23505') {
          return sendApiError(reply, 409, 'USER_EXISTS', 'Login already exists', request.id);
        }
        throw err;
      } finally {
        client.release();
      }
    }
  );

  typedApp.patch(
    '/api/v1/admin/users/:id',
    {
      schema: {
        tags: ['Admin'],
        summary: 'Update user profile, roles, status, or reset local password',
        operationId: 'updateAdminUser',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: UuidIdParamsSchema,
        body: AdminUpdateUserRequestSchema,
        response: {
          200: OkResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireAdminSession(request, reply, config, true)) return reply;
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;
      const { id } = request.params;
      const payload = request.body;

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const existing = await client.query<{ id: string; auth_realm: string }>(`SELECT id, auth_realm FROM users WHERE id = $1`, [
          id,
        ]);
        if (existing.rowCount === 0) {
          await client.query('ROLLBACK');
          return sendApiError(reply, 404, 'NOT_FOUND', 'User not found', request.id);
        }

        if (payload.password !== undefined && existing.rows[0]?.auth_realm !== 'local') {
          await client.query('ROLLBACK');
          return sendApiError(reply, 403, 'EXTERNAL_PASSWORD', '企业账号不支持本地重置密码', request.id);
        }
        if (payload.roles !== undefined && existing.rows[0]?.auth_realm !== 'local') {
          await client.query('ROLLBACK');
          return sendApiError(
            reply,
            403,
            'EXTERNAL_AUTHORIZATION',
            '企业账号角色由企业权限中心同步，不支持本地修改',
            request.id
          );
        }

        const updates: string[] = ['updated_at = now()'];
        const values: unknown[] = [];

        if (payload.displayName !== undefined) {
          values.push(payload.displayName);
          updates.push(`display_name = $${values.length}`);
        }
        if (payload.status !== undefined) {
          values.push(payload.status);
          updates.push(`status = $${values.length}`);
        }
        if (payload.password !== undefined) {
          const hash = await hashPassword(payload.password);
          values.push(hash);
          updates.push(`password_hash = $${values.length}`);
        }

        values.push(id);
        await client.query(
          `UPDATE users SET ${updates.join(', ')} WHERE id = $${values.length}`,
          values
        );

        if (payload.roles) {
          await client.query(`DELETE FROM user_roles WHERE user_id = $1`, [id]);
          for (const role of payload.roles) {
            await client.query(
              `INSERT INTO user_roles (user_id, role_name) VALUES ($1, $2)`,
              [id, role]
            );
          }
        }

        // Immediately revoke all active sessions when disabling user or resetting password (plan.md §9.4, T05, T22)
        if (payload.status === 'disabled' || payload.password !== undefined) {
          await client.query(
            `UPDATE session_families SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`,
            [id]
          );
        }

        await recordAuditEvent(client, {
          actorId: session.userId,
          action: 'admin.user.update',
          targetType: 'user',
          targetId: id,
          outcome: 'success',
          requestId: request.id,
          metadata: {
            statusChanged: payload.status ?? null,
            passwordReset: Boolean(payload.password),
          },
        });
        await client.query('COMMIT');

        if (payload.status === 'disabled' || payload.password !== undefined) {
          eventBus?.publishSessionSignal({
            userId: id,
            action: 'expired',
            reason: 'account_updated',
          });
        } else if (payload.displayName !== undefined || payload.roles !== undefined) {
          eventBus?.publishSync({
            topic: 'session.profile.changed',
            scope: { kind: 'users', userIds: [id] },
          });
        }

        return reply.code(200).send({ ok: true });
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }
  );
}
