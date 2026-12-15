import {
  DEFAULT_ENTERPRISE_TOKEN_CACHE_MAX_ENTRIES,
  MAX_ENTERPRISE_TOKEN_CACHE_TTL_MS,
} from '../config/env.js';

export interface CachedUpstreamToken {
  accessToken: string;
  enterpriseRealm: string;
  tokenExpiresAtMs: number;
  cacheExpiresAtMs: number;
  sessionTokenHash?: string;
}

export interface UpstreamTokenCacheOptions {
  ttlMs?: number;
  maxEntries?: number;
  now?: () => number;
}

/**
 * Bounded, strictly in-memory short-TTL cache for enterprise upstream tokens.
 *
 * Security invariants:
 * - Never persisted to disk or database.
 * - TTL is hard-capped at <= 15s and never outlives the upstream token's own `expiresAt`.
 * - Bounded capacity with expired-first and FIFO eviction to prevent memory leaks.
 * - Dual-indexed by `platformBusinessSessionId` and `sessionTokenHash` so lock-screen,
 *   logout, session revocation, and upstream 401 responses evict the token immediately.
 */
export class UpstreamTokenCache {
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly now: () => number;
  private readonly bySessionId = new Map<string, CachedUpstreamToken>();
  private readonly sessionIdByTokenHash = new Map<string, string>();

  constructor(options: UpstreamTokenCacheOptions = {}) {
    const requestedTtl = options.ttlMs ?? MAX_ENTERPRISE_TOKEN_CACHE_TTL_MS;
    this.ttlMs = Math.max(0, Math.min(MAX_ENTERPRISE_TOKEN_CACHE_TTL_MS, Math.trunc(requestedTtl)));
    this.maxEntries = Math.max(
      1,
      Math.trunc(options.maxEntries ?? DEFAULT_ENTERPRISE_TOKEN_CACHE_MAX_ENTRIES)
    );
    this.now = options.now ?? (() => Date.now());
  }

  get size(): number {
    return this.bySessionId.size;
  }

  get(platformBusinessSessionId: string): { accessToken: string; enterpriseRealm: string } | null {
    if (this.ttlMs <= 0) return null;
    const entry = this.bySessionId.get(platformBusinessSessionId);
    if (!entry) return null;
    const current = this.now();
    if (current >= entry.cacheExpiresAtMs || current >= entry.tokenExpiresAtMs) {
      this.deleteBySession(platformBusinessSessionId);
      return null;
    }
    return {
      accessToken: entry.accessToken,
      enterpriseRealm: entry.enterpriseRealm,
    };
  }

  set(
    platformBusinessSessionId: string,
    payload: {
      accessToken: string;
      expiresAt: string;
      enterpriseRealm: string;
      sessionTokenHash?: string;
    }
  ): void {
    if (this.ttlMs <= 0) return;
    const current = this.now();
    const tokenExpiresAtMs = Date.parse(payload.expiresAt);
    if (!Number.isFinite(tokenExpiresAtMs) || tokenExpiresAtMs <= current) {
      this.deleteBySession(platformBusinessSessionId);
      return;
    }
    const cacheExpiresAtMs = Math.min(current + this.ttlMs, tokenExpiresAtMs);
    if (cacheExpiresAtMs <= current) return;

    this.deleteBySession(platformBusinessSessionId);

    if (this.bySessionId.size >= this.maxEntries) {
      this.pruneExpired(current);
    }
    while (this.bySessionId.size >= this.maxEntries) {
      const oldestKey = this.bySessionId.keys().next().value;
      if (oldestKey === undefined) break;
      this.deleteBySession(oldestKey);
    }

    this.bySessionId.set(platformBusinessSessionId, {
      accessToken: payload.accessToken,
      enterpriseRealm: payload.enterpriseRealm,
      tokenExpiresAtMs,
      cacheExpiresAtMs,
      sessionTokenHash: payload.sessionTokenHash,
    });
    if (payload.sessionTokenHash) {
      this.sessionIdByTokenHash.set(payload.sessionTokenHash, platformBusinessSessionId);
    }
  }

  deleteBySession(platformBusinessSessionId: string): void {
    const existing = this.bySessionId.get(platformBusinessSessionId);
    if (existing?.sessionTokenHash) {
      if (this.sessionIdByTokenHash.get(existing.sessionTokenHash) === platformBusinessSessionId) {
        this.sessionIdByTokenHash.delete(existing.sessionTokenHash);
      }
    }
    this.bySessionId.delete(platformBusinessSessionId);
  }

  deleteByTokenHash(sessionTokenHash: string): void {
    const sessionId = this.sessionIdByTokenHash.get(sessionTokenHash);
    if (sessionId) {
      this.sessionIdByTokenHash.delete(sessionTokenHash);
      this.bySessionId.delete(sessionId);
    }
  }

  clear(): void {
    this.bySessionId.clear();
    this.sessionIdByTokenHash.clear();
  }

  private pruneExpired(current: number): void {
    for (const [sessionId, entry] of this.bySessionId.entries()) {
      if (current >= entry.cacheExpiresAtMs || current >= entry.tokenExpiresAtMs) {
        this.deleteBySession(sessionId);
      }
    }
  }
}
