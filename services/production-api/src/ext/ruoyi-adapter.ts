import type { IncomingHttpHeaders } from 'node:http';
import type { EnterpriseUpstreamConfig } from '../config/env.js';

export interface MappedUpstreamError {
  statusCode: number;
  code: string;
  message: string;
  upstreamCode?: number;
  evictToken: boolean;
}

const SAFE_RESPONSE_HEADERS = [
  'content-type',
  'content-disposition',
  'content-length',
  'etag',
  'last-modified',
  'accept-ranges',
  'content-range',
] as const;

export function isJsonContentType(contentType: string | null): boolean {
  if (!contentType) return false;
  const mediaType = contentType.split(';')[0]?.trim().toLowerCase() ?? '';
  return mediaType === 'application/json' || mediaType.endsWith('+json');
}

export function sanitizeUpstreamMessage(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  let out = '';
  let prevWasSpace = false;
  for (let i = 0; i < raw.length && out.length < 400; i += 1) {
    const code = raw.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      if (!prevWasSpace) {
        out += ' ';
        prevWasSpace = true;
      }
    } else {
      out += raw[i]!;
      prevWasSpace = false;
    }
  }
  const cleaned = out.trim().slice(0, 400);
  return cleaned || fallback;
}

/**
 * Translates RuoYi numeric business status codes (`code !== 200`) into standard HTTP status codes
 * and SWHI error envelopes. Never passes HTTP 200 through for a non-200 RuoYi business code.
 */
export function mapRuoYiErrorCode(upstreamCode: number, rawMsg: unknown): MappedUpstreamError {
  if (upstreamCode === 401) {
    return {
      statusCode: 401,
      code: 'UPSTREAM_UNAUTHORIZED',
      message: sanitizeUpstreamMessage(rawMsg, 'Enterprise upstream session unauthorized or expired'),
      upstreamCode,
      evictToken: true,
    };
  }
  if (upstreamCode === 403) {
    return {
      statusCode: 403,
      code: 'UPSTREAM_FORBIDDEN',
      message: sanitizeUpstreamMessage(rawMsg, 'Enterprise upstream denied access to this resource'),
      upstreamCode,
      evictToken: false,
    };
  }
  if (upstreamCode === 400) {
    return {
      statusCode: 400,
      code: 'UPSTREAM_BAD_REQUEST',
      message: sanitizeUpstreamMessage(rawMsg, 'Enterprise upstream rejected the request'),
      upstreamCode,
      evictToken: false,
    };
  }
  if (upstreamCode === 404) {
    return {
      statusCode: 404,
      code: 'UPSTREAM_NOT_FOUND',
      message: sanitizeUpstreamMessage(rawMsg, 'Enterprise upstream resource not found'),
      upstreamCode,
      evictToken: false,
    };
  }
  if (upstreamCode === 409) {
    return {
      statusCode: 409,
      code: 'UPSTREAM_CONFLICT',
      message: sanitizeUpstreamMessage(rawMsg, 'Enterprise upstream state conflict'),
      upstreamCode,
      evictToken: false,
    };
  }
  if (upstreamCode === 422) {
    return {
      statusCode: 422,
      code: 'UPSTREAM_UNPROCESSABLE_ENTITY',
      message: sanitizeUpstreamMessage(rawMsg, 'Enterprise upstream validation failed'),
      upstreamCode,
      evictToken: false,
    };
  }
  if (upstreamCode === 429) {
    return {
      statusCode: 429,
      code: 'UPSTREAM_RATE_LIMITED',
      message: sanitizeUpstreamMessage(rawMsg, 'Enterprise upstream rate limit exceeded'),
      upstreamCode,
      evictToken: false,
    };
  }
  if (upstreamCode >= 400 && upstreamCode <= 499) {
    return {
      statusCode: upstreamCode,
      code: 'UPSTREAM_BUSINESS_ERROR',
      message: sanitizeUpstreamMessage(rawMsg, 'Enterprise upstream business request failed'),
      upstreamCode,
      evictToken: false,
    };
  }
  return {
    statusCode: 502,
    code: 'UPSTREAM_BUSINESS_ERROR',
    message: sanitizeUpstreamMessage(rawMsg, 'Enterprise upstream returned a business error'),
    upstreamCode,
    evictToken: false,
  };
}

export function mapUpstreamHttpStatusError(
  httpStatus: number,
  rawMsg?: unknown
): MappedUpstreamError {
  if (httpStatus === 401) {
    return {
      statusCode: 401,
      code: 'UPSTREAM_UNAUTHORIZED',
      message: sanitizeUpstreamMessage(rawMsg, 'Enterprise upstream session unauthorized or expired'),
      upstreamCode: 401,
      evictToken: true,
    };
  }
  if (httpStatus === 403) {
    return {
      statusCode: 403,
      code: 'UPSTREAM_FORBIDDEN',
      message: sanitizeUpstreamMessage(rawMsg, 'Enterprise upstream denied access to this resource'),
      upstreamCode: 403,
      evictToken: false,
    };
  }
  if (httpStatus >= 400 && httpStatus <= 499) {
    return {
      statusCode: httpStatus,
      code: 'UPSTREAM_CLIENT_ERROR',
      message: sanitizeUpstreamMessage(rawMsg, `Enterprise upstream returned HTTP ${httpStatus}`),
      upstreamCode: httpStatus,
      evictToken: false,
    };
  }
  return {
    statusCode: 502,
    code: 'UPSTREAM_ERROR',
    message: sanitizeUpstreamMessage(rawMsg, `Enterprise upstream returned HTTP ${httpStatus}`),
    upstreamCode: httpStatus,
    evictToken: false,
  };
}

export function buildForwardRequestHeaders(params: {
  incomingHeaders: IncomingHttpHeaders;
  accessToken: string;
  requestId: string;
  enterprise: EnterpriseUpstreamConfig;
  hasBody: boolean;
  includeContentLength: boolean;
  allowRangeHeader: boolean;
}): Record<string, string> {
  const {
    incomingHeaders,
    accessToken,
    requestId,
    enterprise,
    hasBody,
    includeContentLength,
    allowRangeHeader,
  } = params;

  // Strict allowlist: NEVER forward cookie, x-csrf-token, host, client authorization, or hop-by-hop headers.
  const headers: Record<string, string> = {
    authorization: `Bearer ${accessToken}`,
    'x-request-id': requestId,
    accept:
      typeof incomingHeaders.accept === 'string' && incomingHeaders.accept.trim()
        ? incomingHeaders.accept.trim()
        : 'application/json, */*',
  };

  if (enterprise.appId) {
    headers.appid = enterprise.appId;
  }
  if (enterprise.clientId) {
    headers.clientid = enterprise.clientId;
  }

  if (hasBody && typeof incomingHeaders['content-type'] === 'string') {
    const contentType = incomingHeaders['content-type'].trim();
    if (contentType) {
      headers['content-type'] = contentType;
    }
  }

  if (hasBody && includeContentLength && typeof incomingHeaders['content-length'] === 'string') {
    const rawLen = incomingHeaders['content-length'].trim();
    if (/^\d+$/.test(rawLen)) {
      headers['content-length'] = rawLen;
    }
  }

  if (allowRangeHeader && typeof incomingHeaders.range === 'string') {
    const range = incomingHeaders.range.trim();
    if (/^bytes=\d*-\d*(?:,\s*\d*-\d*)*$/i.test(range)) {
      headers.range = range;
    }
  }

  return headers;
}

export function pickSafeResponseHeaders(upstreamHeaders: Headers): Record<string, string> {
  // Strict allowlist strips set-cookie, www-authenticate, and all hop-by-hop headers.
  const out: Record<string, string> = {};
  for (const name of SAFE_RESPONSE_HEADERS) {
    const value = upstreamHeaders.get(name);
    if (value !== null && value.trim() !== '') {
      out[name] = value;
    }
  }
  return out;
}
