import { describe, expect, it, vi } from 'vitest';
import { createWorkspaceClientFromTransport } from './client.js';
import { subscribeWorkspaceSync } from './modules/sync-module.js';
import type { RpcTransport } from './transport/port-transport.js';

function createMockTransport() {
  const requests: Array<{ method: string; payload: unknown }> = [];
  const listeners = new Map<string, Set<(payload: unknown) => void>>();
  const transport: RpcTransport = {
    async request(method, payload) {
      requests.push({ method, payload });
      return { ok: true } as never;
    },
    onEvent(event, cb) {
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      set.add(cb);
      return () => {
        set?.delete(cb);
      };
    },
    isConnected: () => true,
    dispose: () => listeners.clear(),
  };
  return {
    transport,
    requests,
    emit(event: string, payload: unknown) {
      for (const cb of listeners.get(event) ?? []) {
        cb(payload);
      }
    },
  };
}

describe('@swhi/system-sdk sync & focus module', () => {
  it('sends sync.invalidate with generated eventId and coalesces subscribed bursts', async () => {
    vi.useFakeTimers();
    try {
      const mock = createMockTransport();
      const client = createWorkspaceClientFromTransport(mock.transport);

      await client.sync.invalidate({ topic: 'ai.agents.changed' });
      expect(mock.requests).toHaveLength(1);
      expect(mock.requests[0]?.method).toBe('sync.invalidate');
      expect(mock.requests[0]?.payload).toMatchObject({
        topic: 'ai.agents.changed',
        eventId: expect.any(String),
      });

      const received: string[] = [];
      const unsub = client.sync.subscribe(
        ['ai.agents.changed', 'ai.policies.changed'],
        (evt) => received.push(`${evt.topic}:${evt.eventId}`),
        { debounceMs: 80 }
      );

      const nowIso = new Date().toISOString();
      mock.emit('sync.invalidated', {
        eventId: 'evt-00000001',
        topic: 'ai.agents.changed',
        occurredAt: nowIso,
      });
      mock.emit('sync.invalidated', {
        eventId: 'evt-00000002',
        topic: 'ai.policies.changed',
        occurredAt: nowIso,
      });
      mock.emit('sync.invalidated', {
        eventId: 'evt-ignored-01',
        topic: 'files.node.changed',
        occurredAt: nowIso,
      });

      expect(received).toHaveLength(0);
      vi.advanceTimersByTime(90);
      expect(received).toEqual(['ai.policies.changed:evt-00000002']);

      unsub();
      client.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('delivers window.focusChanged and triggers stale-on-focus revalidation via subscribeWorkspaceSync', () => {
    vi.useFakeTimers();
    try {
      const mock = createMockTransport();
      const client = createWorkspaceClientFromTransport(mock.transport);
      const reasons: string[] = [];

      const unsub = subscribeWorkspaceSync({
        client,
        topics: ['ai.agents.changed'],
        debounceMs: 0,
        focusStaleMs: 5_000,
        onRevalidate: (reason) => reasons.push(reason),
      });

      // Focus before stale window should not trigger
      mock.emit('window.focusChanged', { focused: true });
      expect(reasons).toEqual([]);

      // Advance beyond stale TTL, focus should trigger SWR
      vi.advanceTimersByTime(5_500);
      mock.emit('window.focusChanged', { focused: true });
      expect(reasons).toEqual(['focus']);

      // Direct sync invalidation always triggers immediately regardless of focus TTL
      mock.emit('sync.invalidated', {
        eventId: 'evt-direct-01',
        topic: 'ai.agents.changed',
        occurredAt: new Date().toISOString(),
      });
      expect(reasons).toEqual(['focus', 'sync']);

      unsub();
      client.dispose();
    } finally {
      vi.useRealTimers();
    }
  });
});
