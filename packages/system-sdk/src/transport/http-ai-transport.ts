import {
  AiAgentsListResponseSchema,
  AiAppQuotaSummarySchema,
  AiBridgeCompletionInputSchema,
  AiCompletionResponseSchema,
  AiStreamEventSchema,
  type AiAgentSummary,
  type AiAppQuotaSummary,
  type AiBridgeCompletionInput,
  type AiCompletionResponse,
  type AiStreamEvent,
} from '@swhi/system-contracts';
import { WorkspaceSdkError } from '../errors.js';

export interface AiHttpTransportOptions {
  /** Same-origin BFF AI bridge base path (default `/api/v1/ai-bridge`). */
  baseUrl?: string;
  getCsrfToken?: () => string | null | undefined;
  fetchImpl?: typeof fetch;
}

export interface AiStreamCallOptions {
  onEvent: (event: AiStreamEvent) => void;
  signal?: AbortSignal;
}

export interface AiBridgeClient {
  generate(
    input: AiBridgeCompletionInput,
    options?: { signal?: AbortSignal }
  ): Promise<AiCompletionResponse>;
  stream(
    input: AiBridgeCompletionInput,
    options: AiStreamCallOptions
  ): Promise<AiCompletionResponse>;
  listAgents(): Promise<AiAgentSummary[]>;
  getQuotaSummary(): Promise<AiAppQuotaSummary>;
}

function parseBridgeError(status: number, parsed: unknown): WorkspaceSdkError {
  const errObj =
    parsed &&
    typeof parsed === 'object' &&
    'error' in parsed &&
    parsed.error &&
    typeof parsed.error === 'object'
      ? (parsed.error as Record<string, unknown>)
      : null;
  const codeRaw = typeof errObj?.code === 'string' ? errObj.code : '';
  const message =
    typeof errObj?.message === 'string'
      ? errObj.message
      : `AI bridge request failed with HTTP ${status}`;

  if (status === 401 || status === 423) {
    return new WorkspaceSdkError('UNAUTHORIZED', message);
  }
  if (status === 403 || codeRaw === 'AI_APP_DISABLED' || codeRaw === 'AI_CAPABILITY_DENIED') {
    return new WorkspaceSdkError('CAPABILITY_DENIED', message);
  }
  if (status === 400 || codeRaw === 'AI_INVALID_REQUEST') {
    return new WorkspaceSdkError('INVALID_ARGUMENT', message);
  }
  if (status === 429 || codeRaw === 'AI_BUDGET_EXHAUSTED') {
    return new WorkspaceSdkError('RATE_LIMITED', message);
  }
  if (status === 503 && codeRaw === 'AI_NOT_CONFIGURED') {
    return new WorkspaceSdkError('NOT_SUPPORTED', message);
  }
  return new WorkspaceSdkError('INTERNAL', message);
}

export function parseSseStreamChunk(
  buffer: string,
  onDataLine: (jsonText: string) => void
): string {
  const normalized = buffer.replace(/\r\n/g, '\n');
  let start = 0;
  while (true) {
    const boundary = normalized.indexOf('\n\n', start);
    if (boundary === -1) break;
    const frame = normalized.slice(start, boundary);
    start = boundary + 2;
    const dataLines: string[] = [];
    for (const line of frame.split('\n')) {
      if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (dataLines.length > 0) {
      const joined = dataLines.join('\n').trim();
      if (joined && joined !== '[DONE]') {
        onDataLine(joined);
      }
    }
  }
  return normalized.slice(start);
}

export function createAiBridgeClient(options: AiHttpTransportOptions = {}): AiBridgeClient {
  const baseUrl = (options.baseUrl ?? '/api/v1/ai-bridge').replace(/\/+$/, '');
  const fetchFn = options.fetchImpl ?? globalThis.fetch.bind(globalThis);

  function buildHeaders(method: 'GET' | 'POST', accept = 'application/json'): Record<string, string> {
    const headers: Record<string, string> = { Accept: accept };
    if (method === 'POST') {
      headers['Content-Type'] = 'application/json';
      const csrf = options.getCsrfToken?.();
      if (csrf) headers['X-CSRF-Token'] = csrf;
    }
    return headers;
  }

  async function requestJson<T>(
    path: string,
    init: { method: 'GET' | 'POST'; body?: unknown; signal?: AbortSignal },
    parser: { parse(data: unknown): T }
  ): Promise<T> {
    const res = await fetchFn(`${baseUrl}${path}`, {
      method: init.method,
      credentials: 'include',
      headers: buildHeaders(init.method),
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      ...(init.signal ? { signal: init.signal } : {}),
    });

    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }

    if (!res.ok) {
      throw parseBridgeError(res.status, parsed);
    }
    return parser.parse(parsed);
  }

  return {
    async generate(rawInput, callOptions) {
      const parsed = AiBridgeCompletionInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        throw new WorkspaceSdkError(
          'INVALID_ARGUMENT',
          parsed.error.issues[0]?.message ?? 'Invalid AI completion input'
        );
      }
      return requestJson(
        '/completions',
        { method: 'POST', body: parsed.data, signal: callOptions?.signal },
        AiCompletionResponseSchema
      );
    },

    async stream(rawInput, callOptions) {
      const parsed = AiBridgeCompletionInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        throw new WorkspaceSdkError(
          'INVALID_ARGUMENT',
          parsed.error.issues[0]?.message ?? 'Invalid AI stream input'
        );
      }
      const res = await fetchFn(`${baseUrl}/stream`, {
        method: 'POST',
        credentials: 'include',
        headers: buildHeaders('POST', 'text/event-stream'),
        body: JSON.stringify(parsed.data),
        ...(callOptions.signal ? { signal: callOptions.signal } : {}),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        let errJson: unknown = null;
        try {
          errJson = text ? JSON.parse(text) : null;
        } catch {
          errJson = null;
        }
        throw parseBridgeError(res.status, errJson);
      }

      if (!res.body) {
        throw new WorkspaceSdkError('INTERNAL', 'AI stream response body is empty');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finalResponse: AiCompletionResponse | null = null;
      let streamError: WorkspaceSdkError | null = null;

      const handleEventJson = (jsonText: string) => {
        let obj: unknown;
        try {
          obj = JSON.parse(jsonText);
        } catch {
          return;
        }
        const evParsed = AiStreamEventSchema.safeParse(obj);
        if (!evParsed.success) return;
        const ev = evParsed.data;
        callOptions.onEvent(ev);
        if (ev.type === 'done') {
          finalResponse = ev.response;
        } else if (ev.type === 'error') {
          streamError = new WorkspaceSdkError(
            ev.code === 'AI_BUDGET_EXHAUSTED' ? 'RATE_LIMITED' : 'INTERNAL',
            ev.message
          );
        }
      };

      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          buffer = parseSseStreamChunk(buffer, handleEventJson);
        }
        buffer += decoder.decode();
        if (buffer.trim()) {
          parseSseStreamChunk(`${buffer}\n\n`, handleEventJson);
        }
      } finally {
        reader.releaseLock();
      }

      if (streamError) throw streamError;
      if (!finalResponse) {
        throw new WorkspaceSdkError('INTERNAL', 'AI stream terminated before final completion');
      }
      return finalResponse;
    },

    async listAgents() {
      const res = await requestJson('/agents', { method: 'GET' }, AiAgentsListResponseSchema);
      return res.items;
    },

    async getQuotaSummary() {
      return requestJson('/quota', { method: 'GET' }, AiAppQuotaSummarySchema);
    },
  };
}
