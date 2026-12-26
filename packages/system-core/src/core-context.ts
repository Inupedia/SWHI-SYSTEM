import type {
  WindowBounds,
  WindowId,
  WindowInstance,
  WindowSnapZone,
} from '@swhi/system-contracts';
import type { SystemEventBus } from './events/event-bus.js';
import type { SystemStoreApi } from './store/system-store.js';

export type CoreErrorCode =
  | 'APP_NOT_FOUND'
  | 'APP_UNAUTHORIZED'
  | 'APP_DISABLED'
  | 'INSTANCE_NOT_FOUND'
  | 'WINDOW_NOT_FOUND'
  | 'WINDOW_DIRTY'
  | 'INVALID_ROUTE'
  | 'INVALID_CONTEXT'
  | 'INVALID_ARGUMENT'
  | 'ACTION_NOT_ALLOWED';

export type CommandResult<T = void> =
  | { ok: true; value: T }
  | { ok: false; code: CoreErrorCode; message: string };

export interface LaunchAppOptions {
  route?: string;
  bounds?: WindowBounds;
  mode?: 'normal' | 'maximized';
  snapZone?: WindowSnapZone;
  restoreBounds?: WindowBounds;
}

export interface CoreCommandContext {
  readonly store: SystemStoreApi;
  readonly events: SystemEventBus;
  readonly now: () => number;
  readonly nextId: (prefix: string) => string;
  ok<T>(value: T): CommandResult<T>;
  fail<T = void>(code: CoreErrorCode, message: string): CommandResult<T>;
}

export function findHighestVisibleWindowId(
  windows: Record<WindowId, WindowInstance>,
  excludeId?: WindowId
): WindowId | null {
  let best: WindowInstance | null = null;
  for (const w of Object.values(windows)) {
    if (w.id === excludeId || w.mode === 'minimized') continue;
    if (!best || w.zIndex > best.zIndex) {
      best = w;
    }
  }
  return best?.id ?? null;
}
