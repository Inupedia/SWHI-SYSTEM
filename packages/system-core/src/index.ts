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
  createInitialSystemState,
  createSystemStore,
  DEFAULT_WORK_AREA,
  type ActiveContextRecord,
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
  selectGrantedApps,
  selectIsSettingsFrontmost,
  selectMinimizedAppIds,
  selectOrderedWindows,
  selectRunningAppIds,
  selectSerializableRestoreEntries,
  selectVisibleWindows,
  type ActiveAppSpotlightCommands,
  type DockResolvedEntry,
} from './store/selectors.js';

export {
  clampWindowBounds,
  computeInitialWindowBounds,
  computeWorkArea,
  getMaximizedBounds,
  MENU_BAR_HEIGHT,
} from './windows/bounds.js';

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
