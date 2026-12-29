import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import type { MessageApiConfig } from '../config/env.js';
import {
  enqueueMemberGrantSync,
  enqueueMessageGrantRevocation,
  flushPendingFileGrantOutboxOnce,
} from './grant-sync-outbox.js';

function makeTestConfig(): MessageApiConfig {
  return {
    nodeEnv: 'test',
    host: '127.0.0.1',
    port: 3005,
    databaseUrl: 'postgresql://test:test@127.0.0.1:5432/test',
    platformApiInternalUrl: 'http://127.0.0.1:3001',
    serviceId: 'system.message',
    serviceSecret: 's'.repeat(32),
    providerToken: 'p'.repeat(32),
    appId: 'system.message',
    audienceOrigin: 'http://127.0.0.1:5179',
    sessionCookieName: 'swhi_message_session',
    csrfSecret: 'c'.repeat(32),
    trustedOrigins: ['http://127.0.0.1:5179'],
    statusRevalidateMs: 60_000,
    fileApi: {
      internalUrl: 'http://file-api.internal:3003',
      providerToken: 'f'.repeat(32),
    },
    aiApi: null,
  };
}

describe('grant-sync-outbox retry & eventual revocation guarantee', () => {
  it('retries failed member removal & recall grant revocations until file-api acknowledges', async () => {
    interface OutboxItem {
      id: number;
      task_kind: 'principal_sync' | 'revoke_message_grants';
      dedupe_key: string;
      payload: Record<string, unknown>;
      attempt_count: number;
      dispatched_at: string | null;
    }
    const store: OutboxItem[] = [];
    let nextId = 1;

    const queryFn = async (sql: string, params: unknown[] = []) => {
      const norm = sql.replace(/\s+/g, ' ').trim();
      if (norm === 'BEGIN' || norm === 'COMMIT' || norm === 'ROLLBACK') {
        return { rows: [], rowCount: 0 };
      }
      if (norm.startsWith('INSERT INTO msg_file_grant_outbox')) {
        const kind: OutboxItem['task_kind'] = norm.includes("'principal_sync'")
          ? 'principal_sync'
          : 'revoke_message_grants';
        const dedupeKey = String(params[0]);
        const payload = JSON.parse(String(params[1])) as Record<string, unknown>;
        const existing = store.find(
          (item) => item.task_kind === kind && item.dedupe_key === dedupeKey && !item.dispatched_at
        );
        if (existing) {
          existing.payload = payload;
        } else {
          store.push({
            id: nextId++,
            task_kind: kind,
            dedupe_key: dedupeKey,
            payload,
            attempt_count: 0,
            dispatched_at: null,
          });
        }
        return { rows: [], rowCount: 1 };
      }
      if (norm.startsWith('SELECT id, task_kind, dedupe_key, payload, attempt_count FROM msg_file_grant_outbox')) {
        return {
          rows: store.filter((item) => !item.dispatched_at),
          rowCount: store.filter((item) => !item.dispatched_at).length,
        };
      }
      if (norm.startsWith('UPDATE msg_file_grant_outbox SET dispatched_at = now()')) {
        const found = store.find((item) => item.id === Number(params[0]));
        if (found) found.dispatched_at = new Date().toISOString();
        return { rows: [], rowCount: 1 };
      }
      if (norm.startsWith('UPDATE msg_file_grant_outbox SET attempt_count =')) {
        const found = store.find((item) => item.id === Number(params[0]));
        if (found) found.attempt_count = Number(params[1]);
        return { rows: [], rowCount: 1 };
      }
      throw new Error(`Unexpected SQL: ${norm}`);
    };

    const mockPool = {
      query: queryFn,
      connect: async () => ({
        query: queryFn,
        release: () => {},
      }),
    } as unknown as Pool;

    const convId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const userId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const msgId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

    await enqueueMemberGrantSync(mockPool, convId, [
      { userId, visibleFromSeq: 0, visibleUntilSeq: 12, active: false },
    ]);
    await enqueueMessageGrantRevocation(mockPool, userId, msgId);
    expect(store).toHaveLength(2);

    // 1st flush: file-api is temporarily down (503) -> items remain undispatched with attempt_count=1
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, revokedCount: 1 }), { status: 200 }));

    try {
      const first = await flushPendingFileGrantOutboxOnce(mockPool, makeTestConfig());
      expect(first).toEqual({ delivered: 0, retried: 2 });
      expect(store.every((r) => r.attempt_count === 1 && r.dispatched_at === null)).toBe(true);

      // 2nd flush: file-api recovers -> both member revocation & attachment revocation succeed
      const second = await flushPendingFileGrantOutboxOnce(mockPool, makeTestConfig());
      expect(second).toEqual({ delivered: 2, retried: 0 });
      expect(store.every((r) => r.dispatched_at !== null)).toBe(true);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
