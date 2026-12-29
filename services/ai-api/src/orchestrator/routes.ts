import { randomUUID } from 'node:crypto';
import type { QueryableDb } from '@swhi/service-kit';
import {
  AiAgentRunResponseSchema,
  AiInternalAgentRunRequestSchema,
  type AiAgentStreamEvent,
  type AiAgentToolPolicy,
  type AiRole,
  type AiSkillDefinition,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { validateAiAgentForCaller } from '../agents/store.js';
import { getAiSkillBySlug } from '../skills/store.js';
import {
  enforceBoundCallerAppId,
  extractIncomingAiActorProof,
  requireInternalAiAuth,
  sendAiError,
} from '../auth/session.js';
import type { AiApiConfig } from '../config/env.js';
import { checkCallerPolicyAndSettings } from '../inference/policy-gate.js';
import { UpstreamInferenceError } from '../inference/upstream.js';
import { runSwhiAgentTurn } from './agent-runtime.js';
import {
  createPlatformAiToolBrokerClient,
  type AiToolBrokerAdapter,
} from './tool-broker-client.js';
import {
  hydrateActiveContextFromTask,
  persistCompletedTurnArtifacts,
  recordFailedTurnArtifacts,
} from './turn-artifacts.js';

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
      internalToken: config.brokerToken ?? config.internalToken,
      fetchImpl,
    });

  async function resolveAgentPromptAndRole(params: {
    agentSlug?: string;
    callerAppId: Parameters<typeof validateAiAgentForCaller>[2];
    requestedRole: AiRole;
    actorUserId?: string;
    audienceMode?: 'private' | 'shared';
  }): Promise<
    | {
        ok: true;
        agentId?: string;
        agentSlug: string;
        agentName: string;
        agentVersion: number;
        role: AiRole;
        systemPrompt: string | null;
        toolPolicy: AiAgentToolPolicy;
        allowedToolIds: readonly string[];
        mountedSkills: readonly AiSkillDefinition[];
      }
    | { ok: false; status: number; code: string; message: string }
  > {
    if (!params.agentSlug) {
      return {
        ok: true,
        agentSlug: 'swhi-assistant',
        agentName: 'SWHI 智能助手',
        agentVersion: 1,
        role: params.requestedRole,
        systemPrompt: null,
        toolPolicy: 'all_authorized',
        allowedToolIds: [],
        mountedSkills: [],
      };
    }
    const checked = await validateAiAgentForCaller(db, params.agentSlug, params.callerAppId, {
      actorUserId: params.actorUserId,
      audienceMode: params.audienceMode,
    });
    if (!checked.ok) return checked;
    const { agent } = checked;
    const skillSlugs = agent.skillSlugs ?? [];
    const skills =
      skillSlugs.length > 0
        ? (
            await Promise.all(
              skillSlugs.map((slug) =>
                getAiSkillBySlug(db, slug, {
                  userId: params.actorUserId,
                  audienceMode: params.audienceMode,
                })
              )
            )
          ).filter((s): s is AiSkillDefinition => s !== null && s.enabled)
        : [];
    const resolvedRole =
      params.requestedRole === 'chat' && agent.role !== 'chat'
        ? agent.role
        : params.requestedRole;
    return {
      ok: true,
      agentId: agent.id,
      agentSlug: agent.slug,
      agentName: agent.name,
      agentVersion: agent.currentVersion ?? 1,
      role: resolvedRole,
      systemPrompt: agent.systemPrompt,
      toolPolicy: agent.toolPolicy,
      allowedToolIds: agent.allowedToolIds,
      mountedSkills: skills,
    };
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
      const boundCaller = enforceBoundCallerAppId(request, reply, data.callerAppId);
      if (!boundCaller) return;
      const actorProof = extractIncomingAiActorProof(request);

      const agentCheck = await resolveAgentPromptAndRole({
        agentSlug: data.agentSlug,
        callerAppId: boundCaller,
        requestedRole: data.role,
        actorUserId: data.actorUserId,
        audienceMode: data.audienceScope?.mode === 'shared' ? 'shared' : 'private',
      });
      if (!agentCheck.ok) {
        return sendAiError(reply, agentCheck.status, agentCheck.code, agentCheck.message, request.id);
      }

      const gate = await checkCallerPolicyAndSettings(
        db,
        config,
        boundCaller,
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
        db,
        data.taskId,
        data.actorUserId,
        data.activeContext
      );

      const existingDsh = data.taskId
        ? await db
            .query<{ dsh_session_id: string | null }>(
              `SELECT dsh_session_id FROM ai_task_contexts WHERE id = $1::uuid AND owner_user_id = $2::uuid`,
              [data.taskId, data.actorUserId]
            )
            .then((r) => r.rows[0]?.dsh_session_id ?? null)
            .catch(() => null)
        : null;

      let partialUsage = { modelCalls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0 };
      try {
        const result = await runSwhiAgentTurn({
          db,
          callerAppId: boundCaller,
          agentId: agentCheck.agentId,
          agentSlug: agentCheck.agentSlug,
          agentName: agentCheck.agentName,
          agentVersion: agentCheck.agentVersion,
          sessionKey: data.correlationId ?? effectiveTaskId ?? runId,
          dshSessionId: existingDsh,
          reuseWarmSession: Boolean(data.correlationId || effectiveTaskId),
          internalPublicUrl: config.internalPublicUrl,
          agentRunnerUrl: config.agentRunnerUrl,
          agentRunnerToken: config.agentRunnerToken,
          runId,
          taskId: effectiveTaskId,
          settings: gate.settings,
          role: agentCheck.role,
          actorUserId: data.actorUserId,
          actorLogin: data.actorLogin,
          actorProof,
          baseSystemPrompt: agentCheck.systemPrompt,
          toolPolicy: agentCheck.toolPolicy,
          allowedToolIds: agentCheck.allowedToolIds,
          mountedSkills: agentCheck.mountedSkills,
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
        await persistCompletedTurnArtifacts(db, {
          data: { ...data, callerAppId: boundCaller },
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
        await recordFailedTurnArtifacts(db, {
          data: { ...data, callerAppId: boundCaller },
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
      const boundCaller = enforceBoundCallerAppId(request, reply, data.callerAppId);
      if (!boundCaller) return;
      const actorProof = extractIncomingAiActorProof(request);

      const agentCheck = await resolveAgentPromptAndRole({
        agentSlug: data.agentSlug,
        callerAppId: boundCaller,
        requestedRole: data.role,
        actorUserId: data.actorUserId,
        audienceMode: data.audienceScope?.mode === 'shared' ? 'shared' : 'private',
      });
      if (!agentCheck.ok) {
        return sendAiError(reply, agentCheck.status, agentCheck.code, agentCheck.message, request.id);
      }

      const gate = await checkCallerPolicyAndSettings(
        db,
        config,
        boundCaller,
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
        db,
        data.taskId,
        data.actorUserId,
        data.activeContext
      );

      const existingStreamDsh = data.taskId
        ? await db
            .query<{ dsh_session_id: string | null }>(
              `SELECT dsh_session_id FROM ai_task_contexts WHERE id = $1::uuid AND owner_user_id = $2::uuid`,
              [data.taskId, data.actorUserId]
            )
            .then((r) => r.rows[0]?.dsh_session_id ?? null)
            .catch(() => null)
        : null;

      let partialUsage = { modelCalls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0 };
      try {
        const finalRes = await runSwhiAgentTurn({
          db,
          callerAppId: boundCaller,
          agentId: agentCheck.agentId,
          agentSlug: agentCheck.agentSlug,
          agentName: agentCheck.agentName,
          agentVersion: agentCheck.agentVersion,
          sessionKey: data.correlationId ?? effectiveTaskId ?? runId,
          dshSessionId: existingStreamDsh,
          reuseWarmSession: Boolean(data.correlationId || effectiveTaskId),
          internalPublicUrl: config.internalPublicUrl,
          agentRunnerUrl: config.agentRunnerUrl,
          agentRunnerToken: config.agentRunnerToken,
          runId,
          taskId: effectiveTaskId,
          settings: gate.settings,
          role: agentCheck.role,
          actorUserId: data.actorUserId,
          actorLogin: data.actorLogin,
          actorProof,
          baseSystemPrompt: agentCheck.systemPrompt,
          toolPolicy: agentCheck.toolPolicy,
          allowedToolIds: agentCheck.allowedToolIds,
          mountedSkills: agentCheck.mountedSkills,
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
        await persistCompletedTurnArtifacts(db, {
          data: { ...data, callerAppId: boundCaller },
          resolvedRole: agentCheck.role,
          effectiveActiveContext,
          effectiveTaskId,
          result: finalRes,
          startedAt,
        }).catch((err) => request.log.warn({ err }, 'persistCompletedTurnArtifacts failed after agent stream'));
      } catch (error) {
        if (abortController.signal.aborted) {
          const estOut = Math.max(partialUsage.outputTokens, Math.ceil(partialChars / 3));
          await recordFailedTurnArtifacts(db, {
            data: { ...data, callerAppId: boundCaller },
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
          await recordFailedTurnArtifacts(db, {
            data: { ...data, callerAppId: boundCaller },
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
