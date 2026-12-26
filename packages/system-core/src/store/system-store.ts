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
    windowCommands: {},
    windowCommandEpochs: {},
  };
}

export type SystemStoreApi = StoreApi<SystemState>;

export function createSystemStore(initialWorkArea?: WorkArea): SystemStoreApi {
  return createStore<SystemState>(() => createInitialSystemState(initialWorkArea));
}
