import { randomUUID } from 'node:crypto';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import {
  DEFAULT_ENTERPRISE_REQUEST_TIMEOUT_MS,
  type EnterpriseUpstreamConfig,
} from '../config/env.js';
import { parseJsonWithSafeInt64 } from './json-int64.js';
import { parseAndAuthorizeExtRequest, type EnterpriseDomain } from './policy.js';
import {
  buildForwardRequestHeaders,
  isJsonContentType,
  mapRuoYiErrorCode,
  mapUpstreamHttpStatusError,
} from './ruoyi-adapter.js';
import {
  classifyTraceOutcome,
  redactJsonPreview,
  type EnterpriseProxyTraceBuffer,
  type ProxyTraceOutcome,
} from './trace-buffer.js';
import type { UpstreamTokenCache } from './token-cache.js';

const MAX_PROBE_JSON_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MiB
const MAX_PUBLIC_DOCS_BYTES = 4 * 1024 * 1024; // 4 MiB

/**
 * Explicit read-only POST query endpoints permitted in the Diagnostics Probe runner.
 * Mutating POST endpoints (add/update/delete/save/cancel/deliver/archive/workflow/*) are strictly forbidden.
 */
export const ALLOWED_READONLY_POST_PROBE_PATHS = new Set<string>([
  '/api/v1/ext/pm/workbench/calendar',
  '/api/v1/ext/pm/engineering/v1/page',
  '/api/v1/ext/pm/project/v1/page',
  '/api/v1/ext/pm/map/projects',
  '/api/v1/ext/pm/meeting/page',
  '/api/v1/ext/pm/planNode/v1/page',
  '/api/v1/ext/pm/sourceMaterial/v1/page',
  '/api/v1/ext/pm/documentOverview/page',
  '/api/v1/ext/pm/taskReview/v1/page',
  '/api/v1/ext/pm/timeAdjustment/page',
]);

export interface SafeProbeValidationResult {
  ok: boolean;
  statusCode?: number;
  code?: string;
  message?: string;
  domain?: EnterpriseDomain;
  method?: 'GET' | 'POST';
  upstreamPath?: string;
  targetUrl?: URL;
}

/**
 * Validates that a diagnostics probe targets ONLY allowlisted, non-destructive read/query operations
 * under the configured enterprise upstream origin.
 */
export function validateSafeDiagnosticProbe(
  rawMethod: string,
  extPath: string,
  enterprise: EnterpriseUpstreamConfig | null | undefined
): SafeProbeValidationResult {
  const method = rawMethod.toUpperCase();
  if (method !== 'GET' && method !== 'POST') {
    return {
      ok: false,
      statusCode: 403,
      code: 'PROBE_METHOD_NOT_ALLOWED',
      message: 'Diagnostics probes only allow read-only GET or allowlisted POST query endpoints',
    };
  }

  const authz = parseAndAuthorizeExtRequest(extPath, method, enterprise);
  if (!authz.ok) {
    return {
      ok: false,
      statusCode: authz.statusCode,
      code: authz.code,
      message: authz.message,
    };
  }

  const pathname = extPath.split('?')[0] ?? extPath;
  if (method === 'GET' && authz.domain === 'resource') {
    // Disallow binary download/preview streaming routes in JSON diagnostics probes
    const sub = pathname.slice('/api/v1/ext/resource/'.length);
    if (sub.startsWith('oss/download') || sub.startsWith('oss/preview')) {
      return {
        ok: false,
        statusCode: 403,
        code: 'PROBE_ROUTE_NOT_ALLOWED',
        message: 'Binary streaming OSS routes are excluded from JSON diagnostics probes',
      };
    }
  }

  if (method === 'POST' && !ALLOWED_READONLY_POST_PROBE_PATHS.has(pathname)) {
    return {
      ok: false,
      statusCode: 403,
      code: 'PROBE_ROUTE_NOT_ALLOWED',
      message: `POST diagnostics probe is restricted to read-only query allowlist (rejected: ${pathname})`,
    };
  }

  return {
    ok: true,
    domain: authz.domain,
    method,
    upstreamPath: authz.upstreamPath,
    targetUrl: authz.targetUrl,
  };
}

export interface DiagnosticProbeInput {
  actorUserId: string;
  actorLogin: string;
  platformBusinessSessionId: string;
  method: 'GET' | 'POST';
  extPath: string;
  body?: Record<string, unknown>;
}

export interface DiagnosticProbeResult {
  requestId: string;
  ok: boolean;
  domain: EnterpriseDomain | 'unknown';
  method: string;
  extPath: string;
  upstreamPath: string | null;
  forwardedHeaderNames: string[];
  appIdConfigured: boolean;
  clientIdConfigured: boolean;
  upstreamStatus: number | null;
  upstreamCode: number | null;
  statusCode: number;
  errorCode: string | null;
  upstreamMessage: string | null;
  durationMs: number;
  responsePreview: string | null;
}

async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return '';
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
          break;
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

/**
 * Executes a single authenticated read-only diagnostic probe through the EXACT same
 * token bridge, header allowlist, int64 parser, and RuoYi error mapper as `/api/v1/ext/*`.
 */
export async function executeDiagnosticProbe(params: {
  input: DiagnosticProbeInput;
  enterprise: EnterpriseUpstreamConfig | null | undefined;
  platformClient: PlatformAuthClient;
  tokenCache: UpstreamTokenCache;
  traceBuffer: EnterpriseProxyTraceBuffer;
}): Promise<DiagnosticProbeResult> {
  const { input, enterprise, platformClient, tokenCache, traceBuffer } = params;
  const requestId = randomUUID();
  const startedAt = Date.now();
  const appIdConfigured = Boolean(enterprise?.appId);
  const clientIdConfigured = Boolean(enterprise?.clientId);

  const finishProbe = (outcomeParams: {
    ok: boolean;
    domain: EnterpriseDomain | 'unknown';
    upstreamPath: string | null;
    forwardedHeaderNames?: string[];
    requestBodyBytes?: number;
    upstreamStatus: number | null;
    upstreamCode: number | null;
    statusCode: number;
    errorCode: string | null;
    upstreamMessage: string | null;
    outcome?: ProxyTraceOutcome;
    responsePreview: DiagnosticProbeResult['responsePreview'];
  }): DiagnosticProbeResult => {
    const durationMs = Date.now() - startedAt;
    const forwardedHeaders = outcomeParams.forwardedHeaderNames ?? [];
    const outcome =
      outcomeParams.outcome ??
      (outcomeParams.ok
        ? 'success'
        : classifyTraceOutcome(outcomeParams.statusCode, outcomeParams.errorCode ?? 'ERROR'));
    traceBuffer.record({
      requestId,
      actorUserId: input.actorUserId,
      actorLogin: input.actorLogin,
      domain: outcomeParams.domain,
      method: input.method,
      extPath: input.extPath,
      upstreamPath: outcomeParams.upstreamPath,
      forwardedHeaderNames: forwardedHeaders,
      appIdConfigured,
      clientIdConfigured,
      requestBodyBytes: outcomeParams.requestBodyBytes ?? 0,
      upstreamStatus: outcomeParams.upstreamStatus,
      upstreamCode: outcomeParams.upstreamCode,
      statusCode: outcomeParams.statusCode,
      errorCode: outcomeParams.errorCode,
      upstreamMessage: outcomeParams.upstreamMessage,
      durationMs,
      outcome,
      source: 'probe',
    });
    return {
      requestId,
      ok: outcomeParams.ok,
      domain: outcomeParams.domain,
      method: input.method,
      extPath: input.extPath,
      upstreamPath: outcomeParams.upstreamPath,
      forwardedHeaderNames: forwardedHeaders,
      appIdConfigured,
      clientIdConfigured,
      upstreamStatus: outcomeParams.upstreamStatus,
      upstreamCode: outcomeParams.upstreamCode,
      statusCode: outcomeParams.statusCode,
      errorCode: outcomeParams.errorCode,
      upstreamMessage: outcomeParams.upstreamMessage,
      durationMs,
      responsePreview: outcomeParams.responsePreview,
    };
  };

  const validation = validateSafeDiagnosticProbe(input.method, input.extPath, enterprise);
  if (!validation.ok || !validation.targetUrl || !validation.domain || !validation.upstreamPath) {
    return finishProbe({
      ok: false,
      domain: 'unknown',
      upstreamPath: null,
      upstreamStatus: null,
      upstreamCode: null,
      statusCode: validation.statusCode ?? 403,
      errorCode: validation.code ?? 'PROBE_ROUTE_NOT_ALLOWED',
      upstreamMessage: validation.message ?? 'Probe route not allowed',
      responsePreview: null,
    });
  }

  const ent = enterprise!;
  const domain = validation.domain;
  const upstreamPath = validation.upstreamPath;
  let accessToken = tokenCache.get(input.platformBusinessSessionId)?.accessToken ?? null;
  if (!accessToken) {
    if (!platformClient.getBusinessSessionUpstreamToken) {
      return finishProbe({
        ok: false,
        domain,
        upstreamPath,
        upstreamStatus: null,
        upstreamCode: null,
        statusCode: 503,
        errorCode: 'UPSTREAM_TOKEN_BRIDGE_UNAVAILABLE',
        upstreamMessage: 'Enterprise upstream token bridge client is not configured',
        outcome: 'upstream_error',
        responsePreview: null,
      });
    }

    const tokenResult = await platformClient.getBusinessSessionUpstreamToken(
      input.platformBusinessSessionId
    );
    if (!tokenResult.ok) {
      tokenCache.deleteBySession(input.platformBusinessSessionId);
      return finishProbe({
        ok: false,
        domain,
        upstreamPath,
        upstreamStatus: null,
        upstreamCode: null,
        statusCode: tokenResult.statusCode,
        errorCode: tokenResult.code,
        upstreamMessage: tokenResult.message,
        responsePreview: null,
      });
    }

    tokenCache.set(input.platformBusinessSessionId, {
      accessToken: tokenResult.accessToken,
      expiresAt: tokenResult.expiresAt,
      enterpriseRealm: tokenResult.enterpriseRealm,
    });
    accessToken = tokenResult.accessToken;
  }

  const serializedBody =
    input.method === 'POST' ? JSON.stringify(input.body ?? {}) : undefined;
  const requestBodyBytes = serializedBody ? Buffer.byteLength(serializedBody, 'utf8') : 0;

  const forwardHeaders = buildForwardRequestHeaders({
    incomingHeaders: serializedBody
      ? { 'content-type': 'application/json', accept: 'application/json' }
      : { accept: 'application/json' },
    accessToken,
    requestId,
    enterprise: ent,
    hasBody: serializedBody !== undefined,
    includeContentLength: false,
    allowRangeHeader: false,
  });
  const forwardedHeaderNames = Object.keys(forwardHeaders).sort();

  const timeoutMs = Math.min(ent.requestTimeoutMs ?? DEFAULT_ENTERPRISE_REQUEST_TIMEOUT_MS, 15_000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('Probe timeout')), timeoutMs);

  let upstreamRes: Response;
  try {
    upstreamRes = await fetch(validation.targetUrl.href, {
      method: input.method,
      headers: forwardHeaders,
      redirect: 'manual',
      signal: controller.signal,
      ...(serializedBody !== undefined ? { body: serializedBody } : {}),
    });
  } catch (err) {
    clearTimeout(timer);
    const isTimeout = controller.signal.aborted || (err instanceof Error && err.name === 'AbortError');
    return finishProbe({
      ok: false,
      domain,
      upstreamPath,
      forwardedHeaderNames,
      requestBodyBytes,
      upstreamStatus: null,
      upstreamCode: null,
      statusCode: isTimeout ? 504 : 502,
      errorCode: isTimeout ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_UNREACHABLE',
      upstreamMessage: isTimeout
        ? 'Enterprise upstream probe timed out'
        : 'Unable to reach enterprise upstream service',
      outcome: isTimeout ? 'timeout' : 'upstream_error',
      responsePreview: null,
    });
  }

  if (upstreamRes.status >= 300 && upstreamRes.status < 400) {
    clearTimeout(timer);
    await upstreamRes.body?.cancel().catch(() => {});
    return finishProbe({
      ok: false,
      domain,
      upstreamPath,
      forwardedHeaderNames,
      requestBodyBytes,
      upstreamStatus: upstreamRes.status,
      upstreamCode: upstreamRes.status,
      statusCode: 502,
      errorCode: 'UPSTREAM_REDIRECT_BLOCKED',
      upstreamMessage: 'Upstream redirect responses are not permitted',
      outcome: 'upstream_error',
      responsePreview: null,
    });
  }

  const contentType = upstreamRes.headers.get('content-type');
  let rawText = '';
  try {
    rawText = await readBoundedText(upstreamRes, MAX_PROBE_JSON_RESPONSE_BYTES);
  } finally {
    clearTimeout(timer);
  }

  if (isJsonContentType(contentType)) {
    let parsed: unknown = null;
    try {
      parsed = rawText.trim() ? parseJsonWithSafeInt64(rawText) : null;
    } catch {
      const mapped = upstreamRes.ok
        ? { statusCode: 502, code: 'UPSTREAM_INVALID_JSON', message: 'Enterprise upstream returned malformed JSON', upstreamCode: undefined, evictToken: false }
        : mapUpstreamHttpStatusError(upstreamRes.status);
      if (mapped.evictToken) tokenCache.deleteBySession(input.platformBusinessSessionId);
      return finishProbe({
        ok: false,
        domain,
        upstreamPath,
        forwardedHeaderNames,
        requestBodyBytes,
        upstreamStatus: upstreamRes.status,
        upstreamCode: mapped.upstreamCode ?? null,
        statusCode: mapped.statusCode,
        errorCode: mapped.code,
        upstreamMessage: mapped.message,
        responsePreview: null,
      });
    }

    const ruoyiObj =
      parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;

    if (ruoyiObj && typeof ruoyiObj.code === 'number' && ruoyiObj.code !== 200) {
      const mapped = mapRuoYiErrorCode(ruoyiObj.code, ruoyiObj.msg ?? ruoyiObj.message);
      if (mapped.evictToken || upstreamRes.status === 401) {
        tokenCache.deleteBySession(input.platformBusinessSessionId);
      }
      return finishProbe({
        ok: false,
        domain,
        upstreamPath,
        forwardedHeaderNames,
        requestBodyBytes,
        upstreamStatus: upstreamRes.status,
        upstreamCode: mapped.upstreamCode ?? null,
        statusCode: mapped.statusCode,
        errorCode: mapped.code,
        upstreamMessage: mapped.message,
        responsePreview: redactJsonPreview(parsed),
      });
    }

    if (!upstreamRes.ok) {
      const mapped = mapUpstreamHttpStatusError(
        upstreamRes.status,
        ruoyiObj?.msg ?? ruoyiObj?.message
      );
      if (mapped.evictToken) tokenCache.deleteBySession(input.platformBusinessSessionId);
      return finishProbe({
        ok: false,
        domain,
        upstreamPath,
        forwardedHeaderNames,
        requestBodyBytes,
        upstreamStatus: upstreamRes.status,
        upstreamCode: mapped.upstreamCode ?? null,
        statusCode: mapped.statusCode,
        errorCode: mapped.code,
        upstreamMessage: mapped.message,
        responsePreview: redactJsonPreview(parsed),
      });
    }

    return finishProbe({
      ok: true,
      domain,
      upstreamPath,
      forwardedHeaderNames,
      requestBodyBytes,
      upstreamStatus: upstreamRes.status,
      upstreamCode: typeof ruoyiObj?.code === 'number' ? ruoyiObj.code : 200,
      statusCode: upstreamRes.status,
      errorCode: null,
      upstreamMessage: null,
      outcome: 'success',
      responsePreview: redactJsonPreview(parsed),
    });
  }

  // Non-JSON response
  if (!upstreamRes.ok) {
    const mapped = mapUpstreamHttpStatusError(upstreamRes.status);
    if (mapped.evictToken) tokenCache.deleteBySession(input.platformBusinessSessionId);
    return finishProbe({
      ok: false,
      domain,
      upstreamPath,
      forwardedHeaderNames,
      requestBodyBytes,
      upstreamStatus: upstreamRes.status,
      upstreamCode: mapped.upstreamCode ?? null,
      statusCode: mapped.statusCode,
      errorCode: mapped.code,
      upstreamMessage: mapped.message,
      responsePreview: null,
    });
  }

  return finishProbe({
    ok: true,
    domain,
    upstreamPath,
    forwardedHeaderNames,
    requestBodyBytes,
    upstreamStatus: upstreamRes.status,
    upstreamCode: null,
    statusCode: upstreamRes.status,
    errorCode: null,
    upstreamMessage: null,
    outcome: 'success',
    responsePreview: `Non-JSON response (${contentType ?? 'unknown'}, ${rawText.length} chars)`,
  });
}

export interface PublicDocsProbeResult {
  domain: EnterpriseDomain;
  upstreamPath: string;
  reachable: boolean;
  statusCode: number | null;
  durationMs: number;
  title: string | null;
  pathCount: number | null;
  errorMessage: string | null;
}

/**
 * Checks public `/v3/api-docs` reachability on configured enterprise upstream domains (zero SSRF).
 */
export async function executePublicDocsProbe(
  domain: EnterpriseDomain,
  enterprise: EnterpriseUpstreamConfig | null | undefined
): Promise<PublicDocsProbeResult> {
  const prefix = domain === 'pm' ? '/sw-pm' : domain === 'system' ? '/system' : '/resource';
  const upstreamPath = `${prefix}/v3/api-docs`;
  const baseUrl =
    domain === 'pm'
      ? enterprise?.pmBaseUrl
      : domain === 'system'
        ? enterprise?.systemBaseUrl
        : enterprise?.resourceBaseUrl;

  if (!baseUrl) {
    return {
      domain,
      upstreamPath,
      reachable: false,
      statusCode: null,
      durationMs: 0,
      title: null,
      pathCount: null,
      errorMessage: 'Enterprise upstream base URL is not configured for this domain',
    };
  }

  const startedAt = Date.now();
  const targetUrl = `${baseUrl.replace(/\/+$/, '')}${upstreamPath}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const res = await fetch(targetUrl, {
      method: 'GET',
      headers: { accept: 'application/json' },
      redirect: 'manual',
      signal: controller.signal,
    });
    const text = await readBoundedText(res, MAX_PUBLIC_DOCS_BYTES);
    const durationMs = Date.now() - startedAt;
    if (!res.ok) {
      return {
        domain,
        upstreamPath,
        reachable: false,
        statusCode: res.status,
        durationMs,
        title: null,
        pathCount: null,
        errorMessage: `HTTP ${res.status}`,
      };
    }
    try {
      const parsed = JSON.parse(text) as { info?: { title?: string }; paths?: Record<string, unknown> };
      return {
        domain,
        upstreamPath,
        reachable: true,
        statusCode: res.status,
        durationMs,
        title: typeof parsed?.info?.title === 'string' ? parsed.info.title.slice(0, 120) : null,
        pathCount: parsed?.paths && typeof parsed.paths === 'object' ? Object.keys(parsed.paths).length : 0,
        errorMessage: null,
      };
    } catch {
      return {
        domain,
        upstreamPath,
        reachable: true,
        statusCode: res.status,
        durationMs,
        title: null,
        pathCount: null,
        errorMessage: 'Returned non-JSON OpenAPI payload',
      };
    }
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    return {
      domain,
      upstreamPath,
      reachable: false,
      statusCode: null,
      durationMs,
      title: null,
      pathCount: null,
      errorMessage:
        controller.signal.aborted
          ? 'Request timed out (8s)'
          : err instanceof Error
            ? err.name
            : 'Network error',
    };
  } finally {
    clearTimeout(timer);
  }
}
