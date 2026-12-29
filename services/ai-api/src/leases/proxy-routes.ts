import type { QueryableDb } from '@swhi/service-kit';
import type { AiRole } from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { queryDailyTokensUsed, recordAiUsage } from '../audit/audit.js';
import type { AiApiConfig } from '../config/env.js';
import { readBoundedText, sanitizeUpstreamError } from '../models/discovery.js';
import {
  ModelKeyDecryptionError,
  readDecryptedAiModelSettings,
  type DecryptedAiModelSettings,
} from '../models/settings.js';
import { assertSafeOutboundModelUrl } from '../models/url-policy.js';
import { getAiAppPolicy } from '../policies/store.js';
import {
  addAiLeaseTokens,
  authenticateAiLeaseToken,
  reserveAiLeaseModelCall,
} from './store.js';
import {
  handleShortTokenChatCompletion,
  handleShortTokenModelsList,
  isShortCredentialBearer,
} from './short-token-proxy.js';

export function sendOpenAiError(
  reply: FastifyReply,
  statusCode: number,
  code: string,
  message: string
) {
  return reply.code(statusCode).send({
    error: {
      message,
      type: code,
      code,
    },
  });
}

function hasMultimodalImagePayload(messages: unknown): boolean {
  if (!Array.isArray(messages)) return false;
  for (const msg of messages) {
    if (!msg || typeof msg !== 'object') continue;
    const content = (msg as { content?: unknown }).content;
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      if (part && typeof part === 'object') {
        const type = (part as { type?: unknown }).type;
        if (type === 'image_url' || type === 'input_image' || type === 'image') {
          return true;
        }
      }
    }
  }
  return false;
}

export function pickProxyTarget(
  settings: DecryptedAiModelSettings,
  requestedModel: string | undefined,
  messages: unknown
): { baseUrl: string; apiKey: string; model: string; role: AiRole } | null {
  const allowedModels = new Set(
    [settings.model, settings.visualModel, settings.reasoningModel].filter(
      (x): x is string => Boolean(x)
    )
  );
  if (requestedModel && !allowedModels.has(requestedModel)) {
    return null;
  }

  const isVision =
    hasMultimodalImagePayload(messages) ||
    (Boolean(requestedModel) &&
      requestedModel === settings.visualModel &&
      settings.visualModel !== settings.model);

  if (isVision) {
    const conn = settings.visualConnection ?? settings;
    return {
      baseUrl: conn.baseUrl,
      apiKey: conn.apiKey,
      model: requestedModel === settings.visualModel ? requestedModel : settings.visualModel,
      role: 'vision',
    };
  }

  const isReasoning =
    Boolean(settings.reasoningModel) && requestedModel === settings.reasoningModel;
  return {
    baseUrl: settings.baseUrl,
    apiKey: settings.apiKey,
    model: isReasoning && settings.reasoningModel ? settings.reasoningModel : settings.model,
    role: isReasoning ? 'reasoning' : 'chat',
  };
}

export function extractUsageFromOpenAiPayload(payload: unknown): {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
} | null {
  if (!payload || typeof payload !== 'object') return null;
  const usage = (payload as { usage?: Record<string, unknown> | null }).usage;
  if (!usage || typeof usage !== 'object') return null;
  const input = Number(usage.prompt_tokens ?? usage.input_tokens ?? 0) || 0;
  const output = Number(usage.completion_tokens ?? usage.output_tokens ?? 0) || 0;
  const total = Number(usage.total_tokens ?? 0) || input + output;
  if (input <= 0 && output <= 0 && total <= 0) return null;
  return {
    inputTokens: Math.max(0, input),
    outputTokens: Math.max(0, output),
    totalTokens: Math.max(0, total || input + output),
  };
}

function extractDeltaCharCount(payload: unknown): number {
  if (!payload || typeof payload !== 'object') return 0;
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || !choices[0] || typeof choices[0] !== 'object') return 0;
  const delta = (choices[0] as { delta?: Record<string, unknown> }).delta;
  if (!delta || typeof delta !== 'object') return 0;
  const text = typeof delta.content === 'string' ? delta.content : '';
  const reasoning = typeof delta.reasoning_content === 'string' ? delta.reasoning_content : '';
  return text.length + reasoning.length;
}

export function estimatePromptTokens(messages: unknown): number {
  if (!Array.isArray(messages)) return 0;
  let chars = 0;
  for (const msg of messages) {
    if (!msg || typeof msg !== 'object') continue;
    const content = (msg as { content?: unknown }).content;
    if (typeof content === 'string') {
      chars += content.length;
    } else if (Array.isArray(content)) {
      for (const part of content) {
        if (part && typeof part === 'object') {
          const text = (part as { text?: unknown }).text;
          if (typeof text === 'string') chars += text.length;
          else chars += 256;
        }
      }
    }
  }
  return Math.max(1, Math.ceil(chars / 4));
}

export function registerAiLeaseProxyRoutes(
  app: FastifyInstance,
  deps: { db: QueryableDb; config: AiApiConfig; fetchImpl?: typeof fetch }
): void {
  const { db, config } = deps;
  const fetchFn = deps.fetchImpl ?? globalThis.fetch.bind(globalThis);

  app.get(
    '/api/v1/internal/ai/proxy/v1/models',
    { schema: { hide: true } },
    async (request, reply) => {
      if (isShortCredentialBearer(request.headers.authorization)) {
        return handleShortTokenModelsList(db, config, request, reply);
      }
      const m = /^Bearer\s+(.+)$/i.exec((request.headers.authorization ?? '').trim());
      const lease = m?.[1] ? await authenticateAiLeaseToken(db, m[1].trim()) : null;
      if (
        !lease ||
        lease.status !== 'active' ||
        new Date(lease.expiresAt).getTime() <= Date.now() ||
        new Date(lease.accessTokenExpiresAt).getTime() <= Date.now()
      ) {
        return sendOpenAiError(reply, 401, 'invalid_api_key', 'Invalid or expired AI lease token');
      }
      const models = Array.from(
        new Set(
          [
            lease.connectionSnapshot.model,
            lease.connectionSnapshot.visualModel,
            lease.connectionSnapshot.reasoningModel,
          ].filter((x): x is string => Boolean(x))
        )
      );
      return reply.code(200).send({
        object: 'list',
        data: models.map((id) => ({ id, object: 'model', owned_by: lease.connectionSnapshot.provider })),
      });
    }
  );

  app.post(
    '/api/v1/internal/ai/proxy/v1/chat/completions',
    { schema: { hide: true } },
    async (request, reply) => {
      const startedAt = Date.now();
      if (request.headers.origin) {
        return sendOpenAiError(reply, 403, 'forbidden_origin', 'Browser origin forbidden on internal proxy');
      }
      if (isShortCredentialBearer(request.headers.authorization)) {
        return handleShortTokenChatCompletion({
          db,
          config,
          fetchFn,
          request,
          reply,
          startedAt,
        });
      }
      const m = /^Bearer\s+(.+)$/i.exec((request.headers.authorization ?? '').trim());
      const lease = m?.[1] ? await authenticateAiLeaseToken(db, m[1].trim()) : null;
      if (!lease) {
        return sendOpenAiError(reply, 401, 'invalid_api_key', 'Invalid AI lease token');
      }
      if (lease.status !== 'active' || new Date(lease.expiresAt).getTime() <= Date.now()) {
        return sendOpenAiError(reply, 401, 'lease_expired', 'AI lease has expired or completed');
      }
      if (new Date(lease.accessTokenExpiresAt).getTime() <= Date.now()) {
        return sendOpenAiError(
          reply,
          401,
          'lease_token_expired',
          'Short-lived AI lease access token has expired; renew via /leases/:leaseId/renew'
        );
      }

      const policy = await getAiAppPolicy(db, lease.callerAppId);
      if (!policy.enabled) {
        return sendOpenAiError(reply, 403, 'app_disabled', `AI access is disabled for ${lease.callerAppId}`);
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

      const effectiveSettings: DecryptedAiModelSettings =
        lease.connectionSnapshot &&
        settings.connectionId === lease.connectionSnapshot.connectionId
          ? {
              ...settings,
              model: lease.connectionSnapshot.model || settings.model,
              visualModel: lease.connectionSnapshot.visualModel || settings.visualModel,
              reasoningModel:
                lease.connectionSnapshot.reasoningModel !== undefined
                  ? lease.connectionSnapshot.reasoningModel
                  : settings.reasoningModel,
              supportsVision: lease.connectionSnapshot.supportsVision,
            }
          : settings;

      const rawBody =
        request.body && typeof request.body === 'object'
          ? ({ ...(request.body as Record<string, unknown>) } as Record<string, unknown>)
          : {};
      const requestedModel = typeof rawBody.model === 'string' ? rawBody.model.trim() : undefined;
      const target = pickProxyTarget(effectiveSettings, requestedModel, rawBody.messages);
      if (!target) {
        return sendOpenAiError(
          reply,
          400,
          'model_not_allowed',
          `Model "${requestedModel}" is not authorized under this AI lease`
        );
      }
      if (!policy.allowedRoles.includes(target.role)) {
        return sendOpenAiError(
          reply,
          403,
          'role_not_allowed',
          `Role "${target.role}" is disabled for ${lease.callerAppId}`
        );
      }

      if (policy.dailyTokenLimit > 0) {
        const usedToday = await queryDailyTokensUsed(db, lease.callerAppId);
        if (usedToday >= policy.dailyTokenLimit) {
          return sendOpenAiError(reply, 429, 'budget_exhausted', '已达到该应用今日累计 Token 配额上限');
        }
      }

      // Atomically reserve 1 model call slot in PostgreSQL before dispatching upstream fetch
      const reservation = await reserveAiLeaseModelCall(db, lease);
      if (!reservation.ok) {
        await recordAiUsage(db, {
          callerAppId: lease.callerAppId,
          leaseId: lease.id,
          actorUserId: lease.actorUserId,
          actorLogin: lease.actorLogin,
          correlationId: lease.externalRef,
          model: target.model,
          role: target.role,
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          durationMs: Date.now() - startedAt,
          outcome: 'budget_blocked',
          errorCode: 'AI_BUDGET_EXHAUSTED',
        });
        return sendOpenAiError(reply, 429, 'budget_exhausted', reservation.reason);
      }

      rawBody.model = target.model;
      const isStream = rawBody.stream === true;
      if (isStream) {
        const existingStreamOpts =
          typeof rawBody.stream_options === 'object' && rawBody.stream_options !== null
            ? (rawBody.stream_options as Record<string, unknown>)
            : {};
        rawBody.stream_options = { ...existingStreamOpts, include_usage: true };
      }

      await assertSafeOutboundModelUrl(target.baseUrl, config.allowedModelOrigins);

      const clientAbort = new AbortController();
      const onSocketClose = () => {
        if (!reply.raw.writableEnded) {
          clientAbort.abort();
        }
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
          callerAppId: lease.callerAppId,
          leaseId: lease.id,
          actorUserId: lease.actorUserId,
          actorLogin: lease.actorLogin,
          correlationId: lease.externalRef,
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
          callerAppId: lease.callerAppId,
          leaseId: lease.id,
          actorUserId: lease.actorUserId,
          actorLogin: lease.actorLogin,
          correlationId: lease.externalRef,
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
        let parsed: unknown = null;
        try {
          parsed = JSON.parse(jsonText);
        } catch {
          parsed = null;
        }
        const usage = extractUsageFromOpenAiPayload(parsed) ?? {
          inputTokens: estimatePromptTokens(rawBody.messages),
          outputTokens: Math.max(1, Math.ceil(jsonText.length / 16)),
          totalTokens: estimatePromptTokens(rawBody.messages) + Math.max(1, Math.ceil(jsonText.length / 16)),
        };
        await addAiLeaseTokens(db, lease.id, usage);
        await recordAiUsage(db, {
          callerAppId: lease.callerAppId,
          leaseId: lease.id,
          actorUserId: lease.actorUserId,
          actorLogin: lease.actorLogin,
          correlationId: lease.externalRef,
          model: target.model,
          role: target.role,
          ...usage,
          durationMs: Date.now() - startedAt,
          outcome: 'success',
        });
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
                const obj = JSON.parse(data);
                deltaChars += extractDeltaCharCount(obj);
                const u = extractUsageFromOpenAiPayload(obj);
                if (u) observedUsage = u;
              } catch {
                // Ignore partial/non-JSON comment lines
              }
            }
          }
        }
      } catch {
        // Client disconnect or stream abort
      } finally {
        request.raw.off('close', onSocketClose);
        reader?.releaseLock();
        if (!reply.raw.writableEnded) {
          reply.raw.end();
        }
      }

      const fallbackInput = estimatePromptTokens(rawBody.messages);
      const fallbackOutput = Math.ceil(deltaChars / 4);
      const finalUsage = observedUsage ?? {
        inputTokens: fallbackInput,
        outputTokens: fallbackOutput,
        totalTokens: fallbackInput + fallbackOutput,
      };
      await addAiLeaseTokens(db, lease.id, finalUsage).catch(() => {});
      await recordAiUsage(db, {
        callerAppId: lease.callerAppId,
        leaseId: lease.id,
        actorUserId: lease.actorUserId,
        actorLogin: lease.actorLogin,
        correlationId: lease.externalRef,
        model: target.model,
        role: target.role,
        ...finalUsage,
        durationMs: Date.now() - startedAt,
        outcome: 'success',
      }).catch(() => {});
      return;
    }
  );
}
