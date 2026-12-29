import type { BasePlatformAuthClient, QueryableDb, VerifiedBusinessSession } from '@swhi/service-kit';
import {
  AI_WORKSPACE_APP_ID,
  AiActiveWorkspaceContextSchema,
  ApiErrorEnvelopeSchema,
} from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { recordAiUsage } from '../audit/audit.js';
import { recordAiTaskRun } from '../audit/task-runs.js';
import { requireAiSession, sendAiError } from '../auth/session.js';
import type { AiApiConfig } from '../config/env.js';
import { UpstreamInferenceError } from '../inference/upstream.js';
import { runSwhiAgentTurn } from '../orchestrator/agent-runtime.js';
import type { AiToolBrokerAdapter } from '../orchestrator/tool-broker-client.js';
import {
  appendPlaygroundExchange,
  getPlaygroundThreadForOwner,
} from './thread-store.js';
import {
  prepareWorkbenchAgentTurn,
  recordWorkbenchTurnSuccess,
} from './workbench-turn.js';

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
    toolBroker: AiToolBrokerAdapter;
    fetchImpl?: typeof fetch;
  }
): void {
  const { db, config, platformClient, toolBroker, fetchImpl } = deps;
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
        summary: 'Abort active SSE generation on a workbench thread and wait for partial persistence',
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
        return sendAiError(reply, 404, 'THREAD_NOT_FOUND', '工作台会话不存在', request.id);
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
        summary: 'Stream a unified Agent Runtime turn (reasoning, tools, cards, and text) in a workbench thread',
        operationId: 'streamPlaygroundMessage',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: z.object({ threadId: z.string().uuid() }),
        body: z
          .object({
            content: z.string().trim().min(1).max(16_000),
            activeContext: AiActiveWorkspaceContextSchema.nullable().optional(),
            taskId: z.string().uuid().nullable().optional(),
          })
          .strict(),
        response: {
          200: z.string().describe('Server-Sent Events (text/event-stream) token, tool & completion frames'),
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          429: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireUser,
    },
    async (request, reply) => {
      const startedAt = Date.now();
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const prepared = await prepareWorkbenchAgentTurn({
        db,
        config,
        threadId: request.params.threadId,
        actorUserId: session.user.id,
        userPrompt: request.body.content,
        activeContext: request.body.activeContext ?? null,
        taskId: request.body.taskId ?? null,
        reply,
        requestId: request.id,
      });
      if (!prepared) return;

      const {
        runId,
        thread,
        dshSessionId,
        agent,
        mountedSkills,
        resolvedRole,
        policy,
        settings,
        chatMessages,
        effectiveActiveContext,
      } = prepared;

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
      let partialUsage = { modelCalls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0 };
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
        const runRes = await runSwhiAgentTurn({
          db,
          callerAppId: AI_WORKSPACE_APP_ID,
          agentId: agent?.id,
          agentSlug: agent?.slug ?? 'swhi-assistant',
          agentName: agent?.name,
          agentVersion: agent?.currentVersion ?? 1,
          sessionKey: thread.id,
          dshSessionId,
          reuseWarmSession: true,
          internalPublicUrl: config.internalPublicUrl,
          agentRunnerUrl: config.agentRunnerUrl,
          agentRunnerToken: config.agentRunnerToken,
          runId,
          ...(request.body.taskId ? { taskId: request.body.taskId } : {}),
          settings,
          role: resolvedRole,
          actorUserId: session.user.id,
          actorLogin: session.user.login,
          actorProof: session.platformBusinessSessionId
            ? { platformBusinessSessionId: session.platformBusinessSessionId }
            : undefined,
          baseSystemPrompt: agent?.systemPrompt ?? null,
          toolPolicy: agent?.toolPolicy ?? 'all_authorized',
          allowedToolIds: agent?.allowedToolIds ?? [],
          mountedSkills,
          messages: chatMessages,
          activeContext: effectiveActiveContext,
          maxSteps: 6,
          maxModelCalls: policy.maxModelCallsPerTask > 0 ? policy.maxModelCallsPerTask : 6,
          softTokensBudget: policy.softTokensPerTask,
          maxTokensBudget: policy.maxTokensPerTask,
          deadlineMinutes: policy.deadlineMinutes,
          allowedOrigins: config.allowedModelOrigins,
          toolBroker,
          fetchImpl,
          signal: abortController.signal,
          onUsageUpdate: (u) => {
            partialUsage = u;
          },
          onEvent: (ev) => {
            if (ev.type === 'reasoning.delta' && ev.delta) {
              streamedReasoning += ev.delta;
              writeFrame({ type: 'reasoning.delta', delta: ev.delta });
            } else if (ev.type === 'text.delta' && ev.delta) {
              streamedText += ev.delta;
              writeFrame({ type: 'text.delta', delta: ev.delta });
            } else if (ev.type === 'tool.start') {
              writeFrame({ type: 'tool.start', step: ev.step });
            } else if (ev.type === 'tool.result') {
              writeFrame({
                type: 'tool.result',
                step: ev.step,
                ...(ev.output ? { output: ev.output } : {}),
                ...(ev.clientActions ? { clientActions: ev.clientActions } : {}),
              });
            }
          },
        });

        const saved = await appendPlaygroundExchange(db, {
          threadId: thread.id,
          userContent: request.body.content,
          assistantContent: runRes.content || '（空响应）',
          reasoningContent: runRes.reasoningContent,
          model: runRes.model,
          totalTokens: runRes.usage.totalTokens,
          steps: runRes.steps,
          outputs: runRes.outputs,
          clientActions: runRes.clientActions,
          budgetTruncated: runRes.budgetTruncated,
          dshSessionId: runRes.dshSessionId,
        });
        await recordWorkbenchTurnSuccess({
          db,
          actorUserId: session.user.id,
          actorLogin: session.user.login,
          thread,
          resolvedRole,
          taskId: request.body.taskId ?? null,
          runRes,
          usageAlreadyRecorded: runRes.usageAlreadyRecorded,
          startedAt,
        }).catch((err) => request.log.warn({ err }, 'recordWorkbenchTurnSuccess failed on stream'));
        writeFrame({
          type: 'done',
          userMessage: saved.userMessage,
          assistantMessage: saved.assistantMessage,
        });
      } catch (error) {
        if (abortController.signal.aborted) {
          const estOut = Math.max(
            partialUsage.outputTokens,
            Math.ceil((streamedText.length + streamedReasoning.length) / 3)
          );
          const estTotal = partialUsage.inputTokens + estOut;
          if (streamedText.trim().length > 0 || streamedReasoning.trim().length > 0) {
            await appendPlaygroundExchange(db, {
              threadId: thread.id,
              userContent: request.body.content,
              assistantContent: streamedText.trim() || '（已停止生成）',
              reasoningContent: streamedReasoning || undefined,
              model: settings.model,
              totalTokens: estTotal,
            }).catch((err) =>
              request.log.error({ err, threadId: thread.id }, 'appendPlaygroundExchange failed on abort')
            );
          }
          await Promise.all([
            recordAiUsage(db, {
              callerAppId: AI_WORKSPACE_APP_ID,
              actorUserId: session.user.id,
              actorLogin: session.user.login,
              correlationId: thread.id,
              model: settings.model,
              role: resolvedRole,
              modelCalls: Math.max(1, partialUsage.modelCalls),
              inputTokens: partialUsage.inputTokens,
              outputTokens: estOut,
              totalTokens: estTotal,
              durationMs: Date.now() - startedAt,
              outcome: 'error',
              errorCode: 'CLIENT_ABORTED',
            }).catch(() => {}),
            recordAiTaskRun(db, {
              runId,
              taskId: request.body.taskId ?? null,
              callerAppId: AI_WORKSPACE_APP_ID,
              agentSlug: thread.agentSlug,
              actorUserId: session.user.id,
              actorLogin: session.user.login,
              correlationId: thread.id,
              model: settings.model,
              role: resolvedRole,
              status: 'aborted',
              modelCalls: partialUsage.modelCalls,
              steps: [],
              evidenceCount: 0,
              mutationPlanCount: 0,
              totalTokens: estTotal,
              durationMs: Date.now() - startedAt,
              errorCode: 'CLIENT_ABORTED',
            }).catch(() => {}),
          ]);
        } else {
          const err =
            error instanceof UpstreamInferenceError
              ? error
              : new UpstreamInferenceError(502, 'AI_UPSTREAM_UNAVAILABLE', '模型流式调用失败');
          writeEventError(writeFrame, err.code, err.message);
          await Promise.all([
            recordAiUsage(db, {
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
            }).catch(() => {}),
            recordAiTaskRun(db, {
              runId,
              taskId: request.body.taskId ?? null,
              callerAppId: AI_WORKSPACE_APP_ID,
              agentSlug: thread.agentSlug,
              actorUserId: session.user.id,
              actorLogin: session.user.login,
              correlationId: thread.id,
              model: settings.model,
              role: resolvedRole,
              status: 'failed',
              modelCalls: partialUsage.modelCalls,
              steps: [],
              evidenceCount: 0,
              mutationPlanCount: 0,
              totalTokens: partialUsage.totalTokens,
              durationMs: Date.now() - startedAt,
              errorCode: err.code,
            }).catch(() => {}),
          ]);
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

function writeEventError(
  writeFrame: (payload: Record<string, unknown>) => void,
  code: string,
  message: string
): void {
  writeFrame({ type: 'error', code, message });
}
