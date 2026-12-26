import type {
  WindowBounds,
  WindowId,
  WindowInstance,
  WindowRestoreEntry,
  WorkArea,
} from '@swhi/system-contracts';
import type { ApplicationCommands } from '../applications/commands.js';
import {
  findHighestVisibleWindowId,
  type CommandResult,
  type CoreCommandContext,
} from '../core-context.js';
import {
  clampWindowBounds,
  getMaximizedBounds,
  resolveActiveWindowGeometry,
} from './bounds.js';
import {
  createWindowDeclutterCommands,
  pruneDeclutterOnWindowMinimized,
  pruneDeclutterOnWindowsClosed,
  type WindowDeclutterCommands,
} from './declutter-commands.js';
import { createWindowLayoutCommands, type WindowLayoutCommands } from './layout-commands.js';
import { createWindowMetadataCommands, type WindowMetadataCommands } from './metadata-commands.js';

export interface WindowCommands
  extends WindowLayoutCommands,
    WindowDeclutterCommands,
    WindowMetadataCommands {
  focusWindow(windowId: WindowId): CommandResult;
  moveWindow(windowId: WindowId, position: { x: number; y: number }): CommandResult<WindowBounds>;
  resizeWindow(windowId: WindowId, bounds: WindowBounds): CommandResult<WindowBounds>;
  minimizeWindow(windowId: WindowId): CommandResult;
  unloadWindow(windowId: WindowId): CommandResult;
  maximizeWindow(windowId: WindowId): CommandResult;
  restoreWindow(windowId: WindowId, options?: { bounds?: WindowBounds }): CommandResult;
  closeWindow(windowId: WindowId, options?: { force?: boolean }): CommandResult;
  updateViewport(workArea: WorkArea): CommandResult;
  restoreWindows(entries: readonly WindowRestoreEntry[]): CommandResult<{ restoredCount: number }>;
}

export function createWindowCommands(
  ctx: CoreCommandContext,
  apps: ApplicationCommands
): WindowCommands {
  const { store, events, ok, fail } = ctx;
  const layoutCommands = createWindowLayoutCommands(ctx);
  const declutterCommands = createWindowDeclutterCommands(ctx);
  const metadataCommands = createWindowMetadataCommands(ctx);

  const commands: WindowCommands = {
    ...layoutCommands,
    ...declutterCommands,
    ...metadataCommands,

    focusWindow(windowId) {
      const state = store.getState();
      const win = state.windows[windowId];
      if (!win) return fail('WINDOW_NOT_FOUND', `Window "${windowId}" not found`);
      if (win.mode === 'minimized') {
        return commands.restoreWindow(windowId);
      }

      const overlayChanged = state.activeOverlay !== 'none';
      if (state.focusedWindowId === windowId) {
        if (overlayChanged) {
          store.setState({ activeOverlay: 'none' });
          events.emit('overlay.changed', { overlay: 'none' });
        }
        return ok(undefined);
      }

      const zIndex = state.nextZIndex + 1;
      store.setState({
        windows: { ...state.windows, [windowId]: { ...win, zIndex } },
        focusedWindowId: windowId,
        nextZIndex: zIndex,
        activeOverlay: 'none',
      });
      if (overlayChanged) events.emit('overlay.changed', { overlay: 'none' });
      events.emit('window.focused', { windowId });
      return ok(undefined);
    },

    moveWindow(windowId, position) {
      const state = store.getState();
      const win = state.windows[windowId];
      if (!win) return fail('WINDOW_NOT_FOUND', `Window "${windowId}" not found`);
      if (win.mode !== 'normal') {
        return fail('ACTION_NOT_ALLOWED', 'Only normal windows can be moved');
      }

      const baseBounds = win.snapZone && win.restoreBounds ? win.restoreBounds : win.bounds;
      const clamped = clampWindowBounds(
        { ...baseBounds, x: position.x, y: position.y },
        state.workArea,
        { minWidth: win.minWidth, minHeight: win.minHeight }
      );
      store.setState({
        windows: {
          ...state.windows,
          [windowId]: {
            ...win,
            bounds: clamped,
            snapZone: undefined,
            restoreBounds: undefined,
          },
        },
      });
      events.emit('window.moved', { windowId, bounds: clamped });
      return ok(clamped);
    },

    resizeWindow(windowId, bounds) {
      const state = store.getState();
      const win = state.windows[windowId];
      if (!win) return fail('WINDOW_NOT_FOUND', `Window "${windowId}" not found`);
      if (win.mode !== 'normal' || !win.resizable) {
        return fail('ACTION_NOT_ALLOWED', 'Window is not resizable in current state');
      }

      const clamped = clampWindowBounds(bounds, state.workArea, {
        minWidth: win.minWidth,
        minHeight: win.minHeight,
      });
      store.setState({
        windows: {
          ...state.windows,
          [windowId]: {
            ...win,
            bounds: clamped,
            snapZone: undefined,
            restoreBounds: undefined,
          },
        },
      });
      events.emit('window.resized', { windowId, bounds: clamped });
      return ok(clamped);
    },

    minimizeWindow(windowId) {
      const state = store.getState();
      const win = state.windows[windowId];
      if (!win) return fail('WINDOW_NOT_FOUND', `Window "${windowId}" not found`);
      if (win.mode === 'minimized') return ok(undefined);

      const nextRuntimeState = win.runtimeState === 'unloaded' ? 'unloaded' : 'idle';
      const updated: WindowInstance = {
        ...win,
        mode: 'minimized',
        restoreMode: win.mode,
        runtimeState: nextRuntimeState,
      };
      const nextWindows = { ...state.windows, [windowId]: updated };
      const nextFocused =
        state.focusedWindowId === windowId
          ? findHighestVisibleWindowId(nextWindows, windowId)
          : state.focusedWindowId;

      store.setState({
        windows: nextWindows,
        focusedWindowId: nextFocused,
        declutterSnapshot: pruneDeclutterOnWindowMinimized(state.declutterSnapshot, windowId),
      });

      events.emit('window.minimized', { windowId });
      if (nextRuntimeState !== win.runtimeState) {
        events.emit('window.runtimeStateChanged', { windowId, runtimeState: nextRuntimeState });
      }
      if (nextFocused !== state.focusedWindowId) {
        events.emit('window.focused', { windowId: nextFocused });
      }
      return ok(undefined);
    },

    unloadWindow(windowId) {
      const state = store.getState();
      const win = state.windows[windowId];
      if (!win) return fail('WINDOW_NOT_FOUND', `Window "${windowId}" not found`);
      if (win.dirty) {
        return fail('WINDOW_DIRTY', 'Window has unsaved changes and cannot be unloaded');
      }
      if (win.runtimeState === 'unloaded' && win.mode === 'minimized') {
        return ok(undefined);
      }

      const restoreMode = win.mode === 'minimized' ? (win.restoreMode ?? 'normal') : win.mode;
      const updated: WindowInstance = {
        ...win,
        mode: 'minimized',
        restoreMode,
        runtimeState: 'unloaded',
        status: 'loading',
      };
      const nextWindows = { ...state.windows, [windowId]: updated };
      const nextFocused =
        state.focusedWindowId === windowId
          ? findHighestVisibleWindowId(nextWindows, windowId)
          : state.focusedWindowId;
      const nextWindowCommands = { ...state.windowCommands };
      delete nextWindowCommands[windowId];
      const nextWindowCommandEpochs = {
        ...(state.windowCommandEpochs ?? {}),
        [windowId]: (state.windowCommandEpochs?.[windowId] ?? 0) + 1,
      };

      store.setState({
        windows: nextWindows,
        focusedWindowId: nextFocused,
        windowCommands: nextWindowCommands,
        windowCommandEpochs: nextWindowCommandEpochs,
        declutterSnapshot: pruneDeclutterOnWindowMinimized(state.declutterSnapshot, windowId),
      });

      if (win.mode !== 'minimized') events.emit('window.minimized', { windowId });
      events.emit('window.runtimeStateChanged', { windowId, runtimeState: 'unloaded' });
      if (nextFocused !== state.focusedWindowId) {
        events.emit('window.focused', { windowId: nextFocused });
      }
      return ok(undefined);
    },

    maximizeWindow(windowId) {
      const state = store.getState();
      const win = state.windows[windowId];
      if (!win) return fail('WINDOW_NOT_FOUND', `Window "${windowId}" not found`);
      if (!win.maximizable) {
        return fail('ACTION_NOT_ALLOWED', 'Window does not support maximize');
      }
      if (win.mode === 'maximized') {
        return commands.restoreWindow(windowId);
      }

      const zIndex = state.nextZIndex + 1;
      const savedNormal =
        win.mode === 'normal' && !win.snapZone ? win.bounds : (win.restoreBounds ?? win.bounds);
      const wasUnloaded = win.runtimeState === 'unloaded';
      const updated: WindowInstance = {
        ...win,
        mode: 'maximized',
        snapZone: undefined,
        restoreBounds: savedNormal,
        restoreMode: undefined,
        bounds: getMaximizedBounds(state.workArea),
        zIndex,
        runtimeState: 'active',
        status: wasUnloaded ? 'loading' : win.status,
        mountVersion: wasUnloaded ? (win.mountVersion ?? 0) + 1 : (win.mountVersion ?? 0),
      };

      const overlayChanged = state.activeOverlay !== 'none';
      store.setState({
        windows: { ...state.windows, [windowId]: updated },
        focusedWindowId: windowId,
        nextZIndex: zIndex,
        activeOverlay: 'none',
        declutterSnapshot: null,
      });

      if (overlayChanged) events.emit('overlay.changed', { overlay: 'none' });
      events.emit('window.maximized', { windowId });
      if (win.runtimeState !== 'active') {
        events.emit('window.runtimeStateChanged', { windowId, runtimeState: 'active' });
      }
      events.emit('window.focused', { windowId });
      return ok(undefined);
    },

    restoreWindow(windowId, restoreOpts) {
      const state = store.getState();
      const win = state.windows[windowId];
      if (!win) return fail('WINDOW_NOT_FOUND', `Window "${windowId}" not found`);

      const zIndex = state.nextZIndex + 1;
      const minSize = { minWidth: win.minWidth, minHeight: win.minHeight };
      let targetMode: 'normal' | 'maximized' = 'normal';
      let targetBounds: WindowBounds;
      let nextRestoreBounds: WindowBounds | undefined = win.restoreBounds;
      let nextSnapZone = win.snapZone;

      if (win.mode === 'minimized') {
        if (restoreOpts?.bounds) {
          targetMode = 'normal';
          targetBounds = clampWindowBounds(restoreOpts.bounds, state.workArea, minSize);
          nextSnapZone = undefined;
          nextRestoreBounds = undefined;
        } else {
          targetMode = win.restoreMode ?? 'normal';
          const resolved = resolveActiveWindowGeometry(win, targetMode, state.workArea);
          targetBounds = resolved.bounds;
          nextSnapZone = resolved.snapZone;
          nextRestoreBounds = resolved.restoreBounds;
        }
      } else if (win.mode === 'maximized') {
        targetMode = 'normal';
        targetBounds = clampWindowBounds(
          restoreOpts?.bounds ?? win.restoreBounds ?? win.bounds,
          state.workArea,
          minSize
        );
        nextRestoreBounds = undefined;
        nextSnapZone = undefined;
      } else {
        const base =
          restoreOpts?.bounds ?? (win.snapZone ? (win.restoreBounds ?? win.bounds) : win.bounds);
        targetBounds = clampWindowBounds(base, state.workArea, minSize);
        nextSnapZone = undefined;
        nextRestoreBounds = undefined;
      }

      const wasUnloaded = win.runtimeState === 'unloaded';
      const overlayChanged = state.activeOverlay !== 'none';
      const updated: WindowInstance = {
        ...win,
        mode: targetMode,
        snapZone: nextSnapZone,
        bounds: targetBounds,
        restoreBounds: nextRestoreBounds,
        restoreMode: undefined,
        zIndex,
        runtimeState: 'active',
        status: wasUnloaded ? 'loading' : win.status,
        mountVersion: wasUnloaded ? (win.mountVersion ?? 0) + 1 : (win.mountVersion ?? 0),
      };

      store.setState({
        windows: { ...state.windows, [windowId]: updated },
        focusedWindowId: windowId,
        nextZIndex: zIndex,
        activeOverlay: 'none',
        declutterSnapshot: null,
      });

      if (overlayChanged) events.emit('overlay.changed', { overlay: 'none' });
      events.emit('window.restored', { windowId });
      if (win.runtimeState !== 'active') {
        events.emit('window.runtimeStateChanged', { windowId, runtimeState: 'active' });
      }
      events.emit('window.focused', { windowId });
      return ok(undefined);
    },

    closeWindow(windowId, closeOpts) {
      const state = store.getState();
      const win = state.windows[windowId];
      if (!win) return fail('WINDOW_NOT_FOUND', `Window "${windowId}" not found`);
      if (win.dirty && !closeOpts?.force) {
        return fail('WINDOW_DIRTY', 'Window has unsaved changes; confirm before closing');
      }

      const nextWindows = { ...state.windows };
      delete nextWindows[windowId];

      const hasRemainingForInstance = Object.values(nextWindows).some(
        (w) => w.instanceId === win.instanceId
      );
      const nextInstances = { ...state.instances };
      if (!hasRemainingForInstance) delete nextInstances[win.instanceId];

      const nextFocused =
        state.focusedWindowId === windowId
          ? findHighestVisibleWindowId(nextWindows)
          : state.focusedWindowId;
      const nextActiveContext =
        state.activeContext?.windowId === windowId ? null : state.activeContext;

      const nextWindowCommands = { ...state.windowCommands };
      delete nextWindowCommands[windowId];
      const nextWindowCommandEpochs = { ...(state.windowCommandEpochs ?? {}) };
      delete nextWindowCommandEpochs[windowId];

      const transientApps = { ...(state.transientApps ?? {}) };
      if (!Object.values(nextWindows).some((w) => w.appId === win.appId)) {
        delete transientApps[win.appId];
      }

      store.setState({
        windows: nextWindows,
        instances: nextInstances,
        transientApps,
        focusedWindowId: nextFocused,
        activeContext: nextActiveContext,
        windowCommands: nextWindowCommands,
        windowCommandEpochs: nextWindowCommandEpochs,
        declutterSnapshot: pruneDeclutterOnWindowsClosed(
          state.declutterSnapshot,
          new Set([windowId])
        ),
      });

      events.emit('window.closed', { windowId, appId: win.appId, instanceId: win.instanceId });
      if (!hasRemainingForInstance) {
        events.emit('app.terminated', { appId: win.appId, instanceId: win.instanceId });
      }
      if (nextFocused !== state.focusedWindowId) {
        events.emit('window.focused', { windowId: nextFocused });
      }
      return ok(undefined);
    },

    updateViewport(workArea) {
      const state = store.getState();
      const sameBounds = (a: WindowBounds | undefined, b: WindowBounds | undefined) =>
        a === b ||
        (Boolean(a && b) &&
          a!.x === b!.x &&
          a!.y === b!.y &&
          a!.width === b!.width &&
          a!.height === b!.height);
      const sameWorkArea =
        sameBounds(state.workArea, workArea) &&
        (state.workArea.tileGap ?? 8) === (workArea.tileGap ?? 8);
      let windowsChanged = false;
      const nextWindows: Record<WindowId, WindowInstance> = {};

      for (const [id, win] of Object.entries(state.windows)) {
        const effectiveMode = win.mode === 'minimized' ? (win.restoreMode ?? 'normal') : win.mode;
        const resolved = resolveActiveWindowGeometry(win, effectiveMode, workArea);
        if (
          sameBounds(win.bounds, resolved.bounds) &&
          sameBounds(win.restoreBounds, resolved.restoreBounds) &&
          win.snapZone === resolved.snapZone
        ) {
          nextWindows[id] = win;
        } else {
          windowsChanged = true;
          nextWindows[id] = {
            ...win,
            bounds: resolved.bounds,
            restoreBounds: resolved.restoreBounds,
            snapZone: resolved.snapZone,
          };
        }
      }

      if (sameWorkArea && !windowsChanged) return ok(undefined);
      store.setState({ workArea, windows: windowsChanged ? nextWindows : state.windows });
      return ok(undefined);
    },

    restoreWindows(entries) {
      let restoredCount = 0;
      for (const item of entries) {
        const res = apps.launchApp(item.appId, {
          route: item.route,
          bounds: item.bounds,
          mode: item.mode,
          snapZone: item.snapZone,
          restoreBounds: item.restoreBounds,
        });
        if (res.ok && !res.value.reused) restoredCount += 1;
      }
      return ok({ restoredCount });
    },
  };

  return commands;
}
