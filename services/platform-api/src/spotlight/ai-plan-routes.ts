import { timingSafeEqualString, verifyAiMutationPlanToken } from '@swhi/service-kit';
import {
  AiMutationCommitRequestSchema,
  AiMutationCommitResponseSchema,
  AiMutationPlanStatusResponseSchema,
  hasPermission,
  type AiMutationCommitResponse,
  type AiPlanExecutionStatus,
} from '@swhi/system-contracts';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import { recordAuditEvent } from '../audit/audit-service.js';
import { authenticateService } from '../auth/service-credentials.js';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';
import { requireUnlockedSession } from '../middleware/session.js';
import { ApiErrorEnvelopeSchema } from '../schemas.js';
import { verifyInternalBrokerActorProof } from './actor-proof.js';
import {
  claimMutationPlanForExecution,
  finalizeMutationPlanExecution,
  getMutationPlanStatus,
  verifyShortPlanRefToken,
} from './ai-plan-store.js';
import {
  callUpstreamAppAiTool,
  resolveActorAndGrants,
  resolveAppAiToolEndpoint,
} from './ai-tool-catalog.js';

function hasInternalOrServiceAuth(request: FastifyRequest, config: PlatformApiConfig): boolean {
  if (request.headers.origin !== undefined) return false;
  const svc = authenticateService(request, config.serviceCredentials);
  if (svc) return true;
  const expectedBrokerToken = config.aiBrokerToken ?? config.aiInternalToken;
  return Boolean(
    expectedBrokerToken &&
      request.headers.authorization?.startsWith('Bearer ') &&
      timingSafeEqualString(
        request.headers.authorization.slice('Bearer '.length),
        expectedBrokerToken
      )
  );
}

export function registerAiMutationPlanRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig,
  fetchImpl?: typeof fetch
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  async function commitVerifiedPlan(
    actorUserId: string,
    planToken: string,
    requestId: string
  ): Promise<{ status: number; code?: string; message?: string; result?: AiMutationCommitResponse }> {
    const resolved = await resolveActorAndGrants(pool, actorUserId);
    if (!resolved) {
      return { status: 403, code: 'FORBIDDEN', message: '当前用户会话无效或已被停用' };
    }

    const claimed = await claimMutationPlanForExecution({
      pool,
      secret: config.csrfSecret,
      planToken,
      actorUserId,
    });
    if (!claimed.ok) {
      return { status: claimed.status, code: claimed.code, message: claimed.message };
    }

    const { planId, appId, toolId, commitPayload } = claimed;
    const failClaim = async (status: number, code: string, message: string) => {
      await finalizeMutationPlanExecution({
        pool,
        planId,
        status: 'failed',
        ok: false,
        summary: message,
      });
      return { status, code, message };
    };
    const grant = resolved.grantedApps.get(appId);
    const declared = grant?.manifest.aiTools?.find((t) => t.id === toolId);
    if (!grant || !declared || declared.kind !== 'mutation') {
      return failClaim(403, 'FORBIDDEN', '您已无权执行该应用工具或工具已变更');
    }
    if (
      declared.requiredPermission &&
      !hasPermission(grant.grantedPermissions, declared.requiredPermission)
    ) {
      return failClaim(403, 'FORBIDDEN', '缺少执行该写操作所需的业务权限');
    }

    const endpoint = resolveAppAiToolEndpoint(config, appId);
    if (!endpoint) {
      return failClaim(503, 'SERVICE_UNAVAILABLE', `应用 ${appId} 后端工具网关未连接`);
    }

    let executed;
    try {
      executed = await callUpstreamAppAiTool({
        endpoint,
        toolId,
        phase: 'commit',
        actor: {
          ...resolved.actor,
          grantedPermissions: grant.grantedPermissions,
        },
        input: commitPayload,
        activeContext: null,
        fetchImpl,
      });
    } catch (err) {
      await finalizeMutationPlanExecution({
        pool,
        planId,
        status: 'unverified',
        ok: false,
        summary: '调用业务服务执行超时或连接中断，结果待核实',
      });
      throw err;
    }

    const executionStatus: AiPlanExecutionStatus =
      executed.executionStatus ?? (executed.ok ? 'succeeded' : 'failed');
    await finalizeMutationPlanExecution({
      pool,
      planId,
      status: executionStatus,
      ok: executed.ok,
      summary: executed.summary,
      output: executed.output,
    });

    await recordAuditEvent(pool, {
      actorId: actorUserId,
      action: 'ai.tool.commit',
      targetType: 'ai_tool',
      targetId: toolId,
      outcome: executed.ok ? 'success' : 'failure',
      requestId,
      metadata: { appId, toolId, ok: executed.ok, executionStatus, planId },
    }).catch(() => {});

    return {
      status: 200,
      result: {
        ok: executed.ok,
        planId,
        executionStatus,
        appId,
        toolId,
        summary: executed.summary,
        ...(executed.output ? { output: executed.output } : {}),
        clientActions: executed.clientActions ?? [],
      },
    };
  }

  typedApp.post(
    '/api/v1/internal/ai-tools/commit',
    {
      schema: {
        hide: true,
        body: z.object({
          actorUserId: z.string().uuid(),
          planToken: z.string().min(16).max(16_384),
        }),
        response: { 200: AiMutationCommitResponseSchema },
      },
    },
    async (request, reply) => {
      if (!hasInternalOrServiceAuth(request, config)) {
        return sendApiError(reply, 401, 'UNAUTHORIZED_SERVICE', 'Invalid service credentials', request.id);
      }
      if (
        !(await verifyInternalBrokerActorProof({
          pool,
          config,
          request,
          reply,
          actorUserId: request.body.actorUserId,
        }))
      ) {
        return;
      }

      const committed = await commitVerifiedPlan(
        request.body.actorUserId,
        request.body.planToken,
        request.id
      );
      if (!committed.result) {
        return sendApiError(
          reply,
          committed.status,
          committed.code ?? 'COMMIT_FAILED',
          committed.message ?? '变更方案执行失败',
          request.id
        );
      }
      return reply.code(200).send(committed.result);
    }
  );

  typedApp.post(
    '/api/v1/internal/ai-tools/plans/verify',
    {
      schema: {
        hide: true,
        body: z.object({
          actorUserId: z.string().uuid(),
          planToken: z.string().min(16).max(16_384),
        }),
        response: { 200: AiMutationPlanStatusResponseSchema },
      },
    },
    async (request, reply) => {
      if (!hasInternalOrServiceAuth(request, config)) {
        return sendApiError(
          reply,
          401,
          'UNAUTHORIZED_SERVICE',
          'Invalid service credentials',
          request.id
        );
      }
      if (
        !(await verifyInternalBrokerActorProof({
          pool,
          config,
          request,
          reply,
          actorUserId: request.body.actorUserId,
        }))
      ) {
        return;
      }

      const { actorUserId, planToken } = request.body;
      let planId: string;
      const shortRef = verifyShortPlanRefToken(config.csrfSecret, planToken);
      if (shortRef.ok) {
        planId = shortRef.planId;
      } else {
        const verified = verifyAiMutationPlanToken(config.csrfSecret, planToken, actorUserId);
        if (!verified.ok) {
          return sendApiError(
            reply,
            verified.code === 'PLAN_ACTOR_MISMATCH' ? 403 : 400,
            verified.code,
            verified.message,
            request.id
          );
        }
        planId = verified.payload.jti;
      }

      const res = await getMutationPlanStatus({
        pool,
        planId,
        actorUserId,
      });
      if (!res.ok) {
        return sendApiError(reply, res.status, res.code, res.message, request.id);
      }
      return reply.code(200).send(res.plan);
    }
  );

  typedApp.get(
    '/api/v1/internal/ai-tools/plans/:planId',
    {
      schema: {
        hide: true,
        params: z.object({ planId: z.string().uuid() }),
        querystring: z.object({ actorUserId: z.string().uuid() }),
        response: { 200: AiMutationPlanStatusResponseSchema },
      },
    },
    async (request, reply) => {
      if (!hasInternalOrServiceAuth(request, config)) {
        return sendApiError(reply, 401, 'UNAUTHORIZED_SERVICE', 'Invalid service credentials', request.id);
      }
      if (
        !(await verifyInternalBrokerActorProof({
          pool,
          config,
          request,
          reply,
          actorUserId: request.query.actorUserId,
        }))
      ) {
        return;
      }
      const res = await getMutationPlanStatus({
        pool,
        planId: request.params.planId,
        actorUserId: request.query.actorUserId,
      });
      if (!res.ok) {
        return sendApiError(reply, res.status, res.code, res.message, request.id);
      }
      return reply.code(200).send(res.plan);
    }
  );

  typedApp.post(
    '/api/v1/me/ai-tools/commit',
    {
      schema: {
        tags: ['Collaboration'],
        summary: 'Confirm and commit a signed two-phase cross-app AI mutation plan',
        operationId: 'commitMeAiMutationPlan',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: AiMutationCommitRequestSchema,
        response: {
          200: AiMutationCommitResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireUnlockedSession(request, reply, config, true)) return reply;
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;
      const committed = await commitVerifiedPlan(session.userId, request.body.planToken, request.id);
      if (!committed.result) {
        return sendApiError(
          reply,
          committed.status,
          committed.code ?? 'COMMIT_FAILED',
          committed.message ?? '变更方案确认执行失败',
          request.id
        );
      }
      return reply.code(200).send(committed.result);
    }
  );

  typedApp.get(
    '/api/v1/me/ai-tools/plans/:planId',
    {
      schema: {
        tags: ['Collaboration'],
        summary: 'Inspect the execution status, lease state, and persisted receipt of a two-phase AI mutation plan',
        operationId: 'getMeAiMutationPlanStatus',
        security: [{ sessionCookie: [] }],
        params: z.object({ planId: z.string().uuid() }),
        response: {
          200: AiMutationPlanStatusResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireUnlockedSession(request, reply, config, false)) return reply;
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;
      const res = await getMutationPlanStatus({
        pool,
        planId: request.params.planId,
        actorUserId: session.userId,
      });
      if (!res.ok) {
        return sendApiError(reply, res.status, res.code, res.message, request.id);
      }
      return reply.code(200).send(res.plan);
    }
  );
}
