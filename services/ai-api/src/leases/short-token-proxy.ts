import type { QueryableDb } from '@swhi/service-kit';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { queryDailyTokensUsed, recordAiUsage } from '../audit/audit.js';
import type { AiApiConfig } from '../config/env.js';
import { addMcpRunModelUsage, authenticateShortCredential } from '../mcp/store.js';
import { getMcpTurnCollector } from '../mcp/turn-collector.js';
import { readBoundedText, sanitizeUpstreamError } from '../models/discovery.js';
import {
  ModelKeyDecryptionError,
  readDecryptedAiModelSettings,
  type DecryptedAiModelSettings,
} from '../models/settings.js';
import { assertSafeOutboundModelUrl } from '../models/url-policy.js';
import {
  planNextModelCallBudget,
  synthesizeBudgetFinalizeOutput,
} from '../orchestrator/agent-budget.js';
import { getAiAppPolicy } from '../policies/store.js';
import {
  estimatePromptTokens,
  extractUsageFromOpenAiPayload,
  pickProxyTarget,
  sendOpenAiError,
} from './proxy-routes.js';
import {
  isShortCredentialBearer,
  sendSyntheticStopCompletion,
  toBudgetMessages,
  toBudgetTools,
} from './short-token-helpers.js';

export { isShortCredentialBearer };

export async function handleShortTokenModelsList(
  db: QueryableDb,
  config: AiApiConfig,
  request: FastifyRequest,
  reply: FastifyReply
) {
  const auth = await authenticateShortCredential(db, request.headers.authorization, 'model_proxy');
  if (!auth.ok) {
    return sendOpenAiError(reply, auth.status, auth.code, auth.message);
  }
  const settings = await readDecryptedAiModelSettings(db, config).catch(() => null);
  if (!settings) {
    return sendOpenAiError(reply, 503, 'model_not_configured', 'AI 中心尚未配置可用模型连接');
  }
  const models = Array.from(
    new Set(
      [settings.model, settings.visualModel, settings.reasoningModel].filter(
        (x): x is string => Boolean(x)
      )
    )
  );
  return reply.code(200).send({
    object: 'list',
    data: models.map((id) => ({ id, object: 'model', owned_by: settings.provider })),
  });
}

export async function handleShortTokenChatCompletion(params: {
  db: QueryableDb;
  config: AiApiConfig;
  fetchFn: typeof fetch;
  request: FastifyRequest;
  reply: FastifyReply;
  startedAt: number;
}) {
  const { db, config, fetchFn, request, reply, startedAt } = params;
  const auth = await authenticateShortCredential(db, request.headers.authorization, 'model_proxy');
  if (!auth.ok) {
    return sendOpenAiError(reply, auth.status, auth.code, auth.message);
  }
  const { run, rootRun } = auth;
  const collector = getMcpTurnCollector(run.run_id, rootRun.run_id);

  const policy = await getAiAppPolicy(db, rootRun.caller_app_id);
  if (!policy.enabled) {
    return sendOpenAiError(
      reply,
      403,
      'app_disabled',
      `AI access is disabled for ${rootRun.caller_app_id}`
    );
  }

  let settings: DecryptedAiModelSettings | null;
  try {
    settings = await readDecryptedAiModelSettings(db, config);
  } catch (error) {
    if (error instanceof ModelKeyDecryptionError) {
      return sendOpenAiError(reply, 503, 'model_not_configured', error.message);
    }
    throw error;
  }
  if (!settings) {
    return sendOpenAiError(reply, 503, 'model_not_configured', 'AI 中心尚未配置可用模型连接');
  }

  const rawBody =
    request.body && typeof request.body === 'object'
      ? ({ ...(request.body as Record<string, unknown>) } as Record<string, unknown>)
      : {};
  const requestedModel = typeof rawBody.model === 'string' ? rawBody.model.trim() : undefined;
  const target = pickProxyTarget(settings, requestedModel, rawBody.messages);
  if (!target) {
    return sendOpenAiError(
      reply,
      400,
      'model_not_allowed',
      `Model "${requestedModel}" is not authorized`
    );
  }
  if (!policy.allowedRoles.includes(target.role)) {
    return sendOpenAiError(
      reply,
      403,
      'role_not_allowed',
      `Role "${target.role}" is disabled for ${rootRun.caller_app_id}`
    );
  }
  if (policy.dailyTokenLimit > 0) {
    const usedToday = await queryDailyTokensUsed(db, rootRun.caller_app_id);
    if (usedToday >= policy.dailyTokenLimit) {
      return sendOpenAiError(reply, 429, 'budget_exhausted', '已达到该应用今日累计 Token 配额上限');
    }
  }

  const hitToolCap =
    (rootRun.usage_counters.toolCalls ?? 0) >= rootRun.hard_caps.maxToolCalls ||
    rootRun.hard_caps.maxToolCalls === 0;
  const maxModelCalls = rootRun.hard_caps.maxModelCalls ?? 0;
  const isFinalAllowedCall =
    maxModelCalls > 0 && (rootRun.usage_counters.modelCalls ?? 0) + 1 >= maxModelCalls;

  if (
    run.status === 'paused_for_approval' ||
    collector?.awaitingConfirmation ||
    hitToolCap ||
    isFinalAllowedCall
  ) {
    delete rawBody.tools;
    delete rawBody.tool_choice;
  }

  const isStream = rawBody.stream === true;
  const hardTokenCap = rootRun.hard_caps.maxTotalTokens ?? 0;
  const currentUsage = {
    modelCalls: Number(rootRun.usage_counters.modelCalls) || 0,
    inputTokens: Number(rootRun.usage_counters.inputTokens) || 0,
    outputTokens: Number(rootRun.usage_counters.outputTokens) || 0,
    totalTokens: Number(rootRun.usage_counters.totalTokens) || 0,
  };

  if (
    (maxModelCalls > 0 && currentUsage.modelCalls >= maxModelCalls) ||
    (hardTokenCap > 0 && currentUsage.totalTokens >= hardTokenCap)
  ) {
    const fin = synthesizeBudgetFinalizeOutput({
      usage: currentUsage,
      hardTokenCap,
      hardCallCap: maxModelCalls || 6,
      existingNotice: collector?.budgetNotice ?? '',
      finalContent: collector?.streamedText ?? '',
      steps: collector?.steps ?? [],
    });
    collector?.markBudgetTruncated(fin.notice);
    if (collector) {
      collector.emitTextDelta(fin.streamDelta);
      return sendSyntheticStopCompletion(reply, target.model, fin.synthesized, isStream);
    }
    return sendOpenAiError(reply, 429, 'budget_exhausted', fin.notice);
  }

  const budgetPlan = planNextModelCallBudget({
    hardTokenCap,
    maxInputTokens: rootRun.hard_caps.maxInputTokens,
    maxOutputTokens: rootRun.hard_caps.maxOutputTokens,
    currentTotalTokens: currentUsage.totalTokens,
    messages: toBudgetMessages(rawBody.messages),
    tools: toBudgetTools(rawBody.tools),
  });
  if (!budgetPlan.allowCall) {
    const fin = synthesizeBudgetFinalizeOutput({
      usage: currentUsage,
      hardTokenCap,
      hardCallCap: maxModelCalls || 6,
      existingNotice: budgetPlan.blockNotice ?? '',
      finalContent: collector?.streamedText ?? '',
      steps: collector?.steps ?? [],
    });
    collector?.markBudgetTruncated(fin.notice);
    if (collector) {
      collector.emitTextDelta(fin.streamDelta);
      return sendSyntheticStopCompletion(reply, target.model, fin.synthesized, isStream);
    }
    return sendOpenAiError(reply, 429, 'budget_exhausted', fin.notice);
  }

  rawBody.model = target.model;
  if (budgetPlan.maxCompletionTokens !== undefined) {
    const reqMax = typeof rawBody.max_tokens === 'number' ? rawBody.max_tokens : Infinity;
    rawBody.max_tokens = Math.min(reqMax, budgetPlan.maxCompletionTokens);
  }
  if (isStream) {
    const existingStreamOpts =
      typeof rawBody.stream_options === 'object' && rawBody.stream_options !== null
        ? (rawBody.stream_options as Record<string, unknown>)
        : {};
    rawBody.stream_options = { ...existingStreamOpts, include_usage: true };
  }

  await assertSafeOutboundModelUrl(target.baseUrl, config.allowedModelOrigins);
  collector?.beginModelCall(target.model);

  const clientAbort = new AbortController();
  const onSocketClose = () => {
    if (!reply.raw.writableEnded) clientAbort.abort();
  };
  request.raw.once('close', onSocketClose);

  let upstreamRes: Response;
  try {
    upstreamRes = await fetchFn(`${target.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${target.apiKey}`,
        'Content-Type': 'application/json',
        Accept: isStream ? 'text/event-stream' : 'application/json',
      },
      body: JSON.stringify(rawBody),
      redirect: 'error',
      signal: AbortSignal.any([AbortSignal.timeout(300_000), clientAbort.signal]),
    });
  } catch (error) {
    request.raw.off('close', onSocketClose);
    await recordAiUsage(db, {
      callerAppId: rootRun.caller_app_id,
      actorUserId: rootRun.actor_user_id,
      actorLogin: rootRun.actor_login,
      correlationId: rootRun.run_id,
      model: target.model,
      role: target.role,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      durationMs: Date.now() - startedAt,
      outcome: 'error',
      errorCode: 'AI_UPSTREAM_UNAVAILABLE',
    });
    return sendOpenAiError(
      reply,
      502,
      'upstream_unavailable',
      error instanceof Error ? error.message.slice(0, 160) : 'Upstream provider unreachable'
    );
  }

  if (!upstreamRes.ok) {
    request.raw.off('close', onSocketClose);
    const errSnippet = sanitizeUpstreamError(
      await readBoundedText(upstreamRes, 8192).catch(() => '')
    );
    await recordAiUsage(db, {
      callerAppId: rootRun.caller_app_id,
      actorUserId: rootRun.actor_user_id,
      actorLogin: rootRun.actor_login,
      correlationId: rootRun.run_id,
      model: target.model,
      role: target.role,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      durationMs: Date.now() - startedAt,
      outcome: 'error',
      errorCode: `HTTP_${upstreamRes.status}`,
    });
    return sendOpenAiError(
      reply,
      upstreamRes.status,
      upstreamRes.status === 401 || upstreamRes.status === 403
        ? 'upstream_auth_error'
        : 'upstream_error',
      errSnippet || `Upstream provider returned HTTP ${upstreamRes.status}`
    );
  }

  if (!isStream) {
    request.raw.off('close', onSocketClose);
    const jsonText = await upstreamRes.text();
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = JSON.parse(jsonText) as Record<string, unknown>;
    } catch {
      parsed = null;
    }
    const choices = Array.isArray(parsed?.choices) ? (parsed.choices as Array<Record<string, unknown>>) : [];
    const firstChoice = choices[0];
    const msg = (firstChoice?.message ?? {}) as Record<string, unknown>;
    collector?.recordNonStreamCompletion({
      model: typeof parsed?.model === 'string' ? parsed.model : target.model,
      content: typeof msg.content === 'string' ? msg.content : undefined,
      reasoningContent:
        typeof msg.reasoning_content === 'string' ? msg.reasoning_content : undefined,
    });

    const usage = extractUsageFromOpenAiPayload(parsed) ?? {
      inputTokens: estimatePromptTokens(rawBody.messages),
      outputTokens: Math.max(1, Math.ceil(jsonText.length / 16)),
      totalTokens:
        estimatePromptTokens(rawBody.messages) + Math.max(1, Math.ceil(jsonText.length / 16)),
    };
    const nextCounters = await addMcpRunModelUsage(db, rootRun.run_id, usage);
    await recordAiUsage(db, {
      callerAppId: rootRun.caller_app_id,
      actorUserId: rootRun.actor_user_id,
      actorLogin: rootRun.actor_login,
      correlationId: rootRun.run_id,
      model: target.model,
      role: target.role,
      ...usage,
      durationMs: Date.now() - startedAt,
      outcome: 'success',
    });
    collector?.addModelUsage(usage, true);
    if (
      hardTokenCap > 0 &&
      (nextCounters.totalTokens >= hardTokenCap || firstChoice?.finish_reason === 'length')
    ) {
      collector?.markBudgetTruncated(
        `已达单任务 Token 硬预算上限（${nextCounters.totalTokens}/${hardTokenCap}），输出已按硬预算边界截断。`
      );
    }
    return reply.code(200).type('application/json').send(jsonText);
  }

  reply.hijack();
  reply.raw.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  let observedUsage: { inputTokens: number; outputTokens: number; totalTokens: number } | null =
    null;
  let deltaChars = 0;
  let sawLengthFinish = false;
  let lineBuf = '';
  const decoder = new TextDecoder();
  const reader = upstreamRes.body?.getReader();

  try {
    if (reader) {
      while (!clientAbort.signal.aborted) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!value) continue;
        reply.raw.write(Buffer.from(value));
        lineBuf += decoder.decode(value, { stream: true });
        const lines = lineBuf.split('\n');
        lineBuf = lines.pop() ?? '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const data = trimmed.slice(5).trim();
          if (!data || data === '[DONE]') continue;
          try {
            const obj = JSON.parse(data) as Record<string, unknown>;
            const choices = Array.isArray(obj.choices)
              ? (obj.choices as Array<Record<string, unknown>>)
              : [];
            const choice = choices[0];
            if (choice?.finish_reason === 'length') sawLengthFinish = true;
            const delta = (choice?.delta ?? {}) as Record<string, unknown>;
            if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) {
              deltaChars += delta.reasoning_content.length;
              collector?.emitReasoningDelta(delta.reasoning_content);
            }
            if (typeof delta.content === 'string' && delta.content) {
              deltaChars += delta.content.length;
              collector?.emitTextDelta(delta.content);
            }
            const u = extractUsageFromOpenAiPayload(obj);
            if (u) observedUsage = u;
          } catch {
            // ignore partial/comment lines
          }
        }
      }
    }
  } catch {
    // stream disconnect
  } finally {
    request.raw.off('close', onSocketClose);
    reader?.releaseLock();
    if (!reply.raw.writableEnded) reply.raw.end();
  }

  const fallbackInput = estimatePromptTokens(rawBody.messages);
  const fallbackOutput = Math.ceil(deltaChars / 4);
  const finalUsage = observedUsage ?? {
    inputTokens: fallbackInput,
    outputTokens: fallbackOutput,
    totalTokens: fallbackInput + fallbackOutput,
  };
  const nextCounters = await addMcpRunModelUsage(db, rootRun.run_id, finalUsage).catch(
    () => rootRun.usage_counters
  );
  await recordAiUsage(db, {
    callerAppId: rootRun.caller_app_id,
    actorUserId: rootRun.actor_user_id,
    actorLogin: rootRun.actor_login,
    correlationId: rootRun.run_id,
    model: target.model,
    role: target.role,
    ...finalUsage,
    durationMs: Date.now() - startedAt,
    outcome: 'success',
  }).catch(() => {});
  collector?.addModelUsage(finalUsage, true);
  if (
    hardTokenCap > 0 &&
    ((nextCounters.totalTokens ?? 0) >= hardTokenCap || sawLengthFinish)
  ) {
    collector?.markBudgetTruncated(
      `已达单任务 Token 硬预算上限（${nextCounters.totalTokens}/${hardTokenCap}），输出已按硬预算边界截断。`
    );
  }
  return;
}
