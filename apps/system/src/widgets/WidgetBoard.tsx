import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, animate, motion, useMotionValue } from '@swhi/system-ui/motion';
import * as m from '@swhi/system-ui/motion/m';
import {
  WIDGET_GRID_CELL_SIZE, WIDGET_GRID_GAP, getWidgetPixelSize, resolveWidgetSize,
  type WidgetDefinition, type WidgetGridPosition, type WidgetLayoutItem, type WidgetSize,
} from '@swhi/system-contracts';
import {
  ContextMenu, ContextMenuTrigger, REDUCED_OPACITY_TRANSITION, SPRING_REFLOW,
  ThemeWidgetFrameOverlay, WIDGET_SIZE_META, WIDGET_SIZE_ORDER, motionTransitions, notify,
  pickTransition, useEffectiveReduceMotion,
} from '@swhi/system-ui';
import { Plus } from '@swhi/system-ui/icons';
import { useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { useWidgetBoardPetBridge } from '../pet/useWidgetBoardPetBridge';
import { ShellErrorBoundary } from '../shell/ShellErrorBoundary';
import { ProviderBackedWidgetView } from './ProviderBackedWidgetView';
import {
  computeGridColumns, computeGridPreferredRows, computeWidgetBoardBounds, createWidgetGridConfig,
  findFirstAvailablePosition, findWidgetAddTilePosition, gridPositionToPixelRect,
  normalizeWidgetLayout, pointToWidgetGridPosition,
  resolveWidgetPlacement,
  toPersistedWidgetItems,
  type PlacedWidgetLayout,
  type WidgetBoardGridConfig,
} from './widget-board-layout';
import { WidgetConfigDialog } from './WidgetConfigDialog';
import {
  WidgetCardContextMenu,
  WidgetEditModeBanner,
  WidgetEditRemoveBadge,
} from './WidgetEditChrome';
import { getWidgetDataStore } from './widget-data-store';
import { resolveEffectiveWidgetCatalog } from './widget-registry';
import {
  WidgetGalleryDrawer,
  type DrawerDropTargetInfo,
  type DrawerWidgetDragState,
} from './WidgetGalleryDrawer';
import { CalendarWidgetView, ClockWidgetView, StandardDataWidgetView } from './WidgetRenderers';

type ActiveWidgetDragPhase = 'dragging' | 'dropping' | 'canceling';

interface ActiveWidgetDrag {
  instanceId: string;
  item: WidgetLayoutItem;
  def: WidgetDefinition;
  size: WidgetSize;
  origRect: { left: number; top: number; width: number; height: number };
  phase: ActiveWidgetDragPhase;
}

const DRAG_THRESHOLD_PX = 6;
const FLIGHT_FALLBACK_MS = 360;
const DRAWER_PREVIEW_INSTANCE_ID = '__drawer-widget-preview__';
const DEFAULT_BOARD_ORIGIN_X = 24;
const DEFAULT_BOARD_ORIGIN_Y = 48;

function generateWidgetInstanceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    return `w-${Array.from(crypto.getRandomValues(new Uint32Array(3)), (n) => n.toString(36)).join('-')}`;
  }
  return `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export const WidgetBoard: React.FC = () => {
  const workspace = useWorkspace();

  const items = useWorkspaceSnapshot((s) => s.preferences.widgets.items);
  const themeId = useWorkspaceSnapshot((s) => s.preferences.themeId);
  const frameMascotEnabled = useWorkspaceSnapshot((s) => s.preferences.immersion.frameMascotEnabled);
  const highContrast = useWorkspaceSnapshot((s) => s.preferences.accessibility.highContrast);
  const unreadCount = useWorkspaceSnapshot((s) => s.unreadCount);
  const serverCatalog = useWorkspaceSnapshot((s) => s.widgetCatalog);
  const sessionEpoch = useWorkspaceSnapshot((s) => s.sessionEpoch);
  const prefReduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const systemReduceMotion = useEffectiveReduceMotion();
  const reduceMotion = systemReduceMotion || prefReduceMotion;
  const timezone = useWorkspaceSnapshot((s) => s.session?.timezone ?? 'Asia/Shanghai');

  const activeOverlay = useSystemSelector((s) => s.activeOverlay);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerDrag, setDrawerDrag] = useState<{
    def: WidgetDefinition;
    size: WidgetSize;
    overDesktop: boolean;
  } | null>(null);
  const [drawerDropPosition, setDrawerDropPosition] = useState<WidgetGridPosition | null>(null);
  const [activeDrag, setActiveDrag] = useState<ActiveWidgetDrag | null>(null);
  const [previewLayout, setPreviewLayout] = useState<PlacedWidgetLayout[] | null>(null);
  const [editingInstanceId, setEditingInstanceId] = useState<string | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [viewportDims, setViewportDims] = useState<{ width: number; height: number }>(() => ({
    width: typeof window !== 'undefined' ? Math.max(360, window.innerWidth - 48) : 1200,
    height: typeof window !== 'undefined' ? Math.max(360, window.innerHeight - 136) : 720,
  }));

  const boardContainerRef = useRef<HTMLDivElement>(null);
  const boardCanvasRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef(new Map<string, HTMLDivElement>());
  const previewLayoutRef = useRef<PlacedWidgetLayout[] | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const dropFlightCancelRef = useRef<(() => void) | null>(null);
  const drawerDropPositionRef = useRef<WidgetGridPosition | null>(null);
  const drawerDragRef = useRef<{ def: WidgetDefinition; size: WidgetSize; overDesktop: boolean } | null>(null);
  const recentlyDroppedInstanceIdRef = useRef<string | null>(null);

  const stopDropFlight = useCallback(() => {
    dropFlightCancelRef.current?.();
    dropFlightCancelRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
      dropFlightCancelRef.current?.();
      dropFlightCancelRef.current = null;
    };
  }, []);

  // Track responsive desktop board surface size via ResizeObserver
  useEffect(() => {
    const el = boardContainerRef.current;
    const syncViewport = () => {
      const rect = el?.getBoundingClientRect();
      const width =
        rect && rect.width > 0
          ? rect.width
          : typeof window !== 'undefined'
            ? Math.max(360, window.innerWidth - 48)
            : 1200;
      const height =
        rect && rect.height > 0
          ? Math.max(344, rect.height - 84)
          : typeof window !== 'undefined'
            ? Math.max(360, window.innerHeight - 140)
            : 720;
      setViewportDims((prev) =>
        Math.abs(prev.width - width) < 4 && Math.abs(prev.height - height) < 4
          ? prev
          : { width, height }
      );
    };

    syncViewport();
    let observer: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(syncViewport);
      observer.observe(el);
    }
    window.addEventListener('resize', syncViewport);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', syncViewport);
    };
  }, []);

  // Mutual exclusion: close Widget Gallery Drawer / Edit Mode if a shell overlay opens
  useEffect(() => {
    if (activeOverlay !== 'none') {
      if (drawerOpen) setDrawerOpen(false);
      if (editMode) setEditMode(false);
    }
  }, [activeOverlay, drawerOpen, editMode]);

  useEffect(() => {
    if (!editMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setEditMode(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editMode]);

  const dragX = useMotionValue(0);
  const dragY = useMotionValue(0);

  const effectiveCatalog = useMemo(
    () => resolveEffectiveWidgetCatalog(serverCatalog),
    [serverCatalog]
  );

  const catalogById = useMemo(() => {
    const map = new Map<string, WidgetDefinition>();
    for (const def of effectiveCatalog) {
      map.set(def.id, def);
    }
    return map;
  }, [effectiveCatalog]);

  const gridConfig: WidgetBoardGridConfig = useMemo(
    () =>
      createWidgetGridConfig({
        cellSize: WIDGET_GRID_CELL_SIZE,
        gap: WIDGET_GRID_GAP,
        columns: computeGridColumns(viewportDims.width),
        preferredMaxRows: computeGridPreferredRows(viewportDims.height),
      }),
    [viewportDims.height, viewportDims.width]
  );

  const resolveEffectiveSize = useCallback(
    (item: WidgetLayoutItem): WidgetSize => {
      const def = catalogById.get(item.widgetId);
      if (!def) return item.size;
      return resolveWidgetSize(item.size, def.allowedSizes, def.defaultSize);
    },
    [catalogById]
  );

  // Only display widgets currently authorized in effectiveCatalog (auto-hides widgets of revoked apps)
  const authorizedItems = useMemo(
    () => items.filter((item) => catalogById.has(item.widgetId)),
    [items, catalogById]
  );

  const placedLayout = useMemo(
    () =>
      normalizeWidgetLayout(authorizedItems, {
        grid: gridConfig,
        resolveSize: resolveEffectiveSize,
      }),
    [authorizedItems, gridConfig, resolveEffectiveSize]
  );

  const displayLayout = useMemo(() => {
    const base = previewLayout ?? placedLayout;
    if (drawerDrag?.overDesktop && drawerDropPosition) {
      const previewItem: WidgetLayoutItem = {
        instanceId: DRAWER_PREVIEW_INSTANCE_ID,
        widgetId: drawerDrag.def.id,
        size: drawerDrag.size,
        order: base.length,
        position: drawerDropPosition,
        config: {},
      };
      return resolveWidgetPlacement({
        placed: base,
        item: previewItem,
        targetPosition: drawerDropPosition,
        size: drawerDrag.size,
        grid: gridConfig,
      });
    }
    return base;
  }, [drawerDrag, drawerDropPosition, gridConfig, placedLayout, previewLayout]);

  const addTilePosition = useMemo(
    () => findWidgetAddTilePosition(displayLayout, gridConfig),
    [displayLayout, gridConfig]
  );

  const addTileRect = useMemo(
    () => gridPositionToPixelRect(addTilePosition, 'sm', gridConfig),
    [addTilePosition, gridConfig]
  );

  const boardBounds = useMemo(
    () =>
      computeWidgetBoardBounds(
        [...displayLayout, { x: addTilePosition.x, y: addTilePosition.y, columns: 1, rows: 1 }],
        gridConfig
      ),
    [addTilePosition.x, addTilePosition.y, displayLayout, gridConfig]
  );

  const commitPlacedLayout = useCallback(
    (nextPlaced: readonly PlacedWidgetLayout[]) => {
      const visiblePersisted = toPersistedWidgetItems(nextPlaced);
      workspace.updatePreferences((prev) => {
        const hidden = prev.widgets.items.filter((w) => !catalogById.has(w.widgetId));
        const combined = [
          ...visiblePersisted,
          ...hidden.map((entry, idx) => ({ ...entry, order: visiblePersisted.length + idx })),
        ];
        return {
          ...prev,
          widgets: {
            items: combined,
          },
        };
      });
    },
    [catalogById, workspace]
  );

  const addWidget = useCallback(
    (widgetId: string, requestedSize?: WidgetSize, targetPosition?: WidgetGridPosition) => {
      const def = catalogById.get(widgetId);
      if (!def) return;
      const validSize = resolveWidgetSize(requestedSize, def.allowedSizes, def.defaultSize);
      const newInstanceId = generateWidgetInstanceId();
      if (targetPosition) {
        recentlyDroppedInstanceIdRef.current = newInstanceId;
      }

      workspace.updatePreferences((prev) => {
        if (!def.allowMultiple && prev.widgets.items.some((item) => item.widgetId === def.id)) {
          return prev;
        }
        const visibleExisting = prev.widgets.items.filter((item) => catalogById.has(item.widgetId));
        const hidden = prev.widgets.items.filter((item) => !catalogById.has(item.widgetId));
        const currentPlaced = normalizeWidgetLayout(visibleExisting, {
          grid: gridConfig,
          resolveSize: resolveEffectiveSize,
        });

        const initialConfig: Record<string, string | number | boolean> = {};
        if (def.configFields) {
          for (const field of def.configFields) {
            if (field.defaultValue !== undefined) {
              initialConfig[field.key] = field.defaultValue;
            }
          }
        }

        const chosenPosition =
          targetPosition ??
          findFirstAvailablePosition(
            validSize,
            currentPlaced,
            gridConfig.columns,
            gridConfig.preferredMaxRows
          );

        const newEntry: WidgetLayoutItem = {
          instanceId: newInstanceId,
          widgetId: def.id,
          size: validSize,
          order: currentPlaced.length,
          position: chosenPosition,
          config: initialConfig,
        };

        const nextPlaced = resolveWidgetPlacement({
          placed: currentPlaced,
          item: newEntry,
          targetPosition: chosenPosition,
          size: validSize,
          grid: gridConfig,
        });

        const persistedVisible = toPersistedWidgetItems(nextPlaced);
        return {
          ...prev,
          widgets: {
            items: [
              ...persistedVisible,
              ...hidden.map((entry, idx) => ({ ...entry, order: persistedVisible.length + idx })),
            ],
          },
        };
      });
    },
    [catalogById, gridConfig, resolveEffectiveSize, workspace]
  );

  // Clear one-shot dropped-widget skip flag after commit so future additions animate normally
  useEffect(() => {
    if (recentlyDroppedInstanceIdRef.current) {
      recentlyDroppedInstanceIdRef.current = null;
    }
  }, [placedLayout]);

  const removeWidget = useCallback(
    (instanceId: string) => {
      let snapshotBefore: WidgetLayoutItem[] | null = null;
      let removedTitle = '小组件';
      workspace.updatePreferences((prev) => {
        snapshotBefore = prev.widgets.items;
        const target = prev.widgets.items.find((i) => i.instanceId === instanceId);
        if (target) {
          removedTitle = catalogById.get(target.widgetId)?.title ?? removedTitle;
        }
        const remaining = prev.widgets.items.filter((i) => i.instanceId !== instanceId);
        const visible = remaining.filter((i) => catalogById.has(i.widgetId));
        const hidden = remaining.filter((i) => !catalogById.has(i.widgetId));
        const nextPlaced = normalizeWidgetLayout(visible, {
          grid: gridConfig,
          resolveSize: resolveEffectiveSize,
        });
        const persistedVisible = toPersistedWidgetItems(nextPlaced);
        return {
          ...prev,
          widgets: {
            items: [
              ...persistedVisible,
              ...hidden.map((entry, idx) => ({ ...entry, order: persistedVisible.length + idx })),
            ],
          },
        };
      });
      if (snapshotBefore) {
        const restoreItems = snapshotBefore;
        notify.info(`已移除「${removedTitle}」`, {
          action: {
            label: '撤销',
            onClick: () => {
              workspace.updatePreferences((cur) => ({
                ...cur,
                widgets: { items: restoreItems },
              }));
            },
          },
        });
      }
    },
    [catalogById, gridConfig, resolveEffectiveSize, workspace]
  );

  const resizeWidget = useCallback(
    (instanceId: string, nextSize: WidgetSize) => {
      const slot = placedLayout.find((s) => s.item.instanceId === instanceId);
      if (!slot) return;
      const def = catalogById.get(slot.item.widgetId);
      if (!def) return;
      const validSize = resolveWidgetSize(nextSize, def.allowedSizes, def.defaultSize);
      if (validSize === slot.size) return;

      const nextPlaced = resolveWidgetPlacement({
        placed: placedLayout,
        item: { ...slot.item, size: validSize },
        targetPosition: slot.position,
        size: validSize,
        grid: gridConfig,
      });
      commitPlacedLayout(nextPlaced);
    },
    [catalogById, commitPlacedLayout, gridConfig, placedLayout]
  );

  const updateWidgetConfig = useCallback(
    (instanceId: string, nextConfig: Record<string, string | number | boolean>) => {
      workspace.updatePreferences((prev) => ({
        ...prev,
        widgets: {
          items: prev.widgets.items.map((entry) =>
            entry.instanceId === instanceId ? { ...entry, config: nextConfig } : entry
          ),
        },
      }));
    },
    [workspace]
  );

  const getBoardOrigin = useCallback(() => {
    const rect = boardCanvasRef.current?.getBoundingClientRect();
    return {
      left: rect && rect.width > 0 ? rect.left : DEFAULT_BOARD_ORIGIN_X,
      top: rect && rect.height > 0 ? rect.top : DEFAULT_BOARD_ORIGIN_Y,
    };
  }, []);

  const handleDrawerDragStateChange = useCallback(
    (state: DrawerWidgetDragState | null) => {
      if (!state) {
        drawerDropPositionRef.current = null;
        drawerDragRef.current = null;
        setDrawerDrag(null);
        setDrawerDropPosition(null);
        return;
      }

      const prevDrag = drawerDragRef.current;
      if (
        !prevDrag ||
        prevDrag.def.id !== state.def.id ||
        prevDrag.size !== state.size ||
        prevDrag.overDesktop !== state.overDesktop
      ) {
        const nextSummary = { def: state.def, size: state.size, overDesktop: state.overDesktop };
        drawerDragRef.current = nextSummary;
        setDrawerDrag(nextSummary);
      }

      if (!state.overDesktop) {
        if (drawerDropPositionRef.current !== null) {
          drawerDropPositionRef.current = null;
          setDrawerDropPosition(null);
        }
        return;
      }

      const origin = getBoardOrigin();
      const dims = getWidgetPixelSize(state.size, gridConfig.cellSize, gridConfig.gap);
      const relativeLeft = state.clientX - origin.left - dims.width / 2;
      const relativeTop = state.clientY - origin.top - dims.height / 2;
      const nextPos = pointToWidgetGridPosition({
        relativeLeft,
        relativeTop,
        size: state.size,
        grid: gridConfig,
        previousTarget: drawerDropPositionRef.current,
      });

      const prevPos = drawerDropPositionRef.current;
      if (!prevPos || prevPos.x !== nextPos.x || prevPos.y !== nextPos.y) {
        drawerDropPositionRef.current = nextPos;
        setDrawerDropPosition(nextPos);
      }
    },
    [getBoardOrigin, gridConfig]
  );

  const getDrawerDropTarget = useCallback((): DrawerDropTargetInfo => {
    const slotEl = cardRefs.current.get(DRAWER_PREVIEW_INSTANCE_ID);
    return {
      rect: slotEl ? slotEl.getBoundingClientRect() : null,
      position: drawerDropPositionRef.current,
    };
  }, []);

  const handleWidgetPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    slot: PlacedWidgetLayout,
    def: WidgetDefinition
  ) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('input, select, textarea, [role="menuitem"], [data-widget-remove-badge]')) {
      return;
    }
    const pressedInteractive = target?.closest('button, a, [role="button"]') ?? null;

    const cardEl = cardRefs.current.get(slot.item.instanceId);
    if (!cardEl) return;

    stopDropFlight();

    const startX = e.clientX;
    const startY = e.clientY;
    const domRect = cardEl.getBoundingClientRect();
    const origin = getBoardOrigin();
    const origRect = {
      left: domRect.width > 0 ? domRect.left : origin.left + slot.left,
      top: domRect.height > 0 ? domRect.top : origin.top + slot.top,
      width: slot.width,
      height: slot.height,
    };
    const originalSnapshot = placedLayout;
    let dragStarted = false;
    let currentTargetPos: WidgetGridPosition = slot.position;

    const finalizeDrag = () => {
      previewLayoutRef.current = null;
      dragX.set(0);
      dragY.set(0);
      setActiveDrag(null);
      setPreviewLayout(null);
    };

    const runOverlayFlight = (
      targetDx: number,
      targetDy: number,
      phase: 'dropping' | 'canceling'
    ) => {
      if (reduceMotion) {
        finalizeDrag();
        return;
      }
      setActiveDrag((prev) => (prev ? { ...prev, phase } : null));
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(fallbackTimer);
        dropFlightCancelRef.current = null;
        finalizeDrag();
      };
      const animX = animate(dragX, targetDx, SPRING_REFLOW);
      const animY = animate(dragY, targetDy, SPRING_REFLOW);
      const fallbackTimer = window.setTimeout(finish, FLIGHT_FALLBACK_MS);
      dropFlightCancelRef.current = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(fallbackTimer);
        animX.stop();
        animY.stop();
        dropFlightCancelRef.current = null;
        finalizeDrag();
      };
      void Promise.all([animX, animY]).then(finish, finish);
    };

    // Cancel path: PointerCancel, Escape, Window Blur -> ALWAYS restore pre-drag layout, NEVER commit!
    const cancelDrag = () => {
      cleanup();
      if (!dragStarted) return;
      previewLayoutRef.current = null;
      setPreviewLayout(null);
      runOverlayFlight(0, 0, 'canceling');
    };

    const onPointerMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;

      if (!dragStarted) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        dragStarted = true;
        previewLayoutRef.current = originalSnapshot;
        setPreviewLayout(originalSnapshot);
        setActiveDrag({
          instanceId: slot.item.instanceId,
          item: slot.item,
          def,
          size: slot.size,
          origRect,
          phase: 'dragging',
        });
      }

      dragX.set(dx);
      dragY.set(dy);

      const boardOrigin = getBoardOrigin();
      const relativeLeft = origRect.left + dx - boardOrigin.left;
      const relativeTop = origRect.top + dy - boardOrigin.top;
      const nextPos = pointToWidgetGridPosition({
        relativeLeft,
        relativeTop,
        size: slot.size,
        grid: gridConfig,
        previousTarget: currentTargetPos,
      });

      if (nextPos.x === currentTargetPos.x && nextPos.y === currentTargetPos.y) {
        return;
      }
      currentTargetPos = nextPos;

      const nextPreview = resolveWidgetPlacement({
        placed: originalSnapshot,
        item: slot.item,
        targetPosition: nextPos,
        size: slot.size,
        grid: gridConfig,
      });
      previewLayoutRef.current = nextPreview;
      setPreviewLayout(nextPreview);
    };

    const onKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === 'Escape' && dragStarted) {
        keyEvent.preventDefault();
        keyEvent.stopPropagation();
        cancelDrag();
      }
    };

    const onWindowBlur = () => {
      if (dragStarted) {
        cancelDrag();
      } else {
        cleanup();
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', cancelDrag);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', onWindowBlur);
      if (dragCleanupRef.current === cleanup) dragCleanupRef.current = null;
    };

    const onPointerUp = () => {
      cleanup();
      if (!dragStarted) return;
      if (pressedInteractive) {
        const suppressTrailingClick = (clickEvt: MouseEvent) => {
          if (pressedInteractive.contains(clickEvt.target as Node)) {
            clickEvt.preventDefault();
            clickEvt.stopPropagation();
          }
        };
        window.addEventListener('click', suppressTrailingClick, { capture: true, once: true });
        window.setTimeout(
          () => window.removeEventListener('click', suppressTrailingClick, { capture: true }),
          0
        );
      }

      const committed = previewLayoutRef.current ?? originalSnapshot;
      const layoutChanged = committed.some((entry) => {
        const before = originalSnapshot.find((b) => b.item.instanceId === entry.item.instanceId);
        return (
          !before ||
          before.x !== entry.x ||
          before.y !== entry.y ||
          before.size !== entry.size
        );
      });

      if (layoutChanged) {
        commitPlacedLayout(committed);
      }

      const settledSlot = committed.find((s) => s.item.instanceId === slot.item.instanceId);
      const boardOrigin = getBoardOrigin();
      const targetLeft = settledSlot ? boardOrigin.left + settledSlot.left : origRect.left;
      const targetTop = settledSlot ? boardOrigin.top + settledSlot.top : origRect.top;

      runOverlayFlight(targetLeft - origRect.left, targetTop - origRect.top, 'dropping');
    };

    dragCleanupRef.current?.();
    dragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', cancelDrag);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', onWindowBlur);
  };

  const placedCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of authorizedItems) {
      counts[item.widgetId] = (counts[item.widgetId] ?? 0) + 1;
    }
    return counts;
  }, [authorizedItems]);

  // Multi-instance widgets stay available in the gallery; single-instance widgets move out once placed
  const availableToAdd = useMemo(
    () =>
      effectiveCatalog.filter(
        (def) => Boolean(def.allowMultiple) || (placedCounts[def.id] ?? 0) === 0
      ),
    [effectiveCatalog, placedCounts]
  );

  // Pluggable size-aware renderer dispatch based purely on WidgetDefinition + instance size/config
  const renderByDefinition = useCallback(
    (
      def: WidgetDefinition,
      size: WidgetSize,
      options?: {
        preview?: boolean;
        config?: Record<string, string | number | boolean>;
      }
    ) => {
      if (def.rendererKind === 'clock') {
        return <ClockWidgetView timezone={timezone} size={size} />;
      }
      if (def.rendererKind === 'calendar') {
        return <CalendarWidgetView timezone={timezone} size={size} />;
      }
      if (def.dataProviderKey) {
        return (
          <ProviderBackedWidgetView
            definition={def}
            size={size}
            config={options?.config}
            preview={options?.preview}
            onAction={(appId, route) => {
              workspace.openDeepLink(appId, route);
            }}
          />
        );
      }
      return <StandardDataWidgetView rawData={{ invalid: true }} size={size} />;
    },
    [timezone, workspace]
  );

  const { perchedWidgetId } = useWidgetBoardPetBridge({
    cardRefs,
    items,
    activeDragInstanceId: activeDrag?.instanceId ?? null,
    unreadCount,
    layoutKey: `${viewportDims.width}x${viewportDims.height}:${items.map((i) => `${i.instanceId}@${i.position?.x ?? ''},${i.position?.y ?? ''}:${i.size}`).join('|')}`,
  });

  const editingItem = useMemo(
    () =>
      editingInstanceId
        ? authorizedItems.find((i) => i.instanceId === editingInstanceId) ?? null
        : null,
    [authorizedItems, editingInstanceId]
  );
  const editingDef = editingItem ? catalogById.get(editingItem.widgetId) ?? null : null;

  return (
    <section
      ref={boardContainerRef}
      aria-label="桌面小组件面板"
      data-testid="widget-board"
      data-grid-columns={gridConfig.columns}
      className="pointer-events-none relative h-full w-full overflow-visible"
    >
      {/* Unified 2D Grid Canvas (Single Source of Truth for Rendering & Drag Hit-Testing) */}
      <div
        ref={boardCanvasRef}
        data-testid="widget-board-grid"
        className="pointer-events-none relative overflow-visible"
        style={{
          width: boardBounds.width,
          height: boardBounds.height,
        }}
      >
        <AnimatePresence initial={false}>
          {displayLayout.map((slot) => {
            const { item, size } = slot;
            const def = catalogById.get(item.widgetId);
            if (!def) return null;
            const isDraggingThis = activeDrag?.instanceId === item.instanceId;
            const isDrawerPreview = item.instanceId === DRAWER_PREVIEW_INSTANCE_ID;
            const skipEntryMotion =
              reduceMotion ||
              isDrawerPreview ||
              recentlyDroppedInstanceIdRef.current === item.instanceId;
            const allowedOrdered = WIDGET_SIZE_ORDER.filter((s) =>
              def.allowedSizes.includes(s)
            );
            const canConfigure = Boolean(def.configFields?.length || def.allowMultiple);

            return (
              <motion.div
                key={item.instanceId}
                ref={(el) => {
                  if (el) cardRefs.current.set(item.instanceId, el);
                  else cardRefs.current.delete(item.instanceId);
                }}
                initial={
                  skipEntryMotion
                    ? { x: slot.left, y: slot.top, opacity: 1, scale: 1 }
                    : { x: slot.left, y: slot.top + 10, opacity: 0, scale: 0.92 }
                }
                animate={{
                  x: slot.left,
                  y: slot.top,
                  opacity: 1,
                  scale: 1,
                }}
                exit={
                  reduceMotion
                    ? { opacity: 0, transition: REDUCED_OPACITY_TRANSITION }
                    : {
                        opacity: 0,
                        scale: 0.9,
                        transition: motionTransitions.dismiss,
                      }
                }
                transition={pickTransition(reduceMotion, SPRING_REFLOW)}
                data-widget-instance={item.instanceId}
                data-widget-size={size}
                data-grid-x={slot.x}
                data-grid-y={slot.y}
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  width: slot.width,
                  height: slot.height,
                }}
                className="pointer-events-auto overflow-visible"
              >
                {isDraggingThis || isDrawerPreview ? (
                  <div
                    data-testid={`widget-drop-slot-${item.widgetId}`}
                    data-drawer-preview={isDrawerPreview ? 'true' : undefined}
                    data-slot-size={size}
                    className={`flex h-full w-full items-center justify-center rounded-xl border border-dashed backdrop-blur-sm ${
                      isDrawerPreview
                        ? 'border-primary/70 bg-primary/12 text-supporting font-medium text-primary'
                        : 'border-foreground/25 bg-foreground/[0.06]'
                    }`}
                  >
                    {isDrawerPreview ? `放置「${def.title}」` : null}
                  </div>
                ) : (
                  <div className="relative h-full w-full">
                    <ContextMenu>
                      <ContextMenuTrigger asChild>
                        <div
                          role="group"
                          tabIndex={0}
                          aria-label={`小组件：${def.title}`}
                          data-testid={`widget-card-${item.widgetId}`}
                          data-instance-id={item.instanceId}
                          data-widget-size={size}
                          data-widget-editing={editMode ? 'true' : undefined}
                          data-pet-perched={perchedWidgetId === item.instanceId ? 'true' : undefined}
                          data-interactive="true"
                          onPointerDown={(e) => handleWidgetPointerDown(e, slot, def)}
                          className={`swhi-widget-glass group relative h-full w-full cursor-grab select-none rounded-xl p-[14px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing ${
                            editMode ? 'ring-2 ring-primary/50' : ''
                          } ${perchedWidgetId === item.instanceId && !reduceMotion ? 'swhi-widget-perch-squash' : ''}`}
                        >
                          <ThemeWidgetFrameOverlay
                            themeId={themeId}
                            petPerched={perchedWidgetId === item.instanceId}
                            enabled={frameMascotEnabled}
                            reduceMotion={reduceMotion}
                            highContrast={highContrast}
                          />
                          <ShellErrorBoundary areaLabel={`小组件「${def.title}」`}>
                            {renderByDefinition(def, size, { config: item.config })}
                          </ShellErrorBoundary>
                        </div>
                      </ContextMenuTrigger>

                      <WidgetCardContextMenu
                        instanceId={item.instanceId}
                        definition={def}
                        size={size}
                        allowedOrdered={allowedOrdered}
                        canConfigure={canConfigure}
                        editMode={editMode}
                        onToggleEditMode={() => setEditMode((prev) => !prev)}
                        onResize={(next) => resizeWidget(item.instanceId, next)}
                        onConfigure={() => setEditingInstanceId(item.instanceId)}
                        onRefresh={() =>
                          getWidgetDataStore(workspace).refresh({
                            sessionEpoch,
                            definition: def,
                            config: item.config,
                          })
                        }
                        onRemove={() => removeWidget(item.instanceId)}
                      />
                    </ContextMenu>

                    {editMode && (
                      <WidgetEditRemoveBadge
                        widgetId={item.widgetId}
                        title={def.title}
                        onRemove={() => removeWidget(item.instanceId)}
                      />
                    )}
                  </div>
                )}
              </motion.div>
            );
          })}
        </AnimatePresence>

        {/* Grid-aligned 1×1 '+' Add Widget Tile */}
        <m.div
          key="widget-add-tile"
          animate={{ x: addTileRect.left, y: addTileRect.top }}
          transition={pickTransition(reduceMotion, SPRING_REFLOW)}
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: addTileRect.width,
            height: addTileRect.height,
          }}
          className="pointer-events-auto overflow-visible"
        >
          <button
            type="button"
            aria-label="添加小组件"
            aria-expanded={drawerOpen}
            data-testid="widget-add-trigger"
            onClick={() => setDrawerOpen((o) => !o)}
            className={`group flex h-full w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed backdrop-blur-xl transition-[background-color,border-color,transform] duration-200 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              drawerDrag?.overDesktop
                ? 'border-primary bg-primary/20 shadow-lg ring-2 ring-primary/40'
                : 'border-white/40 bg-white/20 hover:bg-white/28 dark:border-white/18 dark:bg-white/[0.06] dark:hover:bg-white/[0.11]'
            }`}
          >
            {drawerDrag?.overDesktop ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1 text-supporting font-medium text-primary-foreground shadow-sm">
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                松开添加
              </span>
            ) : (
              <>
                <span className="flex h-10 w-10 items-center justify-center rounded-full border border-border/50 bg-background/85 text-foreground shadow-sm transition-transform duration-200 group-hover:scale-110 group-hover:bg-background">
                  <Plus className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
                </span>
                <span className="text-caption font-medium text-foreground/80">添加小组件</span>
              </>
            )}
          </button>
        </m.div>
      </div>

      {editMode && (
        <WidgetEditModeBanner
          onDone={() => setEditMode(false)}
          onOpenGallery={() => setDrawerOpen(true)}
        />
      )}

      {/* Desktop Drop Zone Halo when dragging a widget from the Drawer */}
      <AnimatePresence>
        {drawerDrag && (
          <motion.div
            key="desktop-dropzone-indicator"
            aria-hidden="true"
            data-testid="widget-desktop-dropzone"
            initial={{ opacity: 0 }}
            animate={{
              opacity: 1,
              transition: reduceMotion ? REDUCED_OPACITY_TRANSITION : motionTransitions.feedback,
            }}
            exit={{
              opacity: 0,
              transition: reduceMotion ? REDUCED_OPACITY_TRANSITION : motionTransitions.dismiss,
            }}
            className={`pointer-events-none fixed bottom-24 left-6 right-[432px] top-12 z-[var(--z-widget-drop)] flex items-end justify-center rounded-2xl border-2 border-dashed pb-6 transition-colors ${
              drawerDrag.overDesktop
                ? 'border-primary/80 bg-primary/[0.08]'
                : 'border-white/35 bg-white/[0.03]'
            }`}
          >
            <span
              className={`rounded-full px-3.5 py-1.5 text-supporting font-medium shadow-md backdrop-blur-md transition-colors ${
                drawerDrag.overDesktop
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-background/80 text-foreground'
              }`}
            >
              {drawerDrag.overDesktop
                ? `松开以放置「${drawerDrag.def.title}」(${WIDGET_SIZE_META[drawerDrag.size].label})`
                : `拖至左侧桌面网格添加「${drawerDrag.def.title}」`}
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Animate UI Right-Side Visual Widget Gallery Drawer */}
      <WidgetGalleryDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        availableWidgets={availableToAdd}
        placedCounts={placedCounts}
        reduceMotion={reduceMotion}
        renderPreview={(def, sz) => renderByDefinition(def, sz, { preview: true })}
        onAddWidget={(widgetId, sz, pos) => {
          addWidget(widgetId, sz, pos);
        }}
        onDragStateChange={handleDrawerDragStateChange}
        getDropTarget={getDrawerDropTarget}
      />

      {/* Per-instance Widget Config Dialog */}
      <WidgetConfigDialog
        open={Boolean(editingItem && editingDef)}
        item={editingItem}
        definition={editingDef}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setEditingInstanceId(null);
        }}
        onSave={updateWidgetConfig}
      />

      {/* Floating GPU-composited dragged widget overlay (spring lift + cached data snapshot -> zero refetch) */}
      {activeDrag && (
        <motion.div
          aria-hidden="true"
          data-testid="widget-board-drag-overlay"
          data-drag-phase={activeDrag.phase}
          data-drag-size={activeDrag.size}
          style={{
            position: 'fixed',
            left: activeDrag.origRect.left,
            top: activeDrag.origRect.top,
            width: activeDrag.origRect.width,
            height: activeDrag.origRect.height,
            x: dragX,
            y: dragY,
            zIndex: 620,
            pointerEvents: 'none',
            willChange: 'transform',
          }}
        >
          <m.div
            initial={reduceMotion ? false : { scale: 1 }}
            animate={{
              scale: reduceMotion || activeDrag.phase !== 'dragging' ? 1 : 1.035,
            }}
            transition={pickTransition(reduceMotion, SPRING_REFLOW)}
            className="swhi-widget-glass h-full w-full rounded-xl p-[14px] text-foreground"
            style={{
              boxShadow:
                activeDrag.phase === 'dragging'
                  ? '0 24px 56px -12px rgba(0, 0, 0, 0.42), 0 0 1px rgba(255, 255, 255, 0.25) inset'
                  : '0 10px 24px -8px rgba(0, 0, 0, 0.24)',
            }}
          >
            <ShellErrorBoundary areaLabel={`小组件「${activeDrag.def.title}」`}>
              {renderByDefinition(activeDrag.def, activeDrag.size, {
                config: activeDrag.item.config,
              })}
            </ShellErrorBoundary>
          </m.div>
        </motion.div>
      )}
    </section>
  );
};
