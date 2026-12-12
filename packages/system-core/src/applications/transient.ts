import type {
  AppId,
  AppInstance,
  GrantedApp,
  InstanceId,
  WindowInstance,
} from '@swhi/system-contracts';
import {
  findHighestVisibleWindowId,
  type CommandResult,
  type CoreCommandContext,
} from '../core-context.js';
import { clampWindowBounds, getMaximizedBounds } from '../windows/bounds.js';
import { createStartingAppWindow } from './window-factory.js';

export interface OpenTransientAppOptions {
  instanceId?: InstanceId;
}

export interface TransientAppCommands {
  /**
   * Opens a trusted, non-catalog app window (previews). Never persisted, never
   * shown in Dock/Launchpad/Spotlight and never part of window restore.
   */
  openTransientApp(
    app: GrantedApp,
    options?: OpenTransientAppOptions
  ): CommandResult<{ instance: AppInstance; window: WindowInstance; reused: boolean }>;
  /** Closes every window/instance of a transient app and drops its definition. */
  closeTransientApp(appId: AppId): CommandResult<{ closedWindows: number }>;
}

export function createTransientCommands(ctx: CoreCommandContext): TransientAppCommands {
  const { store, events, now, nextId, ok, fail } = ctx;

  return {
    openTransientApp(app, options) {
      const state = store.getState();
      const appId = app.manifest.id;

      if (state.catalog[appId]) {
        return fail(
          'ACTION_NOT_ALLOWED',
          `App "${appId}" is a catalog app and cannot be opened as a transient window`
        );
      }
      if (!app.enabled) {
        return fail('APP_DISABLED', `App "${appId}" is currently disabled`);
      }
      if (app.manifest.trustMode !== 'trusted_internal') {
        return fail('ACTION_NOT_ALLOWED', 'Transient windows require a trusted_internal app');
      }

      const nextTransientApps = { ...(state.transientApps ?? {}), [appId]: app };

      // Singleton semantics mirror launchApp: focus/restore an existing window.
      const existingWin = Object.values(state.windows).find((w) => w.appId === appId);
      if (existingWin) {
        const existingInst = state.instances[existingWin.instanceId];
        if (existingInst) {
          const zIndex = state.nextZIndex + 1;
          const restoredMode =
            existingWin.mode === 'minimized'
              ? (existingWin.restoreMode ?? 'normal')
              : existingWin.mode;
          const updatedBounds =
            restoredMode === 'maximized'
              ? getMaximizedBounds(state.workArea)
              : clampWindowBounds(existingWin.bounds, state.workArea, {
                  minWidth: existingWin.minWidth,
                  minHeight: existingWin.minHeight,
                });
          const updatedWin: WindowInstance = {
            ...existingWin,
            title: app.manifest.name,
            mode: restoredMode,
            bounds: updatedBounds,
            zIndex,
            runtimeState: 'active',
            status: existingWin.runtimeState === 'unloaded' ? 'loading' : existingWin.status,
          };

          const overlayChanged = state.activeOverlay !== 'none';
          store.setState({
            transientApps: nextTransientApps,
            windows: { ...state.windows, [updatedWin.id]: updatedWin },
            focusedWindowId: updatedWin.id,
            nextZIndex: zIndex,
            activeOverlay: 'none',
          });

          if (overlayChanged) {
            events.emit('overlay.changed', { overlay: 'none' });
          }

          if (existingWin.mode === 'minimized') {
            events.emit('window.restored', { windowId: updatedWin.id });
          }
          if (existingWin.runtimeState !== 'active') {
            events.emit('window.runtimeStateChanged', {
              windowId: updatedWin.id,
              runtimeState: 'active',
            });
          }
          events.emit('window.focused', { windowId: updatedWin.id });
          return ok({ instance: existingInst, window: updatedWin, reused: true });
        }
      }

      const instanceId = options?.instanceId ?? nextId('inst');
      if (state.instances[instanceId]) {
        return fail('ACTION_NOT_ALLOWED', `Instance "${instanceId}" already exists`);
      }
      const windowId = nextId('win');
      const zIndex = state.nextZIndex + 1;
      const { instance, window } = createStartingAppWindow({
        appId,
        instanceId,
        windowId,
        title: app.manifest.name,
        route: app.manifest.defaultRoute,
        windowConfig: app.manifest.window,
        workArea: state.workArea,
        existingWindowCount: Object.keys(state.windows).length,
        zIndex,
        startedAt: now(),
      });

      const overlayChanged = state.activeOverlay !== 'none';
      store.setState({
        transientApps: nextTransientApps,
        instances: { ...state.instances, [instanceId]: instance },
        windows: { ...state.windows, [windowId]: window },
        focusedWindowId: windowId,
        nextZIndex: zIndex,
        activeOverlay: 'none',
      });

      if (overlayChanged) {
        events.emit('overlay.changed', { overlay: 'none' });
      }

      events.emit('app.starting', { appId, instanceId, windowId });
      events.emit('window.created', { windowId, appId, instanceId });
      events.emit('window.focused', { windowId });
      return ok({ instance, window, reused: false });
    },

    closeTransientApp(appId) {
      const state = store.getState();
      if (!state.transientApps?.[appId]) {
        return fail('APP_NOT_FOUND', `Transient app "${appId}" is not open`);
      }

      const transientApps = { ...state.transientApps };
      delete transientApps[appId];

      const nextInstances = { ...state.instances };
      const terminatedInstances: AppInstance[] = [];
      for (const inst of Object.values(state.instances)) {
        if (inst.appId === appId) {
          delete nextInstances[inst.id];
          terminatedInstances.push(inst);
        }
      }

      const nextWindows = { ...state.windows };
      const closedWindows: WindowInstance[] = [];
      for (const win of Object.values(state.windows)) {
        if (win.appId === appId) {
          delete nextWindows[win.id];
          closedWindows.push(win);
        }
      }

      const nextFocused =
        state.focusedWindowId && nextWindows[state.focusedWindowId]
          ? state.focusedWindowId
          : findHighestVisibleWindowId(nextWindows);
      const nextActiveContext =
        state.activeContext && nextWindows[state.activeContext.windowId]
          ? state.activeContext
          : null;
      const nextWindowCommands = { ...state.windowCommands };
      for (const win of closedWindows) delete nextWindowCommands[win.id];

      store.setState({
        transientApps,
        instances: nextInstances,
        windows: nextWindows,
        focusedWindowId: nextFocused,
        activeContext: nextActiveContext,
        windowCommands: nextWindowCommands,
      });

      for (const win of closedWindows) {
        events.emit('window.closed', {
          windowId: win.id,
          appId: win.appId,
          instanceId: win.instanceId,
        });
      }
      for (const inst of terminatedInstances) {
        events.emit('app.terminated', { appId: inst.appId, instanceId: inst.id });
      }
      if (nextFocused !== state.focusedWindowId) {
        events.emit('window.focused', { windowId: nextFocused });
      }
      return ok({ closedWindows: closedWindows.length });
    },
  };
}
