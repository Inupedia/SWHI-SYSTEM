import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  AiBridgeCompletionInputSchema,
  type AiCallerId,
  type AiStreamEvent,
} from '@swhi/system-contracts';
import {
  AiInternalClientError,
  createAiInternalClient,
  type AiInternalClient,
} from './ai-client.js';
import { sendApiError } from './http.js';

export interface AiBridgeAuthenticatedActor {
  readonly userId: string;
  readonly login: string;
}

export interface RegisterAppAiBridgeRoutesOptions {
  /** Consumer application ID registered in `ai_app_policies` (e.g. `archive.management`). */
  readonly callerAppId: AiCallerId;
  /** Route prefix matching `createAiBridgeClient({ baseUrl })` (default `/api/v1/ai-bridge`). */
  readonly basePath?: string;
  /** Pre-configured internal AI client or connection parameters to `services/ai-api`. */
  readonly aiClient?: AiInternalClient;
  readonly aiApiInternalUrl?: string;
  readonly aiInternalToken?: string;
  readonly fetchImpl?: typeof fetch;
  /**
   * Authenticates the current browser request (session cookie + unlocked state + CSRF on POST).
   * Must send an error reply and return `null` when unauthorized.
   */
  readonly authenticateRequest: (
    request: FastifyRequest,
    reply: FastifyReply,
    options: { requireCsrf: boolean }
  ) => Promise<AiBridgeAuthenticatedActor | null>;
}

/**
 * Mounts the standard `/api/v1/ai-bridge/*` BFF endpoints (`completions`, `stream`, `agents`, `quota`)
 * for business applications acting as **Model Consumers** via `@swhi/system-sdk`'s `createAiBridgeClient()`.
 */
export function registerAppAiBridgeRoutes(
  app: FastifyInstance,
  options: RegisterAppAiBridgeRoutesOptions
): void {
  const basePath = (options.basePath ?? '/api/v1/ai-bridge').replace(/\/+$/, '');
  const client =
    options.aiClient ??
    (options.aiApiInternalUrl && options.aiInternalToken
      ? createAiInternalClient({
          aiApiInternalUrl: options.aiApiInternalUrl,
          internalToken: options.aiInternalToken,
          callerAppId: options.callerAppId,
          fetchImpl: options.fetchImpl,
        })
      : null);

  function ensureClient(request: FastifyRequest, reply: FastifyReply): AiInternalClient | null {
    if (!client) {
      sendApiError(reply, 503, 'AI_NOT_CONFIGURED', 'AI 中心内部服务尚未连接', request.id);
      return null;
    }
    return client;
  }

  function forwardAiError(request: FastifyRequest, reply: FastifyReply, error: unknown) {
    if (error instanceof AiInternalClientError) {
      const status =
        error.code === 'AI_BUDGET_EXHAUSTED'
          ? 429
          : error.statusCode >= 400 && error.statusCode < 600
            ? error.statusCode
            : 502;
      return sendApiError(reply, status, error.code, error.message, request.id);
    }
    return sendApiError(reply, 502, 'AI_UPSTREAM_UNAVAILABLE', '统一模型推理服务暂不可用', request.id);
  }

  const hiddenSchema = { hide: true } as Record<string, unknown>;

  app.get(`${basePath}/agents`, { schema: hiddenSchema }, async (request, reply) => {
    const actor = await options.authenticateRequest(request, reply, { requireCsrf: false });
    if (!actor) return reply;
    const ai = ensureClient(request, reply);
    if (!ai || typeof ai.listAgents !== 'function') {
      if (ai) return reply.code(200).send({ items: [] });
      return reply;
    }
    try {
      const items = await ai.listAgents();
      return reply.code(200).send({ items });
    } catch (error) {
      return forwardAiError(request, reply, error);
    }
  });

  app.get(`${basePath}/quota`, { schema: hiddenSchema }, async (request, reply) => {
    const actor = await options.authenticateRequest(request, reply, { requireCsrf: false });
    if (!actor) return reply;
    const ai = ensureClient(request, reply);
    if (!ai) return reply;
    try {
      const status = await ai.getStatus();
      return reply.code(200).send({
        appId: options.callerAppId,
        enabled: status.appEnabled,
        dailyTokensUsed: status.dailyTokensUsed,
        dailyTokenLimit: status.dailyTokenLimit,
        maxTokensPerTask: status.policy?.maxTokens ?? 0,
        maxModelCallsPerTask: status.policy?.maxModelCalls ?? 0,
      });
    } catch (error) {
      return forwardAiError(request, reply, error);
    }
  });

  app.post(`${basePath}/completions`, { schema: hiddenSchema }, async (request, reply) => {
    const actor = await options.authenticateRequest(request, reply, { requireCsrf: true });
    if (!actor) return reply;
    const ai = ensureClient(request, reply);
    if (!ai) return reply;

    const parsed = AiBridgeCompletionInputSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendApiError(
        reply,
        400,
        'AI_INVALID_REQUEST',
        parsed.error.issues[0]?.message ?? 'AI 请求参数格式无效',
        request.id
      );
    }
    try {
      const res = await ai.complete({
        ...parsed.data,
        actorUserId: actor.userId,
        actorLogin: actor.login,
      });
      return reply.code(200).send(res);
    } catch (error) {
      return forwardAiError(request, reply, error);
    }
  });

  app.post(`${basePath}/stream`, { schema: hiddenSchema }, async (request, reply) => {
    const actor = await options.authenticateRequest(request, reply, { requireCsrf: true });
    if (!actor) return reply;
    const ai = ensureClient(request, reply);
    if (!ai) return reply;

    const parsed = AiBridgeCompletionInputSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendApiError(
        reply,
        400,
        'AI_INVALID_REQUEST',
        parsed.error.issues[0]?.message ?? 'AI 流式请求参数格式无效',
        request.id
      );
    }

    reply.hijack();
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    const controller = new AbortController();
    const onClose = () => {
      if (!reply.raw.writableFinished) controller.abort();
    };
    reply.raw.once('close', onClose);

    const writeEvent = (ev: AiStreamEvent) => {
      if (!reply.raw.writableEnded && !controller.signal.aborted) {
        reply.raw.write(`data: ${JSON.stringify(ev)}\n\n`);
      }
    };

    try {
      await ai.stream(
        {
          ...parsed.data,
          actorUserId: actor.userId,
          actorLogin: actor.login,
        },
        {
          signal: controller.signal,
          onEvent: writeEvent,
        }
      );
    } catch (error) {
      if (!controller.signal.aborted) {
        const code = error instanceof AiInternalClientError ? error.code : 'AI_UPSTREAM_UNAVAILABLE';
        const message = error instanceof Error ? error.message : '流式生成中断';
        writeEvent({ type: 'error', code, message });
      }
    } finally {
      reply.raw.off('close', onClose);
      if (!reply.raw.writableEnded) reply.raw.end();
    }
  });
}
