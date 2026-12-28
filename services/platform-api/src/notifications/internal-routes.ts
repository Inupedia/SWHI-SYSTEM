import { SafeRelativeRouteSchema } from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import { authenticateService } from '../auth/service-credentials.js';
import type { PlatformApiConfig } from '../config/env.js';
import type { PlatformEventBus } from '../events/bus.js';
import { sendApiError } from '../middleware/security.js';

const DeliverInternalNotificationsBodySchema = z.object({
  recipientUserIds: z.array(z.string().uuid()).min(1).max(200),
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(280),
  route: SafeRelativeRouteSchema.optional(),
  actionLabel: z.string().trim().min(1).max(32).optional(),
});

export function registerInternalNotificationRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig,
  eventBus?: PlatformEventBus
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/api/v1/internal/notifications/deliver',
    {
      schema: {
        hide: true,
        body: DeliverInternalNotificationsBodySchema,
      },
    },
    async (request, reply) => {
      const svc = authenticateService(request, config.serviceCredentials);
      if (!svc) {
        return sendApiError(
          reply,
          401,
          'UNAUTHORIZED_SERVICE',
          'Invalid service credentials',
          request.id
        );
      }

      const uniqueRecipients = Array.from(new Set(request.body.recipientUserIds));
      const grantRes = await pool.query<{
        user_id: string;
        manifest: { name?: string } | null;
      }>(
        `SELECT g.user_id, a.manifest
         FROM app_grants g
         INNER JOIN apps a ON a.id = g.app_id
         WHERE g.app_id = $1
           AND a.enabled = true
           AND g.user_id = ANY($2::uuid[])`,
        [svc.appId, uniqueRecipients]
      );

      if (grantRes.rows.length === 0) {
        return reply.code(200).send({ deliveredCount: 0 });
      }

      const appName = String(grantRes.rows[0]?.manifest?.name ?? svc.appId).slice(0, 48);
      const sourceLabel = `${appName}（应用消息）`;
      const actionJson = JSON.stringify({
        kind: 'open-app',
        appId: svc.appId,
        route: request.body.route ?? '/',
        label: request.body.actionLabel ?? '查看消息',
      });

      const authorizedUserIds = grantRes.rows.map((r) => r.user_id);
      await pool.query(
        `INSERT INTO notifications (user_id, source_type, source_app_id, source_label, title, body, action)
         SELECT uid, 'app', $2, $3, $4, $5, $6::jsonb
         FROM unnest($1::uuid[]) AS uid`,
        [
          authorizedUserIds,
          svc.appId,
          sourceLabel,
          request.body.title,
          request.body.body,
          actionJson,
        ]
      );

      eventBus?.publishSync({
        topic: 'notifications.changed',
        scope: { kind: 'users', userIds: authorizedUserIds },
      });
      return reply.code(201).send({ deliveredCount: authorizedUserIds.length });
    }
  );
}
