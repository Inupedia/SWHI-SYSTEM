import type {
  WindowBounds,
  WindowId,
  WindowInstance,
  WindowSnapZone,
} from '@swhi/system-contracts';
import type { CommandResult, CoreCommandContext } from '../core-context.js';
import { selectVisibleWindows } from '../store/selectors.js';
import {
  canSnapToZone,
  computeCenteredWindowBounds,
  computeSnapZoneBounds,
} from './bounds.js';

export interface WindowLayoutCommands {
  snapWindow(windowId: WindowId, zone: WindowSnapZone): CommandResult<WindowBounds>;
  centerWindow(windowId: WindowId): CommandResult<WindowBounds>;
  tileTwoWindows(options?: {
    leftWindowId?: WindowId;
    rightWindowId?: WindowId;
  }): CommandResult<{ leftWindowId: WindowId; rightWindowId: WindowId }>;
}

function preserveFreeRestoreBounds(win: WindowInstance): WindowBounds {
  if (win.mode === 'normal' && !win.snapZone) {
    return win.bounds;
  }
  return win.restoreBounds ?? win.bounds;
}

export function createWindowLayoutCommands(ctx: CoreCommandContext): WindowLayoutCommands {
  const { store, events, ok, fail } = ctx;

  return {
    snapWindow(windowId, zone) {
      const state = store.getState();
      const win = state.windows[windowId];
      if (!win) return fail('WINDOW_NOT_FOUND', `Window "${windowId}" not found`);
      if (!win.resizable) {
        return fail('ACTION_NOT_ALLOWED', 'Window does not support split-screen snapping');
      }
      if (!canSnapToZone(zone, state.workArea)) {
        return fail('ACTION_NOT_ALLOWED', 'Current work area is too small for requested snap zone');
      }

      const zIndex = state.nextZIndex + 1;
      const targetBounds = computeSnapZoneBounds(zone, state.workArea);
      const savedFreeBounds = preserveFreeRestoreBounds(win);
      const wasUnloaded = win.runtimeState === 'unloaded';
      const wasNonNormal = win.mode !== 'normal';
      const overlayChanged = state.activeOverlay !== 'none';

      const updated: WindowInstance = {
        ...win,
        mode: 'normal',
        snapZone: zone,
        bounds: targetBounds,
        restoreBounds: savedFreeBounds,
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
      if (wasNonNormal) events.emit('window.restored', { windowId });
      events.emit('window.resized', { windowId, bounds: targetBounds });
      if (win.runtimeState !== 'active') {
        events.emit('window.runtimeStateChanged', { windowId, runtimeState: 'active' });
      }
      events.emit('window.focused', { windowId });
      return ok(targetBounds);
    },

    centerWindow(windowId) {
      const state = store.getState();
      const win = state.windows[windowId];
      if (!win) return fail('WINDOW_NOT_FOUND', `Window "${windowId}" not found`);

      const catalogEntry = state.catalog[win.appId] ?? state.transientApps?.[win.appId];
      const baseSize = win.restoreBounds
        ? { width: win.restoreBounds.width, height: win.restoreBounds.height }
        : catalogEntry
          ? {
              width: catalogEntry.manifest.window.defaultWidth,
              height: catalogEntry.manifest.window.defaultHeight,
            }
          : { width: win.bounds.width, height: win.bounds.height };

      const targetBounds = computeCenteredWindowBounds(
        {
          width: baseSize.width,
          height: baseSize.height,
          minWidth: win.minWidth,
          minHeight: win.minHeight,
        },
        state.workArea
      );

      const zIndex = state.nextZIndex + 1;
      const wasUnloaded = win.runtimeState === 'unloaded';
      const wasNonNormal = win.mode !== 'normal';
      const overlayChanged = state.activeOverlay !== 'none';
      const updated: WindowInstance = {
        ...win,
        mode: 'normal',
        snapZone: undefined,
        bounds: targetBounds,
        restoreBounds: undefined,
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
      if (wasNonNormal) events.emit('window.restored', { windowId });
      events.emit('window.resized', { windowId, bounds: targetBounds });
      if (win.runtimeState !== 'active') {
        events.emit('window.runtimeStateChanged', { windowId, runtimeState: 'active' });
      }
      events.emit('window.focused', { windowId });
      return ok(targetBounds);
    },

    tileTwoWindows(options) {
      const state = store.getState();
      if (!canSnapToZone('left', state.workArea) || !canSnapToZone('right', state.workArea)) {
        return fail('ACTION_NOT_ALLOWED', 'Current work area is too narrow for side-by-side tiling');
      }

      let leftWin: WindowInstance | undefined;
      let rightWin: WindowInstance | undefined;

      if (options?.leftWindowId && options?.rightWindowId) {
        if (options.leftWindowId === options.rightWindowId) {
          return fail('INVALID_ARGUMENT', 'Left and right windows must be distinct');
        }
        leftWin = state.windows[options.leftWindowId];
        rightWin = state.windows[options.rightWindowId];
        if (!leftWin || !rightWin) {
          return fail('WINDOW_NOT_FOUND', 'Requested window for tiling was not found');
        }
      } else {
        const candidates = selectVisibleWindows(state)
          .filter((w) => w.resizable)
          .sort((a, b) => b.zIndex - a.zIndex);
        leftWin = candidates[0];
        rightWin = candidates[1];
      }

      if (!leftWin || !rightWin || !leftWin.resizable || !rightWin.resizable) {
        return fail(
          'ACTION_NOT_ALLOWED',
          'At least two resizable windows are required for side-by-side tiling'
        );
      }

      const leftBounds = computeSnapZoneBounds('left', state.workArea);
      const rightBounds = computeSnapZoneBounds('right', state.workArea);
      const rightZ = state.nextZIndex + 1;
      const leftZ = state.nextZIndex + 2;
      const overlayChanged = state.activeOverlay !== 'none';

      const buildTiled = (
        win: WindowInstance,
        zone: 'left' | 'right',
        bounds: WindowBounds,
        zIndex: number
      ): WindowInstance => {
        const wasUnloaded = win.runtimeState === 'unloaded';
        return {
          ...win,
          mode: 'normal',
          snapZone: zone,
          bounds,
          restoreBounds: preserveFreeRestoreBounds(win),
          restoreMode: undefined,
          zIndex,
          runtimeState: 'active',
          status: wasUnloaded ? 'loading' : win.status,
          mountVersion: wasUnloaded ? (win.mountVersion ?? 0) + 1 : (win.mountVersion ?? 0),
        };
      };

      const nextRight = buildTiled(rightWin, 'right', rightBounds, rightZ);
      const nextLeft = buildTiled(leftWin, 'left', leftBounds, leftZ);

      store.setState({
        windows: {
          ...state.windows,
          [nextRight.id]: nextRight,
          [nextLeft.id]: nextLeft,
        },
        focusedWindowId: nextLeft.id,
        nextZIndex: leftZ,
        activeOverlay: 'none',
        declutterSnapshot: null,
      });

      if (overlayChanged) events.emit('overlay.changed', { overlay: 'none' });
      for (const prev of [rightWin, leftWin]) {
        const next = prev.id === nextLeft.id ? nextLeft : nextRight;
        if (prev.mode !== 'normal') events.emit('window.restored', { windowId: prev.id });
        events.emit('window.resized', { windowId: next.id, bounds: next.bounds });
        if (prev.runtimeState !== 'active') {
          events.emit('window.runtimeStateChanged', { windowId: prev.id, runtimeState: 'active' });
        }
      }
      events.emit('window.focused', { windowId: nextLeft.id });
      return ok({ leftWindowId: nextLeft.id, rightWindowId: nextRight.id });
    },
  };
}
