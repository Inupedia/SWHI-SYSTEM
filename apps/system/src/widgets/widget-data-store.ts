import {
  WidgetDataSchema,
  serializeWidgetConfigParam,
  type SyncTopic,
  type WidgetData,
  type WidgetDefinition,
} from '@swhi/system-contracts';
import { PlatformApiError } from '../services/platform-api-client';
import type { WorkspaceController } from '../services/workspace-controller';

export interface WidgetDataSnapshot {
  readonly key: string;
  readonly status: 'loading' | 'ready' | 'error';
  readonly data: WidgetData | null;
  readonly error: string | null;
  readonly fetchedAt: number | null;
}

interface WidgetCacheEntry {
  snapshot: WidgetDataSnapshot;
  activePollers: number;
  refCount: number;
  refreshIntervalMs: number;
  inFlight: AbortController | null;
  timerId: number | null;
  stopPolling: boolean;
  definition: WidgetDefinition;
  config?: Record<string, string | number | boolean>;
  sessionEpoch: number;
}

export interface WidgetDataFetchTarget {
  readonly sessionEpoch: number;
  readonly definition: WidgetDefinition;
  readonly config?: Record<string, string | number | boolean>;
  readonly preview?: boolean;
}

export function buildWidgetDataCacheKey(
  sessionEpoch: number,
  definition: WidgetDefinition,
  config?: Record<string, string | number | boolean>
): string {
  const serializedConfig = serializeWidgetConfigParam(config) ?? '';
  return JSON.stringify([
    sessionEpoch,
    definition.id,
    definition.source,
    definition.rendererKind,
    definition.dataProviderKey ?? '',
    serializedConfig,
  ]);
}

/**
 * Decoupled Widget Data Cache & Polling Store (W06):
 * - Separates network fetching & polling timers from React component mount/unmount lifecycles
 * - Dragging a widget (card -> floating overlay -> settled card) reuses the cached snapshot
 *   synchronously with ZERO duplicate requests and ZERO loading flicker
 * - Deduplicates concurrent requests across board cards, overlays, and gallery previews
 * - Keyed by `(sessionEpoch, widgetId, normalizedConfig)` so multi-instance configs stay isolated
 * - Automatically purges all cached snapshots and aborts in-flight requests on sessionEpoch / lock changes
 */
export class WidgetDataCacheStore {
  private readonly entries = new Map<string, WidgetCacheEntry>();
  private readonly listenersByKey = new Map<string, Set<() => void>>();
  private lastEpoch: number;
  private lastAuthenticated: boolean;
  private unsubscribeWorkspace: (() => void) | null = null;
  private unsubscribeSync: (() => void) | null = null;
  private removeVisibilityListener: (() => void) | null = null;

  constructor(private readonly workspace: WorkspaceController) {
    const initial = workspace.getSnapshot();
    this.lastEpoch = initial.sessionEpoch;
    this.lastAuthenticated = initial.session?.status === 'authenticated';

    this.unsubscribeWorkspace = workspace.subscribe(() => {
      const snap = workspace.getSnapshot();
      const auth = snap.session?.status === 'authenticated';
      if (snap.sessionEpoch !== this.lastEpoch || (this.lastAuthenticated && !auth)) {
        this.lastEpoch = snap.sessionEpoch;
        this.lastAuthenticated = auth;
        this.clearAll();
      } else {
        this.lastAuthenticated = auth;
      }
    });

    this.unsubscribeSync =
      workspace.sync?.subscribe?.((event) => {
        this.invalidateByTopic(event.topic);
      }) ?? null;

    if (typeof document !== 'undefined') {
      const onVisibilityChange = () => {
        if (document.visibilityState === 'hidden') {
          for (const entry of this.entries.values()) {
            if (entry.timerId !== null) {
              window.clearTimeout(entry.timerId);
              entry.timerId = null;
            }
          }
        } else {
          for (const [key, entry] of this.entries.entries()) {
            if (entry.activePollers > 0 && !entry.stopPolling && !entry.inFlight) {
              this.scheduleNext(key, entry);
            }
          }
        }
      };
      document.addEventListener('visibilitychange', onVisibilityChange);
      this.removeVisibilityListener = () => {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      };
    }
  }

  getSnapshot(key: string): WidgetDataSnapshot | undefined {
    return this.entries.get(key)?.snapshot;
  }

  subscribe(key: string, listener: () => void): () => void {
    let set = this.listenersByKey.get(key);
    if (!set) {
      set = new Set();
      this.listenersByKey.set(key, set);
    }
    set.add(listener);
    return () => {
      const current = this.listenersByKey.get(key);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) {
        this.listenersByKey.delete(key);
      }
    };
  }

  retain(target: WidgetDataFetchTarget): () => void {
    const key = buildWidgetDataCacheKey(target.sessionEpoch, target.definition, target.config);
    let entry = this.entries.get(key);
    const interval = Math.max(15_000, target.definition.refreshIntervalMs ?? 60_000);

    if (!entry) {
      entry = {
        snapshot: {
          key,
          status: 'loading',
          data: null,
          error: null,
          fetchedAt: null,
        },
        activePollers: 0,
        refCount: 0,
        refreshIntervalMs: interval,
        inFlight: null,
        timerId: null,
        stopPolling: false,
        definition: target.definition,
        config: target.config,
        sessionEpoch: target.sessionEpoch,
      };
      this.entries.set(key, entry);
    } else {
      entry.definition = target.definition;
      entry.config = target.config;
      entry.refreshIntervalMs = Math.min(entry.refreshIntervalMs, interval);
    }

    entry.refCount += 1;
    if (!target.preview) {
      entry.activePollers += 1;
    }

    const now = Date.now();
    const isFresh =
      entry.snapshot.data !== null &&
      entry.snapshot.fetchedAt !== null &&
      now - entry.snapshot.fetchedAt < entry.refreshIntervalMs;

    if (!isFresh && !entry.inFlight && !entry.stopPolling) {
      void this.fetchEntry(key, entry);
    } else if (!target.preview && entry.timerId === null && !entry.inFlight && !entry.stopPolling) {
      this.scheduleNext(key, entry);
    }

    let released = false;
    return () => {
      if (released) return;
      released = true;
      const current = this.entries.get(key);
      if (!current) return;
      current.refCount = Math.max(0, current.refCount - 1);
      if (!target.preview) {
        current.activePollers = Math.max(0, current.activePollers - 1);
      }
      if (current.activePollers === 0 && current.timerId !== null) {
        window.clearTimeout(current.timerId);
        current.timerId = null;
      }
      // Keep cached data snapshot in memory across quick drag/remount cycles.
      // Only abort if no data has ever been fetched and nobody is watching anymore.
      if (current.refCount === 0 && current.snapshot.data === null && current.inFlight) {
        current.inFlight.abort();
        current.inFlight = null;
      }
    };
  }

  refresh(target: WidgetDataFetchTarget): void {
    const key = buildWidgetDataCacheKey(target.sessionEpoch, target.definition, target.config);
    const entry = this.entries.get(key);
    if (!entry) return;
    entry.definition = target.definition;
    entry.config = target.config;
    entry.stopPolling = false;
    if (entry.timerId !== null) {
      window.clearTimeout(entry.timerId);
      entry.timerId = null;
    }
    void this.fetchEntry(key, entry);
  }

  clearAll(): void {
    for (const entry of this.entries.values()) {
      if (entry.timerId !== null) {
        window.clearTimeout(entry.timerId);
        entry.timerId = null;
      }
      if (entry.inFlight) {
        entry.inFlight.abort();
        entry.inFlight = null;
      }
    }
    this.entries.clear();
    for (const set of this.listenersByKey.values()) {
      for (const listener of [...set]) {
        listener();
      }
    }
  }

  invalidateByTopic(topic: SyncTopic): void {
    if (!this.isTabVisible()) return;
    for (const [key, entry] of this.entries.entries()) {
      if (entry.activePollers <= 0 || entry.inFlight) continue;
      const targetKey =
        `${entry.definition.id} ${entry.definition.dataProviderKey ?? ''}`.toLowerCase();
      const matched =
        topic === 'catalog.widgets.changed' ||
        topic === 'catalog.apps.changed' ||
        ((topic === 'files.node.changed' || topic === 'files.space.changed') &&
          targetKey.includes('files')) ||
        ((topic === 'pm.project.changed' || topic === 'pm.task.changed') &&
          (targetKey.includes('production') || targetKey.includes('todo'))) ||
        (topic === 'todos.changed' &&
          (targetKey.includes('todo') ||
            targetKey.includes('mentions') ||
            targetKey.includes('production'))) ||
        (topic === 'message.unread.changed' && targetKey.includes('message')) ||
        (topic === 'notifications.changed' &&
          (targetKey.includes('notification') || targetKey.includes('unread')));
      if (!matched) continue;
      entry.stopPolling = false;
      if (entry.timerId !== null) {
        window.clearTimeout(entry.timerId);
        entry.timerId = null;
      }
      void this.fetchEntry(key, entry);
    }
  }

  dispose(): void {
    this.clearAll();
    this.listenersByKey.clear();
    this.unsubscribeWorkspace?.();
    this.unsubscribeWorkspace = null;
    this.unsubscribeSync?.();
    this.unsubscribeSync = null;
    this.removeVisibilityListener?.();
    this.removeVisibilityListener = null;
  }

  private emit(key: string): void {
    const set = this.listenersByKey.get(key);
    if (!set) return;
    for (const listener of [...set]) {
      listener();
    }
  }

  private isTabVisible(): boolean {
    return typeof document === 'undefined' || document.visibilityState !== 'hidden';
  }

  private scheduleNext(key: string, entry: WidgetCacheEntry): void {
    if (entry.activePollers <= 0 || entry.stopPolling || !this.isTabVisible()) return;
    if (entry.timerId !== null) {
      window.clearTimeout(entry.timerId);
    }
    const elapsed = entry.snapshot.fetchedAt ? Date.now() - entry.snapshot.fetchedAt : 0;
    const delay = Math.max(1_000, entry.refreshIntervalMs - Math.max(0, elapsed));
    entry.timerId = window.setTimeout(() => {
      entry.timerId = null;
      const live = this.entries.get(key);
      if (!live || live.activePollers <= 0 || live.stopPolling || !this.isTabVisible()) return;
      void this.fetchEntry(key, live);
    }, delay);
  }

  private async fetchEntry(key: string, entry: WidgetCacheEntry): Promise<void> {
    if (entry.inFlight) return;
    const snap = this.workspace.getSnapshot();
    if (snap.sessionEpoch !== entry.sessionEpoch || snap.session?.status !== 'authenticated') {
      return;
    }
    const api = this.workspace.api;
    if (!api || typeof api.getWidgetData !== 'function') {
      return;
    }

    const controller = new AbortController();
    entry.inFlight = controller;

    const isCurrent = () => {
      if (controller.signal.aborted) return false;
      if (this.entries.get(key) !== entry) return false;
      const latest = this.workspace.getSnapshot();
      return (
        latest.sessionEpoch === entry.sessionEpoch && latest.session?.status === 'authenticated'
      );
    };

    try {
      const { id, source, rendererKind } = entry.definition;
      const res = await api.getWidgetData(id, {
        signal: controller.signal,
        config: entry.config,
      });
      const parsed = WidgetDataSchema.safeParse(res.data);
      if (
        res.widgetId !== id ||
        res.source !== source ||
        !parsed.success ||
        parsed.data.kind !== rendererKind
      ) {
        throw new Error('小组件数据格式无效');
      }
      if (isCurrent()) {
        entry.stopPolling = false;
        entry.snapshot = {
          key,
          status: 'ready',
          data: parsed.data,
          error: null,
          fetchedAt: Date.now(),
        };
        this.emit(key);
      }
    } catch (error) {
      if (isCurrent()) {
        const accessDenied =
          error instanceof PlatformApiError && [401, 403, 404, 423].includes(error.status);
        if (accessDenied) {
          entry.stopPolling = true;
        }
        entry.snapshot = {
          key,
          status: 'error',
          data: !accessDenied ? entry.snapshot.data : null,
          error: error instanceof Error ? error.message : '小组件数据加载失败',
          fetchedAt: !accessDenied ? entry.snapshot.fetchedAt : null,
        };
        this.emit(key);
      }
    } finally {
      if (entry.inFlight === controller) {
        entry.inFlight = null;
      }
      if (isCurrent() && entry.activePollers > 0 && !entry.stopPolling) {
        this.scheduleNext(key, entry);
      }
    }
  }
}

const storesByWorkspace = new WeakMap<WorkspaceController, WidgetDataCacheStore>();

export function getWidgetDataStore(workspace: WorkspaceController): WidgetDataCacheStore {
  let store = storesByWorkspace.get(workspace);
  if (!store) {
    store = new WidgetDataCacheStore(workspace);
    storesByWorkspace.set(workspace, store);
  }
  return store;
}
