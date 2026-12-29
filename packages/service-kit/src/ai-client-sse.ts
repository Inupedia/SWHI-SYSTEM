import type { AiActorProofHeaders, AiInternalClientError } from './ai-client.js';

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

export async function executeAiInternalSseStream<TEvent, TFinal>(params: {
  baseUrl: string;
  path: string;
  body: unknown;
  timeoutMs: number;
  signal?: AbortSignal;
  actorProof?: AiActorProofHeaders;
  fetchFn: typeof fetch;
  buildHeaders: (accept: string, actorProof?: AiActorProofHeaders) => Record<string, string>;
  decodeError: (status: number, text: string) => AiInternalClientError;
  makeError: (init: {
    statusCode: number;
    code: string;
    message: string;
    retryable?: boolean;
  }) => AiInternalClientError;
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
    res = await params.fetchFn(`${params.baseUrl}${params.path}`, {
      method: 'POST',
      headers: params.buildHeaders('text/event-stream', params.actorProof),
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
      throw params.makeError({
        statusCode: 504,
        code: 'AI_UPSTREAM_TIMEOUT',
        message: 'AI stream timed out',
        retryable: true,
      });
    }
    throw params.makeError({
      statusCode: 503,
      code: 'AI_UPSTREAM_UNAVAILABLE',
      message: error instanceof Error ? error.message : 'AI stream unreachable',
      retryable: true,
    });
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw params.decodeError(res.status, text);
  }
  if (!res.body) {
    throw params.makeError({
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
    if (maybeFinal !== null) finalResponse = maybeFinal;
    const maybeErr = params.extractError(ev);
    if (maybeErr) {
      streamErr = params.makeError({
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
      throw params.makeError({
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
    throw params.makeError({
      statusCode: 502,
      code: 'AI_UPSTREAM_UNAVAILABLE',
      message: 'AI stream ended without final completion frame',
    });
  }
  return finalResponse;
}
