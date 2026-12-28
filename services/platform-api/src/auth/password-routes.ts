import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { recordAuditEvent } from '../audit/audit-service.js';
import { sendApiError } from '../middleware/security.js';
import { requireUnlockedSession } from '../middleware/session.js';
import {
  ApiErrorEnvelopeSchema,
  ChangePasswordRequestSchema,
  OkResponseSchema,
} from '../schemas.js';
import { hashPassword } from './crypto.js';
import type { AuthRoutesDeps } from './routes.js';

export function registerPasswordChangeRoutes(app: FastifyInstance, deps: AuthRoutesDeps): void {
  const { pool, config, authProvider, authRateLimiter } = deps;
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/api/v1/auth/change-password',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Change the current local user password',
        operationId: 'changePassword',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: ChangePasswordRequestSchema,
        response: {
          200: OkResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          429: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        const session = requireUnlockedSession(request, reply, config, true);
        if (!session) return reply;
        if (config.enterprise || session.user.enterpriseLogin) {
          return sendApiError(
            reply,
            403,
            'EXTERNAL_PASSWORD',
            '请在企业账号系统中修改密码',
            request.id
          );
        }
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;
      const { currentPassword, newPassword } = request.body;

      const rateKey = `change-password:${request.ip}:${session.userId}`;
      const rate = authRateLimiter.consume(rateKey);
      if (!rate.allowed) {
        await recordAuditEvent(pool, {
          actorId: session.userId,
          action: 'auth.change_password',
          targetType: 'user',
          targetId: session.userId,
          outcome: 'denied',
          requestId: request.id,
          metadata: { reason: 'rate_limited', ip: request.ip },
        });
        reply.header('Retry-After', String(rate.retryAfterSec));
        return sendApiError(reply, 429, 'RATE_LIMITED', '修改密码尝试过于频繁，请稍后再试', request.id);
      }

      const valid = await authProvider.verifyUserPassword(session.userId, currentPassword);
      if (!valid) {
        await recordAuditEvent(pool, {
          actorId: session.userId,
          action: 'auth.change_password',
          targetType: 'user',
          targetId: session.userId,
          outcome: 'failure',
          requestId: request.id,
        });
        return sendApiError(reply, 401, 'INVALID_CREDENTIALS', '当前密码验证失败', request.id);
      }

      const nextHash = await hashPassword(newPassword);
      await pool.query(`UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2`, [
        nextHash,
        session.userId,
      ]);

      await recordAuditEvent(pool, {
        actorId: session.userId,
        action: 'auth.change_password',
        targetType: 'user',
        targetId: session.userId,
        outcome: 'success',
        requestId: request.id,
      });

      return reply.code(200).send({ ok: true });
    }
  );
}
