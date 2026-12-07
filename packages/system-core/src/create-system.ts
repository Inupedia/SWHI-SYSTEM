import {
  SafeRelativeRouteSchema,
  WorkspaceContextRefSchema,
  type AppId,
  type AppInstance,
  type GrantedApp,
  type InstanceId,
  type WindowBounds,
  type WindowId,
  type WindowInstance,
  type WindowRestoreEntry,
  type WorkArea,
  type WorkspaceContextRef,
} from '@swhi/system-contracts';
import { SystemEventBus, type OverlayKind } from './events/event-bus.js';
import { ServiceContainer } from './lifecycle/service-container.js';
import {
  createInitialSystemState,
  createSystemStore,
  type SystemState,
  type SystemStoreApi,
} from './store/system-store.js';
import {
  clampWindowBounds,
  computeInitialWindowBounds,
  getMaximizedBounds,
} from './windows/bounds.js';

export type CoreErrorCode =
  | 'APP_NOT_FOUND'
  | 'APP_UNAUTHORIZED'
  | 'APP_DISABLED'
  | 'INSTANCE_NOT_FOUND'
  | 'WINDOW_NOT_FOUND'
  | 'WINDOW_DIRTY'
  | 'INVALID_ROUTE'
  | 'INVALID_CONTEXT'
  | 'ACTION_NOT_ALLOWED';

export type CommandResult<T = void> =
  | { ok: true; value: T }
  | { ok: false; code: CoreErrorCode; message: string };

export interface LaunchAppOptions {
  route?: string;
  bounds?: WindowBounds;
  mode?: 'normal' | 'maximized';
}

export interface CreateSystemOptions {
  initialWorkArea?: WorkArea;
  now?: () => number;
  idGenerator?: (prefix: string) => string;
  onEventListenerError?: (event: string, error: unknown) => void;
}

export interface SystemCore {
  readonly store: SystemStoreApi;
  readonly events: SystemEventBus;
  readonly services: ServiceContainer;

  getState(): SystemState;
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

  focusWindow(windowId: WindowId): CommandResult;
  moveWindow(windowId: WindowId, position: { x: number; y: number }): CommandResult<WindowBounds>;
  resizeWindow(windowId: WindowId, bounds: WindowBounds): CommandResult<WindowBounds>;
  minimizeWindow(windowId: WindowId): CommandResult;
  maximizeWindow(windowId: WindowId): CommandResult;
  restoreWindow(windowId: WindowId): CommandResult;
  closeWindow(windowId: WindowId, options?: { force?: boolean }): CommandResult;
  minimizeAllWindows(): CommandResult;
  setWindowTitle(windowId: WindowId, title: string): CommandResult;
  setWindowRoute(windowId: WindowId, route: string): CommandResult;
  setWindowDirty(windowId: WindowId, dirty: boolean): CommandResult;
  updateViewport(workArea: WorkArea): CommandResult;

  setOverlay(overlay: OverlayKind): CommandResult;
  toggleOverlay(overlay: Exclude<OverlayKind, 'none'>): CommandResult;
  setSettingsOpen(open: boolean): CommandResult;

  publishContext(windowId: WindowId, context: WorkspaceContextRef): CommandResult;
  restoreWindows(entries: readonly WindowRestoreEntry[]): CommandResult<{ restoredCount: number }>;
  resetSession(reason?: string): CommandResult;
}

function findHighestVisibleWindowId(
  windows: Record<WindowId, WindowInstance>,
  excludeId?: WindowId
): WindowId | null {
  let best: WindowInstance | null = null;
  for (const w of Object.values(windows)) {
    if (w.id === excludeId || w.mode === 'minimized') continue;
    if (!best || w.zIndex > best.zIndex) {
      best = w;
    }
  }
  return best?.id ?? null;
}

export function createSystem(options: CreateSystemOptions = {}): SystemCore {
  const store = createSystemStore(options.initialWorkArea);
  const events = new SystemEventBus({
    onListenerError: options.onEventListenerError
      ? (evt, err) => options.onEventListenerError?.(evt, err)
      : undefined,
  });
  const services = new ServiceContainer();

  let seq = 0;
  const now = options.now ?? (() => Date.now());
  const nextId =
    options.idGenerator ??
    ((prefix: string) => {
      seq += 1;
      return `${prefix}-${now().toString(36)}-${seq}`;
    });

  const ok = <T,>(value: T): CommandResult<T> => ({ ok: true, value });
  const fail = <T = void,>(code: CoreErrorCode, message: string): CommandResult<T> => ({
    ok: false,
    code,
    message,
  });

  const api: SystemCore = {
    store,
    events,
    services,

    getState() {
      return store.getState();
    },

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

      // Close running windows & terminate instances whose grant was revoked or disabled (plan.md §6.2)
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

      store.setState({
        catalog: nextCatalog,
        instances: nextInstances,
        windows: nextWindows,
        focusedWindowId: nextFocused,
        activeContext: nextActiveContext,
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
            const updatedWin: WindowInstance = {
              ...existingWin,
              mode: restoredMode,
              bounds: updatedBounds,
              zIndex,
              route: routeChanged ? targetRoute : existingWin.route,
            };

            store.setState({
              windows: { ...state.windows, [updatedWin.id]: updatedWin },
              focusedWindowId: updatedWin.id,
              nextZIndex: zIndex,
              activeOverlay: state.activeOverlay === 'launchpad' || state.activeOverlay === 'spotlight'
                ? 'none'
                : state.activeOverlay,
            });

            if (existingWin.mode === 'minimized') {
              events.emit('window.restored', { windowId: updatedWin.id });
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

    focusWindow(windowId) {
      const state = store.getState();
      const win = state.windows[windowId];
      if (!win) return fail('WINDOW_NOT_FOUND', `Window "${windowId}" not found`);
      if (win.mode === 'minimized') {
        return api.restoreWindow(windowId);
      }

      if (state.focusedWindowId === windowId) {
        return ok(undefined);
      }

      const zIndex = state.nextZIndex + 1;
      store.setState({
        windows: { ...state.windows, [windowId]: { ...win, zIndex } },
        focusedWindowId: windowId,
        nextZIndex: zIndex,
      });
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

      const updated: WindowInstance = {
        ...win,
        mode: 'minimized',
        restoreMode: win.mode,
      };
      const nextWindows = { ...state.windows, [windowId]: updated };
      const nextFocused =
        state.focusedWindowId === windowId
          ? findHighestVisibleWindowId(nextWindows, windowId)
          : state.focusedWindowId;

      store.setState({
        windows: nextWindows,
        focusedWindowId: nextFocused,
      });

      events.emit('window.minimized', { windowId });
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
        return api.restoreWindow(windowId);
      }

      const zIndex = state.nextZIndex + 1;
      const savedNormal =
        win.mode === 'normal' ? win.bounds : (win.restoreBounds ?? win.bounds);
      const updated: WindowInstance = {
        ...win,
        mode: 'maximized',
        restoreBounds: savedNormal,
        restoreMode: undefined,
        bounds: getMaximizedBounds(state.workArea),
        zIndex,
      };

      store.setState({
        windows: { ...state.windows, [windowId]: updated },
        focusedWindowId: windowId,
        nextZIndex: zIndex,
      });

      events.emit('window.maximized', { windowId });
      events.emit('window.focused', { windowId });
      return ok(undefined);
    },

    restoreWindow(windowId) {
      const state = store.getState();
      const win = state.windows[windowId];
      if (!win) return fail('WINDOW_NOT_FOUND', `Window "${windowId}" not found`);

      const zIndex = state.nextZIndex + 1;
      let targetMode: 'normal' | 'maximized' = 'normal';
      let targetBounds: WindowBounds;
      let nextRestoreBounds = win.restoreBounds;

      if (win.mode === 'minimized') {
        targetMode = win.restoreMode ?? 'normal';
        targetBounds =
          targetMode === 'maximized'
            ? getMaximizedBounds(state.workArea)
            : clampWindowBounds(win.bounds, state.workArea, {
                minWidth: win.minWidth,
                minHeight: win.minHeight,
              });
      } else if (win.mode === 'maximized') {
        targetMode = 'normal';
        const prevBounds = win.restoreBounds ?? win.bounds;
        targetBounds = clampWindowBounds(prevBounds, state.workArea, {
          minWidth: win.minWidth,
          minHeight: win.minHeight,
        });
        nextRestoreBounds = undefined;
      } else {
        targetBounds = clampWindowBounds(win.bounds, state.workArea, {
          minWidth: win.minWidth,
          minHeight: win.minHeight,
        });
      }

      const updated: WindowInstance = {
        ...win,
        mode: targetMode,
        bounds: targetBounds,
        restoreBounds: nextRestoreBounds,
        restoreMode: undefined,
        zIndex,
      };

      store.setState({
        windows: { ...state.windows, [windowId]: updated },
        focusedWindowId: windowId,
        nextZIndex: zIndex,
      });

      events.emit('window.restored', { windowId });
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

      store.setState({
        windows: nextWindows,
        instances: nextInstances,
        focusedWindowId: nextFocused,
        activeContext: nextActiveContext,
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

      for (const [id, win] of Object.entries(state.windows)) {
        if (win.mode !== 'minimized') {
          nextWindows[id] = { ...win, mode: 'minimized', restoreMode: win.mode };
          minimizedIds.push(id);
        } else {
          nextWindows[id] = win;
        }
      }

      store.setState({
        windows: nextWindows,
        focusedWindowId: null,
      });

      for (const id of minimizedIds) {
        events.emit('window.minimized', { windowId: id });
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

    updateViewport(workArea) {
      const state = store.getState();
      const nextWindows: Record<WindowId, WindowInstance> = {};

      for (const [id, win] of Object.entries(state.windows)) {
        if (win.mode === 'maximized') {
          nextWindows[id] = {
            ...win,
            bounds: getMaximizedBounds(workArea),
            restoreBounds: win.restoreBounds
              ? clampWindowBounds(win.restoreBounds, workArea, {
                  minWidth: win.minWidth,
                  minHeight: win.minHeight,
                })
              : undefined,
          };
        } else {
          nextWindows[id] = {
            ...win,
            bounds: clampWindowBounds(win.bounds, workArea, {
              minWidth: win.minWidth,
              minHeight: win.minHeight,
            }),
          };
        }
      }

      store.setState({
        workArea,
        windows: nextWindows,
      });
      return ok(undefined);
    },

    setOverlay(overlay) {
      const state = store.getState();
      if (state.activeOverlay === overlay) return ok(undefined);
      store.setState({ activeOverlay: overlay });
      events.emit('overlay.changed', { overlay });
      return ok(undefined);
    },

    toggleOverlay(overlay) {
      const current = store.getState().activeOverlay;
      return api.setOverlay(current === overlay ? 'none' : overlay);
    },

    setSettingsOpen(open) {
      store.setState({ settingsOpen: open });
      return ok(undefined);
    },

    publishContext(windowId, context) {
      const state = store.getState();
      const win = state.windows[windowId];
      if (!win) return fail('WINDOW_NOT_FOUND', `Window "${windowId}" not found`);
      const parsed = WorkspaceContextRefSchema.safeParse(context);
      if (!parsed.success) {
        return fail('INVALID_CONTEXT', parsed.error.issues[0]?.message ?? 'Invalid context');
      }

      store.setState({
        activeContext: {
          windowId,
          appId: win.appId,
          context: parsed.data,
          publishedAt: now(),
        },
      });
      events.emit('context.published', { windowId, appId: win.appId, context: parsed.data });
      return ok(undefined);
    },

    restoreWindows(entries) {
      let restoredCount = 0;
      for (const item of entries) {
        const res = api.launchApp(item.appId, {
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

    resetSession(reason = 'logout') {
      const prevWorkArea = store.getState().workArea;
      store.setState(createInitialSystemState(prevWorkArea));
      events.emit('session.reset', { reason });
      return ok(undefined);
    },
  };

  return api;
}
