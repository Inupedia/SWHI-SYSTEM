import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import {
  AdminCreateUserRequestSchema,
  AdminUpdateUserRequestSchema,
  type UserRole,
  type UserStatus,
} from '@swhi/system-contracts';
import { recordAuditEvent } from '../audit/audit-service.js';
import { hashPassword } from '../auth/crypto.js';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';
import { requireAdminSession } from '../middleware/session.js';

const UuidParamSchema = z.string().uuid();

export function registerUserAdminRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig
): void {
  app.get('/api/v1/admin/users', async (request, reply) => {
    const session = requireAdminSession(request, reply, config, false);
    if (!session) return;

    const res = await pool.query<{
      id: string;
      login: string;
      display_name: string;
      status: UserStatus;
      roles: UserRole[] | null;
    }>(
      `SELECT u.id, u.login, u.display_name, u.status,
              COALESCE(array_agg(ur.role_name) FILTER (WHERE ur.role_name IS NOT NULL), '{}') AS roles
       FROM users u
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       GROUP BY u.id
       ORDER BY u.created_at ASC`
    );

    return reply.code(200).send({
      users: res.rows.map((r) => ({
        id: r.id,
        login: r.login,
        displayName: r.display_name,
        status: r.status,
        roles: r.roles ?? [],
      })),
    });
  });

  app.post('/api/v1/admin/users', async (request, reply) => {
    const session = requireAdminSession(request, reply, config, true);
    if (!session) return;

    const parsed = AdminCreateUserRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendApiError(
        reply,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid user payload',
        request.id
      );
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO users (login, display_name, password_hash, status)
         VALUES ($1, $2, $3, 'active')
         RETURNING id`,
        [parsed.data.login, parsed.data.displayName, passwordHash]
      );
      const userId = inserted.rows[0]!.id;
      for (const role of parsed.data.roles) {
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
        metadata: { login: parsed.data.login, roleCount: parsed.data.roles.length },
      });
      await client.query('COMMIT');

      return reply.code(201).send({
        id: userId,
        login: parsed.data.login,
        displayName: parsed.data.displayName,
        status: 'active',
        roles: parsed.data.roles,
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
  });

  app.patch('/api/v1/admin/users/:id', async (request, reply) => {
    const session = requireAdminSession(request, reply, config, true);
    if (!session) return;

    const idRes = UuidParamSchema.safeParse((request.params as { id?: string }).id);
    if (!idRes.success) {
      return sendApiError(reply, 400, 'INVALID_ID', 'Invalid user id', request.id);
    }

    const parsed = AdminUpdateUserRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendApiError(
        reply,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid update payload',
        request.id
      );
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const existing = await client.query<{ id: string; auth_realm: string }>(`SELECT id, auth_realm FROM users WHERE id = $1`, [
        idRes.data,
      ]);
      if (existing.rowCount === 0) {
        await client.query('ROLLBACK');
        return sendApiError(reply, 404, 'NOT_FOUND', 'User not found', request.id);
      }

      if (parsed.data.password !== undefined && existing.rows[0]?.auth_realm !== 'local') {
        await client.query('ROLLBACK');
        return sendApiError(reply, 403, 'EXTERNAL_PASSWORD', '企业账号不支持本地重置密码', request.id);
      }

      const updates: string[] = ['updated_at = now()'];
      const values: unknown[] = [];

      if (parsed.data.displayName !== undefined) {
        values.push(parsed.data.displayName);
        updates.push(`display_name = $${values.length}`);
      }
      if (parsed.data.status !== undefined) {
        values.push(parsed.data.status);
        updates.push(`status = $${values.length}`);
      }
      if (parsed.data.password !== undefined) {
        const hash = await hashPassword(parsed.data.password);
        values.push(hash);
        updates.push(`password_hash = $${values.length}`);
      }

      values.push(idRes.data);
      await client.query(
        `UPDATE users SET ${updates.join(', ')} WHERE id = $${values.length}`,
        values
      );

      if (parsed.data.roles) {
        await client.query(`DELETE FROM user_roles WHERE user_id = $1`, [idRes.data]);
        for (const role of parsed.data.roles) {
          await client.query(
            `INSERT INTO user_roles (user_id, role_name) VALUES ($1, $2)`,
            [idRes.data, role]
          );
        }
      }

      // Immediately revoke all active sessions when disabling user or resetting password (plan.md §9.4, T05, T22)
      if (parsed.data.status === 'disabled' || parsed.data.password !== undefined) {
        await client.query(
          `UPDATE session_families SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`,
          [idRes.data]
        );
      }

      await recordAuditEvent(client, {
        actorId: session.userId,
        action: 'admin.user.update',
        targetType: 'user',
        targetId: idRes.data,
        outcome: 'success',
        requestId: request.id,
        metadata: {
          statusChanged: parsed.data.status ?? null,
          passwordReset: Boolean(parsed.data.password),
        },
      });
      await client.query('COMMIT');

      return reply.code(200).send({ ok: true });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  });
}
