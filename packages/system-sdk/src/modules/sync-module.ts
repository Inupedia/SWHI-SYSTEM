import {
  SyncInvalidateRequestSchema,
  SyncInvalidationEventSchema,
  type SyncInvalidateRequest,
  type SyncInvalidationEvent,
  type SyncTopic,
} from '@swhi/system-contracts';
import { WorkspaceSdkError } from '../errors.js';
import type { RpcTransport } from '../transport/port-transport.js';

export interface SyncSubscribeOptions {
  /**
   * Coalesce rapid bursts within `debounceMs` (default `120` ms).
   * Pass `0` to invoke the listener synchronously on every validated event.
   */
  debounceMs?: number;
}

export interface SyncSdk {
  invalidate(input: SyncInvalidateRequest): Promise<void>;
  subscribe(
    topics: SyncTopic | readonly SyncTopic[],
    listener: (event: SyncInvalidationEvent) => void,
    options?: SyncSubscribeOptions
  ): () => void;
}

export interface InternalSyncModule {
  readonly api: SyncSdk;
  dispose(): void;
}

function generateSyncEventId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `sync-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function createSyncModule(transport: RpcTransport): InternalSyncModule {
  const activeTimers = new Set<ReturnType<typeof setTimeout>>();

  return {
    api: {
      async invalidate(input: SyncInvalidateRequest): Promise<void> {
        const candidate = {
          ...input,
          eventId: input.eventId ?? generateSyncEventId(),
        };
        const parsed = SyncInvalidateRequestSchema.safeParse(candidate);
        if (!parsed.success) {
          throw new WorkspaceSdkError(
            'INVALID_ARGUMENT',
            parsed.error.issues[0]?.message ?? 'Invalid sync.invalidate payload'
          );
        }
        await transport.request('sync.invalidate', parsed.data);
      },

      subscribe(topics, listener, options): () => void {
        const topicSet = new Set<SyncTopic>(Array.isArray(topics) ? topics : [topics]);
        if (topicSet.size === 0) return () => {};
        const debounceMs = Math.max(0, options?.debounceMs ?? 120);
        let timer: ReturnType<typeof setTimeout> | null = null;
        let latestEvent: SyncInvalidationEvent | null = null;

        const clearPending = () => {
          if (timer !== null) {
            clearTimeout(timer);
            activeTimers.delete(timer);
            timer = null;
          }
          latestEvent = null;
        };

        const unsub = transport.onEvent('sync.invalidated', (raw) => {
          const parsed = SyncInvalidationEventSchema.safeParse(raw);
          if (!parsed.success || !topicSet.has(parsed.data.topic)) return;
          if (debounceMs === 0) {
            listener(parsed.data);
            return;
          }
          latestEvent = parsed.data;
          if (timer !== null) return;
          timer = setTimeout(() => {
            if (timer !== null) activeTimers.delete(timer);
            timer = null;
            const toDeliver = latestEvent;
            latestEvent = null;
            if (toDeliver) {
              listener(toDeliver);
            }
          }, debounceMs);
          activeTimers.add(timer);
        });

        return () => {
          clearPending();
          unsub();
        };
      },
    },

    dispose() {
      for (const timer of activeTimers) {
        clearTimeout(timer);
      }
      activeTimers.clear();
    },
  };
}

export interface WorkspaceSyncWatcherClient {
  readonly sync?: Partial<Pick<SyncSdk, 'subscribe'>>;
  readonly lifecycle?: {
    onStateChange?(listener: (state: 'active' | 'idle') => void): () => void;
    onFocusChange?(listener: (focused: boolean) => void): () => void;
  };
}

export interface SubscribeWorkspaceSyncOptions {
  /** Connected `WorkspaceClient` (pass `null`/`undefined` in standalone dev mode). */
  client: WorkspaceSyncWatcherClient | null | undefined;
  /** Domain invalidation topics that immediately trigger `onRevalidate`. */
  topics: readonly SyncTopic[];
  /** Authoritative refetch callback invoked on invalidation or stale focus return. */
  onRevalidate: (reason: 'sync' | 'focus' | 'active', event?: SyncInvalidationEvent) => void;
  /** Debounce window for `sync.invalidated` bursts (default `120` ms). */
  debounceMs?: number;
  /**
   * Minimum age since last focus/sync revalidation before a window focus or
   * standalone tab visibility return triggers a background SWR check (default `15_000` ms).
   * Pass `0` to revalidate on every focus gain, or `false` to disable focus SWR.
   */
  focusStaleMs?: number | false;
}

/**
 * Unified reactive invalidation + stale-on-focus watcher for embedded & standalone apps.
 */
export function subscribeWorkspaceSync(options: SubscribeWorkspaceSyncOptions): () => void {
  const { client, topics, onRevalidate, debounceMs = 120, focusStaleMs = 15_000 } = options;
  const disposers: Array<() => void> = [];
  let lastRevalidatedAt = Date.now();

  const triggerIfStale = (reason: 'focus' | 'active') => {
    if (focusStaleMs === false) return;
    const now = Date.now();
    if (focusStaleMs > 0 && now - lastRevalidatedAt < focusStaleMs) return;
    lastRevalidatedAt = now;
    onRevalidate(reason);
  };

  if (client) {
    if (topics.length > 0 && typeof client.sync?.subscribe === 'function') {
      disposers.push(
        client.sync.subscribe(
          topics,
          (event) => {
            lastRevalidatedAt = Date.now();
            onRevalidate('sync', event);
          },
          { debounceMs }
        )
      );
    }
    if (client.lifecycle?.onFocusChange) {
      disposers.push(
        client.lifecycle.onFocusChange((focused) => {
          if (focused) triggerIfStale('focus');
        })
      );
    }
    if (client.lifecycle?.onStateChange) {
      disposers.push(
        client.lifecycle.onStateChange((state) => {
          if (state === 'active') triggerIfStale('active');
        })
      );
    }
  } else if (typeof window !== 'undefined' && focusStaleMs !== false) {
    const onWindowFocus = () => triggerIfStale('focus');
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        triggerIfStale('focus');
      }
    };
    window.addEventListener('focus', onWindowFocus);
    disposers.push(() => window.removeEventListener('focus', onWindowFocus));
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility);
      disposers.push(() => document.removeEventListener('visibilitychange', onVisibility));
    }
  }

  return () => {
    for (const dispose of disposers.splice(0)) {
      dispose();
    }
  };
}
