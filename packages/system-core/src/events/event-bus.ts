import type {
  AppId,
  AppRuntimeState,
  InstanceId,
  WindowBounds,
  WindowId,
  WorkspaceContextRef,
} from '@swhi/system-contracts';

export type OverlayKind =
  | 'none'
  | 'launchpad'
  | 'spotlight'
  | 'mission-control'
  | 'control-center'
  | 'notifications'
  | 'clipboard';

export interface SystemEventMap {
  'catalog.updated': { appIds: AppId[]; revokedAppIds: AppId[] };
  'app.starting': { appId: AppId; instanceId: InstanceId; windowId: WindowId };
  'app.started': { appId: AppId; instanceId: InstanceId; windowId: WindowId };
  'app.failed': { appId: AppId; instanceId: InstanceId; code: string; message: string };
  'app.terminated': { appId: AppId; instanceId: InstanceId };
  'window.created': { windowId: WindowId; appId: AppId; instanceId: InstanceId };
  'window.focused': { windowId: WindowId | null };
  'window.moved': { windowId: WindowId; bounds: WindowBounds };
  'window.resized': { windowId: WindowId; bounds: WindowBounds };
  'window.minimized': { windowId: WindowId };
  'window.maximized': { windowId: WindowId };
  'window.restored': { windowId: WindowId };
  'window.closed': { windowId: WindowId; appId: AppId; instanceId: InstanceId };
  'window.titleChanged': { windowId: WindowId; title: string };
  'window.routeChanged': { windowId: WindowId; appId: AppId; route: string };
  'window.runtimeStateChanged': { windowId: WindowId; runtimeState: AppRuntimeState };
  'context.published': { windowId: WindowId; appId: AppId; context: WorkspaceContextRef };
  'context.cleared': { windowId: WindowId; appId: AppId };
  'overlay.changed': { overlay: OverlayKind };
  'session.expired': { reason: string };
  'session.reset': { reason: string };
}

export type SystemEventName = keyof SystemEventMap;
export type SystemEventHandler<K extends SystemEventName> = (payload: SystemEventMap[K]) => void;

export interface EventBusOptions {
  maxEmitDepth?: number;
  onListenerError?: (event: SystemEventName, error: unknown) => void;
}

export class SystemEventBus {
  private readonly listeners = new Map<SystemEventName, Set<(payload: unknown) => void>>();
  private emitDepth = 0;
  private readonly maxEmitDepth: number;
  private readonly onListenerError?: (event: SystemEventName, error: unknown) => void;

  constructor(options: EventBusOptions = {}) {
    this.maxEmitDepth = options.maxEmitDepth ?? 8;
    this.onListenerError = options.onListenerError;
  }

  on<K extends SystemEventName>(event: K, handler: SystemEventHandler<K>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    const wrapped = handler as (payload: unknown) => void;
    set.add(wrapped);
    return () => {
      set?.delete(wrapped);
      if (set && set.size === 0) {
        this.listeners.delete(event);
      }
    };
  }

  emit<K extends SystemEventName>(event: K, payload: SystemEventMap[K]): void {
    if (this.emitDepth >= this.maxEmitDepth) {
      this.onListenerError?.(
        event,
        new Error(`Event emission depth exceeded max (${this.maxEmitDepth}) for "${event}"`)
      );
      return;
    }

    const set = this.listeners.get(event);
    if (!set || set.size === 0) return;

    this.emitDepth += 1;
    try {
      // Snapshot listeners so unsubscribing inside a handler is safe
      for (const listener of Array.from(set)) {
        try {
          listener(payload);
        } catch (err) {
          this.onListenerError?.(event, err);
        }
      }
    } finally {
      this.emitDepth -= 1;
    }
  }

  listenerCount(event?: SystemEventName): number {
    if (event) return this.listeners.get(event)?.size ?? 0;
    let total = 0;
    for (const set of this.listeners.values()) total += set.size;
    return total;
  }

  clear(): void {
    this.listeners.clear();
  }
}
