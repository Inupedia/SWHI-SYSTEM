import type { BasePlatformAuthClient, QueryableDb, VerifiedBusinessSession } from '@swhi/service-kit';
import {
  AI_WORKSPACE_APP_ID,
  AiActiveWorkspaceContextSchema,
  AiMutationCommitRequestSchema,
  AiMutationCommitResponseSchema,
  AiPlaygroundMessageSchema,
  AiPlaygroundThreadSchema,
  AiRoleSchema,
  ApiErrorEnvelopeSchema,
  type AiChatMessage,
  type AiPlaygroundMessage,
} from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { recordAiAudit, recordAiUsage } from '../audit/audit.js';
import { requireAiSession, sendAiError } from '../auth/session.js';
import type { AiApiConfig } from '../config/env.js';
import { UpstreamInferenceError } from '../inference/upstream.js';
import { ModelKeyDecryptionError, readDecryptedAiModelSettings } from '../models/settings.js';
import { runLangGraphAgent } from '../orchestrator/agent-graph.js';
import { formatOutputsReferenceDigest } from '../orchestrator/agent-prompt.js';
import {
  createPlatformAiToolBrokerClient,
  type AiToolBrokerAdapter,
} from '../orchestrator/tool-broker-client.js';
import { getAiAppPolicy } from '../policies/store.js';
import { registerAiPlaygroundStreamRoutes } from './playground-stream.js';
import { validateAiAgentForCaller } from './store.js';
import {
  appendPlaygroundExchange,
  applyPlaygroundPlanCommit,
  createPlaygroundThread,
  deletePlaygroundThread,
  getPlaygroundThreadForOwner,
  listPlaygroundMessages,
  listPlaygroundThreads,
} from './thread-store.js';

export function buildWorkbenchHistoryMessages(
  history: readonly AiPlaygroundMessage[],
  userPrompt: string
): AiChatMessage[] {
  const chatMessages: AiChatMessage[] = [];
  for (const item of history.slice(-20)) {
    if (item.sender === 'assistant' && item.outputs.length > 0) {
      const digest = formatOutputsReferenceDigest(item.outputs, {
        committedPlanTokens: new Set(item.committedPlanTokens),
        planStates: item.planStates,
      });
      chatMessages.push({
        role: 'assistant',
        content: digest ? `${item.content}\n\n[上轮工具返回对象索引]\n${digest}` : item.content,
      });
    } else {
      chatMessages.push({ role: item.sender, content: item.content });
    }
  }
  chatMessages.push({ role: 'user', content: userPrompt });
  return chatMessages;
}

export function registerAiPlaygroundRoutes(
  app: FastifyInstance,
  deps: {
    db: QueryableDb;
    config: AiApiConfig;
    platformClient?: BasePlatformAuthClient;
    toolBroker?: AiToolBrokerAdapter;
    fetchImpl?: typeof fetch;
  }
): void {
  const { db, config, platformClient, fetchImpl } = deps;
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const toolBroker =
    deps.toolBroker ??
    createPlatformAiToolBrokerClient({
      platformApiInternalUrl: config.platformApiInternalUrl,
      internalToken: config.internalToken,
      fetchImpl,
    });

  const requireUser = async (
    request: FastifyRequest & { aiSession?: VerifiedBusinessSession },
    reply: FastifyReply
  ) => {
    const session = await requireAiSession(request, reply, db, config, platformClient);
    if (!session) return reply;
    request.aiSession = session;
  };

  typedApp.get(
    '/api/v1/ai/threads',
    {
      schema: {
        tags: ['Playground'],
        summary: 'List private AI workbench threads owned by current user',
        operationId: 'listPlaygroundThreads',
        security: [{ sessionCookie: [] }],
        response: {
          200: z.object({ items: z.array(AiPlaygroundThreadSchema) }),
          401: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireUser,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const items = await listPlaygroundThreads(db, session.user.id);
      return reply.code(200).send({ items });
    }
  );

  typedApp.post(
    '/api/v1/ai/threads',
    {
      schema: {
        tags: ['Playground'],
        summary: 'Create a private AI workbench thread',
        operationId: 'createPlaygroundThread',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: z
          .object({
            title: z.string().trim().min(1).max(120).default('新建工作台任务'),
            agentSlug: z.string().trim().min(2).max(64).nullable().optional(),
            role: AiRoleSchema.default('chat'),
          })
          .strict(),
        response: {
          201: AiPlaygroundThreadSchema,
          401: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireUser,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      if (request.body.agentSlug) {
        const agentCheck = await validateAiAgentForCaller(
          db,
          request.body.agentSlug,
          AI_WORKSPACE_APP_ID
        );
        if (!agentCheck.ok) {
          return sendAiError(
            reply,
            agentCheck.status,
            agentCheck.code,
            agentCheck.message,
            request.id
          );
        }
      }
      const thread = await createPlaygroundThread(db, session.user.id, {
        title: request.body.title,
        agentSlug: request.body.agentSlug ?? null,
        role: request.body.role,
      });
      return reply.code(201).send(thread);
    }
  );

  typedApp.get(
    '/api/v1/ai/threads/:threadId/messages',
    {
      schema: {
        tags: ['Playground'],
        summary: 'List messages in a private AI workbench thread',
        operationId: 'listPlaygroundMessages',
        security: [{ sessionCookie: [] }],
        params: z.object({ threadId: z.string().uuid() }),
        response: {
          200: z.object({
            thread: AiPlaygroundThreadSchema,
            items: z.array(AiPlaygroundMessageSchema),
          }),
          401: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireUser,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const thread = await getPlaygroundThreadForOwner(db, request.params.threadId, session.user.id);
      if (!thread) {
        return sendAiError(reply, 404, 'THREAD_NOT_FOUND', '工作台会话不存在', request.id);
      }
      const items = await listPlaygroundMessages(db, thread.id);
      return reply.code(200).send({ thread, items });
    }
  );

  typedApp.delete(
    '/api/v1/ai/threads/:threadId',
    {
      schema: {
        tags: ['Playground'],
        summary: 'Delete a private AI workbench thread',
        operationId: 'deletePlaygroundThread',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: z.object({ threadId: z.string().uuid() }),
        response: {
          200: z.object({ ok: z.literal(true) }),
          401: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireUser,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const ok = await deletePlaygroundThread(db, request.params.threadId, session.user.id);
      if (!ok) {
        return sendAiError(reply, 404, 'THREAD_NOT_FOUND', '工作台会话不存在', request.id);
      }
      return reply.code(200).send({ ok: true });
    }
  );

  typedApp.post(
    '/api/v1/ai/threads/:threadId/messages',
    {
      schema: {
        tags: ['Playground'],
        summary: 'Run a unified Agent Runtime turn in a private AI workbench thread',
        operationId: 'sendPlaygroundMessage',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: z.object({ threadId: z.string().uuid() }),
        body: z
          .object({
            content: z.string().trim().min(1).max(16_000),
            activeContext: AiActiveWorkspaceContextSchema.nullable().optional(),
          })
          .strict(),
        response: {
          200: z.object({
            userMessage: AiPlaygroundMessageSchema,
            assistantMessage: AiPlaygroundMessageSchema,
          }),
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          422: ApiErrorEnvelopeSchema,
          502: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireUser,
    },
    async (request, reply) => {
      const startedAt = Date.now();
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const thread = await getPlaygroundThreadForOwner(db, request.params.threadId, session.user.id);
      if (!thread) {
        return sendAiError(reply, 404, 'THREAD_NOT_FOUND', '工作台会话不存在', request.id);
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
        return sendAiError(
          reply,
          503,
          'AI_NOT_CONFIGURED',
          '尚未配置模型服务商与 API Key，请由管理员在「模型连接」完成配置',
          request.id
        );
      }

      let agent = null;
      if (thread.agentSlug) {
        const agentCheck = await validateAiAgentForCaller(
          db,
          thread.agentSlug,
          AI_WORKSPACE_APP_ID
        );
        if (!agentCheck.ok) {
          return sendAiError(
            reply,
            agentCheck.status,
            agentCheck.code,
            agentCheck.message,
            request.id
          );
        }
        agent = agentCheck.agent;
      }

      const [history, policy] = await Promise.all([
        listPlaygroundMessages(db, thread.id),
        getAiAppPolicy(db, AI_WORKSPACE_APP_ID),
      ]);
      const chatMessages = buildWorkbenchHistoryMessages(history, request.body.content);
      const resolvedRole =
        thread.role === 'chat' && agent && agent.role !== 'chat' ? agent.role : thread.role;

      let partialUsage = { modelCalls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0 };
      try {
        const runRes = await runLangGraphAgent({
          settings,
          role: resolvedRole,
          actorUserId: session.user.id,
          actorLogin: session.user.login,
          baseSystemPrompt: agent?.systemPrompt ?? null,
          toolPolicy: agent?.toolPolicy ?? 'all_authorized',
          allowedToolIds: agent?.allowedToolIds ?? [],
          messages: chatMessages,
          activeContext: request.body.activeContext ?? null,
          maxSteps: 6,
          maxModelCalls: policy.maxModelCallsPerTask > 0 ? policy.maxModelCallsPerTask : 6,
          softTokensBudget: policy.softTokensPerTask,
          maxTokensBudget: policy.maxTokensPerTask,
          allowedOrigins: config.allowedModelOrigins,
          toolBroker,
          fetchImpl,
          onUsageUpdate: (u) => {
            partialUsage = u;
          },
        });
        const saved = await appendPlaygroundExchange(db, {
          threadId: thread.id,
          userContent: request.body.content,
          assistantContent: runRes.content,
          reasoningContent: runRes.reasoningContent,
          model: runRes.model,
          totalTokens: runRes.usage.totalTokens,
          steps: runRes.steps,
          outputs: runRes.outputs,
          clientActions: runRes.clientActions,
          budgetTruncated: runRes.budgetTruncated,
        });
        await recordAiUsage(db, {
          callerAppId: AI_WORKSPACE_APP_ID,
          actorUserId: session.user.id,
          actorLogin: session.user.login,
          correlationId: thread.id,
          model: runRes.model,
          role: resolvedRole,
          ...runRes.usage,
          durationMs: Date.now() - startedAt,
          outcome: 'success',
        });
        return reply.code(200).send(saved);
      } catch (error) {
        const err =
          error instanceof UpstreamInferenceError
            ? error
            : new UpstreamInferenceError(502, 'AI_UPSTREAM_UNAVAILABLE', '模型调用失败');
        await recordAiUsage(db, {
          callerAppId: AI_WORKSPACE_APP_ID,
          actorUserId: session.user.id,
          actorLogin: session.user.login,
          correlationId: thread.id,
          model: settings.model,
          role: resolvedRole,
          ...partialUsage,
          durationMs: Date.now() - startedAt,
          outcome: 'error',
          errorCode: err.code,
        });
        return sendAiError(reply, err.statusCode, err.code, err.message, request.id);
      }
    }
  );

  typedApp.post(
    '/api/v1/ai/threads/:threadId/messages/:messageId/commit-plan',
    {
      schema: {
        tags: ['Playground'],
        summary: 'Confirm and commit a two-phase AI mutation plan generated inside an AI workbench thread',
        operationId: 'commitPlaygroundMutationPlan',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: z.object({
          threadId: z.string().uuid(),
          messageId: z.string().uuid(),
        }),
        body: AiMutationCommitRequestSchema,
        response: {
          200: z.object({
            message: AiPlaygroundMessageSchema,
            commit: AiMutationCommitResponseSchema,
          }),
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          422: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireUser,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const thread = await getPlaygroundThreadForOwner(db, request.params.threadId, session.user.id);
      if (!thread) {
        return sendAiError(reply, 404, 'THREAD_NOT_FOUND', '工作台会话不存在', request.id);
      }
      const messages = await listPlaygroundMessages(db, thread.id);
      const target = messages.find((m) => m.id === request.params.messageId && m.sender === 'assistant');
      if (!target) {
        return sendAiError(reply, 404, 'MESSAGE_NOT_FOUND', '目标助手消息不存在', request.id);
      }
      const { planToken } = request.body;
      const ownsToken = target.outputs.some(
        (o) => o.renderer === 'mutation-plan' && o.planToken === planToken
      );
      if (!ownsToken) {
        return sendAiError(reply, 400, 'PLAN_TOKEN_MISMATCH', '该确认凭据不属于当前工作台消息', request.id);
      }
      const priorStatus = target.planStates?.[planToken]?.status;
      if (
        target.committedPlanTokens.includes(planToken) ||
        priorStatus === 'succeeded' ||
        priorStatus === 'partially_succeeded'
      ) {
        return sendAiError(reply, 409, 'PLAN_ALREADY_COMMITTED', '该方案已确认执行，请勿重复提交', request.id);
      }
      if (priorStatus === 'executing') {
        return sendAiError(reply, 409, 'PLAN_COMMIT_IN_PROGRESS', '该方案正在执行中，请勿重复点击', request.id);
      }
      if (!toolBroker.commitPlan) {
        return sendAiError(reply, 503, 'PLATFORM_BROKER_UNAVAILABLE', '平台工具执行网关未启用', request.id);
      }

      const committed = await toolBroker.commitPlan({
        actorUserId: session.user.id,
        planToken,
      });
      if (!committed.ok) {
        if (committed.code !== 'PLAN_ALREADY_COMMITTED' && committed.code !== 'PLAN_COMMIT_IN_PROGRESS') {
          await applyPlaygroundPlanCommit(db, {
            threadId: thread.id,
            messageId: target.id,
            planToken,
            overrideStatus: committed.statusCode >= 500 ? 'unverified' : 'failed',
            overrideSummary: committed.message,
          }).catch(() => {});
        }
        return sendAiError(reply, committed.statusCode, committed.code, committed.message, request.id);
      }

      const updatedMsg = await applyPlaygroundPlanCommit(db, {
        threadId: thread.id,
        messageId: target.id,
        planToken,
        commitResult: committed.data,
      });
      await recordAiAudit(db, {
        actorUserId: session.user.id,
        actorLogin: session.user.login,
        action: 'ai.workbench.plan_commit',
        targetType: 'ai_tool',
        targetId: committed.data.toolId,
        outcome: committed.data.ok ? 'success' : 'failed',
        requestId: request.id,
        metadata: {
          threadId: thread.id,
          messageId: target.id,
          appId: committed.data.appId,
          executionStatus:
            committed.data.executionStatus ?? (committed.data.ok ? 'succeeded' : 'failed'),
        },
      }).catch(() => {});

      if (!committed.data.ok) {
        return sendAiError(
          reply,
          422,
          'PLAN_EXECUTION_FAILED',
          committed.data.summary || '变更方案执行未成功，请检查条件后重试',
          request.id
        );
      }
      if (!updatedMsg) {
        return sendAiError(reply, 404, 'MESSAGE_NOT_FOUND', '消息状态更新失败', request.id);
      }
      return reply.code(200).send({ message: updatedMsg, commit: committed.data });
    }
  );

  registerAiPlaygroundStreamRoutes(app, { ...deps, toolBroker });
}
