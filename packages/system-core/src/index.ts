export const SYSTEM_CORE_VERSION = '0.2.0' as const;

export {
  createSystem,
  type CommandResult,
  type CoreErrorCode,
  type CreateSystemOptions,
  type LaunchAppOptions,
  type SystemCore,
} from './create-system.js';

export {
  type RetryAppOptions,
} from './applications/commands.js';

export {
  type OpenTransientAppOptions,
  type TransientAppCommands,
} from './applications/transient.js';

export {
  SystemEventBus,
  type EventBusOptions,
  type OverlayKind,
  type SystemEventHandler,
  type SystemEventMap,
  type SystemEventName,
} from './events/event-bus.js';

export {
  ServiceContainer,
  ServiceGraphError,
  type ServiceContext,
  type ServiceLifecycleState,
  type ServiceScope,
  type ServiceStatusSnapshot,
  type SystemService,
} from './lifecycle/service-container.js';

export {
  CONTEXT_CONSUMER_APP_IDS,
  createInitialSystemState,
  createSystemStore,
  DEFAULT_WORK_AREA,
  type ActiveContextRecord,
  type DeclutterSnapshot,
  type SystemState,
  type SystemStoreApi,
} from './store/system-store.js';

export {
  evaluateDynamicSpotlightCommand,
  selectManifestSpotlightCommands,
  validateSpotlightCommandExecution,
  type DynamicSpotlightCommandCheck,
  type DynamicSpotlightCommandEvaluation,
  type DynamicSpotlightStatusKind,
  type InstanceSpotlightExecutionRequest,
  type ManifestAppSpotlightCommands,
  type ManifestSpotlightExecutionRequest,
  type SpotlightCommandExecutionValidation,
  type SpotlightExecutionRequest,
  type SpotlightSessionStatus,
} from './spotlight/index.js';
export {
  selectActiveAppSpotlightCommands,
  selectDockEntries,
  selectFocusedWindow,
  selectFocusWindowActionState,
  selectFocusWindowUiAction,
  selectGrantedApps,
  selectIsSettingsFrontmost,
  selectLastBusinessContext,
  selectMinimizedAppIds,
  selectOrderedWindows,
  selectRunningAppIds,
  selectSerializableRestoreEntries,
  selectShowDesktopActionState,
  selectShowDesktopUiAction,
  selectVisibleWindows,
  type ActiveAppSpotlightCommands,
  type DockResolvedEntry,
  type FocusWindowActionState,
  type FocusWindowUiAction,
  type ShowDesktopActionState,
  type ShowDesktopUiAction,
} from './store/selectors.js';

export {
  canSnapToZone,
  clampWindowBounds,
  computeCenteredWindowBounds,
  computeInitialWindowBounds,
  computeSnapZoneBounds,
  computeWorkArea,
  DEFAULT_TILE_GAP,
  getMaximizedBounds,
  MENU_BAR_HEIGHT,
  resolveWorkAreaTileGap,
  TILE_MIN_SLOT_HEIGHT,
  TILE_MIN_SLOT_WIDTH,
} from './windows/bounds.js';

export {
  type FocusWindowToggleOutcome,
  type ShowDesktopToggleOutcome,
  type WindowDeclutterCommands,
} from './windows/declutter-commands.js';
export {
  type WindowLayoutCommands,
} from './windows/layout-commands.js';
export {
  type WindowMetadataCommands,
} from './windows/metadata-commands.js';

export {
  DEFAULT_WIDGET_DRAG_HYSTERESIS,
  DEFAULT_WIDGET_GRID_COLUMNS,
  DEFAULT_WIDGET_GRID_MAX_ROWS,
  clampGridPositionForSize,
  computeGridColumns,
  computeGridPreferredRows,
  computeWidgetBoardBounds,
  createWidgetGridConfig,
  findFirstAvailablePosition,
  findNearestAvailablePosition,
  findWidgetAddTilePosition,
  gridPositionToPixelRect,
  hasWidgetCollision,
  isWidgetRectInBounds,
  normalizeWidgetLayout,
  pointToWidgetGridPosition,
  resolveWidgetPlacement,
  sortPlacedWidgetsByReadingOrder,
  toPersistedWidgetItems,
  widgetGridRectsOverlap,
  type NormalizeWidgetLayoutOptions,
  type PlacedWidgetLayout,
  type WidgetBoardGridConfig,
  type WidgetBoardPixelBounds,
  type WidgetGridRect,
} from './widgets/index.js';
