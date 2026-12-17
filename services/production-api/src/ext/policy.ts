import type { EnterpriseUpstreamConfig } from '../config/env.js';

export type EnterpriseDomain = 'pm' | 'system' | 'resource';

export type ExtAuthorizationResult =
  | {
      ok: true;
      domain: EnterpriseDomain;
      method: 'GET' | 'POST' | 'PUT' | 'DELETE';
      upstreamPath: string;
      targetUrl: URL;
      isStreamingRoute: boolean;
    }
  | {
      ok: false;
      statusCode: 400 | 403 | 503;
      code: 'INVALID_UPSTREAM_PATH' | 'UPSTREAM_ROUTE_NOT_ALLOWED' | 'UPSTREAM_NOT_CONFIGURED';
      message: string;
    };

const EXT_ROUTE_PREFIX = '/api/v1/ext/';
const PM_ALLOWED_METHODS = new Set(['GET', 'POST', 'PUT', 'DELETE']);
const SYSTEM_ALLOWED_SEGMENTS = new Set(['dict', 'user', 'dept']);
const RESOURCE_OSS_POST_ACTIONS = new Set([
  'upload',
  'multipart',
  'chunk',
  'slice',
  'part',
  'merge',
  'complete',
  'init',
]);
const RESOURCE_OSS_GET_ACTIONS = new Set([
  'list',
  'listByIds',
  'download',
  'preview',
  'info',
  'detail',
  'chunk',
  'multipart',
]);

// Forbidden raw patterns in URL path (catches single & double percent-encoding, traversal, host/protocol injection)
const FORBIDDEN_RAW_PATH_PATTERNS = [
  /\\/, // raw backslash
  /\/\//, // repeated slashes / protocol-relative host injection
  /:\/\//, // scheme injection
  /@/, // userinfo/host injection
  /%2e/i, // encoded '.'
  /%2f/i, // encoded '/'
  /%5c/i, // encoded '\'
  /%00/i, // encoded null byte
  /%0[ad]/i, // encoded CR / LF
  /%25(?:2e|2f|5c|00|0a|0d)/i, // double-encoded traversal / separators / CRLF
];

function hasControlOrNullChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function hasEncodedControlChar(value: string): boolean {
  // Reject %00-%1f and %7f in raw URL/query
  return /%(?:0[0-9a-f]|1[0-9a-f]|7f)/i.test(value);
}

function invalidPath(message: string): ExtAuthorizationResult {
  return {
    ok: false,
    statusCode: 400,
    code: 'INVALID_UPSTREAM_PATH',
    message,
  };
}

function routeNotAllowed(message: string): ExtAuthorizationResult {
  return {
    ok: false,
    statusCode: 403,
    code: 'UPSTREAM_ROUTE_NOT_ALLOWED',
    message,
  };
}

function isResourceOssSegmentForbidden(segment: string): boolean {
  const lower = segment.toLowerCase();
  return lower === 'config' || lower === 'ossconfig' || lower === 'oss-config' || lower.startsWith('config');
}

function isResourceOssRouteAllowed(method: string, subSegments: readonly string[]): boolean {
  // Must be under /resource/oss/<action>[/...]
  if (subSegments.length < 2 || subSegments[0] !== 'oss') {
    return false;
  }
  const action = subSegments[1]!;
  if (isResourceOssSegmentForbidden(action)) {
    return false;
  }
  // Defense in depth: deny any segment referencing config anywhere under /resource/oss/**
  for (const seg of subSegments.slice(1)) {
    if (isResourceOssSegmentForbidden(seg)) {
      return false;
    }
  }

  if (method === 'POST') {
    return RESOURCE_OSS_POST_ACTIONS.has(action);
  }
  if (method === 'GET') {
    if (RESOURCE_OSS_GET_ACTIONS.has(action)) {
      return true;
    }
    // Allow single numeric OSS ID lookup: GET /resource/oss/<snowflakeId>
    if (subSegments.length === 2 && /^[1-9]\d{0,24}$/.test(action)) {
      return true;
    }
    return false;
  }
  return false;
}

function resolveDomainBaseUrl(
  domain: EnterpriseDomain,
  enterprise: EnterpriseUpstreamConfig | null | undefined
): string | null {
  if (!enterprise) return null;
  if (domain === 'pm') return enterprise.pmBaseUrl;
  if (domain === 'system') return enterprise.systemBaseUrl;
  return enterprise.resourceBaseUrl;
}

/**
 * Validates raw request path against traversal/SSRF/injection attacks, enforces the explicit
 * domain + HTTP method + path prefix allowlist, and verifies the final upstream URL origin.
 */
export function parseAndAuthorizeExtRequest(
  rawUrl: string,
  rawMethod: string,
  enterprise: EnterpriseUpstreamConfig | null | undefined
): ExtAuthorizationResult {
  if (!rawUrl || hasControlOrNullChar(rawUrl) || hasEncodedControlChar(rawUrl)) {
    return invalidPath('Request URL contains forbidden control characters');
  }

  const queryIdx = rawUrl.indexOf('?');
  const rawPath = queryIdx >= 0 ? rawUrl.slice(0, queryIdx) : rawUrl;
  const rawSearch = queryIdx >= 0 ? rawUrl.slice(queryIdx) : '';

  if (rawPath.includes('#') || rawSearch.includes('#')) {
    return invalidPath('Fragment identifiers are not allowed in upstream proxy requests');
  }

  for (const pattern of FORBIDDEN_RAW_PATH_PATTERNS) {
    if (pattern.test(rawPath)) {
      return invalidPath('Request path contains forbidden traversal, encoding, or host injection sequence');
    }
  }

  if (!rawPath.startsWith(EXT_ROUTE_PREFIX)) {
    return routeNotAllowed('Upstream route prefix is not allowed');
  }

  const relativeRaw = rawPath.slice(EXT_ROUTE_PREFIX.length);
  if (!relativeRaw) {
    return routeNotAllowed('Upstream domain and path are required');
  }

  // The PM login echo operation is published with a literal trailing slash.
  const pmEcho = rawMethod.toUpperCase() === 'GET' && relativeRaw === 'pm/hello/';
  const rawSegments = (pmEcho ? 'pm/hello' : relativeRaw).split('/');
  const normalizedSegments: string[] = [];

  for (const seg of rawSegments) {
    if (!seg || seg === '.' || seg === '..') {
      return invalidPath('Request path contains empty or relative traversal segment');
    }
    let decodedOnce: string;
    try {
      decodedOnce = decodeURIComponent(seg);
    } catch {
      return invalidPath('Request path contains malformed percent-encoding');
    }

    if (
      !decodedOnce ||
      decodedOnce === '.' ||
      decodedOnce === '..' ||
      decodedOnce.includes('/') ||
      decodedOnce.includes('\\') ||
      decodedOnce.includes('@') ||
      decodedOnce.includes('://') ||
      hasControlOrNullChar(decodedOnce)
    ) {
      return invalidPath('Decoded path segment failed safety verification');
    }

    // Check double-decoding as well (e.g. %252e%252e)
    if (decodedOnce.includes('%')) {
      try {
        const decodedTwice = decodeURIComponent(decodedOnce);
        if (
          decodedTwice === '.' ||
          decodedTwice === '..' ||
          decodedTwice.includes('/') ||
          decodedTwice.includes('\\') ||
          hasControlOrNullChar(decodedTwice)
        ) {
          return invalidPath('Double-encoded traversal sequence is forbidden');
        }
      } catch {
        // Not a valid second percent-encoding; safe if it had no forbidden patterns above
      }
    }

    normalizedSegments.push(seg);
  }

  const domainCandidate = normalizedSegments[0]!;
  const subSegments = normalizedSegments.slice(1);
  if (subSegments.length === 0) {
    return routeNotAllowed('Upstream endpoint path is required');
  }

  const method = rawMethod.toUpperCase();

  let domain: EnterpriseDomain;
  let upstreamPrefix: string;

  if (domainCandidate === 'pm') {
    domain = 'pm';
    upstreamPrefix = '/sw-pm';
    if (!PM_ALLOWED_METHODS.has(method)) {
      return routeNotAllowed(`HTTP method ${method} is not allowed for enterprise pm endpoints`);
    }
  } else if (domainCandidate === 'system') {
    domain = 'system';
    upstreamPrefix = '/system';
    if (method !== 'GET') {
      return routeNotAllowed('Enterprise system endpoints are strictly read-only (GET only)');
    }
    const resourceGroup = subSegments[0]!;
    if (!SYSTEM_ALLOWED_SEGMENTS.has(resourceGroup)) {
      return routeNotAllowed(`Enterprise system path "/system/${resourceGroup}" is not in the read-only allowlist`);
    }
  } else if (domainCandidate === 'resource') {
    domain = 'resource';
    upstreamPrefix = '/resource';
    if (!isResourceOssRouteAllowed(method, subSegments)) {
      return routeNotAllowed('Enterprise resource route is not in the OSS business allowlist');
    }
  } else {
    return routeNotAllowed(`Unknown enterprise upstream domain "${domainCandidate}"`);
  }

  const baseUrlRaw = resolveDomainBaseUrl(domain, enterprise);
  if (!baseUrlRaw) {
    return {
      ok: false,
      statusCode: 503,
      code: 'UPSTREAM_NOT_CONFIGURED',
      message: 'Enterprise upstream gateway is not configured for this service',
    };
  }

  const baseUrl = new URL(baseUrlRaw);
  const upstreamPath = `${upstreamPrefix}/${subSegments.join('/')}${pmEcho ? '/' : ''}`;
  const basePathname = baseUrl.pathname.replace(/\/+$/, '');
  const expectedFullPathname = `${basePathname}${upstreamPath}`;

  let targetUrl: URL;
  try {
    targetUrl = new URL(`${baseUrl.origin}${expectedFullPathname}${rawSearch}`);
  } catch {
    return invalidPath('Failed to construct valid upstream target URL');
  }

  // Secondary origin, protocol, credential, and prefix verification against constructed URL
  if (
    targetUrl.origin !== baseUrl.origin ||
    targetUrl.protocol !== baseUrl.protocol ||
    targetUrl.username !== '' ||
    targetUrl.password !== '' ||
    !targetUrl.pathname.startsWith(`${basePathname}${upstreamPrefix}/`)
  ) {
    return invalidPath('Constructed upstream URL failed origin boundary verification');
  }

  return {
    ok: true,
    domain,
    method: method as 'GET' | 'POST' | 'PUT' | 'DELETE',
    upstreamPath,
    targetUrl,
    isStreamingRoute: domain === 'resource',
  };
}
