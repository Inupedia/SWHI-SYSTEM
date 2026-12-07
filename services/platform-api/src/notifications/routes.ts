import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import {
  CreateNotificationRequestSchema,
  NotificationItemSchema,
  PatchNotificationRequestSchema,
  type NotificationItem,
} from '@swhi/system-contracts';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError, SlidingWindowRateLimiter } from '../middleware/security.js';
import { requireUnlockedSession } from '../middleware/session.js';

const UuidParamSchema = z.string().uuid();

export function registerNotificationRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig
): void {
  const createLimiter = new SlidingWindowRateLimiter(30, 60_000);

  app.get('/api/v1/me/notifications', async (request, reply) => {
    const session = requireUnlockedSession(request, reply, config, false);
    if (!session) return;

    const query = request.query as { limit?: string; cursor?: string; unreadOnly?: string };
    const limit = Math.min(50, Math.max(1, Number(query.limit ?? 20) || 20));
    const unreadOnly = query.unreadOnly === 'true';

    let cursorCreatedAt: Date | null = null;
    if (query.cursor) {
      const parsedDate = new Date(query.cursor);
      if (!Number.isNaN(parsedDate.getTime())) {
        cursorCreatedAt = parsedDate;
      }
    }

    const params: unknown[] = [session.userId];
    const conditions: string[] = ['user_id = $1'];
    if (unreadOnly) {
      conditions.push('read_at IS NULL');
    }
    if (cursorCreatedAt) {
      params.push(cursorCreatedAt);
      conditions.push(`created_at < $${params.length}`);
    }
    params.push(limit + 1);

    const rowsRes = await pool.query<{
      id: string;
      source_type: 'system' | 'app' | 'user';
      source_app_id: string | null;
      source_label: string;
      title: string;
      body: string;
      action: unknown;
      created_at: Date;
      read_at: Date | null;
    }>(
      `SELECT id, source_type, source_app_id, source_label, title, body, action, created_at, read_at
       FROM notifications
       WHERE ${conditions.join(' AND ')}
       ORDER BY created_at DESC, id DESC
       LIMIT $${params.length}`,
      params
    );

    const hasMore = rowsRes.rows.length > limit;
    const sliced = hasMore ? rowsRes.rows.slice(0, limit) : rowsRes.rows;

    const unreadRes = await pool.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM notifications WHERE user_id = $1 AND read_at IS NULL`,
      [session.userId]
    );

    const items: NotificationItem[] = sliced.map((r) =>
      NotificationItemSchema.parse({
        id: r.id,
        sourceType: r.source_type,
        sourceAppId: r.source_app_id,
        sourceLabel: r.source_label,
        title: r.title,
        body: r.body,
        action: r.action ?? null,
        createdAt: new Date(r.created_at).toISOString(),
        readAt: r.read_at ? new Date(r.read_at).toISOString() : null,
      })
    );

    return reply.code(200).send({
      items,
      unreadCount: Number(unreadRes.rows[0]?.count ?? 0),
      nextCursor: hasMore ? items[items.length - 1]!.createdAt : null,
    });
  });

  app.post('/api/v1/me/notifications', async (request, reply) => {
    const session = requireUnlockedSession(request, reply, config, true);
    if (!session) return;

    const rate = createLimiter.consume(session.userId);
    if (!rate.allowed) {
      return sendApiError(reply, 429, 'RATE_LIMITED', '通知发送频率超限', request.id);
    }

    const parsed = CreateNotificationRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendApiError(
        reply,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid notification payload',
        request.id
      );
    }

    // Security note (plan.md §9.3): Strictly scoped to session.userId; if sourceAppId is provided,
    // verify current user holds an active grant with notification:create capability.
    let sourceType: 'app' | 'user' = 'user';
    let sourceAppId: string | null = null;
    let sourceLabel = '个人提醒';

    if (parsed.data.sourceAppId) {
      const grantRes = await pool.query<{
        manifest: { name?: string };
        allowed_capabilities: string[];
      }>(
        `SELECT a.manifest, g.allowed_capabilities
         FROM app_grants g
         INNER JOIN apps a ON a.id = g.app_id
         WHERE g.user_id = $1 AND g.app_id = $2 AND a.enabled = true`,
        [session.userId, parsed.data.sourceAppId]
      );
      const grant = grantRes.rows[0];
      if (!grant || !grant.allowed_capabilities.includes('notification:create')) {
        return sendApiError(
          reply,
          403,
          'CAPABILITY_DENIED',
          'App is not authorized to create notifications for this user',
          request.id
        );
      }
      sourceType = 'app';
      sourceAppId = parsed.data.sourceAppId;
      sourceLabel = `${String(grant.manifest?.name ?? parsed.data.sourceAppId).slice(0, 48)}（应用消息）`;
    }

    // If action references an appId, verify user has grant for that app too
    let safeAction = parsed.data.action ?? null;
    if (safeAction) {
      const actGrant = await pool.query(
        `SELECT 1 FROM app_grants g INNER JOIN apps a ON a.id = g.app_id
         WHERE g.user_id = $1 AND g.app_id = $2 AND a.enabled = true`,
        [session.userId, safeAction.appId]
      );
      if (actGrant.rowCount === 0) {
        safeAction = null;
      }
    }

    const inserted = await pool.query<{
      id: string;
      created_at: Date;
    }>(
      `INSERT INTO notifications (user_id, source_type, source_app_id, source_label, title, body, action)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
       RETURNING id, created_at`,
      [
        session.userId,
        sourceType,
        sourceAppId,
        sourceLabel,
        parsed.data.title,
        parsed.data.body,
        safeAction ? JSON.stringify(safeAction) : null,
      ]
    );

    const row = inserted.rows[0]!;
    return reply.code(201).send(
      NotificationItemSchema.parse({
        id: row.id,
        sourceType,
        sourceAppId,
        sourceLabel,
        title: parsed.data.title,
        body: parsed.data.body,
        action: safeAction,
        createdAt: new Date(row.created_at).toISOString(),
        readAt: null,
      })
    );
  });

  app.patch('/api/v1/me/notifications/:id', async (request, reply) => {
    const session = requireUnlockedSession(request, reply, config, true);
    if (!session) return;

    const idRes = UuidParamSchema.safeParse((request.params as { id?: string }).id);
    if (!idRes.success) {
      return sendApiError(reply, 400, 'INVALID_ID', 'Invalid notification id', request.id);
    }

    const parsed = PatchNotificationRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendApiError(reply, 400, 'VALIDATION_ERROR', 'Invalid patch payload', request.id);
    }

    // Strict ownership check (T18, T22 IDOR defense): only update if user_id = session.userId
    const res = await pool.query<{ id: string; read_at: Date | null }>(
      `UPDATE notifications
       SET read_at = CASE WHEN $1::boolean THEN COALESCE(read_at, now()) ELSE NULL END
       WHERE id = $2 AND user_id = $3
       RETURNING id, read_at`,
      [parsed.data.read, idRes.data, session.userId]
    );

    if (res.rowCount === 0) {
      return sendApiError(reply, 404, 'NOT_FOUND', 'Notification not found', request.id);
    }

    return reply.code(200).send({
      id: res.rows[0]!.id,
      readAt: res.rows[0]!.read_at ? new Date(res.rows[0]!.read_at).toISOString() : null,
    });
  });

  app.post('/api/v1/me/notifications/read-all', async (request, reply) => {
    const session = requireUnlockedSession(request, reply, config, true);
    if (!session) return;

    const res = await pool.query(
      `UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL`,
      [session.userId]
    );

    return reply.code(200).send({ updatedCount: res.rowCount ?? 0 });
  });
}
