import type { QueryableDb } from '@swhi/service-kit';
import {
  AiCompleteLeaseRequestSchema,
  AiCreateLeaseRequestSchema,
  AiLeaseResponseSchema,
  AiRenewLeaseRequestSchema,
  AiTopupLeaseRequestSchema,
  ApiErrorEnvelopeSchema,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { recordAiAudit } from '../audit/audit.js';
import {
  enforceBoundCallerAppId,
  requireInternalAiAuth,
  sendAiError,
} from '../auth/session.js';
import type { AiApiConfig } from '../config/env.js';
import { ModelKeyDecryptionError, readDecryptedAiModelSettings } from '../models/settings.js';
import {
  completeAiLease,
  createAiLease,
  renewAiLeaseShortToken,
  topupAiLease,
} from './store.js';

export function registerAiInternalLeaseRoutes(
  app: FastifyInstance,
  deps: { db: QueryableDb; config: AiApiConfig }
): void {
  const { db, config } = deps;
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/api/v1/internal/ai/leases',
    {
      schema: {
        hide: true,
        body: AiCreateLeaseRequestSchema,
        response: {
          201: AiLeaseResponseSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireInternalAiAuth(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      if (!enforceBoundCallerAppId(request, reply, request.body.callerAppId)) return;
      let settings;
      try {
        settings = await readDecryptedAiModelSettings(db, config);
      } catch (error) {
        if (error instanceof ModelKeyDecryptionError) {
          return sendAiError(reply, 503, 'AI_NOT_CONFIGURED', error.message, request.id);
        }
        throw error;
      }
      if (!settings) {
        return sendAiError(
          reply,
          503,
          'AI_NOT_CONFIGURED',
          'AI 中心尚未配置模型 API Key，请由管理员前往「AI 中心 → 模型连接」完成配置。',
          request.id
        );
      }

      try {
        const lease = await createAiLease(db, config, settings, request.body);
        await recordAiAudit(db, {
          actorUserId: request.body.actorUserId,
          actorLogin: request.body.actorLogin ?? null,
          action: 'ai.lease.create',
          targetType: 'lease',
          targetId: lease.leaseId,
          outcome: 'success',
          requestId: request.id,
          metadata: {
            callerAppId: request.body.callerAppId,
            externalRef: request.body.externalRef,
            model: lease.model,
          },
        });
        return reply.code(201).send(lease);
      } catch (error) {
        const err = error as { statusCode?: number; code?: string; message?: string };
        if (err.code === 'AI_APP_DISABLED') {
          return sendAiError(reply, 403, 'AI_APP_DISABLED', err.message ?? '应用未开启 AI 准入', request.id);
        }
        throw error;
      }
    }
  );

  typedApp.post(
    '/api/v1/internal/ai/leases/:leaseId/topup',
    {
      schema: {
        hide: true,
        params: z.object({ leaseId: z.string().uuid() }),
        body: AiTopupLeaseRequestSchema,
        response: {
          200: AiLeaseResponseSchema,
          401: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireInternalAiAuth(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      if (
        request.authenticatedAiCaller &&
        request.authenticatedAiCaller !== '*' &&
        request.authenticatedAiCaller !== 'factory.workspace'
      ) {
        return sendAiError(
          reply,
          403,
          'CALLER_IDENTITY_MISMATCH',
          'Caller not authorized for lease topup',
          request.id
        );
      }
      let settings;
      try {
        settings = await readDecryptedAiModelSettings(db, config);
      } catch (error) {
        if (error instanceof ModelKeyDecryptionError) {
          return sendAiError(reply, 503, 'AI_NOT_CONFIGURED', error.message, request.id);
        }
        throw error;
      }
      if (!settings) {
        return sendAiError(reply, 503, 'AI_NOT_CONFIGURED', 'AI 中心尚未配置模型连接', request.id);
      }
      try {
        const lease = await topupAiLease(
          db,
          config,
          settings,
          request.params.leaseId,
          request.body
        );
        await recordAiAudit(db, {
          action: 'ai.lease.topup',
          targetType: 'lease',
          targetId: lease.leaseId,
          outcome: 'success',
          requestId: request.id,
          metadata: {
            callerAppId: lease.callerAppId,
            externalRef: lease.externalRef,
            maxTokens: lease.budget.maxTokens,
            maxModelCalls: lease.budget.maxModelCalls,
          },
        });
        return reply.code(200).send(lease);
      } catch (error) {
        const err = error as { statusCode?: number; code?: string; message?: string };
        if (err.statusCode === 404) {
          return sendAiError(reply, 404, err.code ?? 'AI_LEASE_INVALID', err.message ?? '租约不存在', request.id);
        }
        throw error;
      }
    }
  );

  typedApp.post(
    '/api/v1/internal/ai/leases/:leaseId/renew',
    {
      schema: {
        hide: true,
        params: z.object({ leaseId: z.string().uuid() }),
        body: AiRenewLeaseRequestSchema,
        response: {
          200: AiLeaseResponseSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          410: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireInternalAiAuth(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      if (
        request.authenticatedAiCaller &&
        request.authenticatedAiCaller !== '*' &&
        request.authenticatedAiCaller !== 'factory.workspace'
      ) {
        return sendAiError(
          reply,
          403,
          'CALLER_IDENTITY_MISMATCH',
          'Caller not authorized for lease renewal',
          request.id
        );
      }
      let settings;
      try {
        settings = await readDecryptedAiModelSettings(db, config);
      } catch (error) {
        if (error instanceof ModelKeyDecryptionError) {
          return sendAiError(reply, 503, 'AI_NOT_CONFIGURED', error.message, request.id);
        }
        throw error;
      }
      if (!settings) {
        return sendAiError(reply, 503, 'AI_NOT_CONFIGURED', 'AI 中心尚未配置模型连接', request.id);
      }
      try {
        const lease = await renewAiLeaseShortToken(
          db,
          config,
          settings,
          request.params.leaseId,
          request.body
        );
        await recordAiAudit(db, {
          action: 'ai.lease.renew',
          targetType: 'lease',
          targetId: lease.leaseId,
          outcome: 'success',
          requestId: request.id,
          metadata: {
            callerAppId: lease.callerAppId,
            externalRef: lease.externalRef,
            accessTokenExpiresAt: lease.accessTokenExpiresAt,
          },
        });
        return reply.code(200).send(lease);
      } catch (error) {
        const err = error as { statusCode?: number; code?: string; message?: string };
        if (err.statusCode && err.code) {
          return sendAiError(
            reply,
            err.statusCode,
            err.code,
            err.message ?? '租约短期凭据续签失败',
            request.id
          );
        }
        throw error;
      }
    }
  );

  typedApp.post(
    '/api/v1/internal/ai/leases/:leaseId/complete',
    {
      schema: {
        hide: true,
        params: z.object({ leaseId: z.string().uuid() }),
        body: AiCompleteLeaseRequestSchema,
        response: {
          200: z.object({ ok: z.literal(true) }),
          401: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireInternalAiAuth(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      if (
        request.authenticatedAiCaller &&
        request.authenticatedAiCaller !== '*' &&
        request.authenticatedAiCaller !== 'factory.workspace'
      ) {
        return sendAiError(
          reply,
          403,
          'CALLER_IDENTITY_MISMATCH',
          'Caller not authorized for lease completion',
          request.id
        );
      }
      await completeAiLease(db, request.params.leaseId, request.body.status);
      return reply.code(200).send({ ok: true });
    }
  );
}
