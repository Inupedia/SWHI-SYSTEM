import {
  SafeRelativeRouteSchema,
  SetSpotlightCommandsPayloadSchema,
  type SpotlightCommandItemInput,
  type WindowBounds,
  type WindowId,
  type WindowInstance,
  type WindowRestoreEntry,
  type WorkArea,
} from '@swhi/system-contracts';
import type { ApplicationCommands } from '../applications/commands.js';
import {
  findHighestVisibleWindowId,
  type CommandResult,
  type CoreCommandContext,
} from '../core-context.js';
import { clampWindowBounds, getMaximizedBounds } from './bounds.js';

export interface WindowCommands {
  focusWindow(windowId: WindowId): CommandResult;
  moveWindow(windowId: WindowId, position: { x: number; y: number }): CommandResult<WindowBounds>;
  resizeWindow(windowId: WindowId, bounds: WindowBounds): CommandResult<WindowBounds>;
  minimizeWindow(windowId: WindowId): CommandResult;
  unloadWindow(windowId: WindowId): CommandResult;
  maximizeWindow(windowId: WindowId): CommandResult;
  restoreWindow(windowId: WindowId, options?: { bounds?: WindowBounds }): CommandResult;
  closeWindow(windowId: WindowId, options?: { force?: boolean }): CommandResult;
  minimizeAllWindows(): CommandResult;
  setWindowTitle(windowId: WindowId, title: string): CommandResult;
  setWindowRoute(windowId: WindowId, route: string): CommandResult;
  setWindowDirty(windowId: WindowId, dirty: boolean): CommandResult;
  setWindowCommands(windowId: WindowId, commands: SpotlightCommandItemInput[]): CommandResult;
  clearWindowCommands(windowId: WindowId): CommandResult;
  updateViewport(workArea: WorkArea): CommandResult;
  restoreWindows(entries: readonly WindowRestoreEntry[]): CommandResult<{ restoredCount: number }>;
}

export function createWindowCommands(
  ctx: CoreCommandContext,
  apps: ApplicationCommands
): WindowCommands {
  const { store, events, ok, fail } = ctx;

  const commands: WindowCommands = {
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
      if (overlayChanged) {
        events.emit('overlay.changed', { overlay: 'none' });
      }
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

      const clamped = clampWindowBounds(
        { ...win.bounds, x: position.x, y: position.y },
        state.workArea,
        { minWidth: win.minWidth, minHeight: win.minHeight }
      );
      store.setState({
        windows: { ...state.windows, [windowId]: { ...win, bounds: clamped } },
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
        windows: { ...state.windows, [windowId]: { ...win, bounds: clamped } },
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

      // Keep windowCommands intact while the iframe remains mounted in `idle` state:
      // legacy apps register commands once on connect and do not re-register on restore.
      store.setState({
        windows: nextWindows,
        focusedWindowId: nextFocused,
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
      // Never unload a window with unsaved drafts (P0-03 draft protection)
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
      });

      if (win.mode !== 'minimized') {
        events.emit('window.minimized', { windowId });
      }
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
        win.mode === 'normal' ? win.bounds : (win.restoreBounds ?? win.bounds);
      const wasUnloaded = win.runtimeState === 'unloaded';
      const updated: WindowInstance = {
        ...win,
        mode: 'maximized',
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
      });

      if (overlayChanged) {
        events.emit('overlay.changed', { overlay: 'none' });
      }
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
      let targetMode: 'normal' | 'maximized' = 'normal';
      let targetBounds: WindowBounds;
      let nextRestoreBounds = win.restoreBounds;

      if (win.mode === 'minimized') {
        targetMode = restoreOpts?.bounds ? 'normal' : (win.restoreMode ?? 'normal');
        targetBounds =
          targetMode === 'maximized'
            ? getMaximizedBounds(state.workArea)
            : clampWindowBounds(restoreOpts?.bounds ?? win.bounds, state.workArea, {
                minWidth: win.minWidth,
                minHeight: win.minHeight,
              });
      } else if (win.mode === 'maximized') {
        targetMode = 'normal';
        const prevBounds = restoreOpts?.bounds ?? win.restoreBounds ?? win.bounds;
        targetBounds = clampWindowBounds(prevBounds, state.workArea, {
          minWidth: win.minWidth,
          minHeight: win.minHeight,
        });
        nextRestoreBounds = undefined;
      } else {
        targetBounds = clampWindowBounds(restoreOpts?.bounds ?? win.bounds, state.workArea, {
          minWidth: win.minWidth,
          minHeight: win.minHeight,
        });
      }

      const wasUnloaded = win.runtimeState === 'unloaded';
      const overlayChanged = state.activeOverlay !== 'none';
      const updated: WindowInstance = {
        ...win,
        mode: targetMode,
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
      });

      if (overlayChanged) {
        events.emit('overlay.changed', { overlay: 'none' });
      }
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

      // Terminate instance when its last window closes
      const hasRemainingForInstance = Object.values(nextWindows).some(
        (w) => w.instanceId === win.instanceId
      );
      const nextInstances = { ...state.instances };
      if (!hasRemainingForInstance) {
        delete nextInstances[win.instanceId];
      }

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

      // Closing the last window of a transient preview also drops its transient definition.
      const transientApps = { ...(state.transientApps ?? {}) };
      const hasRemainingForApp = Object.values(nextWindows).some((w) => w.appId === win.appId);
      if (!hasRemainingForApp) delete transientApps[win.appId];

      store.setState({
        windows: nextWindows,
        instances: nextInstances,
        transientApps,
        focusedWindowId: nextFocused,
        activeContext: nextActiveContext,
        windowCommands: nextWindowCommands,
        windowCommandEpochs: nextWindowCommandEpochs,
      });

      events.emit('window.closed', {
        windowId,
        appId: win.appId,
        instanceId: win.instanceId,
      });
      if (!hasRemainingForInstance) {
        events.emit('app.terminated', { appId: win.appId, instanceId: win.instanceId });
      }
      if (nextFocused !== state.focusedWindowId) {
        events.emit('window.focused', { windowId: nextFocused });
      }
      return ok(undefined);
    },

    minimizeAllWindows() {
      const state = store.getState();
      const nextWindows: Record<WindowId, WindowInstance> = {};
      const minimizedIds: WindowId[] = [];
      const idledIds: WindowId[] = [];

      for (const [id, win] of Object.entries(state.windows)) {
        if (win.mode !== 'minimized') {
          const nextRuntimeState = win.runtimeState === 'unloaded' ? 'unloaded' : 'idle';
          nextWindows[id] = {
            ...win,
            mode: 'minimized',
            restoreMode: win.mode,
            runtimeState: nextRuntimeState,
          };
          minimizedIds.push(id);
          if (nextRuntimeState !== win.runtimeState) {
            idledIds.push(id);
          }
        } else {
          nextWindows[id] = win;
        }
      }

      store.setState({
        windows: nextWindows,
        focusedWindowId: null,
        settingsMinimized: state.settingsOpen ? true : state.settingsMinimized,
      });

      for (const id of minimizedIds) {
        events.emit('window.minimized', { windowId: id });
      }
      for (const id of idledIds) {
        events.emit('window.runtimeStateChanged', { windowId: id, runtimeState: 'idle' });
      }
      if (state.focusedWindowId !== null) {
        events.emit('window.focused', { windowId: null });
      }
      return ok(undefined);
    },

    setWindowTitle(windowId, title) {
      const state = store.getState();
      const win = state.windows[windowId];
      if (!win) return fail('WINDOW_NOT_FOUND', `Window "${windowId}" not found`);
      const trimmed = title.trim().slice(0, 120);
      if (!trimmed) return ok(undefined);

      store.setState({
        windows: { ...state.windows, [windowId]: { ...win, title: trimmed } },
      });
      events.emit('window.titleChanged', { windowId, title: trimmed });
      return ok(undefined);
    },

    setWindowRoute(windowId, route) {
      const state = store.getState();
      const win = state.windows[windowId];
      if (!win) return fail('WINDOW_NOT_FOUND', `Window "${windowId}" not found`);
      const parsed = SafeRelativeRouteSchema.safeParse(route);
      if (!parsed.success) {
        return fail('INVALID_ROUTE', parsed.error.issues[0]?.message ?? 'Invalid route');
      }

      store.setState({
        windows: { ...state.windows, [windowId]: { ...win, route: parsed.data } },
      });
      events.emit('window.routeChanged', { windowId, appId: win.appId, route: parsed.data });
      return ok(undefined);
    },

    setWindowDirty(windowId, dirty) {
      const state = store.getState();
      const win = state.windows[windowId];
      if (!win) return fail('WINDOW_NOT_FOUND', `Window "${windowId}" not found`);
      store.setState({
        windows: { ...state.windows, [windowId]: { ...win, dirty } },
      });
      return ok(undefined);
    },

    setWindowCommands(windowId, commands) {
      const state = store.getState();
      const win = state.windows[windowId];
      if (!win) return fail('WINDOW_NOT_FOUND', `Window "${windowId}" not found`);
      if (win.runtimeState === 'unloaded') {
        return fail('ACTION_NOT_ALLOWED', `Window "${windowId}" is unloaded`);
      }
      const catalogEntry = state.catalog[win.appId];
      if (catalogEntry) {
        const trustMode = catalogEntry.manifest.trustMode ?? 'trusted_internal';
        if (
          !catalogEntry.enabled ||
          trustMode !== 'trusted_internal' ||
          !catalogEntry.grantedCapabilities.includes('navigation:receive')
        ) {
          return fail(
            'ACTION_NOT_ALLOWED',
            `App "${win.appId}" is not authorized for dynamic Spotlight commands`
          );
        }
      }
      const parsed = SetSpotlightCommandsPayloadSchema.safeParse({ commands });
      if (!parsed.success) {
        return fail(
          'INVALID_ARGUMENT',
          parsed.error.issues[0]?.message ?? 'Invalid spotlight commands'
        );
      }
      store.setState({
        windowCommands: {
          ...state.windowCommands,
          [windowId]: parsed.data.commands,
        },
      });
      return ok(undefined);
    },

    clearWindowCommands(windowId) {
      const state = store.getState();
      const hasWindow = Boolean(state.windows[windowId]);
      const hasCommands = Object.prototype.hasOwnProperty.call(state.windowCommands, windowId);
      const hasEpoch = Object.prototype.hasOwnProperty.call(
        state.windowCommandEpochs ?? {},
        windowId
      );

      if (!hasWindow) {
        // Window is already closed: idempotently purge any residual command/epoch keys and never recreate them.
        if (!hasCommands && !hasEpoch) {
          return ok(undefined);
        }
        const nextWindowCommands = { ...state.windowCommands };
        delete nextWindowCommands[windowId];
        const nextWindowCommandEpochs = { ...(state.windowCommandEpochs ?? {}) };
        delete nextWindowCommandEpochs[windowId];
        store.setState({
          windowCommands: nextWindowCommands,
          windowCommandEpochs: nextWindowCommandEpochs,
        });
        return ok(undefined);
      }

      const nextWindowCommands = { ...state.windowCommands };
      delete nextWindowCommands[windowId];
      const nextWindowCommandEpochs = {
        ...(state.windowCommandEpochs ?? {}),
        [windowId]: (state.windowCommandEpochs?.[windowId] ?? 0) + 1,
      };
      store.setState({
        windowCommands: nextWindowCommands,
        windowCommandEpochs: nextWindowCommandEpochs,
      });
      return ok(undefined);
    },

    updateViewport(workArea) {
      const state = store.getState();
      const sameBounds = (a: WindowBounds | undefined, b: WindowBounds | undefined) =>
        a === b || (Boolean(a && b) && a!.x === b!.x && a!.y === b!.y && a!.width === b!.width && a!.height === b!.height);
      let windowsChanged = false;
      const nextWindows: Record<WindowId, WindowInstance> = {};

      for (const [id, win] of Object.entries(state.windows)) {
        const minSize = { minWidth: win.minWidth, minHeight: win.minHeight };
        const nextBounds =
          win.mode === 'maximized'
            ? getMaximizedBounds(workArea)
            : clampWindowBounds(win.bounds, workArea, minSize);
        const nextRestore = win.restoreBounds
          ? clampWindowBounds(win.restoreBounds, workArea, minSize)
          : undefined;
        if (sameBounds(win.bounds, nextBounds) && sameBounds(win.restoreBounds, nextRestore)) {
          nextWindows[id] = win;
        } else {
          windowsChanged = true;
          nextWindows[id] = { ...win, bounds: nextBounds, restoreBounds: nextRestore };
        }
      }

      if (sameBounds(state.workArea, workArea) && !windowsChanged) return ok(undefined);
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
        });
        if (res.ok && !res.value.reused) {
          restoredCount += 1;
        }
      }
      return ok({ restoredCount });
    },
  };

  return commands;
}
