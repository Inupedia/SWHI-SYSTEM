import { createStore, type StoreApi } from 'zustand/vanilla';
import type {
  AppId,
  AppInstance,
  GrantedApp,
  InstanceId,
  SpotlightRegisteredCommandItem,
  WindowId,
  WindowInstance,
  WorkArea,
  WorkspaceContextRef,
} from '@swhi/system-contracts';
import type { OverlayKind } from '../events/event-bus.js';

export const CONTEXT_CONSUMER_APP_IDS: ReadonlySet<string> = new Set([
  'system.message',
  'ai.workspace',
  'dev.diagnostics',
]);

export interface ActiveContextRecord {
  windowId: WindowId;
  appId: AppId;
  context: WorkspaceContextRef;
  publishedAt: number;
}

export interface DeclutterSnapshot {
  kind: 'desktop' | 'focus-current';
  /** Anchor kept visible in 'focus-current' mode ('__settings' when Settings is frontmost); null for 'desktop'. */
  anchorId: WindowId | '__settings' | null;
  /** Window IDs minimized specifically by this declutter action, ordered bottom-to-top by zIndex. */
  minimizedWindowIds: WindowId[];
  /** True only when SettingsWindow was visible and minimized specifically by this declutter action. */
  minimizedSettings: boolean;
}

export interface SystemState {
  catalog: Record<AppId, GrantedApp>;
  /**
   * Transient (preview) apps live outside the durable catalog. They never enter
   * Dock/Launchpad/Spotlight or window restore, and are cleared on session reset.
   * Optional only so existing partial selector fixtures remain structurally compatible;
   * the store always initializes it.
   */
  transientApps?: Record<AppId, GrantedApp>;
  instances: Record<InstanceId, AppInstance>;
  windows: Record<WindowId, WindowInstance>;
  focusedWindowId: WindowId | null;
  nextZIndex: number;
  workArea: WorkArea;
  activeOverlay: OverlayKind;
  settingsOpen: boolean;
  settingsMinimized: boolean;
  /** Shared z-order slot so Settings interleaves naturally with app windows. */
  settingsZIndex?: number;
  /** Transient memory-only snapshot enabling reversible Show Desktop & Focus Current Window toggles. */
  declutterSnapshot?: DeclutterSnapshot | null;
  activeContext: ActiveContextRecord | null;
  /** Per-window published workspace context, retained while each window remains open & loaded. */
  windowContexts?: Record<WindowId, ActiveContextRecord>;
  /** Most recent active business window context (excludes companion consumer apps like Message / AI Hub). */
  lastBusinessContext?: ActiveContextRecord | null;
  windowCommands: Record<WindowId, SpotlightRegisteredCommandItem[]>;
  /**
   * Monotonic per-window command epoch incremented whenever a window's command registration
   * is cleared or reset (clearWindowCommands, unloadWindow, markAppFailed, retryApp, or
   * capability revocation in registerCatalog). Optional so partial selector fixtures remain
   * structurally compatible; the store always initializes it.
   */
  windowCommandEpochs?: Record<WindowId, number>;
}

export const DEFAULT_WORK_AREA: WorkArea = {
  x: 0,
  y: 28,
  width: 1366,
  height: 650,
};

export function createInitialSystemState(workArea: WorkArea = DEFAULT_WORK_AREA): SystemState {
  return {
    catalog: {},
    transientApps: {},
    instances: {},
    windows: {},
    focusedWindowId: null,
    nextZIndex: 20,
    workArea,
    activeOverlay: 'none',
    settingsOpen: false,
    settingsMinimized: false,
    settingsZIndex: 0,
    declutterSnapshot: null,
    activeContext: null,
    windowContexts: {},
    lastBusinessContext: null,
    windowCommands: {},
    windowCommandEpochs: {},
  };
}

export type SystemStoreApi = StoreApi<SystemState>;

function reconcileContextFields(
  nextRaw: SystemState,
  explicitSyntheticActiveContext: boolean
): SystemState {
  const rawMap = nextRaw.windowContexts ?? {};
  const prunedMap: Record<WindowId, ActiveContextRecord> = {};
  let mapChanged = nextRaw.windowContexts === undefined;

  for (const [wid, rec] of Object.entries(rawMap)) {
    const win = nextRaw.windows[wid];
    if (win && win.runtimeState !== 'unloaded') {
      prunedMap[wid] = rec;
    } else {
      mapChanged = true;
    }
  }

  let derivedActive: ActiveContextRecord | null = null;
  if (nextRaw.focusedWindowId) {
    const focusedWin = nextRaw.windows[nextRaw.focusedWindowId];
    if (focusedWin && focusedWin.mode !== 'minimized' && focusedWin.runtimeState !== 'unloaded') {
      derivedActive = prunedMap[nextRaw.focusedWindowId] ?? null;
    }
  } else if (
    explicitSyntheticActiveContext &&
    nextRaw.activeContext &&
    Object.keys(nextRaw.windows).length === 0
  ) {
    derivedActive = nextRaw.activeContext;
  }

  let nextLastBusiness: ActiveContextRecord | null = null;
  if (derivedActive && !CONTEXT_CONSUMER_APP_IDS.has(derivedActive.appId)) {
    nextLastBusiness = derivedActive;
  } else if (
    nextRaw.lastBusinessContext &&
    prunedMap[nextRaw.lastBusinessContext.windowId] &&
    !CONTEXT_CONSUMER_APP_IDS.has(prunedMap[nextRaw.lastBusinessContext.windowId]!.appId)
  ) {
    nextLastBusiness = prunedMap[nextRaw.lastBusinessContext.windowId]!;
  } else {
    let bestZ = -Infinity;
    let bestPublished = -Infinity;
    for (const [wid, rec] of Object.entries(prunedMap)) {
      if (CONTEXT_CONSUMER_APP_IDS.has(rec.appId)) continue;
      const win = nextRaw.windows[wid];
      if (!win) continue;
      const z = win.mode === 'minimized' ? -1 : win.zIndex;
      if (z > bestZ || (z === bestZ && rec.publishedAt > bestPublished)) {
        bestZ = z;
        bestPublished = rec.publishedAt;
        nextLastBusiness = rec;
      }
    }
  }

  if (
    !mapChanged &&
    nextRaw.activeContext === derivedActive &&
    nextRaw.lastBusinessContext === nextLastBusiness
  ) {
    return nextRaw;
  }

  return {
    ...nextRaw,
    windowContexts: mapChanged ? prunedMap : rawMap,
    activeContext: derivedActive,
    lastBusinessContext: nextLastBusiness,
  };
}

export function createSystemStore(initialWorkArea?: WorkArea): SystemStoreApi {
  const store = createStore<SystemState>(() => createInitialSystemState(initialWorkArea));
  const rawSetState = store.setState.bind(store);

  store.setState = ((partial, replace) => {
    const prev = store.getState();
    const partialObj = typeof partial === 'function' ? partial(prev) : partial;
    const explicitSyntheticActiveContext = Boolean(
      partialObj &&
        typeof partialObj === 'object' &&
        'activeContext' in partialObj &&
        !('windowContexts' in partialObj)
    );
    const merged: SystemState = replace
      ? (partialObj as SystemState)
      : { ...prev, ...partialObj };
    const reconciled = reconcileContextFields(merged, explicitSyntheticActiveContext);
    rawSetState(reconciled, true);
  }) as SystemStoreApi['setState'];

  return store;
}
