import {
  AiInternalClientError,
  createAiInternalClient,
  timingSafeEqualString,
} from '@swhi/service-kit';
import {
  AiBrokerToolExecuteRequestSchema,
  AiMutationCommitRequestSchema,
  AiMutationCommitResponseSchema,
  AiToolCatalogResponseSchema,
  AiToolExecutionResultSchema,
  SpotlightAiRunRequestSchema,
  SpotlightAiRunResponseSchema,
  hasPermission,
  type AiMutationCommitResponse,
  type AiPlanExecutionStatus,
  type AiToolExecutionPhase,
} from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import { recordAuditEvent } from '../audit/audit-service.js';
import { authenticateService } from '../auth/service-credentials.js';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';
import { requireUnlockedSession } from '../middleware/session.js';
import { ApiErrorEnvelopeSchema } from '../schemas.js';
import type { TodoAggregatorService } from '../todos/todo-routes.js';
import {
  claimMutationPlanForExecution,
  finalizeMutationPlanExecution,
  persistMutationPlanSnapshot,
} from './ai-plan-store.js';
import {
  callUpstreamAppAiTool,
  collectAllDeclaredTools,
  collectAuthorizedTools,
  executeSystemBuiltinTool,
  resolveActorAndGrants,
  resolveAppAiToolEndpoint,
  type GrantedAppEntry,
} from './ai-tool-catalog.js';

function requireAiInternalBearer(
  request: FastifyRequest,
  reply: FastifyReply,
  config: PlatformApiConfig
): boolean {
  const auth = request.headers.authorization;
  if (!config.aiInternalToken || !auth || !auth.startsWith('Bearer ')) {
    sendApiError(reply, 401, 'UNAUTHORIZED_SERVICE', 'Missing internal AI token', request.id);
    return false;
  }
  const token = auth.slice('Bearer '.length);
  if (!timingSafeEqualString(token, config.aiInternalToken)) {
    sendApiError(reply, 401, 'UNAUTHORIZED_SERVICE', 'Invalid internal AI token', request.id);
    return false;
  }
  return true;
}

export function registerAiToolBrokerRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig,
  todoAggregator?: TodoAggregatorService,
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

    const { planId, appId, toolId, commitPayload, usedDb } = claimed;
    const failClaim = async (status: number, code: string, message: string) => {
      await finalizeMutationPlanExecution({ pool, planId, usedDb, status: 'failed', summary: message });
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
        usedDb,
        status: 'unverified',
        summary: '调用业务服务执行超时或连接中断，结果待核实',
      });
      throw err;
    }

    const executionStatus: AiPlanExecutionStatus =
      executed.executionStatus ?? (executed.ok ? 'succeeded' : 'failed');
    await finalizeMutationPlanExecution({
      pool,
      planId,
      usedDb,
      status: executionStatus,
      summary: executed.summary,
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
    '/api/v1/internal/ai-tools/catalog',
    {
      schema: {
        hide: true,
        body: z.object({
          actorUserId: z.string().uuid(),
          includeAllDeclared: z.boolean().optional(),
        }),
        response: { 200: AiToolCatalogResponseSchema },
      },
      preValidation: async (request, reply) => {
        if (!requireAiInternalBearer(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const resolved = await resolveActorAndGrants(pool, request.body.actorUserId);
      if (!resolved) {
        return sendApiError(reply, 404, 'USER_NOT_FOUND', '未找到有效用户', request.id);
      }
      const tools = request.body.includeAllDeclared
        ? await collectAllDeclaredTools(pool)
        : collectAuthorizedTools(resolved.grantedApps);
      return reply.code(200).send({
        actor: resolved.actor,
        tools,
      });
    }
  );

  typedApp.post(
    '/api/v1/internal/ai-tools/execute',
    {
      schema: {
        hide: true,
        body: AiBrokerToolExecuteRequestSchema,
        response: { 200: AiToolExecutionResultSchema },
      },
      preValidation: async (request, reply) => {
        if (!requireAiInternalBearer(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const { actorUserId, toolId, input, activeContext, audienceScope } = request.body;
      if (request.body.phase === 'commit') {
        return sendApiError(
          reply,
          403,
          'COMMIT_REQUIRES_USER_CONFIRMATION',
          '写操作必须经用户确认接口提交 planToken 执行',
          request.id
        );
      }

      const resolved = await resolveActorAndGrants(pool, actorUserId);
      if (!resolved) {
        return reply.code(200).send({ ok: false, summary: '用户不存在或已停用', clientActions: [] });
      }

      const allTools = collectAuthorizedTools(resolved.grantedApps);
      const matched = allTools.find((d) => d.tool.id === toolId);
      if (!matched) {
        return reply.code(200).send({
          ok: false,
          summary: `当前账号无权调用或不存在工具 ${toolId}`,
          clientActions: [],
        });
      }

      const safeActiveContext =
        activeContext && resolved.grantedApps.has(activeContext.appId) ? activeContext : null;

      if (matched.appId === 'system') {
        const sysRes = await executeSystemBuiltinTool({
          toolId,
          actor: resolved.actor,
          grantedApps: resolved.grantedApps,
          input,
          audienceScope,
          todoAggregator,
        });
        return reply.code(200).send(sysRes);
      }

      const endpoint = resolveAppAiToolEndpoint(config, matched.appId);
      if (!endpoint) {
        return reply.code(200).send({
          ok: false,
          summary: `应用「${matched.appName}」后端 AI 工具服务暂未就绪`,
          clientActions: [],
        });
      }

      const grant = resolved.grantedApps.get(matched.appId)!;
      const effectivePhase: AiToolExecutionPhase =
        matched.tool.kind === 'mutation' ? 'plan' : 'query';
      const outcome = await callUpstreamAppAiTool({
        endpoint,
        toolId,
        phase: effectivePhase,
        actor: {
          ...resolved.actor,
          grantedPermissions: grant.grantedPermissions,
        },
        input,
        activeContext: safeActiveContext,
        audienceScope,
        fetchImpl,
      });

      if (
        outcome.ok &&
        matched.tool.kind === 'mutation' &&
        outcome.output?.renderer === 'mutation-plan'
      ) {
        const persisted = await persistMutationPlanSnapshot({
          pool,
          secret: config.csrfSecret,
          actorUserId,
          appId: matched.appId,
          toolId,
          title: outcome.output.title,
          commitPayload: outcome.output.commitPayload ?? input,
        });
        const { commitPayload: _internalPayload, ...publicPlanOutput } = outcome.output;
        return reply.code(200).send({
          ...outcome,
          output: {
            ...publicPlanOutput,
            planToken: persisted.planToken,
            expiresAt: persisted.expiresAt,
          },
        });
      }

      return reply.code(200).send(outcome);
    }
  );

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
      const svc = authenticateService(request, config.serviceCredentials);
      const hasBearer =
        !svc &&
        Boolean(
          config.aiInternalToken &&
            request.headers.authorization?.startsWith('Bearer ') &&
            timingSafeEqualString(
              request.headers.authorization.slice('Bearer '.length),
              config.aiInternalToken
            )
        );
      if (!svc && !hasBearer) {
        return sendApiError(reply, 401, 'UNAUTHORIZED_SERVICE', 'Invalid service credentials', request.id);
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
    '/api/v1/me/spotlight/ai-run',
    {
      schema: {
        tags: ['Collaboration'],
        summary: 'Execute a context-aware cross-app Spotlight AI query, statistics analysis, or dry-run mutation plan',
        operationId: 'runMeSpotlightAi',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: SpotlightAiRunRequestSchema,
        response: {
          200: SpotlightAiRunResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          429: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireUnlockedSession(request, reply, config, true)) return reply;
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;
      if (!config.aiApiInternalUrl || !config.aiInternalToken) {
        return sendApiError(reply, 503, 'AI_NOT_CONFIGURED', 'AI 中心服务尚未接入平台网关', request.id);
      }
      const aiClient = createAiInternalClient({
        aiApiInternalUrl: config.aiApiInternalUrl,
        internalToken: config.aiInternalToken,
        callerAppId: 'system.spotlight',
        fetchImpl,
      });

      const resolved = await resolveActorAndGrants(pool, session.userId);
      const grantedApps = resolved?.grantedApps ?? new Map<string, GrantedAppEntry>();
      const filteredActions = (request.body.availableActions ?? []).filter((action) => {
        const grant = grantedApps.get(action.appId);
        if (!grant) return false;
        if (action.source === 'manifest') {
          const declared = (grant.manifest.spotlightCommands ?? []).find(
            (c) => c.id === action.commandId
          );
          if (!declared) return false;
          if (
            declared.requiredPermission &&
            !hasPermission(grant.grantedPermissions, declared.requiredPermission)
          ) {
            return false;
          }
        }
        return true;
      });
      const safeContext =
        request.body.activeContext && grantedApps.has(request.body.activeContext.appId)
          ? request.body.activeContext
          : null;

      try {
        const messages = [
          ...request.body.history.map((m) => ({
            role: m.role,
            content:
              m.role === 'assistant' && m.toolContext
                ? `${m.content}\n\n[上轮工具返回对象索引]\n${m.toolContext}`
                : m.content,
          })),
          { role: 'user' as const, content: request.body.query },
        ];
        const result = await aiClient.runAgent({
          actorUserId: session.userId,
          actorLogin: session.user.login,
          role: 'chat',
          messages,
          activeContext: safeContext,
          availableActions: filteredActions,
          maxSteps: 5,
          correlationId: `spotlight:${request.id}`,
        });
        return reply.code(200).send(result);
      } catch (error) {
        if (error instanceof AiInternalClientError) {
          const status =
            error.code === 'AI_BUDGET_EXHAUSTED'
              ? 429
              : error.statusCode >= 400 && error.statusCode < 600
                ? error.statusCode
                : 503;
          return sendApiError(reply, status, error.code, error.message, request.id);
        }
        return sendApiError(reply, 503, 'AI_UPSTREAM_UNAVAILABLE', 'Spotlight AI 服务暂时不可用', request.id);
      }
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
}
