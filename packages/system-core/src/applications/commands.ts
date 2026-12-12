import {
  SafeRelativeRouteSchema,
  type AppId,
  type AppInstance,
  type GrantedApp,
  type InstanceId,
  type WindowId,
  type WindowInstance,
} from '@swhi/system-contracts';
import {
  findHighestVisibleWindowId,
  type CommandResult,
  type CoreCommandContext,
  type LaunchAppOptions,
} from '../core-context.js';
import { createStartingAppWindow } from './window-factory.js';
import { clampWindowBounds, getMaximizedBounds } from '../windows/bounds.js';

export interface ApplicationCommands {
  registerCatalog(apps: GrantedApp[]): CommandResult<{ revokedAppIds: AppId[] }>;
  launchApp(appId: AppId, options?: LaunchAppOptions): CommandResult<{
    instance: AppInstance;
    window: WindowInstance;
    reused: boolean;
  }>;
  markAppReady(instanceId: InstanceId): CommandResult;
  markAppFailed(instanceId: InstanceId, code: string, message: string): CommandResult;
  retryApp(instanceId: InstanceId): CommandResult<{ windowId: WindowId }>;
  terminateApp(instanceId: InstanceId): CommandResult;
}

export function createApplicationCommands(ctx: CoreCommandContext): ApplicationCommands {
  const { store, events, now, nextId, ok, fail } = ctx;

  return {
    registerCatalog(apps) {
      const prev = store.getState();
      const nextCatalog: Record<AppId, GrantedApp> = {};
      for (const app of apps) {
        nextCatalog[app.manifest.id] = app;
      }
      // Transient preview windows are not backed by a catalog grant; keep them alive.
      const transientIds = new Set(Object.keys(prev.transientApps ?? {}));

      const revokedAppIds: AppId[] = [];
      const nextInstances = { ...prev.instances };
      const nextWindows = { ...prev.windows };
      const closedWindows: WindowInstance[] = [];
      const terminatedInstances: AppInstance[] = [];

      // Close running windows & terminate instances whose grant was revoked or disabled
      for (const inst of Object.values(prev.instances)) {
        if (transientIds.has(inst.appId)) continue;
        const entry = nextCatalog[inst.appId];
        if (!entry || !entry.enabled) {
          if (!revokedAppIds.includes(inst.appId)) revokedAppIds.push(inst.appId);
          delete nextInstances[inst.id];
          terminatedInstances.push(inst);
        }
      }

      for (const win of Object.values(prev.windows)) {
        if (transientIds.has(win.appId)) continue;
        const entry = nextCatalog[win.appId];
        if (!entry || !entry.enabled) {
          if (!revokedAppIds.includes(win.appId)) revokedAppIds.push(win.appId);
          delete nextWindows[win.id];
          closedWindows.push(win);
        }
      }

      let nextFocused = prev.focusedWindowId;
      if (nextFocused && !nextWindows[nextFocused]) {
        nextFocused = findHighestVisibleWindowId(nextWindows);
      }

      const nextActiveContext =
        prev.activeContext && nextWindows[prev.activeContext.windowId]
          ? prev.activeContext
          : null;

      const nextWindowCommands = { ...prev.windowCommands };
      for (const winId of Object.keys(nextWindowCommands)) {
        if (!nextWindows[winId]) {
          delete nextWindowCommands[winId];
        }
      }

      store.setState({
        catalog: nextCatalog,
        transientApps: prev.transientApps ?? {},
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
      if (nextFocused !== prev.focusedWindowId) {
        events.emit('window.focused', { windowId: nextFocused });
      }
      events.emit('catalog.updated', {
        appIds: Object.keys(nextCatalog),
        revokedAppIds,
      });

      return ok({ revokedAppIds });
    },

    launchApp(appId, launchOpts) {
      const state = store.getState();
      const entry = state.catalog[appId];
      if (!entry) {
        return fail('APP_UNAUTHORIZED', `App "${appId}" is not in authorized catalog`);
      }
      if (!entry.enabled) {
        return fail('APP_DISABLED', `App "${appId}" is currently disabled`);
      }

      let targetRoute = entry.manifest.defaultRoute;
      if (launchOpts?.route !== undefined) {
        const routeCheck = SafeRelativeRouteSchema.safeParse(launchOpts.route);
        if (!routeCheck.success) {
          return fail('INVALID_ROUTE', routeCheck.error.issues[0]?.message ?? 'Invalid route');
        }
        targetRoute = routeCheck.data;
      }

      // V1 singleton deduplication: focus / restore existing primary window instead of duplicating
      if (entry.manifest.window.singleton) {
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
            const routeChanged = launchOpts?.route !== undefined && targetRoute !== existingWin.route;
            const wasUnloaded = existingWin.runtimeState === 'unloaded';
            const updatedWin: WindowInstance = {
              ...existingWin,
              mode: restoredMode,
              bounds: updatedBounds,
              zIndex,
              route: routeChanged ? targetRoute : existingWin.route,
              runtimeState: 'active',
              status: wasUnloaded ? 'loading' : existingWin.status,
            };

            const overlayChanged = state.activeOverlay !== 'none';
            store.setState({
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
            if (routeChanged) {
              events.emit('window.routeChanged', {
                windowId: updatedWin.id,
                appId,
                route: updatedWin.route,
              });
            }
            events.emit('window.focused', { windowId: updatedWin.id });
            return ok({ instance: existingInst, window: updatedWin, reused: true });
          }
        }
      }

      const instanceId = nextId('inst');
      const windowId = nextId('win');
      const zIndex = state.nextZIndex + 1;
      const { instance: newInstance, window: newWindow } = createStartingAppWindow({
        appId,
        instanceId,
        windowId,
        title: entry.manifest.name,
        route: targetRoute,
        windowConfig: entry.manifest.window,
        workArea: state.workArea,
        existingWindowCount: Object.keys(state.windows).length,
        zIndex,
        startedAt: now(),
        requestedMode: launchOpts?.mode,
        requestedBounds: launchOpts?.bounds,
      });

      const overlayChanged = state.activeOverlay !== 'none';
      store.setState({
        instances: { ...state.instances, [instanceId]: newInstance },
        windows: { ...state.windows, [windowId]: newWindow },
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

      return ok({ instance: newInstance, window: newWindow, reused: false });
    },

    markAppReady(instanceId) {
      const state = store.getState();
      const inst = state.instances[instanceId];
      if (!inst) return fail('INSTANCE_NOT_FOUND', `Instance "${instanceId}" not found`);

      const nextInst: AppInstance = {
        ...inst,
        status: 'running',
        errorCode: undefined,
        errorMessage: undefined,
      };
      const nextWindows = { ...state.windows };
      let primaryWindowId: WindowId | null = null;
      for (const win of Object.values(state.windows)) {
        if (win.instanceId === instanceId) {
          primaryWindowId = win.id;
          nextWindows[win.id] = { ...win, status: 'ready', errorMessage: undefined };
        }
      }

      store.setState({
        instances: { ...state.instances, [instanceId]: nextInst },
        windows: nextWindows,
      });

      if (primaryWindowId) {
        events.emit('app.started', {
          appId: inst.appId,
          instanceId,
          windowId: primaryWindowId,
        });
      }
      return ok(undefined);
    },

    markAppFailed(instanceId, code, message) {
      const state = store.getState();
      const inst = state.instances[instanceId];
      if (!inst) return fail('INSTANCE_NOT_FOUND', `Instance "${instanceId}" not found`);

      const nextInst: AppInstance = {
        ...inst,
        status: 'failed',
        errorCode: code,
        errorMessage: message,
      };
      const nextWindows = { ...state.windows };
      for (const win of Object.values(state.windows)) {
        if (win.instanceId === instanceId) {
          nextWindows[win.id] = { ...win, status: 'failed', errorMessage: message };
        }
      }

      store.setState({
        instances: { ...state.instances, [instanceId]: nextInst },
        windows: nextWindows,
      });

      events.emit('app.failed', { appId: inst.appId, instanceId, code, message });
      return ok(undefined);
    },

    retryApp(instanceId) {
      const state = store.getState();
      const inst = state.instances[instanceId];
      if (!inst) return fail('INSTANCE_NOT_FOUND', `Instance "${instanceId}" not found`);

      const win = Object.values(state.windows).find((w) => w.instanceId === instanceId);
      if (!win) return fail('WINDOW_NOT_FOUND', `Window for instance "${instanceId}" not found`);

      const nextInst: AppInstance = {
        ...inst,
        status: 'starting',
        errorCode: undefined,
        errorMessage: undefined,
      };
      const nextWin: WindowInstance = {
        ...win,
        status: 'loading',
        errorMessage: undefined,
      };

      store.setState({
        instances: { ...state.instances, [instanceId]: nextInst },
        windows: { ...state.windows, [win.id]: nextWin },
      });

      events.emit('app.starting', { appId: inst.appId, instanceId, windowId: win.id });
      return ok({ windowId: win.id });
    },

    terminateApp(instanceId) {
      const state = store.getState();
      const inst = state.instances[instanceId];
      if (!inst) return fail('INSTANCE_NOT_FOUND', `Instance "${instanceId}" not found`);

      const nextInstances = { ...state.instances };
      delete nextInstances[instanceId];

      const nextWindows = { ...state.windows };
      const closed: WindowInstance[] = [];
      for (const win of Object.values(state.windows)) {
        if (win.instanceId === instanceId) {
          delete nextWindows[win.id];
          closed.push(win);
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
      for (const win of closed) {
        delete nextWindowCommands[win.id];
      }

      const transientApps = { ...(state.transientApps ?? {}) };
      const stillOpen = Object.values(nextWindows).some((w) => w.appId === inst.appId);
      if (!stillOpen) delete transientApps[inst.appId];

      store.setState({
        instances: nextInstances,
        windows: nextWindows,
        focusedWindowId: nextFocused,
        activeContext: nextActiveContext,
        windowCommands: nextWindowCommands,
        transientApps,
      });

      for (const win of closed) {
        events.emit('window.closed', {
          windowId: win.id,
          appId: win.appId,
          instanceId,
        });
      }
      events.emit('app.terminated', { appId: inst.appId, instanceId });
      if (nextFocused !== state.focusedWindowId) {
        events.emit('window.focused', { windowId: nextFocused });
      }
      return ok(undefined);
    },
  };
}
