import type { QueryableDb } from '@swhi/service-kit';
import {
  AI_MODEL_PROVIDERS,
  AiCallerIdSchema,
  AiCompletionResponseSchema,
  AiInternalCompletionRequestSchema,
  AiServiceStatusResponseSchema,
  SpotlightAiIntentRequestSchema,
  SpotlightAiIntentResponseSchema,
  type AiCallerId,
  type AiRole,
  type AiStreamEvent,
} from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { queryDailyTokensUsed, recordAiUsage } from '../audit/audit.js';
import { recordAiTaskRun } from '../audit/task-runs.js';
import {
  enforceBoundCallerAppId,
  requireInternalAiAuth,
  sendAiError,
} from '../auth/session.js';
import type { AiApiConfig } from '../config/env.js';
import { getAiAgentBySlug } from '../agents/store.js';
import { readAiModelSettingsSummary } from '../models/settings.js';
import { getAiAppPolicy } from '../policies/store.js';
import { checkCallerPolicyAndSettings } from './policy-gate.js';
import { resolveSpotlightIntentWithModel } from './spotlight-intent.js';
import {
  executeChatCompletion,
  executeChatCompletionStream,
  UpstreamInferenceError,
} from './upstream.js';

export function registerAiInternalInferenceRoutes(
  app: FastifyInstance,
  deps: { db: QueryableDb; config: AiApiConfig; fetchImpl?: typeof fetch }
): void {
  const { db, config, fetchImpl } = deps;
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  async function resolveInferenceAgentOverride(params: {
    agentSlug?: string;
    callerAppId: AiCallerId;
    requestedRole: AiRole;
    reply: FastifyReply;
    requestId: string;
  }): Promise<{ resolvedRole: AiRole; agentSystemPrompt: string | null } | null> {
    if (!params.agentSlug) {
      return { resolvedRole: params.requestedRole, agentSystemPrompt: null };
    }
    const canonicalSlug = params.agentSlug === 'default' ? 'swhi-assistant' : params.agentSlug;
    const agent = await getAiAgentBySlug(db, canonicalSlug);
    if (!agent) {
      sendAiError(params.reply, 404, 'AI_AGENT_NOT_FOUND', `未找到智能体「${canonicalSlug}」`, params.requestId);
      return null;
    }
    if (!agent.enabled) {
      sendAiError(params.reply, 403, 'AI_AGENT_DISABLED', `智能体「${agent.name}」当前已停用`, params.requestId);
      return null;
    }
    if (!agent.allowedAppIds.includes(params.callerAppId)) {
      sendAiError(
        params.reply,
        403,
        'AI_AGENT_FORBIDDEN',
        `智能体「${agent.name}」未授权供 ${params.callerAppId} 调用`,
        params.requestId
      );
      return null;
    }
    return {
      resolvedRole:
        params.requestedRole === 'chat' && agent.role !== 'chat' ? agent.role : params.requestedRole,
      agentSystemPrompt: agent.systemPrompt,
    };
  }

  typedApp.get(
    '/api/v1/internal/ai/status',
    {
      schema: {
        hide: true,
        querystring: z.object({ callerAppId: AiCallerIdSchema }),
        response: {
          200: AiServiceStatusResponseSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireInternalAiAuth(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const callerAppId = enforceBoundCallerAppId(request, reply, request.query.callerAppId);
      if (!callerAppId) return;
      const [summary, policy, dailyTokensUsed] = await Promise.all([
        readAiModelSettingsSummary(db, config),
        getAiAppPolicy(db, callerAppId),
        queryDailyTokensUsed(db, callerAppId),
      ]);
      const supportsVision = summary
        ? summary.visualConnection
          ? AI_MODEL_PROVIDERS[summary.visualConnection.provider].supportsVision
          : AI_MODEL_PROVIDERS[summary.provider].supportsVision
        : false;

      return reply.code(200).send({
        callerAppId,
        configured: Boolean(summary?.hasApiKey),
        appEnabled: policy.enabled,
        supportsVision,
        supportsReasoning: Boolean(summary),
        provider: summary?.provider ?? null,
        providerLabel: summary ? AI_MODEL_PROVIDERS[summary.provider].label : null,
        defaultModel: summary?.model ?? null,
        policy: {
          maxModelCalls: policy.maxModelCallsPerTask,
          maxTokens: policy.maxTokensPerTask,
          softTokens: policy.softTokensPerTask,
          deadlineMinutes: policy.deadlineMinutes,
          onBudgetExceeded: policy.onBudgetExceeded,
        },
        dailyTokensUsed,
        dailyTokenLimit: policy.dailyTokenLimit,
      });
    }
  );

  typedApp.post(
    '/api/v1/internal/ai/completions',
    {
      schema: {
        hide: true,
        body: AiInternalCompletionRequestSchema,
        response: {
          200: AiCompletionResponseSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireInternalAiAuth(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const startedAt = Date.now();
      const data = request.body;
      if (!enforceBoundCallerAppId(request, reply, data.callerAppId)) return;
      const agentOverride = await resolveInferenceAgentOverride({
        agentSlug: data.agentSlug,
        callerAppId: data.callerAppId,
        requestedRole: data.role,
        reply,
        requestId: request.id,
      });
      if (!agentOverride) return;
      const { resolvedRole, agentSystemPrompt } = agentOverride;

      const gate = await checkCallerPolicyAndSettings(
        db,
        config,
        data.callerAppId,
        resolvedRole,
        reply,
        request.id
      );
      if (!gate) return;

      const messages = agentSystemPrompt
        ? [{ role: 'system' as const, content: agentSystemPrompt }, ...data.messages]
        : [...data.messages];

      try {
        const result = await executeChatCompletion({
          settings: gate.settings,
          role: resolvedRole,
          messages,
          tools: data.tools,
          temperature: data.temperature,
          maxTokens: data.maxTokens,
          responseFormat: data.responseFormat,
          allowedOrigins: config.allowedModelOrigins,
          fetchImpl,
        });
        await recordAiUsage(db, {
          callerAppId: data.callerAppId,
          actorUserId: data.actorUserId,
          actorLogin: data.actorLogin ?? null,
          correlationId: data.correlationId ?? null,
          model: result.model,
          role: resolvedRole,
          ...result.usage,
          durationMs: Date.now() - startedAt,
          outcome: 'success',
        });
        return reply.code(200).send(result);
      } catch (error) {
        const err =
          error instanceof UpstreamInferenceError
            ? error
            : new UpstreamInferenceError(502, 'AI_UPSTREAM_UNAVAILABLE', '模型推理失败');
        await recordAiUsage(db, {
          callerAppId: data.callerAppId,
          actorUserId: data.actorUserId,
          actorLogin: data.actorLogin ?? null,
          correlationId: data.correlationId ?? null,
          model: gate.settings.model,
          role: resolvedRole,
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

  typedApp.post(
    '/api/v1/internal/ai/stream',
    {
      schema: {
        hide: true,
        body: AiInternalCompletionRequestSchema,
      },
      preValidation: async (request, reply) => {
        if (!requireInternalAiAuth(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const startedAt = Date.now();
      const data = request.body;
      if (!enforceBoundCallerAppId(request, reply, data.callerAppId)) return;
      const agentOverride = await resolveInferenceAgentOverride({
        agentSlug: data.agentSlug,
        callerAppId: data.callerAppId,
        requestedRole: data.role,
        reply,
        requestId: request.id,
      });
      if (!agentOverride) return;
      const { resolvedRole, agentSystemPrompt } = agentOverride;

      const gate = await checkCallerPolicyAndSettings(
        db,
        config,
        data.callerAppId,
        resolvedRole,
        reply,
        request.id
      );
      if (!gate) return;

      const messages = agentSystemPrompt
        ? [{ role: 'system' as const, content: agentSystemPrompt }, ...data.messages]
        : [...data.messages];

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
        if (!reply.raw.writableFinished) {
          abortController.abort();
        }
      };
      reply.raw.once('close', onDisconnect);
      if (reply.raw.destroyed) {
        abortController.abort();
      }

      let partialChars = 0;
      const writeEvent = (ev: AiStreamEvent) => {
        if (ev.type === 'text.delta' || ev.type === 'reasoning.delta') {
          partialChars += ev.delta.length;
        }
        if (!reply.raw.writableEnded && !abortController.signal.aborted) {
          reply.raw.write(`data: ${JSON.stringify(ev)}\n\n`);
        }
      };

      try {
        const finalRes = await executeChatCompletionStream({
          settings: gate.settings,
          role: resolvedRole,
          messages,
          tools: data.tools,
          temperature: data.temperature,
          maxTokens: data.maxTokens,
          allowedOrigins: config.allowedModelOrigins,
          fetchImpl,
          signal: abortController.signal,
          onEvent: writeEvent,
        });
        await recordAiUsage(db, {
          callerAppId: data.callerAppId,
          actorUserId: data.actorUserId,
          actorLogin: data.actorLogin ?? null,
          correlationId: data.correlationId ?? null,
          model: finalRes.model,
          role: resolvedRole,
          ...finalRes.usage,
          durationMs: Date.now() - startedAt,
          outcome: 'success',
        }).catch((err) => request.log.warn({ err }, 'recordAiUsage failed after stream success'));
      } catch (error) {
        if (abortController.signal.aborted) {
          const estOut = Math.ceil(partialChars / 3);
          await recordAiUsage(db, {
            callerAppId: data.callerAppId,
            actorUserId: data.actorUserId,
            actorLogin: data.actorLogin ?? null,
            correlationId: data.correlationId ?? null,
            model: gate.settings.model,
            role: resolvedRole,
            inputTokens: 0,
            outputTokens: estOut,
            totalTokens: estOut,
            durationMs: Date.now() - startedAt,
            outcome: 'error',
            errorCode: 'CLIENT_ABORTED',
          }).catch((err) => request.log.warn({ err }, 'recordAiUsage failed after client abort'));
        } else {
          const err =
            error instanceof UpstreamInferenceError
              ? error
              : new UpstreamInferenceError(502, 'AI_UPSTREAM_UNAVAILABLE', '模型流式生成失败');
          writeEvent({ type: 'error', code: err.code, message: err.message });
          await recordAiUsage(db, {
            callerAppId: data.callerAppId,
            actorUserId: data.actorUserId,
            actorLogin: data.actorLogin ?? null,
            correlationId: data.correlationId ?? null,
            model: gate.settings.model,
            role: resolvedRole,
            inputTokens: 0,
            outputTokens: 0,
            totalTokens: 0,
            durationMs: Date.now() - startedAt,
            outcome: 'error',
            errorCode: err.code,
          }).catch((logErr) =>
            request.log.warn({ err: logErr }, 'recordAiUsage failed after stream error')
          );
        }
      } finally {
        reply.raw.off('close', onDisconnect);
        if (!reply.raw.writableEnded) {
          reply.raw.end();
        }
      }
    }
  );

  typedApp.post(
    '/api/v1/internal/ai/spotlight-intent',
    {
      schema: {
        hide: true,
        body: SpotlightAiIntentRequestSchema.extend({
          callerAppId: AiCallerIdSchema.default('system.spotlight'),
          actorUserId: z.string().trim().min(1).max(64),
          actorLogin: z.string().trim().max(120).optional(),
        }),
        response: {
          200: SpotlightAiIntentResponseSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireInternalAiAuth(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const startedAt = Date.now();
      if (!enforceBoundCallerAppId(request, reply, request.body.callerAppId)) return;
      const gate = await checkCallerPolicyAndSettings(
        db,
        config,
        'system.spotlight',
        'structured',
        reply,
        request.id
      );
      if (!gate) return;

      try {
        const { result, usage, model } = await resolveSpotlightIntentWithModel({
          settings: gate.settings,
          request: {
            query: request.body.query,
            activeContext: request.body.activeContext,
            availableActions: request.body.availableActions,
          },
          allowedOrigins: config.allowedModelOrigins,
          fetchImpl,
        });
        const durationMs = Date.now() - startedAt;
        await Promise.all([
          recordAiUsage(db, {
            callerAppId: 'system.spotlight',
            actorUserId: request.body.actorUserId,
            actorLogin: request.body.actorLogin ?? null,
            model,
            role: 'structured',
            ...usage,
            durationMs,
            outcome: 'success',
          }),
          recordAiTaskRun(db, {
            callerAppId: 'system.spotlight',
            agentSlug: 'swhi-assistant',
            actorUserId: request.body.actorUserId,
            actorLogin: request.body.actorLogin ?? null,
            model,
            role: 'structured',
            status: 'succeeded',
            modelCalls: 1,
            steps: [],
            evidenceCount: 0,
            mutationPlanCount: 0,
            totalTokens: usage.totalTokens,
            durationMs,
          }).catch(() => {}),
        ]);
        return reply.code(200).send(result);
      } catch (error) {
        const err =
          error instanceof UpstreamInferenceError
            ? error
            : new UpstreamInferenceError(502, 'AI_UPSTREAM_UNAVAILABLE', 'Spotlight 意图解析失败');
        return sendAiError(reply, err.statusCode, err.code, err.message, request.id);
      }
    }
  );
}
