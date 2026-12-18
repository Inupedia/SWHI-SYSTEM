import { randomUUID } from 'node:crypto';
import type { EnterpriseDomain } from './policy.js';

export type ProxyTraceOutcome =
  | 'success'
  | 'client_error'
  | 'upstream_error'
  | 'timeout'
  | 'auth_error';

export interface EnterpriseProxyTraceEntry {
  id: string;
  timestamp: string;
  requestId: string;
  actorUserId: string;
  actorLogin: string;
  domain: EnterpriseDomain | 'unknown';
  method: string;
  extPath: string;
  upstreamPath: string | null;
  forwardedHeaderNames: string[];
  appIdConfigured: boolean;
  clientIdConfigured: boolean;
  requestBodyBytes: number;
  upstreamStatus: number | null;
  upstreamCode: number | null;
  statusCode: number;
  errorCode: string | null;
  upstreamMessage: string | null;
  durationMs: number;
  outcome: ProxyTraceOutcome;
  source: 'proxy' | 'probe';
}

export interface TraceQueryOptions {
  userId?: string;
  scope?: 'self' | 'all';
  domain?: EnterpriseDomain;
  outcome?: ProxyTraceOutcome;
  search?: string;
  limit?: number;
}

const DEFAULT_MAX_ENTRIES = 300;
const SENSITIVE_KEY_PATTERN =
  /(?:token|secret|password|passwd|pwd|cookie|authorization|credential|private_?key|encrypt_?key|signature|ticket|access_?key|api_?key)/i;

/**
 * Strips sensitive query values from an `/api/v1/ext/...` URL before storing in the in-memory trace buffer.
 */
export function sanitizeExtPathForTrace(rawUrl: string): string {
  const queryIdx = rawUrl.indexOf('?');
  if (queryIdx < 0) {
    return rawUrl.slice(0, 300);
  }
  const pathname = rawUrl.slice(0, queryIdx).slice(0, 240);
  const rawQuery = rawUrl.slice(queryIdx + 1);
  try {
    const params = new URLSearchParams(rawQuery);
    const clean = new URLSearchParams();
    for (const [key, val] of params.entries()) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        clean.append(key, '[REDACTED]');
      } else {
        clean.append(key, val.slice(0, 80));
      }
    }
    const qs = clean.toString();
    return qs ? `${pathname}?${qs}`.slice(0, 400) : pathname;
  } catch {
    return pathname;
  }
}

function redactRecursive(value: unknown, depth: number): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value.length > 240 ? `${value.slice(0, 240)}…` : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (depth >= 5) {
    return '[TRUNCATED_DEPTH]';
  }
  if (Array.isArray(value)) {
    const maxItems = 10;
    const sliced = value.slice(0, maxItems).map((item) => redactRecursive(item, depth + 1));
    if (value.length > maxItems) {
      sliced.push(`… (${value.length - maxItems} more items)`);
    }
    return sliced;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    const entries = Object.entries(value as Record<string, unknown>);
    const maxKeys = 40;
    for (const [key, val] of entries.slice(0, maxKeys)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = redactRecursive(val, depth + 1);
      }
    }
    if (entries.length > maxKeys) {
      out._truncatedKeys = entries.length - maxKeys;
    }
    return out;
  }
  return String(value).slice(0, 120);
}

/**
 * Produces a bounded, secret-redacted JSON text preview suitable for diagnostic display.
 */
export function redactJsonPreview(value: unknown, maxChars = 4096): string {
  try {
    const sanitized = redactRecursive(value, 0);
    const json = JSON.stringify(sanitized, null, 2);
    if (!json) return '';
    return json.length > maxChars ? `${json.slice(0, maxChars)}\n… [truncated]` : json;
  } catch {
    return '[unserializable payload]';
  }
}

export function classifyTraceOutcome(statusCode: number, errorCode: string | null): ProxyTraceOutcome {
  if (statusCode >= 200 && statusCode < 300) return 'success';
  if (statusCode === 401 || statusCode === 423 || errorCode === 'UPSTREAM_UNAUTHORIZED') {
    return 'auth_error';
  }
  if (statusCode === 504 || errorCode === 'UPSTREAM_TIMEOUT') {
    return 'timeout';
  }
  if (statusCode >= 400 && statusCode < 500) {
    return 'client_error';
  }
  return 'upstream_error';
}

/**
 * Bounded, strictly in-memory FIFO ring buffer of sanitized `/api/v1/ext/*` proxy traces.
 * Never persists to disk or PostgreSQL and never stores tokens, cookies, or raw bodies.
 */
export class EnterpriseProxyTraceBuffer {
  private readonly maxEntries: number;
  private readonly entries: EnterpriseProxyTraceEntry[] = [];

  constructor(maxEntries = DEFAULT_MAX_ENTRIES) {
    this.maxEntries = Math.max(10, Math.min(2_000, Math.trunc(maxEntries)));
  }

  record(input: Omit<EnterpriseProxyTraceEntry, 'id' | 'timestamp'>): EnterpriseProxyTraceEntry {
    const entry: EnterpriseProxyTraceEntry = {
      id: randomUUID(),
      timestamp: new Date().toISOString(),
      ...input,
      forwardedHeaderNames: [...new Set(input.forwardedHeaderNames.map((h) => h.toLowerCase()))].sort(),
      extPath: sanitizeExtPathForTrace(input.extPath),
      upstreamMessage: input.upstreamMessage ? input.upstreamMessage.slice(0, 400) : null,
      durationMs: Math.max(0, Math.round(input.durationMs)),
      requestBodyBytes: Math.max(0, Math.trunc(input.requestBodyBytes)),
    };
    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.splice(0, this.entries.length - this.maxEntries);
    }
    return entry;
  }

  size(): number {
    return this.entries.length;
  }

  query(options: TraceQueryOptions = {}): EnterpriseProxyTraceEntry[] {
    const limit = Math.max(1, Math.min(200, Math.trunc(options.limit ?? 50)));
    const scope = options.scope === 'all' ? 'all' : 'self';
    const search = options.search?.trim().toLowerCase() ?? '';

    const out: EnterpriseProxyTraceEntry[] = [];
    for (let i = this.entries.length - 1; i >= 0 && out.length < limit; i -= 1) {
      const entry = this.entries[i]!;
      if (scope === 'self') {
        if (!options.userId || entry.actorUserId !== options.userId) continue;
      }
      if (options.domain && entry.domain !== options.domain) continue;
      if (options.outcome && entry.outcome !== options.outcome) continue;
      if (search) {
        const haystack = `${entry.requestId} ${entry.extPath} ${entry.upstreamPath ?? ''} ${entry.errorCode ?? ''} ${entry.upstreamMessage ?? ''} ${entry.actorLogin}`.toLowerCase();
        if (!haystack.includes(search)) continue;
      }
      out.push(entry);
    }
    return out;
  }

  clear(): void {
    this.entries.length = 0;
  }
}
