import { Readable, Transform } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { requireBusinessSession, sendError, sha256Hex } from '../auth/session.js';
import {
  DEFAULT_ENTERPRISE_MAX_UPLOAD_BYTES,
  DEFAULT_ENTERPRISE_REQUEST_TIMEOUT_MS,
  DEFAULT_ENTERPRISE_STREAM_TIMEOUT_MS,
  type ProductionApiConfig,
} from '../config/env.js';
import { parseJsonWithSafeInt64 } from './json-int64.js';
import { parseAndAuthorizeExtRequest } from './policy.js';
import {
  buildForwardRequestHeaders,
  isJsonContentType,
  mapRuoYiErrorCode,
  mapUpstreamHttpStatusError,
  pickSafeResponseHeaders,
} from './ruoyi-adapter.js';
import type { UpstreamTokenCache } from './token-cache.js';
import {
  classifyTraceOutcome,
  type EnterpriseProxyTraceBuffer,
} from './trace-buffer.js';

const MAX_JSON_REQUEST_BYTES = 2 * 1024 * 1024; // 2 MiB
const MAX_FORM_REQUEST_BYTES = 256 * 1024; // 256 KiB
const MAX_JSON_RESPONSE_BYTES = 16 * 1024 * 1024; // 16 MiB

class PayloadTooLargeStreamError extends Error {
  constructor() {
    super('Upload stream exceeded configured maximum size');
    this.name = 'PayloadTooLargeStreamError';
  }
}

class UpstreamTimeoutError extends Error {
  constructor() {
    super('Enterprise upstream request timed out');
    this.name = 'UpstreamTimeoutError';
  }
}

class UpstreamResponseTooLargeError extends Error {
  constructor() {
    super('Enterprise upstream JSON response exceeded maximum allowed size');
    this.name = 'UpstreamResponseTooLargeError';
  }
}

function findErrorCause(err: unknown, predicate: (e: unknown) => boolean): boolean {
  let current: unknown = err;
  for (let depth = 0; depth < 6 && current !== null && current !== undefined; depth += 1) {
    if (predicate(current)) return true;
    if (typeof current === 'object' && 'cause' in current) {
      current = (current as { cause?: unknown }).cause;
    } else {
      break;
    }
  }
  return false;
}

function createByteLimitTransform(maxBytes: number): Transform {
  let received = 0;
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      received += chunk.length;
      if (received > maxBytes) {
        callback(new PayloadTooLargeStreamError());
        return;
      }
      callback(null, chunk);
    },
  });
}

async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) {
    return '';
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          throw new UpstreamResponseTooLargeError();
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength))).toString(
    'utf8'
  );
}

async function drainAndCancelBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // Ignore cancellation errors on closed streams
  }
}

function extractNetworkErrorCode(err: unknown): string | undefined {
  let current: unknown = err;
  for (let depth = 0; depth < 6 && current !== null && current !== undefined; depth += 1) {
    if (typeof current === 'object' && 'code' in current) {
      const code = (current as { code?: unknown }).code;
      if (typeof code === 'string' && code.trim()) {
        return code.trim().slice(0, 64);
      }
    }
    if (typeof current === 'object' && 'cause' in current) {
      current = (current as { cause?: unknown }).cause;
    } else {
      break;
    }
  }
  return undefined;
}

function logUpstreamFailure(
  request: FastifyRequest,
  details: {
    domain?: string;
    method?: string;
    upstreamPath?: string;
    upstreamStatus?: number;
    upstreamCode?: number;
    errorCode: string;
    statusCode: number;
    upstreamMessage: string;
    err?: unknown;
  }
): void {
  const errCode = details.err ? extractNetworkErrorCode(details.err) : undefined;
  request.log.warn(
    {
      ...(details.domain ? { domain: details.domain } : {}),
      ...(details.method ? { method: details.method } : {}),
      ...(details.upstreamPath ? { upstreamPath: details.upstreamPath } : {}),
      ...(details.upstreamStatus !== undefined ? { upstreamStatus: details.upstreamStatus } : {}),
      ...(details.upstreamCode !== undefined ? { upstreamCode: details.upstreamCode } : {}),
      errorCode: details.errorCode,
      statusCode: details.statusCode,
      upstreamMessage: details.upstreamMessage,
      ...(details.err instanceof Error ? { errName: details.err.name } : {}),
      ...(errCode ? { errCode } : {}),
    },
    'Enterprise upstream proxy request failed'
  );
}

async function resolveUpstreamAccessToken(
  request: FastifyRequest,
  reply: FastifyReply,
  platformBusinessSessionId: string,
  sessionTokenHash: string | undefined,
  platformClient: PlatformAuthClient,
  tokenCache: UpstreamTokenCache,
  onFailure?: (details: { statusCode: number; code: string; message: string }) => void
): Promise<string | null> {
  const cached = tokenCache.get(platformBusinessSessionId);
  if (cached) {
    return cached.accessToken;
  }

  if (!platformClient.getBusinessSessionUpstreamToken) {
    const message = 'Enterprise upstream token bridge client is not configured';
    onFailure?.({ statusCode: 503, code: 'UPSTREAM_TOKEN_BRIDGE_UNAVAILABLE', message });
    sendError(
      reply,
      503,
      'UPSTREAM_TOKEN_BRIDGE_UNAVAILABLE',
      message,
      request.id
    );
    return null;
  }

  const tokenResult = await platformClient.getBusinessSessionUpstreamToken(
    platformBusinessSessionId
  );
  if (!tokenResult.ok) {
    tokenCache.deleteBySession(platformBusinessSessionId);
    onFailure?.({
      statusCode: tokenResult.statusCode,
      code: tokenResult.code,
      message: tokenResult.message,
    });
    logUpstreamFailure(request, {
      errorCode: tokenResult.code,
      statusCode: tokenResult.statusCode,
      upstreamMessage: tokenResult.message,
    });
    sendError(reply, tokenResult.statusCode, tokenResult.code, tokenResult.message, request.id);
    return null;
  }

  tokenCache.set(platformBusinessSessionId, {
    accessToken: tokenResult.accessToken,
    expiresAt: tokenResult.expiresAt,
    enterpriseRealm: tokenResult.enterpriseRealm,
    sessionTokenHash,
  });
  return tokenResult.accessToken;
}

/**
 * ADR-023: Controlled enterprise BFF proxy mounted at `/api/v1/ext/*`.
 *
 * Encapsulated in a dedicated Fastify plugin so custom streaming content-type parsers
 * (`multipart/form-data`, `application/octet-stream`, raw `application/json`) never
 * alter the 8 native Production Management routes or their 256 KiB JSON parser / OpenAPI schema.
 */
export async function registerEnterpriseProxyRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: ProductionApiConfig,
  platformClient: PlatformAuthClient,
  tokenCache: UpstreamTokenCache,
  traceBuffer?: EnterpriseProxyTraceBuffer
): Promise<void> {
  await app.register(async (extApp) => {
    // Pass multipart/binary upload bodies directly as Node Readable streams (zero full-body buffering)
    extApp.addContentTypeParser('multipart/form-data', (_request, payload, done) => {
      done(null, payload);
    });
    extApp.addContentTypeParser('application/octet-stream', (_request, payload, done) => {
      done(null, payload);
    });
    // Preserve raw UTF-8 JSON bytes on outbound calls to avoid precision loss or redundant round-tripping
    extApp.addContentTypeParser(
      'application/json',
      { parseAs: 'buffer', bodyLimit: MAX_JSON_REQUEST_BYTES },
      (_request, body, done) => {
        done(null, body);
      }
    );
    extApp.addContentTypeParser(
      'application/x-www-form-urlencoded',
      { parseAs: 'buffer', bodyLimit: MAX_FORM_REQUEST_BYTES },
      (_request, body, done) => {
        done(null, body);
      }
    );

    extApp.route({
      method: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD'],
      url: '/api/v1/ext/*',
      schema: {
        hide: true,
      },
      handler: async (request, reply) => {
        const startedAt = Date.now();
        // 1. Enforce business session + Origin + CSRF + live platform lock/revocation verification
        const session = await requireBusinessSession(request, reply, pool, config, platformClient, {
          forceVerify: true,
          onSessionInvalidated: (platformSessionId) => {
            tokenCache.deleteBySession(platformSessionId);
          },
        });
        if (!session) return;

        // 2. Enforce strict path traversal/SSRF guard + domain/method/prefix allowlist + origin check
        const rawUrl = request.raw.url ?? request.url;
        const recordTrace = (meta: {
          domain: 'pm' | 'system' | 'resource' | 'unknown';
          method: string;
          upstreamPath: string | null;
          forwardedHeaderNames?: string[];
          requestBodyBytes?: number;
          upstreamStatus?: number | null;
          upstreamCode?: number | null;
          statusCode: number;
          errorCode?: string | null;
          upstreamMessage?: string | null;
        }) => {
          if (!traceBuffer) return;
          traceBuffer.record({
            requestId: request.id,
            actorUserId: session.user.id,
            actorLogin: session.user.login,
            domain: meta.domain,
            method: meta.method,
            extPath: rawUrl,
            upstreamPath: meta.upstreamPath,
            forwardedHeaderNames: meta.forwardedHeaderNames ?? [],
            appIdConfigured: Boolean(config.enterprise?.appId),
            clientIdConfigured: Boolean(config.enterprise?.clientId),
            requestBodyBytes: meta.requestBodyBytes ?? 0,
            upstreamStatus: meta.upstreamStatus ?? null,
            upstreamCode: meta.upstreamCode ?? null,
            statusCode: meta.statusCode,
            errorCode: meta.errorCode ?? null,
            upstreamMessage: meta.upstreamMessage ?? null,
            durationMs: Date.now() - startedAt,
            outcome: classifyTraceOutcome(meta.statusCode, meta.errorCode ?? null),
            source: 'proxy',
          });
        };

        const authz = parseAndAuthorizeExtRequest(rawUrl, request.method, config.enterprise);
        if (!authz.ok) {
          recordTrace({
            domain: 'unknown',
            method: request.method.toUpperCase(),
            upstreamPath: null,
            statusCode: authz.statusCode,
            errorCode: authz.code,
            upstreamMessage: authz.message,
          });
          return sendError(reply, authz.statusCode, authz.code, authz.message, request.id);
        }

        const enterprise = config.enterprise!;
        const maxUploadBytes = enterprise.maxUploadBytes ?? DEFAULT_ENTERPRISE_MAX_UPLOAD_BYTES;
        const isStreamUpload = request.body instanceof Readable;

        // Reject oversized uploads immediately when Content-Length is already above the cap
        if (isStreamUpload && typeof request.headers['content-length'] === 'string') {
          const declaredLen = Number(request.headers['content-length'].trim());
          if (Number.isFinite(declaredLen) && declaredLen > maxUploadBytes) {
            recordTrace({
              domain: authz.domain,
              method: authz.method,
              upstreamPath: authz.upstreamPath,
              requestBodyBytes: declaredLen,
              statusCode: 413,
              errorCode: 'PAYLOAD_TOO_LARGE',
              upstreamMessage: 'Upload payload exceeds maximum permitted size',
            });
            return sendError(
              reply,
              413,
              'PAYLOAD_TOO_LARGE',
              'Upload payload exceeds maximum permitted size',
              request.id
            );
          }
        }

        // 3. Acquire enterprise upstream Bearer token via server-to-server bridge (never exposed to browser)
        const rawCookie = request.cookies[config.sessionCookieName];
        const sessionTokenHash = rawCookie ? sha256Hex(rawCookie) : undefined;
        const accessToken = await resolveUpstreamAccessToken(
          request,
          reply,
          session.platformBusinessSessionId,
          sessionTokenHash,
          platformClient,
          tokenCache,
          (errMeta) => {
            recordTrace({
              domain: authz.domain,
              method: authz.method,
              upstreamPath: authz.upstreamPath,
              statusCode: errMeta.statusCode,
              errorCode: errMeta.code,
              upstreamMessage: errMeta.message,
            });
          }
        );
        if (!accessToken) return;

        // 4. Prepare outbound body & allowlisted headers
        const allowsRequestBody = authz.method !== 'GET';
        let fetchBody: RequestInit['body'] | undefined;
        let usesDuplex = false;
        let requestBodyBytes = 0;

        if (allowsRequestBody && isStreamUpload) {
          const declaredLen = Number(request.headers['content-length']);
          requestBodyBytes = Number.isFinite(declaredLen) && declaredLen > 0 ? declaredLen : 0;
          const limiter = createByteLimitTransform(maxUploadBytes);
          const sourceStream = request.body as Readable;
          sourceStream.on('error', (streamErr) => {
            limiter.destroy(streamErr);
          });
          limiter.once('error', () => {
            sourceStream.unpipe(limiter);
          });
          sourceStream.pipe(limiter);
          fetchBody = Readable.toWeb(limiter) as unknown as RequestInit['body'];
          usesDuplex = true;
        } else if (allowsRequestBody && Buffer.isBuffer(request.body) && request.body.length > 0) {
          requestBodyBytes = request.body.byteLength;
          fetchBody = new Uint8Array(
            request.body.buffer,
            request.body.byteOffset,
            request.body.byteLength
          );
        } else if (allowsRequestBody && typeof request.body === 'string' && request.body.length > 0) {
          requestBodyBytes = Buffer.byteLength(request.body, 'utf8');
          fetchBody = request.body;
        }

        const forwardHeaders = buildForwardRequestHeaders({
          incomingHeaders: request.headers,
          accessToken,
          requestId: request.id,
          enterprise,
          hasBody: fetchBody !== undefined,
          includeContentLength: isStreamUpload,
          allowRangeHeader: authz.domain === 'resource' && authz.method === 'GET',
        });
        const forwardedHeaderNames = Object.keys(forwardHeaders);

        // 5. Execute upstream request with redirect: 'manual' and bounded timeout
        const timeoutMs = authz.isStreamingRoute
          ? (enterprise.streamTimeoutMs ?? DEFAULT_ENTERPRISE_STREAM_TIMEOUT_MS)
          : (enterprise.requestTimeoutMs ?? DEFAULT_ENTERPRISE_REQUEST_TIMEOUT_MS);

        const recordForwardOutcome = (meta: {
          upstreamStatus?: number | null;
          upstreamCode?: number | null;
          statusCode: number;
          errorCode?: string | null;
          upstreamMessage?: string | null;
          err?: unknown;
        }) => {
          if (meta.statusCode >= 400) {
            logUpstreamFailure(request, {
              domain: authz.domain,
              method: authz.method,
              upstreamPath: authz.upstreamPath,
              ...(meta.upstreamStatus != null ? { upstreamStatus: meta.upstreamStatus } : {}),
              ...(meta.upstreamCode != null ? { upstreamCode: meta.upstreamCode } : {}),
              errorCode: meta.errorCode ?? 'UPSTREAM_ERROR',
              statusCode: meta.statusCode,
              upstreamMessage: meta.upstreamMessage ?? 'Enterprise upstream proxy request failed',
              ...(meta.err !== undefined ? { err: meta.err } : {}),
            });
          }
          recordTrace({
            domain: authz.domain,
            method: authz.method,
            upstreamPath: authz.upstreamPath,
            forwardedHeaderNames,
            requestBodyBytes,
            upstreamStatus: meta.upstreamStatus ?? null,
            upstreamCode: meta.upstreamCode ?? null,
            statusCode: meta.statusCode,
            errorCode: meta.errorCode ?? null,
            upstreamMessage: meta.upstreamMessage ?? null,
          });
        };

        const controller = new AbortController();
        let timerCleared = false;
        const clearTimeoutSafe = () => {
          if (!timerCleared) {
            timerCleared = true;
            clearTimeout(timer);
          }
        };
        const timer = setTimeout(() => {
          controller.abort(new UpstreamTimeoutError());
        }, timeoutMs);

        let upstreamRes: Response;
        try {
          const fetchInit: RequestInit & { duplex?: 'half' } = {
            method: authz.method,
            headers: forwardHeaders,
            redirect: 'manual',
            signal: controller.signal,
            ...(fetchBody !== undefined ? { body: fetchBody } : {}),
            ...(usesDuplex ? { duplex: 'half' } : {}),
          };
          upstreamRes = await fetch(authz.targetUrl.href, fetchInit);
        } catch (err) {
          clearTimeoutSafe();
          if (findErrorCause(err, (e) => e instanceof PayloadTooLargeStreamError)) {
            recordForwardOutcome({
              statusCode: 413,
              errorCode: 'PAYLOAD_TOO_LARGE',
              upstreamMessage: 'Upload payload exceeds maximum permitted size',
              err,
            });
            return sendError(
              reply,
              413,
              'PAYLOAD_TOO_LARGE',
              'Upload payload exceeds maximum permitted size',
              request.id
            );
          }
          if (
            findErrorCause(
              err,
              (e) =>
                e instanceof UpstreamTimeoutError ||
                (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError'))
            )
          ) {
            recordForwardOutcome({
              errorCode: 'UPSTREAM_TIMEOUT',
              statusCode: 504,
              upstreamMessage: 'Enterprise upstream request timed out',
              err,
            });
            return sendError(
              reply,
              504,
              'UPSTREAM_TIMEOUT',
              'Enterprise upstream request timed out',
              request.id
            );
          }
          recordForwardOutcome({
            errorCode: 'UPSTREAM_UNREACHABLE',
            statusCode: 502,
            upstreamMessage: 'Unable to reach enterprise upstream service',
            err,
          });
          return sendError(
            reply,
            502,
            'UPSTREAM_UNREACHABLE',
            'Unable to reach enterprise upstream service',
            request.id
          );
        }

        // 6. Block any upstream 3xx redirect (SSRF / open-redirect prevention)
        if (upstreamRes.status >= 300 && upstreamRes.status < 400) {
          clearTimeoutSafe();
          await drainAndCancelBody(upstreamRes);
          recordForwardOutcome({
            upstreamStatus: upstreamRes.status,
            upstreamCode: upstreamRes.status,
            errorCode: 'UPSTREAM_REDIRECT_BLOCKED',
            statusCode: 502,
            upstreamMessage: 'Upstream redirect responses are not permitted',
          });
          return sendError(
            reply,
            502,
            'UPSTREAM_REDIRECT_BLOCKED',
            'Upstream redirect responses are not permitted',
            request.id,
            undefined,
            upstreamRes.status
          );
        }

        const upstreamContentType = upstreamRes.headers.get('content-type');
        reply.header('Cache-Control', 'no-store');

        // 7. JSON response path: lossless int64 lexical transform + RuoYi error translation
        if (isJsonContentType(upstreamContentType)) {
          let rawText: string;
          try {
            rawText = await readBoundedText(upstreamRes, MAX_JSON_RESPONSE_BYTES);
          } catch (err) {
            clearTimeoutSafe();
            if (err instanceof UpstreamResponseTooLargeError) {
              recordForwardOutcome({
                upstreamStatus: upstreamRes.status,
                errorCode: 'UPSTREAM_RESPONSE_TOO_LARGE',
                statusCode: 502,
                upstreamMessage: 'Enterprise upstream JSON response exceeded size limit',
                err,
              });
              return sendError(
                reply,
                502,
                'UPSTREAM_RESPONSE_TOO_LARGE',
                'Enterprise upstream JSON response exceeded size limit',
                request.id
              );
            }
            if (
              findErrorCause(
                err,
                (e) =>
                  e instanceof UpstreamTimeoutError ||
                  (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError'))
              )
            ) {
              recordForwardOutcome({
                upstreamStatus: upstreamRes.status,
                errorCode: 'UPSTREAM_TIMEOUT',
                statusCode: 504,
                upstreamMessage: 'Enterprise upstream response timed out',
                err,
              });
              return sendError(
                reply,
                504,
                'UPSTREAM_TIMEOUT',
                'Enterprise upstream response timed out',
                request.id
              );
            }
            recordForwardOutcome({
              upstreamStatus: upstreamRes.status,
              errorCode: 'UPSTREAM_READ_ERROR',
              statusCode: 502,
              upstreamMessage: 'Failed to read enterprise upstream response',
              err,
            });
            return sendError(
              reply,
              502,
              'UPSTREAM_READ_ERROR',
              'Failed to read enterprise upstream response',
              request.id
            );
          } finally {
            clearTimeoutSafe();
          }

          let parsed: unknown;
          try {
            parsed = rawText.trim() ? parseJsonWithSafeInt64(rawText) : null;
          } catch {
            if (!upstreamRes.ok) {
              const mappedHttp = mapUpstreamHttpStatusError(upstreamRes.status);
              if (mappedHttp.evictToken) {
                tokenCache.deleteBySession(session.platformBusinessSessionId);
              }
              recordForwardOutcome({
                upstreamStatus: upstreamRes.status,
                upstreamCode: mappedHttp.upstreamCode,
                errorCode: mappedHttp.code,
                statusCode: mappedHttp.statusCode,
                upstreamMessage: mappedHttp.message,
              });
              return sendError(
                reply,
                mappedHttp.statusCode,
                mappedHttp.code,
                mappedHttp.message,
                request.id,
                undefined,
                mappedHttp.upstreamCode
              );
            }
            recordForwardOutcome({
              upstreamStatus: upstreamRes.status,
              errorCode: 'UPSTREAM_INVALID_JSON',
              statusCode: 502,
              upstreamMessage: 'Enterprise upstream returned malformed JSON',
            });
            return sendError(
              reply,
              502,
              'UPSTREAM_INVALID_JSON',
              'Enterprise upstream returned malformed JSON',
              request.id
            );
          }

          const ruoyiObj =
            parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
              ? (parsed as Record<string, unknown>)
              : null;

          // RuoYi business error translation (HTTP 200 + code !== 200, or non-2xx with RuoYi envelope)
          if (ruoyiObj && typeof ruoyiObj.code === 'number' && ruoyiObj.code !== 200) {
            const mapped = mapRuoYiErrorCode(ruoyiObj.code, ruoyiObj.msg ?? ruoyiObj.message);
            if (mapped.evictToken || upstreamRes.status === 401) {
              tokenCache.deleteBySession(session.platformBusinessSessionId);
            }
            recordForwardOutcome({
              upstreamStatus: upstreamRes.status,
              upstreamCode: mapped.upstreamCode,
              errorCode: mapped.code,
              statusCode: mapped.statusCode,
              upstreamMessage: mapped.message,
            });
            return sendError(
              reply,
              mapped.statusCode,
              mapped.code,
              mapped.message,
              request.id,
              undefined,
              mapped.upstreamCode
            );
          }

          if (!upstreamRes.ok) {
            const mappedHttp = mapUpstreamHttpStatusError(
              upstreamRes.status,
              ruoyiObj?.msg ?? ruoyiObj?.message
            );
            if (mappedHttp.evictToken) {
              tokenCache.deleteBySession(session.platformBusinessSessionId);
            }
            recordForwardOutcome({
              upstreamStatus: upstreamRes.status,
              upstreamCode: mappedHttp.upstreamCode,
              errorCode: mappedHttp.code,
              statusCode: mappedHttp.statusCode,
              upstreamMessage: mappedHttp.message,
            });
            return sendError(
              reply,
              mappedHttp.statusCode,
              mappedHttp.code,
              mappedHttp.message,
              request.id,
              undefined,
              mappedHttp.upstreamCode
            );
          }

          recordForwardOutcome({
            upstreamStatus: upstreamRes.status,
            upstreamCode: typeof ruoyiObj?.code === 'number' ? ruoyiObj.code : 200,
            statusCode: upstreamRes.status,
          });
          reply.header('content-type', 'application/json; charset=utf-8');
          return reply.code(upstreamRes.status).send(parsed);
        }

        // 8. Non-JSON error response -> standard SWHI error envelope (strip sensitive upstream headers)
        if (!upstreamRes.ok) {
          clearTimeoutSafe();
          await drainAndCancelBody(upstreamRes);
          const mappedHttp = mapUpstreamHttpStatusError(upstreamRes.status);
          if (mappedHttp.evictToken) {
            tokenCache.deleteBySession(session.platformBusinessSessionId);
          }
          recordForwardOutcome({
            upstreamStatus: upstreamRes.status,
            upstreamCode: mappedHttp.upstreamCode,
            errorCode: mappedHttp.code,
            statusCode: mappedHttp.statusCode,
            upstreamMessage: mappedHttp.message,
          });
          return sendError(
            reply,
            mappedHttp.statusCode,
            mappedHttp.code,
            mappedHttp.message,
            request.id,
            undefined,
            mappedHttp.upstreamCode
          );
        }

        // 9. Non-JSON 2xx binary/file stream response -> true streaming pass-through (zero heap buffering)
        const safeHeaders = pickSafeResponseHeaders(upstreamRes.headers);
        for (const [headerName, headerValue] of Object.entries(safeHeaders)) {
          reply.header(headerName, headerValue);
        }
        reply.header('Cache-Control', 'no-store');
        recordForwardOutcome({
          upstreamStatus: upstreamRes.status,
          statusCode: upstreamRes.status,
        });

        if (!upstreamRes.body) {
          clearTimeoutSafe();
          return reply.code(upstreamRes.status).send();
        }

        const nodeStream = Readable.fromWeb(upstreamRes.body as unknown as WebReadableStream);
        nodeStream.once('end', clearTimeoutSafe);
        nodeStream.once('close', clearTimeoutSafe);
        nodeStream.once('error', clearTimeoutSafe);

        return reply.code(upstreamRes.status).send(nodeStream);
      },
    });
  });
}
