import type { WindowId, WindowInstance } from '@swhi/system-contracts';
import type { CommandResult, CoreCommandContext } from '../core-context.js';
import {
  selectFocusedWindow,
  selectIsSettingsFrontmost,
  selectVisibleWindows,
} from '../store/selectors.js';
import type { DeclutterSnapshot } from '../store/system-store.js';
import { resolveActiveWindowGeometry } from './bounds.js';

export type ShowDesktopToggleOutcome = {
  action: 'hidden' | 'restored' | 'noop';
  affectedCount: number;
};

export type FocusWindowToggleOutcome = {
  action: 'hidden-others' | 'restored-others' | 'noop';
  affectedCount: number;
};

export interface WindowDeclutterCommands {
  minimizeAllWindows(): CommandResult;
  toggleShowDesktop(): CommandResult<ShowDesktopToggleOutcome>;
  toggleFocusCurrentWindow(): CommandResult<FocusWindowToggleOutcome>;
}

export function pruneDeclutterOnWindowsClosed(
  snapshot: DeclutterSnapshot | null | undefined,
  closedIds: ReadonlySet<WindowId>
): DeclutterSnapshot | null {
  if (!snapshot || closedIds.size === 0) return snapshot ?? null;
  if (
    snapshot.kind === 'focus-current' &&
    snapshot.anchorId &&
    snapshot.anchorId !== '__settings' &&
    closedIds.has(snapshot.anchorId)
  ) {
    return null;
  }
  const nextIds = snapshot.minimizedWindowIds.filter((id) => !closedIds.has(id));
  if (nextIds.length === 0 && !snapshot.minimizedSettings) {
    return null;
  }
  return nextIds.length === snapshot.minimizedWindowIds.length
    ? snapshot
    : { ...snapshot, minimizedWindowIds: nextIds };
}

export function pruneDeclutterOnWindowMinimized(
  snapshot: DeclutterSnapshot | null | undefined,
  windowId: WindowId
): DeclutterSnapshot | null {
  if (!snapshot) return null;
  if (snapshot.kind === 'focus-current' && snapshot.anchorId === windowId) {
    return null;
  }
  return snapshot;
}

export function createWindowDeclutterCommands(ctx: CoreCommandContext): WindowDeclutterCommands {
  const { store, events, ok } = ctx;

  return {
    minimizeAllWindows() {
      const state = store.getState();
      const nextWindows: Record<WindowId, WindowInstance> = {};
      const visibleOrdered = selectVisibleWindows(state);
      const minimizedIds: WindowId[] = [];
      const idledIds: WindowId[] = [];
      const settingsVisible = state.settingsOpen && !state.settingsMinimized;

      for (const [id, win] of Object.entries(state.windows)) {
        if (win.mode !== 'minimized') {
          const nextRuntimeState = win.runtimeState === 'unloaded' ? 'unloaded' : 'idle';
          nextWindows[id] = {
            ...win,
            mode: 'minimized',
            restoreMode: win.mode,
            runtimeState: nextRuntimeState,
          };
          if (nextRuntimeState !== win.runtimeState) idledIds.push(id);
        } else {
          nextWindows[id] = win;
        }
      }
      for (const w of visibleOrdered) minimizedIds.push(w.id);

      store.setState({
        windows: nextWindows,
        focusedWindowId: null,
        settingsMinimized: state.settingsOpen ? true : state.settingsMinimized,
        ...(minimizedIds.length > 0 || settingsVisible
          ? {
              declutterSnapshot: {
                kind: 'desktop',
                anchorId: null,
                minimizedWindowIds: minimizedIds,
                minimizedSettings: settingsVisible,
              },
            }
          : {}),
      });

      for (const id of minimizedIds) events.emit('window.minimized', { windowId: id });
      for (const id of idledIds) {
        events.emit('window.runtimeStateChanged', { windowId: id, runtimeState: 'idle' });
      }
      if (state.focusedWindowId !== null) events.emit('window.focused', { windowId: null });
      return ok(undefined);
    },

    toggleShowDesktop() {
      const state = store.getState();
      const visibleApps = selectVisibleWindows(state);
      const settingsVisible = state.settingsOpen && !state.settingsMinimized;

      if (visibleApps.length > 0 || settingsVisible) {
        const nextWindows = { ...state.windows };
        const minimizedIds: WindowId[] = [];
        const idledIds: WindowId[] = [];

        for (const win of visibleApps) {
          const nextRuntimeState = win.runtimeState === 'unloaded' ? 'unloaded' : 'idle';
          nextWindows[win.id] = {
            ...win,
            mode: 'minimized',
            restoreMode: win.mode === 'maximized' ? 'maximized' : 'normal',
            runtimeState: nextRuntimeState,
          };
          minimizedIds.push(win.id);
          if (nextRuntimeState !== win.runtimeState) idledIds.push(win.id);
        }

        store.setState({
          windows: nextWindows,
          focusedWindowId: null,
          settingsMinimized: state.settingsOpen ? true : state.settingsMinimized,
          declutterSnapshot: {
            kind: 'desktop',
            anchorId: null,
            minimizedWindowIds: minimizedIds,
            minimizedSettings: settingsVisible,
          },
        });

        for (const id of minimizedIds) events.emit('window.minimized', { windowId: id });
        for (const id of idledIds) {
          events.emit('window.runtimeStateChanged', { windowId: id, runtimeState: 'idle' });
        }
        if (state.focusedWindowId !== null) events.emit('window.focused', { windowId: null });
        return ok({
          action: 'hidden',
          affectedCount: minimizedIds.length + (settingsVisible ? 1 : 0),
        });
      }

      const snap = state.declutterSnapshot;
      if (snap?.kind !== 'desktop') {
        return ok({ action: 'noop', affectedCount: 0 });
      }

      const restorableIds = snap.minimizedWindowIds.filter(
        (id) => state.windows[id]?.mode === 'minimized'
      );
      const restoreSettings =
        snap.minimizedSettings && state.settingsOpen && state.settingsMinimized;
      if (restorableIds.length === 0 && !restoreSettings) {
        store.setState({ declutterSnapshot: null });
        return ok({ action: 'noop', affectedCount: 0 });
      }

      const nextWindows = { ...state.windows };
      let nextZ = state.nextZIndex;
      const activatedIds: WindowId[] = [];

      for (const id of restorableIds) {
        const win = state.windows[id]!;
        nextZ += 1;
        const targetMode = win.restoreMode ?? 'normal';
        const geometry = resolveActiveWindowGeometry(win, targetMode, state.workArea);
        const wasUnloaded = win.runtimeState === 'unloaded';
        nextWindows[id] = {
          ...win,
          mode: targetMode,
          bounds: geometry.bounds,
          snapZone: geometry.snapZone,
          restoreBounds: geometry.restoreBounds,
          restoreMode: undefined,
          zIndex: nextZ,
          runtimeState: 'active',
          status: wasUnloaded ? 'loading' : win.status,
          mountVersion: wasUnloaded ? (win.mountVersion ?? 0) + 1 : (win.mountVersion ?? 0),
        };
        if (win.runtimeState !== 'active') activatedIds.push(id);
      }

      let nextSettingsZ = state.settingsZIndex ?? 0;
      const settingsWasAboveApps =
        restoreSettings &&
        (restorableIds.length === 0 ||
          (state.settingsZIndex ?? 0) >=
            Math.max(...restorableIds.map((id) => state.windows[id]?.zIndex ?? 0)));

      if (restoreSettings && settingsWasAboveApps) {
        nextZ += 1;
        nextSettingsZ = nextZ;
      }

      const topFocusedId = settingsWasAboveApps
        ? null
        : (restorableIds[restorableIds.length - 1] ?? null);
      const overlayChanged = state.activeOverlay !== 'none';

      store.setState({
        windows: nextWindows,
        focusedWindowId: topFocusedId,
        nextZIndex: nextZ,
        settingsMinimized: restoreSettings ? false : state.settingsMinimized,
        settingsZIndex: nextSettingsZ,
        activeOverlay: 'none',
        declutterSnapshot: null,
      });

      if (overlayChanged) events.emit('overlay.changed', { overlay: 'none' });
      for (const id of restorableIds) events.emit('window.restored', { windowId: id });
      for (const id of activatedIds) {
        events.emit('window.runtimeStateChanged', { windowId: id, runtimeState: 'active' });
      }
      if (topFocusedId !== state.focusedWindowId) {
        events.emit('window.focused', { windowId: topFocusedId });
      }
      return ok({
        action: 'restored',
        affectedCount: restorableIds.length + (restoreSettings ? 1 : 0),
      });
    },

    toggleFocusCurrentWindow() {
      const state = store.getState();
      const settingsFront = selectIsSettingsFrontmost(state);
      const focusedWin = selectFocusedWindow(state);
      const anchorId: WindowId | '__settings' | null = settingsFront
        ? '__settings'
        : (focusedWin?.id ?? null);

      if (!anchorId) {
        return ok({ action: 'noop', affectedCount: 0 });
      }

      const otherVisibleApps = selectVisibleWindows(state).filter((w) => w.id !== anchorId);
      const otherSettingsVisible =
        anchorId !== '__settings' && state.settingsOpen && !state.settingsMinimized;

      if (otherVisibleApps.length > 0 || otherSettingsVisible) {
        const nextWindows = { ...state.windows };
        const minimizedIds: WindowId[] = [];
        const idledIds: WindowId[] = [];

        for (const win of otherVisibleApps) {
          const nextRuntimeState = win.runtimeState === 'unloaded' ? 'unloaded' : 'idle';
          nextWindows[win.id] = {
            ...win,
            mode: 'minimized',
            restoreMode: win.mode === 'maximized' ? 'maximized' : 'normal',
            runtimeState: nextRuntimeState,
          };
          minimizedIds.push(win.id);
          if (nextRuntimeState !== win.runtimeState) idledIds.push(win.id);
        }

        store.setState({
          windows: nextWindows,
          settingsMinimized: otherSettingsVisible ? true : state.settingsMinimized,
          declutterSnapshot: {
            kind: 'focus-current',
            anchorId,
            minimizedWindowIds: minimizedIds,
            minimizedSettings: otherSettingsVisible,
          },
        });

        for (const id of minimizedIds) events.emit('window.minimized', { windowId: id });
        for (const id of idledIds) {
          events.emit('window.runtimeStateChanged', { windowId: id, runtimeState: 'idle' });
        }
        return ok({
          action: 'hidden-others',
          affectedCount: minimizedIds.length + (otherSettingsVisible ? 1 : 0),
        });
      }

      const snap = state.declutterSnapshot;
      if (snap?.kind !== 'focus-current' || snap.anchorId !== anchorId) {
        return ok({ action: 'noop', affectedCount: 0 });
      }

      const restorableIds = snap.minimizedWindowIds.filter(
        (id) => id !== anchorId && state.windows[id]?.mode === 'minimized'
      );
      const restoreSettings =
        anchorId !== '__settings' &&
        snap.minimizedSettings &&
        state.settingsOpen &&
        state.settingsMinimized;

      if (restorableIds.length === 0 && !restoreSettings) {
        store.setState({ declutterSnapshot: null });
        return ok({ action: 'noop', affectedCount: 0 });
      }

      const nextWindows = { ...state.windows };
      let nextZ = state.nextZIndex;
      const activatedIds: WindowId[] = [];
      let nextSettingsZ = state.settingsZIndex ?? 0;

      if (restoreSettings) {
        nextZ += 1;
        nextSettingsZ = nextZ;
      }

      for (const id of restorableIds) {
        const win = state.windows[id]!;
        nextZ += 1;
        const targetMode = win.restoreMode ?? 'normal';
        const geometry = resolveActiveWindowGeometry(win, targetMode, state.workArea);
        const wasUnloaded = win.runtimeState === 'unloaded';
        nextWindows[id] = {
          ...win,
          mode: targetMode,
          bounds: geometry.bounds,
          snapZone: geometry.snapZone,
          restoreBounds: geometry.restoreBounds,
          restoreMode: undefined,
          zIndex: nextZ,
          runtimeState: 'active',
          status: wasUnloaded ? 'loading' : win.status,
          mountVersion: wasUnloaded ? (win.mountVersion ?? 0) + 1 : (win.mountVersion ?? 0),
        };
        if (win.runtimeState !== 'active') activatedIds.push(id);
      }

      nextZ += 1;
      if (anchorId === '__settings') {
        nextSettingsZ = nextZ;
      } else if (nextWindows[anchorId]) {
        nextWindows[anchorId] = { ...nextWindows[anchorId]!, zIndex: nextZ };
      }

      store.setState({
        windows: nextWindows,
        focusedWindowId: anchorId === '__settings' ? null : anchorId,
        nextZIndex: nextZ,
        settingsMinimized: restoreSettings ? false : state.settingsMinimized,
        settingsZIndex: nextSettingsZ,
        declutterSnapshot: null,
      });

      for (const id of restorableIds) events.emit('window.restored', { windowId: id });
      for (const id of activatedIds) {
        events.emit('window.runtimeStateChanged', { windowId: id, runtimeState: 'active' });
      }
      return ok({
        action: 'restored-others',
        affectedCount: restorableIds.length + (restoreSettings ? 1 : 0),
      });
    },
  };
}
