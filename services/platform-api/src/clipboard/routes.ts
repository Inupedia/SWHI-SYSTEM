import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import {
  ClipboardPinItemSchema,
  ClipboardPinboardSchema,
  ClipboardStateResponseSchema,
  CreateClipboardPinRequestSchema,
  CreateClipboardPinResponseSchema,
  CreateClipboardPinboardRequestSchema,
  DeleteClipboardEntityResponseSchema,
  UpdateClipboardPinRequestSchema,
  UpdateClipboardPinboardRequestSchema,
  isWithinClipboardByteBudget,
} from '@swhi/system-contracts';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError, SlidingWindowRateLimiter } from '../middleware/security.js';
import { requireUnlockedSession } from '../middleware/session.js';
import { ApiErrorEnvelopeSchema } from '../schemas.js';
import {
  createUserPin,
  createUserPinboard,
  deleteUserPin,
  deleteUserPinboard,
  getUserClipboardState,
  updateUserPin,
  updateUserPinboard,
} from './repository.js';
import { registerClipboardHistoryRoutes } from './history-routes.js';

const PinboardParamsSchema = z.object({
  pinboardId: z.string().uuid(),
});

const PinParamsSchema = z.object({
  pinId: z.string().uuid(),
});

export function registerClipboardRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig
): void {
  const mutationLimiter = new SlidingWindowRateLimiter(60, 60_000);
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  registerClipboardHistoryRoutes(app, pool, config);

  typedApp.get(
    '/api/v1/me/clipboard',
    {
      schema: {
        tags: ['Clipboard'],
        summary: 'Get current user clipboard pinboards and pinned items',
        operationId: 'getMyClipboardState',
        security: [{ sessionCookie: [] }],
        response: {
          200: ClipboardStateResponseSchema,
          401: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireUnlockedSession(request, reply, config, false)) return reply;
      },
    },
    async (request, reply) => {
      const state = await getUserClipboardState(pool, request.activeSession!.userId);
      return reply.code(200).send(state);
    }
  );

  typedApp.post(
    '/api/v1/me/clipboard/pinboards',
    {
      schema: {
        tags: ['Clipboard'],
        summary: 'Create a new clipboard pinboard for current user',
        operationId: 'createMyClipboardPinboard',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: CreateClipboardPinboardRequestSchema,
        response: {
          201: ClipboardPinboardSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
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
      if (!mutationLimiter.consume(`clipboard:${session.userId}`).allowed) {
        return sendApiError(reply, 429, 'RATE_LIMITED', '操作过于频繁，请稍后再试', request.id);
      }
      const outcome = await createUserPinboard(pool, session.userId, request.body);
      if (!outcome.ok) {
        return sendApiError(reply, outcome.status, outcome.code, outcome.message, request.id);
      }
      return reply.code(201).send(outcome.data);
    }
  );

  typedApp.patch(
    '/api/v1/me/clipboard/pinboards/:pinboardId',
    {
      schema: {
        tags: ['Clipboard'],
        summary: 'Rename, recolor, or reorder a clipboard pinboard',
        operationId: 'updateMyClipboardPinboard',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: PinboardParamsSchema,
        body: UpdateClipboardPinboardRequestSchema,
        response: {
          200: ClipboardPinboardSchema,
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
      if (!mutationLimiter.consume(`clipboard:${session.userId}`).allowed) {
        return sendApiError(reply, 429, 'RATE_LIMITED', '操作过于频繁，请稍后再试', request.id);
      }
      const updated = await updateUserPinboard(
        pool,
        session.userId,
        request.params.pinboardId,
        request.body
      );
      if (!updated) {
        return sendApiError(reply, 404, 'NOT_FOUND', '固定板不存在或已被删除', request.id);
      }
      return reply.code(200).send(updated);
    }
  );

  typedApp.delete(
    '/api/v1/me/clipboard/pinboards/:pinboardId',
    {
      schema: {
        tags: ['Clipboard'],
        summary: 'Delete a clipboard pinboard and its pinned items',
        operationId: 'deleteMyClipboardPinboard',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: PinboardParamsSchema,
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
      if (!mutationLimiter.consume(`clipboard:${session.userId}`).allowed) {
        return sendApiError(reply, 429, 'RATE_LIMITED', '操作过于频繁，请稍后再试', request.id);
      }
      const deleted = await deleteUserPinboard(pool, session.userId, request.params.pinboardId);
      if (!deleted) {
        return sendApiError(reply, 404, 'NOT_FOUND', '固定板不存在或已被删除', request.id);
      }
      return reply.code(200).send({ id: request.params.pinboardId, deleted: true });
    }
  );

  typedApp.post(
    '/api/v1/me/clipboard/pins',
    {
      schema: {
        tags: ['Clipboard'],
        summary:
          'Pin a clipboard item into a user pinboard (auto-creates default board if none exists)',
        operationId: 'createMyClipboardPin',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: CreateClipboardPinRequestSchema,
        response: {
          201: CreateClipboardPinResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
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
      if (!mutationLimiter.consume(`clipboard:${session.userId}`).allowed) {
        return sendApiError(reply, 429, 'RATE_LIMITED', '操作过于频繁，请稍后再试', request.id);
      }
      if (!isWithinClipboardByteBudget(request.body.contentText)) {
        return sendApiError(
          reply,
          400,
          'INVALID_ARGUMENT',
          '剪贴内容为空或超出单条固定容量上限（48 KiB）',
          request.id
        );
      }
      const outcome = await createUserPin(pool, session.userId, request.body);
      if (!outcome.ok) {
        return sendApiError(reply, outcome.status, outcome.code, outcome.message, request.id);
      }
      return reply.code(201).send(outcome.data);
    }
  );

  typedApp.patch(
    '/api/v1/me/clipboard/pins/:pinId',
    {
      schema: {
        tags: ['Clipboard'],
        summary: 'Update a pinned clipboard item title, target pinboard, or sort order',
        operationId: 'updateMyClipboardPin',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: PinParamsSchema,
        body: UpdateClipboardPinRequestSchema,
        response: {
          200: ClipboardPinItemSchema,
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
      if (!mutationLimiter.consume(`clipboard:${session.userId}`).allowed) {
        return sendApiError(reply, 429, 'RATE_LIMITED', '操作过于频繁，请稍后再试', request.id);
      }
      const hasTitleField = Object.prototype.hasOwnProperty.call(request.body, 'title');
      const outcome = await updateUserPin(
        pool,
        session.userId,
        request.params.pinId,
        request.body,
        hasTitleField
      );
      if (!outcome.ok) {
        return sendApiError(reply, outcome.status, outcome.code, outcome.message, request.id);
      }
      return reply.code(200).send(outcome.data);
    }
  );

  typedApp.delete(
    '/api/v1/me/clipboard/pins/:pinId',
    {
      schema: {
        tags: ['Clipboard'],
        summary: 'Remove a pinned clipboard item',
        operationId: 'deleteMyClipboardPin',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: PinParamsSchema,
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
      if (!mutationLimiter.consume(`clipboard:${session.userId}`).allowed) {
        return sendApiError(reply, 429, 'RATE_LIMITED', '操作过于频繁，请稍后再试', request.id);
      }
      const deleted = await deleteUserPin(pool, session.userId, request.params.pinId);
      if (!deleted) {
        return sendApiError(reply, 404, 'NOT_FOUND', '固定片段不存在或已被删除', request.id);
      }
      return reply.code(200).send({ id: request.params.pinId, deleted: true });
    }
  );
}
