import type { QueryableDb } from '@swhi/service-kit';
import {
  AiAgentRunResponseSchema,
  AiInternalAgentRunRequestSchema,
  type AiAgentStreamEvent,
  type AiAgentToolPolicy,
  type AiRole,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { getAiAgentBySlug } from '../agents/store.js';
import { recordAiUsage } from '../audit/audit.js';
import { requireInternalAiAuth, sendAiError } from '../auth/session.js';
import type { AiApiConfig } from '../config/env.js';
import { checkCallerPolicyAndSettings } from '../inference/routes.js';
import { UpstreamInferenceError } from '../inference/upstream.js';
import { runLangGraphAgent } from './agent-graph.js';
import {
  createPlatformAiToolBrokerClient,
  type AiToolBrokerAdapter,
} from './tool-broker-client.js';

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
    callerAppId: string;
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
    const canonicalSlug = params.agentSlug === 'default' ? 'swhi-assistant' : params.agentSlug;
    const agent = await getAiAgentBySlug(db, canonicalSlug);
    if (!agent) {
      return { ok: false, status: 404, code: 'AI_AGENT_NOT_FOUND', message: `未找到智能体「${canonicalSlug}」` };
    }
    if (!agent.enabled) {
      return { ok: false, status: 403, code: 'AI_AGENT_DISABLED', message: `智能体「${agent.name}」当前已停用` };
    }
    if (!agent.allowedAppIds.includes(params.callerAppId)) {
      return {
        ok: false,
        status: 403,
        code: 'AI_AGENT_FORBIDDEN',
        message: `智能体「${agent.name}」未授权供 ${params.callerAppId} 调用`,
      };
    }
    const resolvedRole = params.requestedRole === 'chat' && agent.role !== 'chat' ? agent.role : params.requestedRole;
    return {
      ok: true,
      role: resolvedRole,
      systemPrompt: agent.systemPrompt,
      toolPolicy: agent.toolPolicy,
      allowedToolIds: agent.allowedToolIds,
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

      let partialUsage = { modelCalls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0 };
      try {
        const result = await runLangGraphAgent({
          settings: gate.settings,
          role: agentCheck.role,
          actorUserId: data.actorUserId,
          actorLogin: data.actorLogin,
          baseSystemPrompt: agentCheck.systemPrompt,
          toolPolicy: agentCheck.toolPolicy,
          allowedToolIds: agentCheck.allowedToolIds,
          messages: data.messages,
          activeContext: data.activeContext,
          audienceScope: data.audienceScope,
          availableActions: data.availableActions,
          maxSteps: effectiveMaxSteps,
          maxModelCalls: policyMaxCalls,
          softTokensBudget: gate.policy.softTokensPerTask,
          maxTokensBudget: gate.policy.maxTokensPerTask,
          allowedOrigins: config.allowedModelOrigins,
          toolBroker,
          fetchImpl,
          onUsageUpdate: (u) => {
            partialUsage = u;
          },
        });
        await recordAiUsage(db, {
          callerAppId: data.callerAppId,
          actorUserId: data.actorUserId,
          actorLogin: data.actorLogin ?? null,
          correlationId: data.correlationId ?? null,
          model: result.model,
          role: agentCheck.role,
          ...result.usage,
          durationMs: Date.now() - startedAt,
          outcome: 'success',
        });
        return reply.code(200).send(result);
      } catch (error) {
        const err =
          error instanceof UpstreamInferenceError
            ? error
            : new UpstreamInferenceError(502, 'AI_UPSTREAM_UNAVAILABLE', '跨应用智能体编排执行失败');
        await recordAiUsage(db, {
          callerAppId: data.callerAppId,
          actorUserId: data.actorUserId,
          actorLogin: data.actorLogin ?? null,
          correlationId: data.correlationId ?? null,
          model: gate.settings.model,
          role: agentCheck.role,
          ...partialUsage,
          durationMs: Date.now() - startedAt,
          outcome: 'error',
          errorCode: err.code,
        }).catch(() => {});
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

      let partialUsage = { modelCalls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0 };
      try {
        const finalRes = await runLangGraphAgent({
          settings: gate.settings,
          role: agentCheck.role,
          actorUserId: data.actorUserId,
          actorLogin: data.actorLogin,
          baseSystemPrompt: agentCheck.systemPrompt,
          toolPolicy: agentCheck.toolPolicy,
          allowedToolIds: agentCheck.allowedToolIds,
          messages: data.messages,
          activeContext: data.activeContext,
          audienceScope: data.audienceScope,
          availableActions: data.availableActions,
          maxSteps: effectiveMaxSteps,
          maxModelCalls: policyMaxCalls,
          softTokensBudget: gate.policy.softTokensPerTask,
          maxTokensBudget: gate.policy.maxTokensPerTask,
          allowedOrigins: config.allowedModelOrigins,
          toolBroker,
          fetchImpl,
          signal: abortController.signal,
          onEvent: writeEvent,
          onUsageUpdate: (u) => {
            partialUsage = u;
          },
        });
        await recordAiUsage(db, {
          callerAppId: data.callerAppId,
          actorUserId: data.actorUserId,
          actorLogin: data.actorLogin ?? null,
          correlationId: data.correlationId ?? null,
          model: finalRes.model,
          role: agentCheck.role,
          ...finalRes.usage,
          durationMs: Date.now() - startedAt,
          outcome: 'success',
        }).catch((err) => request.log.warn({ err }, 'recordAiUsage failed after agent stream'));
      } catch (error) {
        if (abortController.signal.aborted) {
          const estOut = Math.max(partialUsage.outputTokens, Math.ceil(partialChars / 3));
          await recordAiUsage(db, {
            callerAppId: data.callerAppId,
            actorUserId: data.actorUserId,
            actorLogin: data.actorLogin ?? null,
            correlationId: data.correlationId ?? null,
            model: gate.settings.model,
            role: agentCheck.role,
            inputTokens: partialUsage.inputTokens,
            outputTokens: estOut,
            totalTokens: partialUsage.inputTokens + estOut,
            durationMs: Date.now() - startedAt,
            outcome: 'error',
            errorCode: 'CLIENT_ABORTED',
          }).catch(() => {});
        } else {
          const err =
            error instanceof UpstreamInferenceError
              ? error
              : new UpstreamInferenceError(502, 'AI_UPSTREAM_UNAVAILABLE', '跨应用智能体流式执行失败');
          writeEvent({ type: 'error', code: err.code, message: err.message });
          await recordAiUsage(db, {
            callerAppId: data.callerAppId,
            actorUserId: data.actorUserId,
            actorLogin: data.actorLogin ?? null,
            correlationId: data.correlationId ?? null,
            model: gate.settings.model,
            role: agentCheck.role,
            ...partialUsage,
            durationMs: Date.now() - startedAt,
            outcome: 'error',
            errorCode: err.code,
          }).catch(() => {});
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
