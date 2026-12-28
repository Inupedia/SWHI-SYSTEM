import { randomUUID } from 'node:crypto';
import type { QueryableDb } from '@swhi/service-kit';
import {
  AiAgentRunResponseSchema,
  AiInternalAgentRunRequestSchema,
  type AiActiveWorkspaceContext,
  type AiAgentRunResponse,
  type AiAgentStreamEvent,
  type AiAgentToolPolicy,
  type AiRole,
  type AiTaskRunStatus,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { validateAiAgentForCaller } from '../agents/store.js';
import { recordAiUsage } from '../audit/audit.js';
import { recordAiTaskRun } from '../audit/task-runs.js';
import { requireInternalAiAuth, sendAiError } from '../auth/session.js';
import type { AiApiConfig } from '../config/env.js';
import { checkCallerPolicyAndSettings } from '../inference/routes.js';
import { UpstreamInferenceError } from '../inference/upstream.js';
import { runLangGraphAgent } from './agent-graph.js';
import {
  getAiTaskContextForOwner,
  saveAiTaskContext,
} from './task-context-store.js';
import {
  createPlatformAiToolBrokerClient,
  type AiToolBrokerAdapter,
} from './tool-broker-client.js';

function classifyCompletedRunStatus(res: AiAgentRunResponse): AiTaskRunStatus {
  if (res.steps.some((s) => s.status === 'awaiting_confirmation')) {
    return 'awaiting_confirmation';
  }
  if (res.budgetTruncated) {
    return 'budget_truncated';
  }
  return 'succeeded';
}

export function registerAiOrchestratorRoutes(
  app: FastifyInstance,
  deps: {
    db: QueryableDb;
    config: AiApiConfig;
    toolBroker?: AiToolBrokerAdapter;
    fetchImpl?: typeof fetch;
  }
): void {
  const { db, config, fetchImpl } = deps;
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const toolBroker =
    deps.toolBroker ??
    createPlatformAiToolBrokerClient({
      platformApiInternalUrl: config.platformApiInternalUrl,
      internalToken: config.internalToken,
      fetchImpl,
    });

  async function resolveAgentPromptAndRole(params: {
    agentSlug?: string;
    callerAppId: Parameters<typeof validateAiAgentForCaller>[2];
    requestedRole: AiRole;
  }): Promise<
    | {
        ok: true;
        role: AiRole;
        systemPrompt: string | null;
        toolPolicy: AiAgentToolPolicy;
        allowedToolIds: readonly string[];
      }
    | { ok: false; status: number; code: string; message: string }
  > {
    if (!params.agentSlug) {
      return {
        ok: true,
        role: params.requestedRole,
        systemPrompt: null,
        toolPolicy: 'all_authorized',
        allowedToolIds: [],
      };
    }
    const checked = await validateAiAgentForCaller(db, params.agentSlug, params.callerAppId);
    if (!checked.ok) return checked;
    const { agent } = checked;
    const resolvedRole =
      params.requestedRole === 'chat' && agent.role !== 'chat'
        ? agent.role
        : params.requestedRole;
    return {
      ok: true,
      role: resolvedRole,
      systemPrompt: agent.systemPrompt,
      toolPolicy: agent.toolPolicy,
      allowedToolIds: agent.allowedToolIds,
    };
  }

  async function hydrateActiveContextFromTask(
    taskId: string | undefined,
    actorUserId: string,
    providedContext: AiActiveWorkspaceContext | null | undefined
  ): Promise<AiActiveWorkspaceContext | null> {
    if (!taskId) return providedContext ?? null;
    const loaded = await getAiTaskContextForOwner(db, taskId, actorUserId).catch(() => null);
    if (!loaded || !loaded.ok) return providedContext ?? null;
    if (!providedContext) {
      if (loaded.context.activeContext) {
        return {
          ...loaded.context.activeContext,
          referencedObjects: [
            ...(loaded.context.activeContext.referencedObjects ?? []),
            ...loaded.context.referencedObjects,
          ].slice(0, 64),
        };
      }
      return null;
    }
    return {
      ...providedContext,
      referencedObjects: [
        ...(providedContext.referencedObjects ?? []),
        ...loaded.context.referencedObjects,
      ].slice(0, 64),
    };
  }

  async function persistCompletedTurnArtifacts(params: {
    data: ReturnType<typeof AiInternalAgentRunRequestSchema.parse>;
    resolvedRole: AiRole;
    effectiveActiveContext: AiActiveWorkspaceContext | null;
    effectiveTaskId?: string;
    result: AiAgentRunResponse;
    startedAt: number;
  }): Promise<void> {
    const { data, resolvedRole, effectiveActiveContext, effectiveTaskId, result, startedAt } =
      params;
    const latestQuery =
      [...data.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
    if (effectiveTaskId) {
      await saveAiTaskContext(db, {
        taskId: effectiveTaskId,
        ownerUserId: data.actorUserId,
        ownerLogin: data.actorLogin ?? 'user',
        sourceAppId: data.callerAppId,
        conversationId: data.correlationId ?? null,
        agentSlug: data.agentSlug ?? null,
        audienceMode: data.audienceScope?.mode === 'shared' ? 'shared' : 'private',
        query: latestQuery,
        assistantSummary: result.content,
        activeContext: effectiveActiveContext,
        outputs: result.outputs,
        evidenceRefs: result.evidence ?? [],
      }).catch(() => {});
    }
    const mutationPlans = result.outputs.filter((o) => o.renderer === 'mutation-plan').length;
    await Promise.all([
      recordAiUsage(db, {
        callerAppId: data.callerAppId,
        actorUserId: data.actorUserId,
        actorLogin: data.actorLogin ?? null,
        correlationId: data.correlationId ?? result.runId,
        model: result.model,
        role: resolvedRole,
        ...result.usage,
        durationMs: Date.now() - startedAt,
        outcome: 'success',
      }),
      recordAiTaskRun(db, {
        runId: result.runId,
        taskId: effectiveTaskId ?? null,
        callerAppId: data.callerAppId,
        agentSlug: data.agentSlug ?? null,
        actorUserId: data.actorUserId,
        actorLogin: data.actorLogin ?? null,
        correlationId: data.correlationId ?? null,
        model: result.model,
        role: resolvedRole,
        status: classifyCompletedRunStatus(result),
        modelCalls: result.usage.modelCalls,
        steps: result.steps,
        evidenceCount: result.evidence?.length ?? 0,
        mutationPlanCount: mutationPlans,
        totalTokens: result.usage.totalTokens,
        durationMs: Date.now() - startedAt,
      }).catch(() => {}),
    ]);
  }

  async function recordFailedTurnArtifacts(params: {
    data: ReturnType<typeof AiInternalAgentRunRequestSchema.parse>;
    resolvedRole: AiRole;
    runId: string;
    effectiveTaskId?: string;
    model: string;
    status: 'failed' | 'aborted';
    usage: { modelCalls: number; inputTokens: number; outputTokens: number; totalTokens: number };
    errorCode: string;
    startedAt: number;
  }): Promise<void> {
    const durationMs = Date.now() - params.startedAt;
    await Promise.all([
      recordAiUsage(db, {
        callerAppId: params.data.callerAppId,
        actorUserId: params.data.actorUserId,
        actorLogin: params.data.actorLogin ?? null,
        correlationId: params.data.correlationId ?? params.runId,
        model: params.model,
        role: params.resolvedRole,
        ...params.usage,
        durationMs,
        outcome: 'error',
        errorCode: params.errorCode,
      }).catch(() => {}),
      recordAiTaskRun(db, {
        runId: params.runId,
        taskId: params.effectiveTaskId ?? null,
        callerAppId: params.data.callerAppId,
        agentSlug: params.data.agentSlug ?? null,
        actorUserId: params.data.actorUserId,
        actorLogin: params.data.actorLogin ?? null,
        correlationId: params.data.correlationId ?? null,
        model: params.model,
        role: params.resolvedRole,
        status: params.status,
        modelCalls: params.usage.modelCalls,
        steps: [],
        evidenceCount: 0,
        mutationPlanCount: 0,
        totalTokens: params.usage.totalTokens,
        durationMs,
        errorCode: params.errorCode,
      }).catch(() => {}),
    ]);
  }

  typedApp.post(
    '/api/v1/internal/ai/agent/run',
    {
      schema: {
        hide: true,
        body: AiInternalAgentRunRequestSchema,
        response: { 200: AiAgentRunResponseSchema },
      },
      preValidation: async (request, reply) => {
        if (!requireInternalAiAuth(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const startedAt = Date.now();
      const data = request.body;
      const agentCheck = await resolveAgentPromptAndRole({
        agentSlug: data.agentSlug,
        callerAppId: data.callerAppId,
        requestedRole: data.role,
      });
      if (!agentCheck.ok) {
        return sendAiError(reply, agentCheck.status, agentCheck.code, agentCheck.message, request.id);
      }

      const gate = await checkCallerPolicyAndSettings(
        db,
        config,
        data.callerAppId,
        agentCheck.role,
        reply,
        request.id
      );
      if (!gate) return;

      const policyMaxCalls =
        gate.policy.maxModelCallsPerTask > 0 ? gate.policy.maxModelCallsPerTask : 6;
      const effectiveMaxSteps = Math.min(data.maxSteps ?? 5, policyMaxCalls, 6);
      const runId = data.runId ?? randomUUID();
      const effectiveTaskId =
        data.taskId ?? (data.persistTaskContext ? randomUUID() : undefined);
      const effectiveActiveContext = await hydrateActiveContextFromTask(
        data.taskId,
        data.actorUserId,
        data.activeContext
      );

      let partialUsage = { modelCalls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0 };
      try {
        const result = await runLangGraphAgent({
          runId,
          taskId: effectiveTaskId,
          settings: gate.settings,
          role: agentCheck.role,
          actorUserId: data.actorUserId,
          actorLogin: data.actorLogin,
          baseSystemPrompt: agentCheck.systemPrompt,
          toolPolicy: agentCheck.toolPolicy,
          allowedToolIds: agentCheck.allowedToolIds,
          messages: data.messages,
          activeContext: effectiveActiveContext,
          audienceScope: data.audienceScope,
          availableActions: data.availableActions,
          maxSteps: effectiveMaxSteps,
          maxModelCalls: policyMaxCalls,
          softTokensBudget: gate.policy.softTokensPerTask,
          maxTokensBudget: gate.policy.maxTokensPerTask,
          deadlineMinutes: gate.policy.deadlineMinutes,
          runtimeBudget: data.runtimeBudget,
          allowedOrigins: config.allowedModelOrigins,
          toolBroker,
          fetchImpl,
          onUsageUpdate: (u) => {
            partialUsage = u;
          },
        });
        await persistCompletedTurnArtifacts({
          data,
          resolvedRole: agentCheck.role,
          effectiveActiveContext,
          effectiveTaskId,
          result,
          startedAt,
        });
        return reply.code(200).send(result);
      } catch (error) {
        const err =
          error instanceof UpstreamInferenceError
            ? error
            : new UpstreamInferenceError(502, 'AI_UPSTREAM_UNAVAILABLE', '跨应用智能体编排执行失败');
        await recordFailedTurnArtifacts({
          data,
          resolvedRole: agentCheck.role,
          runId,
          effectiveTaskId,
          model: gate.settings.model,
          status: 'failed',
          usage: partialUsage,
          errorCode: err.code,
          startedAt,
        });
        return sendAiError(reply, err.statusCode, err.code, err.message, request.id);
      }
    }
  );

  typedApp.post(
    '/api/v1/internal/ai/agent/stream',
    {
      schema: {
        hide: true,
        body: AiInternalAgentRunRequestSchema,
      },
      preValidation: async (request, reply) => {
        if (!requireInternalAiAuth(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const startedAt = Date.now();
      const data = request.body;
      const agentCheck = await resolveAgentPromptAndRole({
        agentSlug: data.agentSlug,
        callerAppId: data.callerAppId,
        requestedRole: data.role,
      });
      if (!agentCheck.ok) {
        return sendAiError(reply, agentCheck.status, agentCheck.code, agentCheck.message, request.id);
      }

      const gate = await checkCallerPolicyAndSettings(
        db,
        config,
        data.callerAppId,
        agentCheck.role,
        reply,
        request.id
      );
      if (!gate) return;

      if (request.raw.aborted || reply.raw.destroyed) return;

      reply.hijack();
      reply.raw.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });

      const abortController = new AbortController();
      const onDisconnect = () => {
        if (!reply.raw.writableFinished) abortController.abort();
      };
      reply.raw.once('close', onDisconnect);
      if (reply.raw.destroyed) abortController.abort();

      let partialChars = 0;
      const writeEvent = (ev: AiAgentStreamEvent) => {
        if (ev.type === 'text.delta' || ev.type === 'reasoning.delta') {
          partialChars += ev.delta.length;
        }
        if (!reply.raw.writableEnded && !abortController.signal.aborted) {
          reply.raw.write(`data: ${JSON.stringify(ev)}\n\n`);
        }
      };

      const policyMaxCalls =
        gate.policy.maxModelCallsPerTask > 0 ? gate.policy.maxModelCallsPerTask : 6;
      const effectiveMaxSteps = Math.min(data.maxSteps ?? 5, policyMaxCalls, 6);
      const runId = data.runId ?? randomUUID();
      const effectiveTaskId =
        data.taskId ?? (data.persistTaskContext ? randomUUID() : undefined);
      const effectiveActiveContext = await hydrateActiveContextFromTask(
        data.taskId,
        data.actorUserId,
        data.activeContext
      );

      let partialUsage = { modelCalls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0 };
      try {
        const finalRes = await runLangGraphAgent({
          runId,
          taskId: effectiveTaskId,
          settings: gate.settings,
          role: agentCheck.role,
          actorUserId: data.actorUserId,
          actorLogin: data.actorLogin,
          baseSystemPrompt: agentCheck.systemPrompt,
          toolPolicy: agentCheck.toolPolicy,
          allowedToolIds: agentCheck.allowedToolIds,
          messages: data.messages,
          activeContext: effectiveActiveContext,
          audienceScope: data.audienceScope,
          availableActions: data.availableActions,
          maxSteps: effectiveMaxSteps,
          maxModelCalls: policyMaxCalls,
          softTokensBudget: gate.policy.softTokensPerTask,
          maxTokensBudget: gate.policy.maxTokensPerTask,
          deadlineMinutes: gate.policy.deadlineMinutes,
          runtimeBudget: data.runtimeBudget,
          allowedOrigins: config.allowedModelOrigins,
          toolBroker,
          fetchImpl,
          signal: abortController.signal,
          onEvent: writeEvent,
          onUsageUpdate: (u) => {
            partialUsage = u;
          },
        });
        await persistCompletedTurnArtifacts({
          data,
          resolvedRole: agentCheck.role,
          effectiveActiveContext,
          effectiveTaskId,
          result: finalRes,
          startedAt,
        }).catch((err) => request.log.warn({ err }, 'persistCompletedTurnArtifacts failed after agent stream'));
      } catch (error) {
        if (abortController.signal.aborted) {
          const estOut = Math.max(partialUsage.outputTokens, Math.ceil(partialChars / 3));
          await recordFailedTurnArtifacts({
            data,
            resolvedRole: agentCheck.role,
            runId,
            effectiveTaskId,
            model: gate.settings.model,
            status: 'aborted',
            usage: {
              modelCalls: partialUsage.modelCalls,
              inputTokens: partialUsage.inputTokens,
              outputTokens: estOut,
              totalTokens: partialUsage.inputTokens + estOut,
            },
            errorCode: 'CLIENT_ABORTED',
            startedAt,
          });
        } else {
          const err =
            error instanceof UpstreamInferenceError
              ? error
              : new UpstreamInferenceError(502, 'AI_UPSTREAM_UNAVAILABLE', '跨应用智能体流式执行失败');
          writeEvent({ type: 'error', code: err.code, message: err.message });
          await recordFailedTurnArtifacts({
            data,
            resolvedRole: agentCheck.role,
            runId,
            effectiveTaskId,
            model: gate.settings.model,
            status: 'failed',
            usage: partialUsage,
            errorCode: err.code,
            startedAt,
          });
        }
      } finally {
        reply.raw.off('close', onDisconnect);
        if (!reply.raw.writableEnded) {
          reply.raw.end();
        }
      }
    }
  );
}
