import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import {
  ClearClipboardHistoryResponseSchema,
  ClipboardSettingsSchema,
  DeleteClipboardEntityResponseSchema,
  RecordClipboardHistoryRequestSchema,
  RecordClipboardHistoryResponseSchema,
  UpdateClipboardSettingsRequestSchema,
  isWithinClipboardByteBudget,
} from '@swhi/system-contracts';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError, SlidingWindowRateLimiter } from '../middleware/security.js';
import { requireUnlockedSession } from '../middleware/session.js';
import { ApiErrorEnvelopeSchema } from '../schemas.js';
import {
  clearUserClipboardHistory,
  deleteUserClipboardHistoryItem,
  recordUserClipboardHistoryItem,
  updateUserClipboardSettings,
} from './history-repository.js';

const HistoryItemParamsSchema = z.object({
  historyId: z.string().uuid(),
});

export function registerClipboardHistoryRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig
): void {
  const historyLimiter = new SlidingWindowRateLimiter(180, 60_000);
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.patch(
    '/api/v1/me/clipboard/settings',
    {
      schema: {
        tags: ['Clipboard'],
        summary: 'Update clipboard history retention duration for current user (0 to 30 days)',
        operationId: 'updateMyClipboardSettings',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: UpdateClipboardSettingsRequestSchema,
        response: {
          200: ClipboardSettingsSchema,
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
      if (!historyLimiter.consume(`clip-hist:${session.userId}`).allowed) {
        return sendApiError(reply, 429, 'RATE_LIMITED', '操作过于频繁，请稍后再试', request.id);
      }
      const settings = await updateUserClipboardSettings(
        pool,
        session.userId,
        request.body.retentionDays
      );
      return reply.code(200).send(settings);
    }
  );

  typedApp.post(
    '/api/v1/me/clipboard/history',
    {
      schema: {
        tags: ['Clipboard'],
        summary: 'Record or bump a copied item in persistent user clipboard history',
        operationId: 'recordMyClipboardHistoryItem',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: RecordClipboardHistoryRequestSchema,
        response: {
          200: RecordClipboardHistoryResponseSchema,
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
      if (!historyLimiter.consume(`clip-hist:${session.userId}`).allowed) {
        return sendApiError(reply, 429, 'RATE_LIMITED', '操作过于频繁，请稍后再试', request.id);
      }
      if (!isWithinClipboardByteBudget(request.body.contentText)) {
        return sendApiError(
          reply,
          400,
          'INVALID_ARGUMENT',
          '剪贴内容为空或超出单条记录容量上限（48 KiB）',
          request.id
        );
      }
      const outcome = await recordUserClipboardHistoryItem(pool, session.userId, request.body);
      return reply.code(200).send(outcome);
    }
  );

  typedApp.delete(
    '/api/v1/me/clipboard/history',
    {
      schema: {
        tags: ['Clipboard'],
        summary: 'Clear all persisted clipboard history items for current user',
        operationId: 'clearMyClipboardHistory',
        security: [{ sessionCookie: [], csrfToken: [] }],
        response: {
          200: ClearClipboardHistoryResponseSchema,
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
      if (!historyLimiter.consume(`clip-hist:${session.userId}`).allowed) {
        return sendApiError(reply, 429, 'RATE_LIMITED', '操作过于频繁，请稍后再试', request.id);
      }
      const deletedCount = await clearUserClipboardHistory(pool, session.userId);
      return reply.code(200).send({ deletedCount });
    }
  );

  typedApp.delete(
    '/api/v1/me/clipboard/history/:historyId',
    {
      schema: {
        tags: ['Clipboard'],
        summary: 'Delete a single persisted clipboard history item',
        operationId: 'deleteMyClipboardHistoryItem',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: HistoryItemParamsSchema,
        response: {
          200: DeleteClipboardEntityResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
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
      if (!historyLimiter.consume(`clip-hist:${session.userId}`).allowed) {
        return sendApiError(reply, 429, 'RATE_LIMITED', '操作过于频繁，请稍后再试', request.id);
      }
      const deleted = await deleteUserClipboardHistoryItem(
        pool,
        session.userId,
        request.params.historyId
      );
      if (!deleted) {
        return sendApiError(reply, 404, 'NOT_FOUND', '剪贴记录不存在或已被删除', request.id);
      }
      return reply.code(200).send({ id: request.params.historyId, deleted: true });
    }
  );
}
