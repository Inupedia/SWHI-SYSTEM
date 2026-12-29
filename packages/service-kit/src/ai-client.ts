import {
  AiAgentRunResponseSchema,
  AiAgentsListResponseSchema,
  AiAgentStreamEventSchema,
  AiCompleteLeaseRequestSchema,
  AiCompletionResponseSchema,
  AiCreateLeaseRequestSchema,
  AiInternalAgentRunRequestSchema,
  AiInternalCompletionRequestSchema,
  AiLeaseResponseSchema,
  AiServiceStatusResponseSchema,
  AiStreamEventSchema,
  AiTopupLeaseRequestSchema,
  SpotlightAiIntentRequestSchema,
  SpotlightAiIntentResponseSchema,
  type AiAgentRunResponse,
  type AiAgentStreamEvent,
  type AiAgentSummary,
  type AiCallerId,
  type AiCompleteLeaseRequest,
  type AiCompletionResponse,
  type AiCreateLeaseRequest,
  type AiInternalAgentRunRequest,
  type AiInternalCompletionRequest,
  type AiLeaseResponse,
  type AiServiceStatusResponse,
  type AiStreamEvent,
  type AiTopupLeaseRequest,
  type SpotlightAiIntentRequest,
  type SpotlightAiIntentResponse,
} from '@swhi/system-contracts';

import {
  INTERNAL_ACTOR_ASSERTION_HEADER,
  INTERNAL_BUSINESS_SESSION_HEADER,
} from './service-caller.js';

export interface AiActorProofHeaders {
  readonly actorAssertion?: string;
  readonly platformBusinessSessionId?: string;
}

export class AiInternalClientError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly retryable: boolean;

  constructor(init: { statusCode: number; code: string; message: string; retryable?: boolean }) {
    super(init.message);
    this.name = 'AiInternalClientError';
    this.statusCode = init.statusCode;
    this.code = init.code;
    this.retryable = init.retryable ?? (init.statusCode === 429 || init.statusCode >= 500);
  }
}

export interface AiInternalClientConfig {
  aiApiInternalUrl: string;
  internalToken: string;
  callerAppId: AiCallerId;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface AiInternalClient {
  getStatus(options?: { signal?: AbortSignal }): Promise<AiServiceStatusResponse>;
  listAgents?(options?: { signal?: AbortSignal }): Promise<AiAgentSummary[]>;
  createLease(
    input: Omit<AiCreateLeaseRequest, 'callerAppId'>,
    options?: { signal?: AbortSignal }
  ): Promise<AiLeaseResponse>;
  topupLease(
    leaseId: string,
    input: AiTopupLeaseRequest,
    options?: { signal?: AbortSignal }
  ): Promise<AiLeaseResponse>;
  completeLease(
    leaseId: string,
    input: AiCompleteLeaseRequest,
    options?: { signal?: AbortSignal }
  ): Promise<void>;
  complete(
    input: Omit<AiInternalCompletionRequest, 'callerAppId'>,
    options?: { signal?: AbortSignal }
  ): Promise<AiCompletionResponse>;
  stream(
    input: Omit<AiInternalCompletionRequest, 'callerAppId'>,
    options: { onEvent: (event: AiStreamEvent) => void; signal?: AbortSignal }
  ): Promise<AiCompletionResponse>;
  resolveSpotlightIntent(
    input: SpotlightAiIntentRequest & { actorUserId: string; actorLogin?: string },
    options?: { signal?: AbortSignal }
  ): Promise<SpotlightAiIntentResponse>;
  runAgent(
    input: Omit<AiInternalAgentRunRequest, 'callerAppId'>,
    options?: { signal?: AbortSignal; actorProof?: AiActorProofHeaders }
  ): Promise<AiAgentRunResponse>;
  streamAgent(
    input: Omit<AiInternalAgentRunRequest, 'callerAppId'>,
    options: {
      onEvent: (event: AiAgentStreamEvent) => void;
      signal?: AbortSignal;
      actorProof?: AiActorProofHeaders;
    }
  ): Promise<AiAgentRunResponse>;
}

function parseSseFrames(buffer: string, onFrame: (data: string) => void): string {
  const normalized = buffer.replace(/\r\n/g, '\n');
  let start = 0;
  while (true) {
    const idx = normalized.indexOf('\n\n', start);
    if (idx === -1) break;
    const rawFrame = normalized.slice(start, idx);
    start = idx + 2;
    const lines: string[] = [];
    for (const line of rawFrame.split('\n')) {
      if (line.startsWith('data:')) lines.push(line.slice(5).trimStart());
    }
    if (lines.length > 0) {
      const data = lines.join('\n').trim();
      if (data && data !== '[DONE]') onFrame(data);
    }
  }
  return normalized.slice(start);
}

export function createAiInternalClient(config: AiInternalClientConfig): AiInternalClient {
  const baseUrl = config.aiApiInternalUrl.replace(/\/+$/, '');
  const fetchFn = config.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const defaultTimeoutMs = config.timeoutMs ?? 45_000;

  function buildHeaders(
    accept = 'application/json',
    actorProof?: AiActorProofHeaders
  ): Record<string, string> {
    return {
      Accept: accept,
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.internalToken}`,
      'x-swhi-caller-app': config.callerAppId,
      ...(actorProof?.actorAssertion
        ? { [INTERNAL_ACTOR_ASSERTION_HEADER]: actorProof.actorAssertion }
        : {}),
      ...(actorProof?.platformBusinessSessionId
        ? { [INTERNAL_BUSINESS_SESSION_HEADER]: actorProof.platformBusinessSessionId }
        : {}),
    };
  }

  function decodeError(status: number, text: string): AiInternalClientError {
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    const errObj =
      parsed &&
      typeof parsed === 'object' &&
      'error' in parsed &&
      parsed.error &&
      typeof parsed.error === 'object'
        ? (parsed.error as Record<string, unknown>)
        : null;
    return new AiInternalClientError({
      statusCode: status,
      code: typeof errObj?.code === 'string' ? errObj.code : 'AI_UPSTREAM_UNAVAILABLE',
      message:
        typeof errObj?.message === 'string'
          ? errObj.message
          : `AI internal service returned HTTP ${status}`,
      retryable: typeof errObj?.retryable === 'boolean' ? errObj.retryable : undefined,
    });
  }

  async function requestJson<T>(
    path: string,
    init: {
      method: 'GET' | 'POST';
      body?: unknown;
      signal?: AbortSignal;
      timeoutMs?: number;
      actorProof?: AiActorProofHeaders;
    },
    parser?: { parse(data: unknown): T }
  ): Promise<T> {
    const timeoutSig = AbortSignal.timeout(init.timeoutMs ?? defaultTimeoutMs);
    const signal = init.signal ? AbortSignal.any([init.signal, timeoutSig]) : timeoutSig;
    let res: Response;
    try {
      res = await fetchFn(`${baseUrl}${path}`, {
        method: init.method,
        headers: buildHeaders('application/json', init.actorProof),
        redirect: 'manual',
        ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
        signal,
      });
    } catch (error) {
      throw new AiInternalClientError({
        statusCode: 503,
        code: 'AI_UPSTREAM_UNAVAILABLE',
        message: error instanceof Error ? error.message : 'AI service unreachable',
        retryable: true,
      });
    }

    const text = await res.text();
    if (!res.ok) {
      throw decodeError(res.status, text);
    }
    if (!parser) return undefined as T;
    const parsed = text ? JSON.parse(text) : null;
    return parser.parse(parsed);
  }

  async function requestSseStream<TEvent, TFinal>(params: {
    path: string;
    body: unknown;
    timeoutMs: number;
    signal?: AbortSignal;
    actorProof?: AiActorProofHeaders;
    parseEvent: (raw: unknown) => TEvent | null;
    onEvent: (event: TEvent) => void;
    extractFinal: (event: TEvent) => TFinal | null;
    extractError: (event: TEvent) => { code: string; message: string } | null;
  }): Promise<TFinal> {
    const timeoutSignal = AbortSignal.timeout(params.timeoutMs);
    const effectiveSignal = params.signal
      ? AbortSignal.any([params.signal, timeoutSignal])
      : timeoutSignal;
    let res: Response;
    try {
      res = await fetchFn(`${baseUrl}${params.path}`, {
        method: 'POST',
        headers: buildHeaders('text/event-stream', params.actorProof),
        redirect: 'manual',
        body: JSON.stringify(params.body),
        signal: effectiveSignal,
      });
    } catch (error) {
      if (params.signal?.aborted) {
        throw error instanceof Error
          ? error
          : Object.assign(new Error('AI stream aborted'), { name: 'AbortError' });
      }
      if (timeoutSignal.aborted) {
        throw new AiInternalClientError({
          statusCode: 504,
          code: 'AI_UPSTREAM_TIMEOUT',
          message: 'AI stream timed out',
          retryable: true,
        });
      }
      throw new AiInternalClientError({
        statusCode: 503,
        code: 'AI_UPSTREAM_UNAVAILABLE',
        message: error instanceof Error ? error.message : 'AI stream unreachable',
        retryable: true,
      });
    }

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw decodeError(res.status, text);
    }
    if (!res.body) {
      throw new AiInternalClientError({
        statusCode: 502,
        code: 'AI_UPSTREAM_UNAVAILABLE',
        message: 'AI stream body missing',
      });
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalResponse: TFinal | null = null;
    let streamErr: AiInternalClientError | null = null;

    const handleData = (jsonText: string) => {
      let obj: unknown;
      try {
        obj = JSON.parse(jsonText);
      } catch {
        return;
      }
      const ev = params.parseEvent(obj);
      if (!ev) return;
      params.onEvent(ev);
      const maybeFinal = params.extractFinal(ev);
      if (maybeFinal !== null) {
        finalResponse = maybeFinal;
      }
      const maybeErr = params.extractError(ev);
      if (maybeErr) {
        streamErr = new AiInternalClientError({
          statusCode: maybeErr.code === 'AI_BUDGET_EXHAUSTED' ? 429 : 502,
          code: maybeErr.code,
          message: maybeErr.message,
        });
      }
    };

    try {
      while (true) {
        if (params.signal?.aborted) {
          await reader.cancel().catch(() => {});
          throw Object.assign(new Error('AI stream aborted'), { name: 'AbortError' });
        }
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        buffer = parseSseFrames(buffer, handleData);
      }
      buffer += decoder.decode();
      if (buffer.trim()) {
        parseSseFrames(`${buffer}\n\n`, handleData);
      }
    } catch (error) {
      if (params.signal?.aborted) {
        await reader.cancel().catch(() => {});
        throw error instanceof Error
          ? error
          : Object.assign(new Error('AI stream aborted'), { name: 'AbortError' });
      }
      if (timeoutSignal.aborted) {
        await reader.cancel().catch(() => {});
        throw new AiInternalClientError({
          statusCode: 504,
          code: 'AI_UPSTREAM_TIMEOUT',
          message: 'AI stream timed out',
          retryable: true,
        });
      }
      throw error;
    } finally {
      reader.releaseLock();
    }

    if (streamErr) throw streamErr;
    if (!finalResponse) {
      throw new AiInternalClientError({
        statusCode: 502,
        code: 'AI_UPSTREAM_UNAVAILABLE',
        message: 'AI stream ended without final completion frame',
      });
    }
    return finalResponse;
  }

  return {
    async getStatus(options) {
      const qs = new URLSearchParams({ callerAppId: config.callerAppId });
      return requestJson(
        `/api/v1/internal/ai/status?${qs.toString()}`,
        { method: 'GET', signal: options?.signal, timeoutMs: 8_000 },
        AiServiceStatusResponseSchema
      );
    },

    async listAgents(options) {
      const qs = new URLSearchParams({ callerAppId: config.callerAppId });
      const res = await requestJson(
        `/api/v1/internal/ai/agents?${qs.toString()}`,
        { method: 'GET', signal: options?.signal, timeoutMs: 8_000 },
        AiAgentsListResponseSchema
      );
      return res.items;
    },

    async createLease(input, options) {
      const payload = AiCreateLeaseRequestSchema.parse({
        ...input,
        callerAppId: config.callerAppId,
      });
      return requestJson(
        '/api/v1/internal/ai/leases',
        { method: 'POST', body: payload, signal: options?.signal, timeoutMs: 10_000 },
        AiLeaseResponseSchema
      );
    },

    async topupLease(leaseId, input, options) {
      const payload = AiTopupLeaseRequestSchema.parse(input);
      return requestJson(
        `/api/v1/internal/ai/leases/${encodeURIComponent(leaseId)}/topup`,
        { method: 'POST', body: payload, signal: options?.signal, timeoutMs: 10_000 },
        AiLeaseResponseSchema
      );
    },

    async completeLease(leaseId, input, options) {
      const payload = AiCompleteLeaseRequestSchema.parse(input);
      await requestJson(`/api/v1/internal/ai/leases/${encodeURIComponent(leaseId)}/complete`, {
        method: 'POST',
        body: payload,
        signal: options?.signal,
        timeoutMs: 10_000,
      });
    },

    async complete(input, options) {
      const payload = AiInternalCompletionRequestSchema.parse({
        ...input,
        callerAppId: config.callerAppId,
      });
      return requestJson(
        '/api/v1/internal/ai/completions',
        { method: 'POST', body: payload, signal: options?.signal },
        AiCompletionResponseSchema
      );
    },

    async stream(input, options) {
      const payload = AiInternalCompletionRequestSchema.parse({
        ...input,
        callerAppId: config.callerAppId,
      });
      return requestSseStream<AiStreamEvent, AiCompletionResponse>({
        path: '/api/v1/internal/ai/stream',
        body: payload,
        timeoutMs: 120_000,
        signal: options.signal,
        parseEvent: (raw) => {
          const parsed = AiStreamEventSchema.safeParse(raw);
          return parsed.success ? parsed.data : null;
        },
        onEvent: options.onEvent,
        extractFinal: (ev) => (ev.type === 'done' ? ev.response : null),
        extractError: (ev) => (ev.type === 'error' ? { code: ev.code, message: ev.message } : null),
      });
    },

    async resolveSpotlightIntent(input, options) {
      const parsedReq = SpotlightAiIntentRequestSchema.parse({
        query: input.query,
        activeContext: input.activeContext,
        availableActions: input.availableActions,
      });
      return requestJson(
        '/api/v1/internal/ai/spotlight-intent',
        {
          method: 'POST',
          body: {
            ...parsedReq,
            callerAppId: config.callerAppId,
            actorUserId: input.actorUserId,
            actorLogin: input.actorLogin,
          },
          signal: options?.signal,
          timeoutMs: 25_000,
        },
        SpotlightAiIntentResponseSchema
      );
    },

    async runAgent(input, options) {
      const payload = AiInternalAgentRunRequestSchema.parse({
        ...input,
        callerAppId: config.callerAppId,
      });
      return requestJson(
        '/api/v1/internal/ai/agent/run',
        {
          method: 'POST',
          body: payload,
          signal: options?.signal,
          timeoutMs: 90_000,
          actorProof: options?.actorProof,
        },
        AiAgentRunResponseSchema
      );
    },

    async streamAgent(input, options) {
      const payload = AiInternalAgentRunRequestSchema.parse({
        ...input,
        callerAppId: config.callerAppId,
      });
      return requestSseStream<AiAgentStreamEvent, AiAgentRunResponse>({
        path: '/api/v1/internal/ai/agent/stream',
        body: payload,
        timeoutMs: 150_000,
        signal: options.signal,
        actorProof: options.actorProof,
        parseEvent: (raw) => {
          const parsed = AiAgentStreamEventSchema.safeParse(raw);
          return parsed.success ? parsed.data : null;
        },
        onEvent: options.onEvent,
        extractFinal: (ev) => (ev.type === 'done' ? ev.response : null),
        extractError: (ev) => (ev.type === 'error' ? { code: ev.code, message: ev.message } : null),
      });
    },
  };
}
