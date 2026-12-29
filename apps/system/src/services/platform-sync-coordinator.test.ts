import { describe, expect, it, vi } from 'vitest';
import type { CrossTabSignal, SystemRuntime } from '@swhi/system-runtime';
import {
  PlatformSyncCoordinator,
  type EventSourceLike,
} from './platform-sync-coordinator';

function createFakeRuntime() {
  const broadcasted: CrossTabSignal[] = [];
  const crossTabListeners = new Set<(sig: CrossTabSignal) => void>();
  const runtime = {
    kind: 'web',
    lifecycle: {
      onCrossTabSignal(cb: (sig: CrossTabSignal) => void) {
        crossTabListeners.add(cb);
        return () => crossTabListeners.delete(cb);
      },
      broadcastSignal(sig: CrossTabSignal) {
        broadcasted.push(sig);
      },
    },
  } as unknown as SystemRuntime;
  return {
    runtime,
    broadcasted,
    emitCrossTab(sig: CrossTabSignal) {
      for (const cb of crossTabListeners) cb(sig);
    },
  };
}

class FakeEventSource implements EventSourceLike {
  readyState = 1;
  onerror: ((ev: Event) => void) | null = null;
  private readonly handlers = new Map<string, Set<(ev: MessageEvent) => void>>();
  closed = false;

  addEventListener(type: string, listener: (ev: MessageEvent) => void): void {
    let set = this.handlers.get(type);
    if (!set) {
      set = new Set();
      this.handlers.set(type, set);
    }
    set.add(listener);
  }

  emit(type: string, data: unknown): void {
    const ev = { data: JSON.stringify(data) } as MessageEvent;
    for (const cb of this.handlers.get(type) ?? []) cb(ev);
  }

  close(): void {
    this.closed = true;
    this.readyState = 2;
  }
}

describe('PlatformSyncCoordinator', () => {
  it('deduplicates local SDK invalidation + follow-up SSE within 250ms and never re-broadcasts SSE to BroadcastChannel', () => {
    vi.useFakeTimers();
    try {
      const { runtime, broadcasted } = createFakeRuntime();
      let esInstance: FakeEventSource | null = null;
      let authenticated = true;
      let refreshCatalogCalls = 0;
      let refreshSessionCalls = 0;

      const coord = new PlatformSyncCoordinator({
        apiBaseUrl: '/api/v1',
        runtime,
        getSessionState: () => ({ epoch: 1, authenticated, online: true }),
        onRefreshSession: () => {
          refreshSessionCalls += 1;
        },
        onRefreshPreferences: () => {},
        onRefreshCatalog: () => {
          refreshCatalogCalls += 1;
        },
        onRefreshNotifications: () => {},
        dedupWindowMs: 250,
        createEventSource: () => {
          esInstance = new FakeEventSource();
          return esInstance;
        },
      });
      coord.bindCrossTabSignals();
      coord.syncConnectionState();
      expect(esInstance).not.toBeNull();

      const delivered: Array<{ topic: string; sourceWindowId?: string }> = [];
      coord.subscribe((event, meta) => {
        delivered.push({ topic: event.topic, sourceWindowId: meta.sourceWindowId });
      });

      // 1) Window A emits local invalidation at t=0ms
      coord.publishFromWindow({
        windowId: 'win-ai',
        sourceAppId: 'ai.workspace',
        request: { eventId: 'evt-local-001', topic: 'ai.agents.changed' },
      });
      expect(delivered).toEqual([{ topic: 'ai.agents.changed', sourceWindowId: 'win-ai' }]);
      expect(broadcasted).toHaveLength(1);

      // 2) Server SSE arrives 40ms later with the same topic -> suppressed by 250ms dedup window!
      vi.advanceTimersByTime(40);
      esInstance!.emit('sync.invalidated', {
        type: 'sync.invalidated',
        eventId: 'evt-sse-002',
        topic: 'ai.agents.changed',
        sourceAppId: 'ai.workspace',
        occurredAt: new Date().toISOString(),
      });
      expect(delivered).toHaveLength(1);
      // SSE must NEVER broadcast to CrossTabSignal
      expect(broadcasted).toHaveLength(1);

      // 3) After 300ms, a remote admin catalog update arrives via SSE -> triggers catalog refresh without BroadcastChannel
      vi.advanceTimersByTime(300);
      esInstance!.emit('sync.invalidated', {
        type: 'sync.invalidated',
        eventId: 'evt-sse-catalog-1',
        topic: 'catalog.apps.changed',
        occurredAt: new Date().toISOString(),
      });
      expect(refreshCatalogCalls).toBe(1);
      expect(broadcasted).toHaveLength(1);

      // 4) Remote lock signal closes SSE and refreshes session immediately
      esInstance!.emit('session.locked', { type: 'session.locked' });
      expect(esInstance!.closed).toBe(true);
      expect(refreshSessionCalls).toBe(1);

      authenticated = false;
      coord.syncConnectionState();
      coord.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('synthesizes full-topic invalidation and refreshes session/preferences on SSE reconnect within the same epoch', () => {
    const { runtime, broadcasted } = createFakeRuntime();
    let esInstance: FakeEventSource | null = null;
    let refreshSessionCalls = 0;
    let refreshPreferencesCalls = 0;
    let refreshCatalogCalls = 0;
    let refreshNotificationsCalls = 0;

    const coord = new PlatformSyncCoordinator({
      apiBaseUrl: '/api/v1',
      runtime,
      getSessionState: () => ({ epoch: 5, authenticated: true, online: true }),
      onRefreshSession: () => {
        refreshSessionCalls += 1;
      },
      onRefreshPreferences: () => {
        refreshPreferencesCalls += 1;
      },
      onRefreshCatalog: () => {
        refreshCatalogCalls += 1;
      },
      onRefreshNotifications: () => {
        refreshNotificationsCalls += 1;
      },
      createEventSource: () => {
        esInstance = new FakeEventSource();
        return esInstance;
      },
    });
    coord.syncConnectionState();
    const seenTopics: string[] = [];
    coord.subscribe((ev) => seenTopics.push(ev.topic));

    // Initial connect: must NOT trigger synthetic full-topic invalidation storm
    esInstance!.emit('connected', { status: 'connected' });
    expect(seenTopics).toHaveLength(0);
    expect(refreshSessionCalls).toBe(0);

    // Subsequent `connected` event (EventSource auto-reconnect after network blip):
    // triggers full-topic invalidation across all domains without BroadcastChannel spam
    esInstance!.emit('connected', { status: 'connected' });
    expect(seenTopics).toContain('todos.changed');
    expect(seenTopics).toContain('files.node.changed');
    expect(seenTopics).toContain('message.unread.changed');
    expect(seenTopics).toContain('catalog.apps.changed');
    expect(refreshSessionCalls).toBe(1);
    expect(refreshPreferencesCalls).toBe(1);
    expect(refreshCatalogCalls).toBeGreaterThanOrEqual(1);
    expect(refreshNotificationsCalls).toBe(1);
    expect(broadcasted).toHaveLength(0);

    coord.dispose();
  });
});
