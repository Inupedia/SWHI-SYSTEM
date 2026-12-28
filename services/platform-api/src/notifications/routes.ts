import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import {
  NotificationItemSchema,
  type NotificationItem,
} from '@swhi/system-contracts';
import type { PlatformApiConfig } from '../config/env.js';
import type { PlatformEventBus } from '../events/bus.js';
import { sendApiError, SlidingWindowRateLimiter } from '../middleware/security.js';
import { requireUnlockedSession } from '../middleware/session.js';
import {
  ApiErrorEnvelopeSchema,
  CreateNotificationRequestSchema,
  DeleteNotificationResponseSchema,
  MarkAllNotificationsReadResponseSchema,
  NotificationsListQuerySchema,
  NotificationsListResponseSchema,
  PatchNotificationRequestSchema,
  PatchNotificationResponseSchema,
  UuidIdParamsSchema,
} from '../schemas.js';

export function registerNotificationRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig,
  eventBus?: PlatformEventBus
): void {
  const createLimiter = new SlidingWindowRateLimiter(30, 60_000);
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    '/api/v1/me/notifications',
    {
      schema: {
        tags: ['Notifications'],
        summary: 'List current user notifications with cursor pagination',
        operationId: 'listMyNotifications',
        security: [{ sessionCookie: [] }],
        querystring: NotificationsListQuerySchema,
        response: {
          200: NotificationsListResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireUnlockedSession(request, reply, config, false)) return reply;
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;
      const { limit, cursor, unreadOnly: unreadOnlyParam } = request.query;
      const unreadOnly = unreadOnlyParam === 'true';

      let cursorCreatedAt: Date | null = null;
      if (cursor) {
        const parsedDate = new Date(cursor);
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
    }
  );

  typedApp.post(
    '/api/v1/me/notifications',
    {
      schema: {
        tags: ['Notifications'],
        summary: 'Create a notification for the current user',
        operationId: 'createMyNotification',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: CreateNotificationRequestSchema,
        response: {
          201: NotificationItemSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          429: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireUnlockedSession(request, reply, config, true)) return reply;
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;

      const rate = createLimiter.consume(session.userId);
      if (!rate.allowed) {
        return sendApiError(reply, 429, 'RATE_LIMITED', '通知发送频率超限', request.id);
      }

      const payload = request.body;

      // Security note (plan.md §9.3): Strictly scoped to session.userId; if sourceAppId is provided,
      // verify current user holds an active grant with notification:create capability.
      let sourceType: 'app' | 'user' = 'user';
      let sourceAppId: string | null = null;
      let sourceLabel = '个人提醒';

      if (payload.sourceAppId) {
        const grantRes = await pool.query<{
          manifest: { name?: string };
          allowed_capabilities: string[];
        }>(
          `SELECT a.manifest, g.allowed_capabilities
           FROM app_grants g
           INNER JOIN apps a ON a.id = g.app_id
           WHERE g.user_id = $1 AND g.app_id = $2 AND a.enabled = true`,
          [session.userId, payload.sourceAppId]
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
        sourceAppId = payload.sourceAppId;
        sourceLabel = `${String(grant.manifest?.name ?? payload.sourceAppId).slice(0, 48)}（应用消息）`;
      }

      // If action references an appId, verify user has grant for that app too
      let safeAction = payload.action ?? null;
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
          payload.title,
          payload.body,
          safeAction ? JSON.stringify(safeAction) : null,
        ]
      );

      const row = inserted.rows[0]!;
      eventBus?.publishSync({
        topic: 'notifications.changed',
        scope: { kind: 'users', userIds: [session.userId] },
      });
      return reply.code(201).send({
        id: row.id,
        sourceType,
        sourceAppId,
        sourceLabel,
        title: payload.title,
        body: payload.body,
        action: safeAction,
        createdAt: new Date(row.created_at).toISOString(),
        readAt: null,
      });
    }
  );

  typedApp.patch(
    '/api/v1/me/notifications/:id',
    {
      schema: {
        tags: ['Notifications'],
        summary: 'Mark a notification as read or unread',
        operationId: 'patchMyNotification',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: UuidIdParamsSchema,
        body: PatchNotificationRequestSchema,
        response: {
          200: PatchNotificationResponseSchema,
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
      const { id } = request.params;
      const { read } = request.body;

      // Strict ownership check (T18, T22 IDOR defense): only update if user_id = session.userId
      const res = await pool.query<{ id: string; read_at: Date | null }>(
        `UPDATE notifications
         SET read_at = CASE WHEN $1::boolean THEN COALESCE(read_at, now()) ELSE NULL END
         WHERE id = $2 AND user_id = $3
         RETURNING id, read_at`,
        [read, id, session.userId]
      );

      if (res.rowCount === 0) {
        return sendApiError(reply, 404, 'NOT_FOUND', 'Notification not found', request.id);
      }

      eventBus?.publishSync({
        topic: 'notifications.changed',
        scope: { kind: 'users', userIds: [session.userId] },
      });
      return reply.code(200).send({
        id: res.rows[0]!.id,
        readAt: res.rows[0]!.read_at ? new Date(res.rows[0]!.read_at).toISOString() : null,
      });
    }
  );

  typedApp.post(
    '/api/v1/me/notifications/read-all',
    {
      schema: {
        tags: ['Notifications'],
        summary: 'Mark all unread notifications for the current user as read',
        operationId: 'markAllMyNotificationsRead',
        security: [{ sessionCookie: [], csrfToken: [] }],
        response: {
          200: MarkAllNotificationsReadResponseSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireUnlockedSession(request, reply, config, true)) return reply;
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;

      const res = await pool.query(
        `UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL`,
        [session.userId]
      );

      if ((res.rowCount ?? 0) > 0) {
        eventBus?.publishSync({
          topic: 'notifications.changed',
          scope: { kind: 'users', userIds: [session.userId] },
        });
      }
      return reply.code(200).send({ updatedCount: res.rowCount ?? 0 });
    }
  );

  typedApp.delete(
    '/api/v1/me/notifications/:id',
    {
      schema: {
        tags: ['Notifications'],
        summary: 'Delete a single notification for the current user',
        operationId: 'deleteMyNotification',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: UuidIdParamsSchema,
        response: {
          200: DeleteNotificationResponseSchema,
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
      const { id } = request.params;

      const res = await pool.query<{ id: string }>(
        `DELETE FROM notifications WHERE id = $1 AND user_id = $2 RETURNING id`,
        [id, session.userId]
      );

      if (res.rowCount === 0) {
        return sendApiError(reply, 404, 'NOT_FOUND', 'Notification not found', request.id);
      }

      eventBus?.publishSync({
        topic: 'notifications.changed',
        scope: { kind: 'users', userIds: [session.userId] },
      });
      return reply.code(200).send({ id: res.rows[0]!.id, deleted: true });
    }
  );
}
