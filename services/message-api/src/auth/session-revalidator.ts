import type { Pool } from 'pg';
import type { PlatformAuthClient } from './platform-client.js';

export interface ActiveSseSubscriber {
  sessionId: string;
  platformBusinessSessionId: string | null;
  onAlive: () => void;
  onExpired: (reason: string) => void;
  onLocked: () => void;
}

interface CachedPlatformStatus {
  status: 'active' | 'locked' | 'inactive';
  expiresAtMs: number;
}

/**
 * Batched + TTL-cached SSE session heartbeat & status revalidator:
 * - Replaces per-connection `setInterval` DB + HTTP N-amplification with ONE shared heartbeat loop.
 * - Executes a single `WHERE id = ANY($1::uuid[])` DB query per tick across all active SSE streams.
 * - Deduplicates concurrent `checkBusinessSessionStatus` calls and caches results for `cacheTtlMs` (15s).
 */
export class SessionStatusRevalidator {
  private readonly subscribers = new Set<ActiveSseSubscriber>();
  private readonly platformCache = new Map<string, CachedPlatformStatus>();
  private readonly inFlightPlatform = new Map<string, Promise<'active' | 'locked' | 'inactive'>>();
  private timer: NodeJS.Timeout | null = null;
  private ticking = false;

  constructor(
    private readonly pool: Pool,
    private readonly platformClient: PlatformAuthClient,
    private readonly options: {
      tickIntervalMs?: number;
      cacheTtlMs?: number;
    } = {}
  ) {}

  register(subscriber: ActiveSseSubscriber): () => void {
    this.subscribers.add(subscriber);
    this.ensureTimer();
    return () => {
      this.subscribers.delete(subscriber);
      if (this.subscribers.size === 0 && this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
    };
  }

  private ensureTimer(): void {
    if (this.timer) return;
    const intervalMs = this.options.tickIntervalMs ?? 25_000;
    this.timer = setInterval(() => {
      void this.runTick();
    }, intervalMs).unref();
  }

  private async checkPlatformCached(
    platformBusinessSessionId: string
  ): Promise<'active' | 'locked' | 'inactive'> {
    const now = Date.now();
    const cached = this.platformCache.get(platformBusinessSessionId);
    if (cached && cached.expiresAtMs > now) {
      return cached.status;
    }

    const existing = this.inFlightPlatform.get(platformBusinessSessionId);
    if (existing) return existing;

    const ttl = this.options.cacheTtlMs ?? 15_000;
    const req = this.platformClient
      .checkBusinessSessionStatus(platformBusinessSessionId)
      .then((res) => {
        const status = res.status;
        this.platformCache.set(platformBusinessSessionId, {
          status,
          expiresAtMs: Date.now() + ttl,
        });
        return status;
      })
      .finally(() => {
        this.inFlightPlatform.delete(platformBusinessSessionId);
      });

    this.inFlightPlatform.set(platformBusinessSessionId, req);
    return req;
  }

  async runTick(): Promise<void> {
    if (this.ticking || this.subscribers.size === 0) return;
    this.ticking = true;
    try {
      const snapshot = Array.from(this.subscribers);
      const uniqueSessionIds = Array.from(new Set(snapshot.map((s) => s.sessionId)));

      let validLocalIds: Set<string> | null = null;
      try {
        const check = await this.pool.query<{ id: string }>(
          `SELECT id FROM msg_business_sessions
           WHERE id = ANY($1::uuid[]) AND revoked_at IS NULL AND expires_at > now()`,
          [uniqueSessionIds]
        );
        validLocalIds = new Set(check.rows.map((r) => r.id));
      } catch {
        // Transient DB hiccup: emit keepalive and re-verify on next tick
        validLocalIds = null;
      }

      if (!validLocalIds) {
        for (const sub of snapshot) sub.onAlive();
        return;
      }

      const uniquePlatformIds = Array.from(
        new Set(
          snapshot
            .filter((s) => validLocalIds!.has(s.sessionId) && s.platformBusinessSessionId)
            .map((s) => s.platformBusinessSessionId!)
        )
      );

      const platformStatuses = new Map<string, 'active' | 'locked' | 'inactive'>();
      await Promise.all(
        uniquePlatformIds.map(async (pid) => {
          try {
            const st = await this.checkPlatformCached(pid);
            platformStatuses.set(pid, st);
          } catch {
            platformStatuses.set(pid, 'active');
          }
        })
      );

      const revokedLocalIds: string[] = [];
      for (const sub of snapshot) {
        if (!validLocalIds.has(sub.sessionId)) {
          sub.onExpired('session_revoked_or_expired');
          continue;
        }
        const pStatus = sub.platformBusinessSessionId
          ? (platformStatuses.get(sub.platformBusinessSessionId) ?? 'active')
          : 'active';
        if (pStatus === 'inactive') {
          revokedLocalIds.push(sub.sessionId);
          sub.onExpired('platform_session_inactive');
          continue;
        }
        if (pStatus === 'locked') {
          sub.onLocked();
          continue;
        }
        sub.onAlive();
      }

      if (revokedLocalIds.length > 0) {
        await this.pool
          .query(
            `UPDATE msg_business_sessions SET revoked_at = now() WHERE id = ANY($1::uuid[])`,
            [Array.from(new Set(revokedLocalIds))]
          )
          .catch(() => {});
      }
    } finally {
      this.ticking = false;
    }
  }

  close(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.subscribers.clear();
    this.platformCache.clear();
    this.inFlightPlatform.clear();
  }
}
