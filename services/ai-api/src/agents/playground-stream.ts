import type { BasePlatformAuthClient, QueryableDb, VerifiedBusinessSession } from '@swhi/service-kit';
import {
  AI_WORKSPACE_APP_ID,
  ApiErrorEnvelopeSchema,
  type AiChatMessage,
} from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { recordAiUsage } from '../audit/audit.js';
import { requireAiSession, sendAiError } from '../auth/session.js';
import type { AiApiConfig } from '../config/env.js';
import { executeChatCompletionStream, UpstreamInferenceError } from '../inference/upstream.js';
import { ModelKeyDecryptionError, readDecryptedAiModelSettings } from '../models/settings.js';
import {
  appendPlaygroundExchange,
  getAiAgentBySlug,
  getPlaygroundThreadForOwner,
  listPlaygroundMessages,
} from './store.js';

interface ActivePlaygroundStreamEntry {
  controller: AbortController;
  settled: Promise<void>;
}

const activePlaygroundStreams = new Map<string, ActivePlaygroundStreamEntry>();

export function registerAiPlaygroundStreamRoutes(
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

  typedApp.post(
    '/api/v1/ai/threads/:threadId/stop',
    {
      schema: {
        tags: ['Playground'],
        summary: 'Abort active SSE generation on a playground thread and wait for partial persistence',
        operationId: 'stopPlaygroundStream',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: z.object({ threadId: z.string().uuid() }),
        response: {
          200: z.object({ ok: z.literal(true), stopped: z.boolean() }),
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

      const active = activePlaygroundStreams.get(thread.id);
      if (!active) {
        return reply.code(200).send({ ok: true, stopped: false });
      }
      active.controller.abort();
      await active.settled.catch(() => {});
      return reply.code(200).send({ ok: true, stopped: true });
    }
  );

  typedApp.post(
    '/api/v1/ai/threads/:threadId/messages/stream',
    {
      schema: {
        tags: ['Playground'],
        summary: 'Send a prompt in a private playground thread and stream SSE reasoning & text tokens',
        operationId: 'streamPlaygroundMessage',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: z.object({ threadId: z.string().uuid() }),
        body: z
          .object({
            content: z.string().trim().min(1).max(16_000),
          })
          .strict(),
        response: {
          200: z.string().describe('Server-Sent Events (text/event-stream) token & completion frames'),
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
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

      if (request.raw.aborted || reply.raw.destroyed) return;

      const previous = activePlaygroundStreams.get(thread.id);
      if (previous) {
        previous.controller.abort();
        await previous.settled.catch(() => {});
      }

      reply.hijack();
      reply.raw.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });

      const abortController = new AbortController();
      const onDisconnect = () => {
        if (!reply.raw.writableFinished) {
          abortController.abort();
        }
      };
      reply.raw.once('close', onDisconnect);
      if (reply.raw.destroyed) {
        abortController.abort();
      }

      let streamedText = '';
      let streamedReasoning = '';
      const writeFrame = (payload: Record<string, unknown>) => {
        if (!reply.raw.writableEnded && !abortController.signal.aborted) {
          reply.raw.write(`data: ${JSON.stringify(payload)}\n\n`);
        }
      };

      let markSettled = () => {};
      const settled = new Promise<void>((resolve) => {
        markSettled = resolve;
      });
      const entry: ActivePlaygroundStreamEntry = { controller: abortController, settled };
      activePlaygroundStreams.set(thread.id, entry);

      try {
        const completion = await executeChatCompletionStream({
          settings,
          role: thread.role,
          messages: chatMessages,
          allowedOrigins: config.allowedModelOrigins,
          fetchImpl,
          signal: abortController.signal,
          onEvent: (ev) => {
            if (ev.type === 'reasoning.delta' && ev.delta) {
              streamedReasoning += ev.delta;
              writeFrame({ type: 'reasoning.delta', delta: ev.delta });
            } else if (ev.type === 'text.delta' && ev.delta) {
              streamedText += ev.delta;
              writeFrame({ type: 'text.delta', delta: ev.delta });
            }
          },
        });
        const saved = await appendPlaygroundExchange(db, {
          threadId: thread.id,
          userContent: request.body.content,
          assistantContent: completion.content || '（空响应）',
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
        }).catch((err) => request.log.warn({ err }, 'recordAiUsage failed on playground stream'));
        writeFrame({
          type: 'done',
          userMessage: saved.userMessage,
          assistantMessage: saved.assistantMessage,
        });
      } catch (error) {
        if (abortController.signal.aborted) {
          const estTokens = Math.ceil((streamedText.length + streamedReasoning.length) / 3);
          if (streamedText.trim().length > 0 || streamedReasoning.trim().length > 0) {
            await appendPlaygroundExchange(db, {
              threadId: thread.id,
              userContent: request.body.content,
              assistantContent: streamedText.trim() || '（已停止生成）',
              reasoningContent: streamedReasoning || undefined,
              model: settings.model,
              totalTokens: estTokens,
            }).catch((err) =>
              request.log.error({ err, threadId: thread.id }, 'appendPlaygroundExchange failed on abort')
            );
          }
          await recordAiUsage(db, {
            callerAppId: AI_WORKSPACE_APP_ID,
            actorUserId: session.user.id,
            actorLogin: session.user.login,
            correlationId: thread.id,
            model: settings.model,
            role: thread.role,
            inputTokens: 0,
            outputTokens: estTokens,
            totalTokens: estTokens,
            durationMs: Date.now() - startedAt,
            outcome: 'error',
            errorCode: 'CLIENT_ABORTED',
          }).catch((err) =>
            request.log.warn({ err }, 'recordAiUsage failed after playground abort')
          );
        } else {
          const err =
            error instanceof UpstreamInferenceError
              ? error
              : new UpstreamInferenceError(502, 'AI_UPSTREAM_UNAVAILABLE', '模型流式调用失败');
          writeFrame({ type: 'error', code: err.code, message: err.message });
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
          }).catch((logErr) =>
            request.log.warn({ err: logErr }, 'recordAiUsage failed after playground stream error')
          );
        }
      } finally {
        if (activePlaygroundStreams.get(thread.id) === entry) {
          activePlaygroundStreams.delete(thread.id);
        }
        markSettled();
        reply.raw.off('close', onDisconnect);
        if (!reply.raw.writableEnded) {
          reply.raw.end();
        }
      }
    }
  );
}
