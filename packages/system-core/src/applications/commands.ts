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
import { resolveActiveWindowGeometry } from '../windows/bounds.js';
import { pruneDeclutterOnWindowsClosed } from '../windows/declutter-commands.js';

export interface RetryAppOptions {
  route?: string;
  /** Explicit user confirmation required to reload a window with unsaved (`dirty`) changes. */
  force?: boolean;
}

export interface ApplicationCommands {
  registerCatalog(apps: GrantedApp[]): CommandResult<{ revokedAppIds: AppId[] }>;
  launchApp(appId: AppId, options?: LaunchAppOptions): CommandResult<{
    instance: AppInstance;
    window: WindowInstance;
    reused: boolean;
  }>;
  markAppReady(instanceId: InstanceId): CommandResult;
  markAppFailed(instanceId: InstanceId, code: string, message: string): CommandResult;
  retryApp(instanceId: InstanceId, options?: RetryAppOptions): CommandResult<{ windowId: WindowId }>;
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
      const nextWindowCommandEpochs = { ...(prev.windowCommandEpochs ?? {}) };
      for (const winId of Object.keys(nextWindowCommands)) {
        const win = nextWindows[winId];
        if (!win) {
          delete nextWindowCommands[winId];
          delete nextWindowCommandEpochs[winId];
          continue;
        }
        if (transientIds.has(win.appId)) continue;
        const entry = nextCatalog[win.appId];
        const trustMode = entry?.manifest.trustMode ?? 'trusted_internal';
        const spotlightAllowed = Boolean(
          entry &&
            entry.enabled &&
            trustMode === 'trusted_internal' &&
            entry.grantedCapabilities.includes('navigation:receive')
        );
        if (!spotlightAllowed) {
          delete nextWindowCommands[winId];
          nextWindowCommandEpochs[winId] = (nextWindowCommandEpochs[winId] ?? 0) + 1;
        }
      }
      // Prune any orphan epoch keys whose windows no longer exist
      for (const winId of Object.keys(nextWindowCommandEpochs)) {
        if (!nextWindows[winId]) {
          delete nextWindowCommandEpochs[winId];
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
        windowCommandEpochs: nextWindowCommandEpochs,
        declutterSnapshot: pruneDeclutterOnWindowsClosed(
          prev.declutterSnapshot,
          new Set(closedWindows.map((w) => w.id))
        ),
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
            const geometry = resolveActiveWindowGeometry(existingWin, restoredMode, state.workArea);
            const hasExplicitRoute = launchOpts?.route !== undefined;
            const wasUnloaded = existingWin.runtimeState === 'unloaded';
            const isHealthyMounted =
              !wasUnloaded &&
              existingInst.status !== 'failed' &&
              existingInst.status !== 'stopping' &&
              existingWin.status !== 'failed';
            const updatedWin: WindowInstance = {
              ...existingWin,
              mode: restoredMode,
              bounds: geometry.bounds,
              snapZone: geometry.snapZone,
              restoreBounds: geometry.restoreBounds,
              zIndex,
              route: hasExplicitRoute ? targetRoute : existingWin.route,
              runtimeState: 'active',
              status: wasUnloaded ? 'loading' : existingWin.status,
              mountVersion: wasUnloaded
                ? (existingWin.mountVersion ?? 0) + 1
                : (existingWin.mountVersion ?? 0),
            };

            const overlayChanged = state.activeOverlay !== 'none';
            store.setState({
              windows: { ...state.windows, [updatedWin.id]: updatedWin },
              focusedWindowId: updatedWin.id,
              nextZIndex: zIndex,
              activeOverlay: 'none',
              declutterSnapshot: null,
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
            // Explicit static navigation targeting a live singleton must ALWAYS dispatch a route
            // event (even when Host's cached route matches targetRoute, because the App may have
            // navigated internally to another view since launch).
            if (hasExplicitRoute && isHealthyMounted) {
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
        requestedSnapZone: launchOpts?.snapZone,
        requestedRestoreBounds: launchOpts?.restoreBounds,
      });

      const overlayChanged = state.activeOverlay !== 'none';
      store.setState({
        instances: { ...state.instances, [instanceId]: newInstance },
        windows: { ...state.windows, [windowId]: newWindow },
        focusedWindowId: windowId,
        nextZIndex: zIndex,
        activeOverlay: 'none',
        declutterSnapshot: null,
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
      const nextWindowCommands = { ...state.windowCommands };
      const nextWindowCommandEpochs = { ...(state.windowCommandEpochs ?? {}) };
      for (const win of Object.values(state.windows)) {
        if (win.instanceId === instanceId) {
          nextWindows[win.id] = { ...win, status: 'failed', errorMessage: message };
          delete nextWindowCommands[win.id];
          nextWindowCommandEpochs[win.id] = (nextWindowCommandEpochs[win.id] ?? 0) + 1;
        }
      }

      store.setState({
        instances: { ...state.instances, [instanceId]: nextInst },
        windows: nextWindows,
        windowCommands: nextWindowCommands,
        windowCommandEpochs: nextWindowCommandEpochs,
      });

      events.emit('app.failed', { appId: inst.appId, instanceId, code, message });
      return ok(undefined);
    },

    retryApp(instanceId, retryOpts) {
      const state = store.getState();
      const inst = state.instances[instanceId];
      if (!inst) return fail('INSTANCE_NOT_FOUND', `Instance "${instanceId}" not found`);

      const win = Object.values(state.windows).find((w) => w.instanceId === instanceId);
      if (!win) return fail('WINDOW_NOT_FOUND', `Window for instance "${instanceId}" not found`);

      if (win.dirty && !retryOpts?.force) {
        return fail(
          'WINDOW_DIRTY',
          'Window has unsaved changes; explicit confirmation is required before reloading'
        );
      }

      let nextRoute = win.route;
      if (retryOpts?.route !== undefined) {
        const routeCheck = SafeRelativeRouteSchema.safeParse(retryOpts.route);
        if (!routeCheck.success) {
          return fail('INVALID_ROUTE', routeCheck.error.issues[0]?.message ?? 'Invalid route');
        }
        nextRoute = routeCheck.data;
      }

      const nextInst: AppInstance = {
        ...inst,
        status: 'starting',
        errorCode: undefined,
        errorMessage: undefined,
      };
      const restoredMode =
        win.mode === 'minimized' ? (win.restoreMode ?? 'normal') : win.mode;
      const zIndex = state.nextZIndex + 1;
      const geometry = resolveActiveWindowGeometry(win, restoredMode, state.workArea);
      const nextWin: WindowInstance = {
        ...win,
        mode: restoredMode,
        bounds: geometry.bounds,
        snapZone: geometry.snapZone,
        restoreBounds: geometry.restoreBounds,
        zIndex,
        route: nextRoute,
        runtimeState: 'active',
        status: 'loading',
        dirty: false,
        mountVersion: (win.mountVersion ?? 0) + 1,
        errorMessage: undefined,
      };

      const nextWindowCommands = { ...state.windowCommands };
      delete nextWindowCommands[win.id];
      const nextWindowCommandEpochs = {
        ...(state.windowCommandEpochs ?? {}),
        [win.id]: (state.windowCommandEpochs?.[win.id] ?? 0) + 1,
      };
      const overlayChanged = state.activeOverlay !== 'none';

      store.setState({
        instances: { ...state.instances, [instanceId]: nextInst },
        windows: { ...state.windows, [win.id]: nextWin },
        focusedWindowId: win.id,
        nextZIndex: zIndex,
        activeOverlay: 'none',
        windowCommands: nextWindowCommands,
        windowCommandEpochs: nextWindowCommandEpochs,
        declutterSnapshot: null,
      });

      if (overlayChanged) events.emit('overlay.changed', { overlay: 'none' });
      if (win.mode === 'minimized') events.emit('window.restored', { windowId: win.id });
      if (win.runtimeState !== 'active') {
        events.emit('window.runtimeStateChanged', { windowId: win.id, runtimeState: 'active' });
      }
      events.emit('app.starting', { appId: inst.appId, instanceId, windowId: win.id });
      events.emit('window.focused', { windowId: win.id });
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
      const nextWindowCommandEpochs = { ...(state.windowCommandEpochs ?? {}) };
      for (const win of closed) {
        delete nextWindowCommands[win.id];
        delete nextWindowCommandEpochs[win.id];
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
        windowCommandEpochs: nextWindowCommandEpochs,
        transientApps,
        declutterSnapshot: pruneDeclutterOnWindowsClosed(
          state.declutterSnapshot,
          new Set(closed.map((w) => w.id))
        ),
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
