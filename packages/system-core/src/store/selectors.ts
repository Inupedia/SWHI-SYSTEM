import {
  hasPermission,
  SafeRelativeRouteSchema,
  type AppId,
  type GrantedApp,
  type InstanceId,
  type SpotlightRegisteredCommandItem,
  type WindowId,
  type WindowInstance,
  type WindowRestoreEntry,
} from '@swhi/system-contracts';
import type { ActiveContextRecord, SystemState } from './system-store.js';

function isTransientApp(state: SystemState, appId: AppId): boolean {
  return Boolean(state.transientApps?.[appId]);
}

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

export function selectLastBusinessContext(state: SystemState): ActiveContextRecord | null {
  return state.lastBusinessContext ?? null;
}

/** True when Settings is visible and sits in front of all visible app windows. */
export function selectIsSettingsFrontmost(state: SystemState): boolean {
  if (!state.settingsOpen || state.settingsMinimized) return false;
  if (state.focusedWindowId && state.windows[state.focusedWindowId]?.mode !== 'minimized') {
    return false;
  }
  const settingsZ = state.settingsZIndex ?? 0;
  for (const win of Object.values(state.windows)) {
    if (win.mode !== 'minimized' && win.zIndex > settingsZ) {
      return false;
    }
  }
  return true;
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
    if (isTransientApp(state, win.appId)) continue;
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

export interface ShowDesktopActionState {
  mode: 'hide' | 'restore';
  disabled: boolean;
  targetCount: number;
}

export function selectShowDesktopActionState(state: SystemState): ShowDesktopActionState {
  const visibleApps = selectVisibleWindows(state);
  const settingsVisible = state.settingsOpen && !state.settingsMinimized;
  const visibleCount = visibleApps.length + (settingsVisible ? 1 : 0);
  if (visibleCount > 0) {
    return { mode: 'hide', disabled: false, targetCount: visibleCount };
  }
  const snap = state.declutterSnapshot;
  if (snap?.kind === 'desktop') {
    const restorableApps = snap.minimizedWindowIds.filter(
      (id) => state.windows[id]?.mode === 'minimized'
    ).length;
    const restorableSettings =
      snap.minimizedSettings && state.settingsOpen && state.settingsMinimized ? 1 : 0;
    const total = restorableApps + restorableSettings;
    if (total > 0) {
      return { mode: 'restore', disabled: false, targetCount: total };
    }
  }
  return { mode: 'hide', disabled: true, targetCount: 0 };
}

export type ShowDesktopUiAction = 'hide' | 'restore' | 'disabled';

/** Primitive `useSyncExternalStore`-safe selector for MenuBar and Mission Control triggers. */
export function selectShowDesktopUiAction(state: SystemState): ShowDesktopUiAction {
  const s = selectShowDesktopActionState(state);
  return s.disabled ? 'disabled' : s.mode;
}

export interface FocusWindowActionState {
  mode: 'hide-others' | 'restore-others';
  disabled: boolean;
  targetCount: number;
}

export type FocusWindowUiAction = 'hide-others' | 'restore-others' | 'disabled';

/** Primitive `useSyncExternalStore`-safe selector for MenuBar triggers. */
export function selectFocusWindowUiAction(state: SystemState): FocusWindowUiAction {
  const s = selectFocusWindowActionState(state);
  return s.disabled ? 'disabled' : s.mode;
}

export function selectFocusWindowActionState(state: SystemState): FocusWindowActionState {
  const settingsFront = selectIsSettingsFrontmost(state);
  const focusedWin = selectFocusedWindow(state);
  const anchorId: WindowId | '__settings' | null = settingsFront
    ? '__settings'
    : (focusedWin?.id ?? null);
  if (!anchorId) {
    return { mode: 'hide-others', disabled: true, targetCount: 0 };
  }

  const otherVisibleApps = selectVisibleWindows(state).filter((w) => w.id !== anchorId).length;
  const otherSettingsVisible =
    anchorId !== '__settings' && state.settingsOpen && !state.settingsMinimized ? 1 : 0;
  const otherCount = otherVisibleApps + otherSettingsVisible;
  if (otherCount > 0) {
    return { mode: 'hide-others', disabled: false, targetCount: otherCount };
  }

  const snap = state.declutterSnapshot;
  if (snap?.kind === 'focus-current' && snap.anchorId === anchorId) {
    const restorableApps = snap.minimizedWindowIds.filter(
      (id) => id !== anchorId && state.windows[id]?.mode === 'minimized'
    ).length;
    const restorableSettings =
      anchorId !== '__settings' &&
      snap.minimizedSettings &&
      state.settingsOpen &&
      state.settingsMinimized
        ? 1
        : 0;
    const total = restorableApps + restorableSettings;
    if (total > 0) {
      return { mode: 'restore-others', disabled: false, targetCount: total };
    }
  }
  return { mode: 'hide-others', disabled: true, targetCount: 0 };
}

/**
 * Produces strictly serializable window restore descriptors (no iframes, RPC ports, or tokens).
 */
export function selectSerializableRestoreEntries(state: SystemState): WindowRestoreEntry[] {
  const result: WindowRestoreEntry[] = [];
  for (const win of selectOrderedWindows(state)) {
    if (isTransientApp(state, win.appId)) continue;
    const entry = state.catalog[win.appId];
    if (!entry?.enabled) continue;
    const mode =
      win.mode === 'minimized' ? (win.restoreMode ?? 'normal') : win.mode;
    const bounds =
      mode === 'maximized' && win.restoreBounds ? win.restoreBounds : win.bounds;
    const isSnappedNormal = mode === 'normal' && Boolean(win.snapZone);
    result.push({
      appId: win.appId,
      route: win.route,
      bounds: { ...bounds },
      mode,
      ...(isSnappedNormal && win.snapZone ? { snapZone: win.snapZone } : {}),
      ...(isSnappedNormal && win.restoreBounds ? { restoreBounds: { ...win.restoreBounds } } : {}),
    });
  }
  return result;
}

export interface ActiveAppSpotlightCommands {
  windowId: WindowId;
  instanceId: InstanceId;
  appId: AppId;
  appName: string;
  appIcon: string;
  accentColor?: string;
  focused: boolean;
  commandEpoch: number;
  commands: SpotlightRegisteredCommandItem[];
}

/**
 * Resolves live Spotlight commands registered by open, authorized app instances.
 * Focused window comes first so Cmd+K immediately surfaces the active app's features.
 * Enforces discovery-time authorization (enabled catalog, trusted_internal trustMode,
 * non-unloaded live instance, `navigation:receive` capability for BOTH navigate and draft,
 * and fine-grained business permissions).
 */
export function selectActiveAppSpotlightCommands(
  state: SystemState
): ActiveAppSpotlightCommands[] {
  const ordered = selectOrderedWindows(state).reverse(); // highest zIndex first
  const focusedId = state.focusedWindowId;
  const sorted = focusedId
    ? [...ordered.filter((w) => w.id === focusedId), ...ordered.filter((w) => w.id !== focusedId)]
    : ordered;

  const result: ActiveAppSpotlightCommands[] = [];
  for (const win of sorted) {
    if (isTransientApp(state, win.appId)) continue;
    if (win.runtimeState === 'unloaded') continue;
    const entry = state.catalog[win.appId];
    if (!entry?.enabled) continue;
    if ((entry.manifest.trustMode ?? 'trusted_internal') !== 'trusted_internal') continue;
    if (!entry.grantedCapabilities.includes('navigation:receive')) continue;
    const inst = state.instances[win.instanceId];
    if (inst && (inst.status === 'failed' || inst.status === 'stopping')) continue;
    const rawCmds = state.windowCommands[win.id];
    if (!rawCmds || rawCmds.length === 0) continue;

    const authorizedCmds = rawCmds.filter((cmd) => {
      const mode = cmd.mode ?? 'navigate';
      if (mode === 'navigate' && (!cmd.route || !SafeRelativeRouteSchema.safeParse(cmd.route).success)) {
        return false;
      }
      if (
        cmd.requiredPermission &&
        !hasPermission(entry.grantedPermissions ?? [], cmd.requiredPermission)
      ) {
        return false;
      }
      return true;
    });
    if (authorizedCmds.length === 0) continue;

    result.push({
      windowId: win.id,
      instanceId: win.instanceId,
      appId: win.appId,
      appName: entry.manifest.name,
      appIcon: entry.manifest.icon,
      accentColor: entry.manifest.accentColor,
      focused: win.id === focusedId && win.mode !== 'minimized',
      commandEpoch: state.windowCommandEpochs?.[win.id] ?? 0,
      commands: authorizedCmds,
    });
  }
  return result;
}
