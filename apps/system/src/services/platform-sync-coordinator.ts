import {
  SYNC_TOPICS,
  SyncInvalidationEventSchema,
  type AppId,
  type SyncInvalidateRequest,
  type SyncInvalidationEvent,
  type SyncTopic,
} from '@swhi/system-contracts';
import type { SystemRuntime } from '@swhi/system-runtime';

export interface EventSourceLike {
  readonly readyState: number;
  onerror: ((ev: Event) => void) | null;
  addEventListener(type: string, listener: (ev: MessageEvent) => void): void;
  close(): void;
}

export type SyncDeliveryMeta = {
  origin: 'local' | 'sse' | 'cross-tab';
  sourceWindowId?: string;
};

export type HostSyncListener = (event: SyncInvalidationEvent, meta: SyncDeliveryMeta) => void;

export interface PlatformSyncCoordinatorDeps {
  apiBaseUrl: string;
  runtime: SystemRuntime;
  getSessionState: () => {
    epoch: number;
    authenticated: boolean;
    online: boolean;
  };
  onRefreshSession: () => void;
  onRefreshPreferences: () => void;
  onRefreshCatalog: () => void;
  onRefreshNotifications: () => void;
  dedupWindowMs?: number;
  createEventSource?: (url: string) => EventSourceLike | null;
}

function makeEventId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `host-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

const MAX_SEEN_EVENT_IDS = 512;

function defaultEventSourceFactory(url: string): EventSourceLike | null {
  if (typeof EventSource === 'undefined') return null;
  return new EventSource(url, { withCredentials: true });
}

/**
 * Desktop Host central reactive sync coordinator:
 * - Maintains ONE platform SSE stream (`GET /api/v1/me/events`) while authenticated & online.
 * - Deduplicates local `sdk.sync.invalidate` + incoming SSE within `dedupWindowMs` (250ms)
 *   so same-desktop mutations achieve 0ms response without double-refetch storms.
 * - Bridges local signals across same-browser tabs via `runtime.lifecycle.broadcastSignal`,
 *   never re-broadcasting server SSE events to avoid multi-tab amplification.
 */
export class PlatformSyncCoordinator {
  private readonly listeners = new Set<HostSyncListener>();
  private readonly seenEventIds = new Set<string>();
  private readonly recentTopicAt = new Map<string, number>();
  private readonly dedupWindowMs: number;
  private readonly streamUrl: string;
  private readonly createEventSource: (url: string) => EventSourceLike | null;

  private activeSource: EventSourceLike | null = null;
  private activeEpoch = -1;
  private connectedEpoch = -1;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private unsubCrossTab: (() => void) | null = null;
  private disposed = false;

  constructor(private readonly deps: PlatformSyncCoordinatorDeps) {
    this.dedupWindowMs = deps.dedupWindowMs ?? 250;
    this.streamUrl = `${deps.apiBaseUrl.replace(/\/+$/, '')}/me/events`;
    this.createEventSource = deps.createEventSource ?? defaultEventSourceFactory;
  }

  bindCrossTabSignals(): () => void {
    this.unsubCrossTab?.();
    this.unsubCrossTab = this.deps.runtime.lifecycle.onCrossTabSignal((signal) => {
      if (
        signal.type === 'session.logged_out' ||
        signal.type === 'session.locked' ||
        signal.type === 'session.unlocked'
      ) {
        this.deps.onRefreshSession();
        return;
      }
      if (signal.type === 'preferences.updated') {
        if (this.deps.getSessionState().authenticated) {
          this.deps.onRefreshPreferences();
        }
        return;
      }
      if (signal.type === 'sync.invalidated') {
        if (!this.deps.getSessionState().authenticated) return;
        this.ingestInvalidation(
          {
            eventId: signal.eventId,
            topic: signal.topic,
            occurredAt: new Date(signal.timestamp || Date.now()).toISOString(),
          },
          { origin: 'cross-tab' }
        );
      }
    });
    return () => {
      this.unsubCrossTab?.();
      this.unsubCrossTab = null;
    };
  }

  syncConnectionState(): void {
    if (this.disposed) return;
    const { epoch, authenticated, online } = this.deps.getSessionState();
    if (!authenticated || !online) {
      this.connectedEpoch = -1;
      this.closeStream();
      return;
    }
    if (this.activeSource && this.activeEpoch === epoch) {
      return;
    }
    if (this.activeEpoch !== epoch) {
      this.connectedEpoch = -1;
    }
    this.closeStream();
    this.openStream(epoch);
  }

  publishFromWindow(params: {
    windowId: string;
    sourceAppId: AppId;
    request: SyncInvalidateRequest;
  }): SyncInvalidationEvent {
    const event: SyncInvalidationEvent = {
      eventId: params.request.eventId ?? makeEventId(),
      topic: params.request.topic,
      sourceAppId: params.sourceAppId,
      ...(params.request.resourceId ? { resourceId: params.request.resourceId } : {}),
      ...(params.request.projectId ? { projectId: params.request.projectId } : {}),
      occurredAt: new Date().toISOString(),
    };
    this.ingestInvalidation(event, {
      origin: 'local',
      sourceWindowId: params.windowId,
    });
    return event;
  }

  publishLocal(topic: SyncTopic): SyncInvalidationEvent {
    const event: SyncInvalidationEvent = {
      eventId: makeEventId(),
      topic,
      occurredAt: new Date().toISOString(),
    };
    this.ingestInvalidation(event, { origin: 'local' });
    return event;
  }

  subscribe(listener: HostSyncListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  ingestInvalidation(event: SyncInvalidationEvent, meta: SyncDeliveryMeta): boolean {
    if (this.disposed) return false;
    if (this.seenEventIds.has(event.eventId)) return false;
    this.rememberEventId(event.eventId);

    const now = Date.now();
    const dedupKey = `${event.topic}:${event.resourceId ?? '*'}:${event.projectId ?? '*'}`;
    const prevAt = this.recentTopicAt.get(dedupKey);
    if (prevAt !== undefined && now - prevAt < this.dedupWindowMs) {
      return false;
    }
    this.recentTopicAt.set(dedupKey, now);
    if (this.recentTopicAt.size > 256) {
      const firstKey = this.recentTopicAt.keys().next().value;
      if (firstKey !== undefined) this.recentTopicAt.delete(firstKey);
    }

    if (meta.origin === 'local') {
      this.deps.runtime.lifecycle.broadcastSignal({
        type: 'sync.invalidated',
        eventId: event.eventId,
        topic: event.topic,
        timestamp: now,
      });
    }

    this.dispatchHostReactions(event.topic, meta.origin);

    for (const listener of Array.from(this.listeners)) {
      try {
        listener(event, meta);
      } catch {
        // Isolate subscriber errors
      }
    }
    return true;
  }

  private dispatchHostReactions(topic: SyncTopic, origin: SyncDeliveryMeta['origin']): void {
    if (
      topic === 'catalog.apps.changed' ||
      topic === 'catalog.widgets.changed' ||
      topic === 'session.grants.changed'
    ) {
      this.deps.onRefreshCatalog();
    } else if (topic === 'notifications.changed') {
      this.deps.onRefreshNotifications();
    } else if (topic === 'session.profile.changed' && origin !== 'local') {
      this.deps.onRefreshSession();
    }
  }

  private rememberEventId(eventId: string): void {
    this.seenEventIds.add(eventId);
    if (this.seenEventIds.size > MAX_SEEN_EVENT_IDS) {
      const oldest = this.seenEventIds.values().next().value;
      if (oldest !== undefined) this.seenEventIds.delete(oldest);
    }
  }

  private openStream(epoch: number): void {
    let es: EventSourceLike | null = null;
    try {
      es = this.createEventSource(this.streamUrl);
    } catch {
      es = null;
    }
    if (!es) return;

    this.activeSource = es;
    this.activeEpoch = epoch;

    es.addEventListener('connected', () => {
      if (this.disposed || this.activeSource !== es) return;
      this.reconnectAttempt = 0;
      const isReconnect = this.connectedEpoch === epoch;
      this.connectedEpoch = epoch;
      if (isReconnect) {
        // Compensate for any invalidations missed while SSE was disconnected (no server replay buffer).
        // `session.profile.changed` in SYNC_TOPICS triggers `onRefreshSession()` once via `dispatchHostReactions`.
        this.recentTopicAt.clear();
        this.deps.onRefreshPreferences();
        const occurredAt = new Date().toISOString();
        for (const topic of SYNC_TOPICS) {
          this.ingestInvalidation(
            {
              eventId: makeEventId(),
              topic,
              occurredAt,
            },
            { origin: 'sse' }
          );
        }
      }
    });

    es.addEventListener('sync.invalidated', (ev: MessageEvent) => {
      if (this.disposed || this.activeSource !== es) return;
      try {
        const raw = JSON.parse(String(ev.data));
        const parsed = SyncInvalidationEventSchema.safeParse(raw);
        if (parsed.success) {
          this.ingestInvalidation(parsed.data, { origin: 'sse' });
        }
      } catch {
        // Ignore malformed SSE frame
      }
    });

    const onRemoteSessionChange = () => {
      if (this.disposed || this.activeSource !== es) return;
      this.closeStream();
      this.deps.onRefreshSession();
    };
    es.addEventListener('session.locked', onRemoteSessionChange);
    es.addEventListener('session.expired', onRemoteSessionChange);

    es.onerror = () => {
      if (this.disposed || this.activeSource !== es) return;
      // EventSource CLOSED === 2 (e.g. HTTP 401 / 423); re-verify session and schedule backoff
      if (es.readyState === 2) {
        this.closeStream();
        this.deps.onRefreshSession();
        this.scheduleReconnect(epoch);
      }
    };
  }

  private scheduleReconnect(epoch: number): void {
    if (this.disposed || this.reconnectTimer !== null) return;
    const delayMs = Math.min(15_000, 1_500 * 2 ** Math.min(3, this.reconnectAttempt));
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      const current = this.deps.getSessionState();
      if (!this.disposed && current.authenticated && current.online && current.epoch === epoch) {
        this.openStream(epoch);
      }
    }, delayMs);
  }

  private closeStream(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const current = this.activeSource;
    this.activeSource = null;
    this.activeEpoch = -1;
    if (current) {
      try {
        current.close();
      } catch {
        // Ignore close errors
      }
    }
  }

  dispose(): void {
    this.disposed = true;
    this.closeStream();
    this.unsubCrossTab?.();
    this.unsubCrossTab = null;
    this.listeners.clear();
    this.seenEventIds.clear();
    this.recentTopicAt.clear();
  }
}
