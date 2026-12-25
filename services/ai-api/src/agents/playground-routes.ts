import type { BasePlatformAuthClient, QueryableDb, VerifiedBusinessSession } from '@swhi/service-kit';
import {
  AI_WORKSPACE_APP_ID,
  AiPlaygroundMessageSchema,
  AiPlaygroundThreadSchema,
  AiRoleSchema,
  ApiErrorEnvelopeSchema,
  type AiChatMessage,
} from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { recordAiUsage } from '../audit/audit.js';
import { requireAiSession, sendAiError } from '../auth/session.js';
import type { AiApiConfig } from '../config/env.js';
import { executeChatCompletion, UpstreamInferenceError } from '../inference/upstream.js';
import { ModelKeyDecryptionError, readDecryptedAiModelSettings } from '../models/settings.js';
import { registerAiPlaygroundStreamRoutes } from './playground-stream.js';
import {
  appendPlaygroundExchange,
  createPlaygroundThread,
  deletePlaygroundThread,
  getAiAgentBySlug,
  getPlaygroundThreadForOwner,
  listPlaygroundMessages,
  listPlaygroundThreads,
} from './store.js';

export function registerAiPlaygroundRoutes(
  app: FastifyInstance,
  deps: {
    db: QueryableDb;
    config: AiApiConfig;
    platformClient?: BasePlatformAuthClient;
    fetchImpl?: typeof fetch;
  }
): void {
  const { db, config, platformClient, fetchImpl } = deps;
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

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
        summary: 'List private AI playground threads owned by current user',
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
        summary: 'Create a private AI playground thread',
        operationId: 'createPlaygroundThread',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: z
          .object({
            title: z.string().trim().min(1).max(120).default('新建调试会话'),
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
        summary: 'List messages in a playground thread',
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
        return sendAiError(reply, 404, 'THREAD_NOT_FOUND', '调试会话不存在', request.id);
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
        summary: 'Delete a private playground thread',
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
        return sendAiError(reply, 404, 'THREAD_NOT_FOUND', '调试会话不存在', request.id);
      }
      return reply.code(200).send({ ok: true });
    }
  );

  typedApp.post(
    '/api/v1/ai/threads/:threadId/messages',
    {
      schema: {
        tags: ['Playground'],
        summary: 'Send a prompt in a private playground thread and persist the model reply',
        operationId: 'sendPlaygroundMessage',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: z.object({ threadId: z.string().uuid() }),
        body: z
          .object({
            content: z.string().trim().min(1).max(16_000),
          })
          .strict(),
        response: {
          200: z.object({
            userMessage: AiPlaygroundMessageSchema,
            assistantMessage: AiPlaygroundMessageSchema,
          }),
          401: ApiErrorEnvelopeSchema,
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
        return sendAiError(reply, 404, 'THREAD_NOT_FOUND', '调试会话不存在', request.id);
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

      const history = await listPlaygroundMessages(db, thread.id);
      const chatMessages: AiChatMessage[] = [];
      if (thread.agentSlug) {
        const canonicalSlug = thread.agentSlug === 'default' ? 'swhi-assistant' : thread.agentSlug;
        const agent = await getAiAgentBySlug(db, canonicalSlug);
        if (!agent || !agent.enabled) {
          return sendAiError(
            reply,
            403,
            'AI_AGENT_DISABLED',
            '该调试会话关联的智能体已停用或不存在',
            request.id
          );
        }
        chatMessages.push({ role: 'system', content: agent.systemPrompt });
      }
      for (const item of history.slice(-20)) {
        chatMessages.push({ role: item.sender, content: item.content });
      }
      chatMessages.push({ role: 'user', content: request.body.content });

      try {
        const completion = await executeChatCompletion({
          settings,
          role: thread.role,
          messages: chatMessages,
          allowedOrigins: config.allowedModelOrigins,
          fetchImpl,
        });
        const saved = await appendPlaygroundExchange(db, {
          threadId: thread.id,
          userContent: request.body.content,
          assistantContent: completion.content,
          reasoningContent: completion.reasoningContent,
          model: completion.model,
          totalTokens: completion.usage.totalTokens,
        });
        await recordAiUsage(db, {
          callerAppId: AI_WORKSPACE_APP_ID,
          actorUserId: session.user.id,
          actorLogin: session.user.login,
          correlationId: thread.id,
          model: completion.model,
          role: thread.role,
          ...completion.usage,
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
          role: thread.role,
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          durationMs: Date.now() - startedAt,
          outcome: 'error',
          errorCode: err.code,
        });
        return sendAiError(reply, err.statusCode, err.code, err.message, request.id);
      }
    }
  );

  registerAiPlaygroundStreamRoutes(app, deps);
}
