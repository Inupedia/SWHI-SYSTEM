import type {
  AppId,
  GrantedApp,
  WindowInstance,
  WindowRestoreEntry,
} from '@swhi/system-contracts';
import type { SystemState } from './system-store.js';

export function selectGrantedApps(state: SystemState): GrantedApp[] {
  return Object.values(state.catalog).filter((entry) => entry.enabled);
}

export function selectOrderedWindows(state: SystemState): WindowInstance[] {
  return Object.values(state.windows).sort((a, b) => a.zIndex - b.zIndex);
}

export function selectVisibleWindows(state: SystemState): WindowInstance[] {
  return selectOrderedWindows(state).filter((w) => w.mode !== 'minimized');
}

export function selectFocusedWindow(state: SystemState): WindowInstance | null {
  if (!state.focusedWindowId) return null;
  const win = state.windows[state.focusedWindowId];
  if (!win || win.mode === 'minimized') return null;
  return win;
}

export function selectRunningAppIds(state: SystemState): Set<AppId> {
  const set = new Set<AppId>();
  for (const inst of Object.values(state.instances)) {
    if (inst.status === 'starting' || inst.status === 'running') {
      set.add(inst.appId);
    }
  }
  return set;
}

export function selectMinimizedAppIds(state: SystemState): Set<AppId> {
  const set = new Set<AppId>();
  for (const win of Object.values(state.windows)) {
    if (win.mode === 'minimized') {
      set.add(win.appId);
    }
  }
  return set;
}

export interface DockResolvedEntry {
  app: GrantedApp;
  pinned: boolean;
  running: boolean;
  minimized: boolean;
  focused: boolean;
  windowId: string | null;
}

/**
 * Single source of truth for Dock items: pinned + running apps deduplicated,
 * strictly filtered to enabled granted catalog entries.
 */
export function selectDockEntries(
  state: SystemState,
  pinnedAppIds: readonly AppId[]
): DockResolvedEntry[] {
  const seen = new Set<AppId>();
  const orderedIds: AppId[] = [];

  for (const id of pinnedAppIds) {
    const entry = state.catalog[id];
    if (entry?.enabled && !seen.has(id)) {
      seen.add(id);
      orderedIds.push(id);
    }
  }

  for (const win of selectOrderedWindows(state)) {
    const entry = state.catalog[win.appId];
    if (entry?.enabled && !seen.has(win.appId)) {
      seen.add(win.appId);
      orderedIds.push(win.appId);
    }
  }

  const pinnedSet = new Set(pinnedAppIds);
  const windowsByApp = new Map<AppId, WindowInstance[]>();
  for (const win of Object.values(state.windows)) {
    const list = windowsByApp.get(win.appId) ?? [];
    list.push(win);
    windowsByApp.set(win.appId, list);
  }

  return orderedIds.map((id) => {
    const app = state.catalog[id]!;
    const appWindows = windowsByApp.get(id) ?? [];
    const primary = appWindows[0] ?? null;
    const running = appWindows.length > 0;
    const minimized = running && appWindows.every((w) => w.mode === 'minimized');
    const focused = Boolean(
      state.focusedWindowId && appWindows.some((w) => w.id === state.focusedWindowId && w.mode !== 'minimized')
    );
    return {
      app,
      pinned: pinnedSet.has(id),
      running,
      minimized,
      focused,
      windowId: primary?.id ?? null,
    };
  });
}

/**
 * Produces strictly serializable window restore descriptors (no iframes, RPC ports, or tokens).
 */
export function selectSerializableRestoreEntries(state: SystemState): WindowRestoreEntry[] {
  const result: WindowRestoreEntry[] = [];
  for (const win of selectOrderedWindows(state)) {
    const entry = state.catalog[win.appId];
    if (!entry?.enabled) continue;
    const mode =
      win.mode === 'minimized' ? (win.restoreMode ?? 'normal') : win.mode;
    const bounds =
      mode === 'maximized' && win.restoreBounds ? win.restoreBounds : win.bounds;
    result.push({
      appId: win.appId,
      route: win.route,
      bounds: { ...bounds },
      mode,
    });
  }
  return result;
}
