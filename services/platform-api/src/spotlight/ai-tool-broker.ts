import {
  AiInternalClientError,
  createAiInternalClient,
  signInternalActorAssertion,
  timingSafeEqualString,
} from '@swhi/service-kit';
import {
  AiBrokerToolExecuteRequestSchema,
  AiToolCatalogResponseSchema,
  AiToolExecutionResultSchema,
  SpotlightAiRunRequestSchema,
  SpotlightAiRunResponseSchema,
  hasPermission,
  type AiToolExecutionPhase,
} from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';
import { requireUnlockedSession } from '../middleware/session.js';
import { ApiErrorEnvelopeSchema } from '../schemas.js';
import type { TodoAggregatorService } from '../todos/todo-routes.js';
import { verifyInternalBrokerActorProof } from './actor-proof.js';
import { registerAiMutationPlanRoutes } from './ai-plan-routes.js';
import { persistMutationPlanSnapshot } from './ai-plan-store.js';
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
  if (request.headers.origin !== undefined) {
    sendApiError(reply, 403, 'FORBIDDEN_ORIGIN', 'Browser origin forbidden on internal broker', request.id);
    return false;
  }
  const expectedToken = config.aiBrokerToken ?? config.aiInternalToken;
  const auth = request.headers.authorization;
  if (!expectedToken || !auth || !auth.startsWith('Bearer ')) {
    sendApiError(reply, 401, 'UNAUTHORIZED_SERVICE', 'Missing internal AI broker token', request.id);
    return false;
  }
  const token = auth.slice('Bearer '.length);
  if (!timingSafeEqualString(token, expectedToken)) {
    sendApiError(reply, 401, 'UNAUTHORIZED_SERVICE', 'Invalid internal AI broker token', request.id);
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

  registerAiMutationPlanRoutes(app, pool, config, fetchImpl);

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
      if (
        !(await verifyInternalBrokerActorProof({
          pool,
          config,
          request,
          reply,
          actorUserId,
        }))
      ) {
        return;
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
        let persisted;
        try {
          persisted = await persistMutationPlanSnapshot({
            pool,
            secret: config.csrfSecret,
            actorUserId,
            appId: matched.appId,
            toolId,
            title: outcome.output.title,
            commitPayload: outcome.output.commitPayload ?? input,
          });
        } catch {
          return reply.code(200).send({
            ok: false,
            summary: '变更方案持久化存储暂时不可用，为保障执行幂等与状态一致性已停止签发确认方案，请稍后重试',
            clientActions: [],
          });
        }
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
      const spotlightToken = config.aiSpotlightToken ?? config.aiInternalToken;
      if (!config.aiApiInternalUrl || !spotlightToken) {
        return sendApiError(reply, 503, 'AI_NOT_CONFIGURED', 'AI 中心服务尚未接入平台网关', request.id);
      }
      const aiClient = createAiInternalClient({
        aiApiInternalUrl: config.aiApiInternalUrl,
        internalToken: spotlightToken,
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
        const actorAssertion = signInternalActorAssertion(config.csrfSecret, {
          actorUserId: session.userId,
          sessionId: session.sessionId,
        });
        const result = await aiClient.runAgent(
          {
            actorUserId: session.userId,
            actorLogin: session.user.login,
            role: 'chat',
            messages,
            activeContext: safeContext,
            availableActions: filteredActions,
            maxSteps: 5,
            persistTaskContext: true,
            correlationId: `spotlight:${request.id}`,
          },
          { actorProof: { actorAssertion } }
        );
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
}
