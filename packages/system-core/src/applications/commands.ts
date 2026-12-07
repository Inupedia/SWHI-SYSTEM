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
import {
  clampWindowBounds,
  computeInitialWindowBounds,
  getMaximizedBounds,
} from '../windows/bounds.js';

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

      const revokedAppIds: AppId[] = [];
      const nextInstances = { ...prev.instances };
      const nextWindows = { ...prev.windows };
      const closedWindows: WindowInstance[] = [];
      const terminatedInstances: AppInstance[] = [];

      // Close running windows & terminate instances whose grant was revoked or disabled
      for (const inst of Object.values(prev.instances)) {
        const entry = nextCatalog[inst.appId];
        if (!entry || !entry.enabled) {
          if (!revokedAppIds.includes(inst.appId)) revokedAppIds.push(inst.appId);
          delete nextInstances[inst.id];
          terminatedInstances.push(inst);
        }
      }

      for (const win of Object.values(prev.windows)) {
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

            store.setState({
              windows: { ...state.windows, [updatedWin.id]: updatedWin },
              focusedWindowId: updatedWin.id,
              nextZIndex: zIndex,
              activeOverlay:
                state.activeOverlay === 'launchpad' || state.activeOverlay === 'spotlight'
                  ? 'none'
                  : state.activeOverlay,
            });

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
      const winCfg = entry.manifest.window;
      const desiredMode = launchOpts?.mode ?? winCfg.defaultMode;

      const normalBounds = launchOpts?.bounds
        ? clampWindowBounds(launchOpts.bounds, state.workArea, {
            minWidth: winCfg.minWidth,
            minHeight: winCfg.minHeight,
          })
        : computeInitialWindowBounds(
            {
              width: winCfg.defaultWidth,
              height: winCfg.defaultHeight,
              minWidth: winCfg.minWidth,
              minHeight: winCfg.minHeight,
            },
            state.workArea,
            Object.keys(state.windows).length
          );

      const isMax = desiredMode === 'maximized' && winCfg.maximizable;
      const newInstance: AppInstance = {
        id: instanceId,
        appId,
        status: 'starting',
        startedAt: now(),
      };
      const newWindow: WindowInstance = {
        id: windowId,
        instanceId,
        appId,
        title: entry.manifest.name,
        mode: isMax ? 'maximized' : 'normal',
        bounds: isMax ? getMaximizedBounds(state.workArea) : normalBounds,
        restoreBounds: isMax ? normalBounds : undefined,
        minWidth: winCfg.minWidth,
        minHeight: winCfg.minHeight,
        resizable: winCfg.resizable,
        maximizable: winCfg.maximizable,
        zIndex,
        status: 'loading',
        runtimeState: 'active',
        dirty: false,
        route: targetRoute,
      };

      store.setState({
        instances: { ...state.instances, [instanceId]: newInstance },
        windows: { ...state.windows, [windowId]: newWindow },
        focusedWindowId: windowId,
        nextZIndex: zIndex,
        activeOverlay:
          state.activeOverlay === 'launchpad' || state.activeOverlay === 'spotlight'
            ? 'none'
            : state.activeOverlay,
      });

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

      store.setState({
        instances: nextInstances,
        windows: nextWindows,
        focusedWindowId: nextFocused,
        activeContext: nextActiveContext,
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
