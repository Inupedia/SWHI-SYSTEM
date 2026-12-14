import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  LayoutGroup,
  animate,
  motion,
  useMotionValue,
} from '@swhi/system-ui/motion';
import * as m from '@swhi/system-ui/motion/m';
import type { WidgetDefinition, WidgetLayoutItem } from '@swhi/system-contracts';
import {
  CloseButton,
  REDUCED_OPACITY_TRANSITION,
  SPRING_REFLOW,
  motionTransitions,
  pickTransition,
  useEffectiveReduceMotion,
} from '@swhi/system-ui';
import { Plus } from '@swhi/system-ui/icons';
import { useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { ShellErrorBoundary } from '../shell/ShellErrorBoundary';
import { ProviderBackedWidgetView } from './ProviderBackedWidgetView';
import {
  DEFAULT_COL_GAP,
  DEFAULT_COL_WIDTH,
  DEFAULT_GRID_GAP,
  DEFAULT_ROW_HEIGHT,
  MAX_UNITS_PER_COL,
  computeColumnLayout,
  findDrawerInsertIndex,
  findHysteresisReorderIndex,
  type BoardGridMetrics,
} from './widget-board-layout';
import { resolveEffectiveWidgetCatalog } from './widget-registry';
import {
  WidgetGalleryDrawer,
  type DrawerDropTargetInfo,
  type DrawerWidgetDragState,
} from './WidgetGalleryDrawer';
import { CalendarWidgetView, ClockWidgetView, StandardDataWidgetView } from './WidgetRenderers';

type ActiveWidgetDragPhase = 'dragging' | 'dropping';

interface ActiveWidgetDrag {
  instanceId: string;
  item: WidgetLayoutItem;
  def: WidgetDefinition;
  origRect: { left: number; top: number; width: number; height: number };
  phase: ActiveWidgetDragPhase;
}

const DRAG_THRESHOLD_PX = 5;
const FLIGHT_FALLBACK_MS = 360;
const DRAWER_PREVIEW_INSTANCE_ID = '__drawer-widget-preview__';

/**
 * Extensible Desktop Widget Host (P1-02, ADR-012):
 * - Zero hardcoded `switch(widgetId)` logic
 * - Driven dynamically by server-authorized Widget Catalog (system + granted app widgets)
 * - Direct pointer drag-and-drop positioning with spring pickup, static-slot hysteresis reorder,
 *   and live spring drop-flight settling across columns
 * - Live insertion slot preview when dragging new widgets from the Gallery Drawer
 * - Adaptive in-grid `+` widget tile matching the current row's remaining space
 * - Unified CloseButton matching all other Shell surfaces
 * - Zero desktop scrollbars or clipped ambient shadows
 */
export const WidgetBoard: React.FC = () => {
  const workspace = useWorkspace();

  const items = useWorkspaceSnapshot((s) => s.preferences.widgets.items);
  const serverCatalog = useWorkspaceSnapshot((s) => s.widgetCatalog);
  const prefReduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const systemReduceMotion = useEffectiveReduceMotion();
  const reduceMotion = systemReduceMotion || prefReduceMotion;
  const timezone = useWorkspaceSnapshot((s) => s.session?.timezone ?? 'Asia/Shanghai');

  const activeOverlay = useSystemSelector((s) => s.activeOverlay);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerDrag, setDrawerDrag] = useState<{
    def: WidgetDefinition;
    overDesktop: boolean;
  } | null>(null);
  const [drawerInsertIndex, setDrawerInsertIndex] = useState<number | null>(null);
  const [activeDrag, setActiveDrag] = useState<ActiveWidgetDrag | null>(null);
  const [previewOrder, setPreviewOrder] = useState<WidgetLayoutItem[] | null>(null);

  const boardGridRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef(new Map<string, HTMLDivElement>());
  const previewOrderRef = useRef<WidgetLayoutItem[] | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const dropFlightCancelRef = useRef<(() => void) | null>(null);
  const drawerMetricsRef = useRef<BoardGridMetrics | null>(null);
  const drawerInsertIndexRef = useRef<number | null>(null);
  const drawerDragRef = useRef<{ def: WidgetDefinition; overDesktop: boolean } | null>(null);
  const recentlyDroppedWidgetIdRef = useRef<string | null>(null);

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

  // Mutual exclusion: close Widget Gallery Drawer if a shell overlay opens
  useEffect(() => {
    if (activeOverlay !== 'none' && drawerOpen) {
      setDrawerOpen(false);
    }
  }, [activeOverlay, drawerOpen]);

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

  // Only display widgets currently authorized in effectiveCatalog (auto-hides widgets of revoked apps)
  const sortedItems = useMemo(
    () =>
      [...items]
        .filter((item) => catalogById.has(item.widgetId))
        .sort((a, b) => a.order - b.order),
    [items, catalogById]
  );

  const measureBoardMetrics = useCallback((): BoardGridMetrics => {
    const boardEl = boardGridRef.current;
    const boardRect = boardEl?.getBoundingClientRect();
    const firstColEl = boardEl?.firstElementChild as HTMLElement | null;
    const firstColWidth = firstColEl?.getBoundingClientRect().width ?? 0;

    const heights: number[] = [];
    for (const [id, el] of cardRefs.current.entries()) {
      if (id === DRAWER_PREVIEW_INSTANCE_ID) continue;
      const h = el.getBoundingClientRect().height;
      if (h >= 100 && h <= 260) {
        heights.push(h);
      }
    }
    const avgHeight =
      heights.length > 0
        ? heights.reduce((sum, h) => sum + h, 0) / heights.length
        : DEFAULT_ROW_HEIGHT;

    return {
      originX: boardRect?.left ?? 24,
      originY: boardRect?.top ?? 48,
      colWidth: firstColWidth > 0 ? firstColWidth : DEFAULT_COL_WIDTH,
      colGap: DEFAULT_COL_GAP,
      cellGap: DEFAULT_GRID_GAP,
      rowHeight: Math.round(avgHeight),
    };
  }, []);

  const displayItems = useMemo(() => {
    const base = previewOrder ?? sortedItems;
    if (drawerDrag?.overDesktop && drawerInsertIndex !== null) {
      const clampedIdx = Math.max(0, Math.min(base.length, drawerInsertIndex));
      const previewItem: WidgetLayoutItem = {
        instanceId: DRAWER_PREVIEW_INSTANCE_ID,
        widgetId: drawerDrag.def.id,
        size: drawerDrag.def.defaultSize,
        order: clampedIdx,
        config: {},
      };
      return [...base.slice(0, clampedIdx), previewItem, ...base.slice(clampedIdx)];
    }
    return base;
  }, [previewOrder, sortedItems, drawerDrag, drawerInsertIndex]);

  const addWidget = useCallback(
    (widgetId: string, insertIndex?: number) => {
      const def = catalogById.get(widgetId);
      if (!def) return;
      if (insertIndex !== undefined) {
        recentlyDroppedWidgetIdRef.current = def.id;
      }
      workspace.updatePreferences((prev) => {
        if (prev.widgets.items.some((item) => item.widgetId === def.id)) {
          return prev;
        }
        const newEntry: WidgetLayoutItem = {
          instanceId: `w-${crypto.getRandomValues(new Uint32Array(4)).join('-')}`,
          widgetId: def.id,
          size: def.defaultSize,
          order: prev.widgets.items.length,
          config: {},
        };

        if (insertIndex === undefined) {
          return {
            ...prev,
            widgets: {
              items: [...prev.widgets.items, newEntry].map((entry, idx) => ({
                ...entry,
                order: idx,
              })),
            },
          };
        }

        const visible = [...prev.widgets.items]
          .filter((item) => catalogById.has(item.widgetId))
          .sort((a, b) => a.order - b.order);
        const hidden = prev.widgets.items.filter((item) => !catalogById.has(item.widgetId));
        const clampedIdx = Math.max(0, Math.min(visible.length, insertIndex));
        visible.splice(clampedIdx, 0, newEntry);

        return {
          ...prev,
          widgets: {
            items: [...visible, ...hidden].map((entry, idx) => ({
              ...entry,
              order: idx,
            })),
          },
        };
      });
    },
    [catalogById, workspace]
  );

  // Clear one-shot dropped-widget skip flag after commit so future additions animate normally
  useEffect(() => {
    if (recentlyDroppedWidgetIdRef.current) {
      recentlyDroppedWidgetIdRef.current = null;
    }
  }, [sortedItems]);

  const removeWidget = (instanceId: string) => {
    workspace.updatePreferences((prev) => ({
      ...prev,
      widgets: {
        items: prev.widgets.items
          .filter((i) => i.instanceId !== instanceId)
          .map((i, idx) => ({ ...i, order: idx })),
      },
    }));
  };

  const handleDrawerDragStateChange = useCallback(
    (state: DrawerWidgetDragState | null) => {
      if (!state) {
        drawerMetricsRef.current = null;
        drawerInsertIndexRef.current = null;
        drawerDragRef.current = null;
        setDrawerDrag(null);
        setDrawerInsertIndex(null);
        return;
      }

      const prevDrag = drawerDragRef.current;
      if (!prevDrag || prevDrag.def.id !== state.def.id || prevDrag.overDesktop !== state.overDesktop) {
        const nextSummary = { def: state.def, overDesktop: state.overDesktop };
        drawerDragRef.current = nextSummary;
        setDrawerDrag(nextSummary);
      }

      if (!state.overDesktop) {
        if (drawerInsertIndexRef.current !== null) {
          drawerInsertIndexRef.current = null;
          setDrawerInsertIndex(null);
        }
        return;
      }

      if (!drawerMetricsRef.current) {
        drawerMetricsRef.current = measureBoardMetrics();
      }

      const previewItem: WidgetLayoutItem = {
        instanceId: DRAWER_PREVIEW_INSTANCE_ID,
        widgetId: state.def.id,
        size: state.def.defaultSize,
        order: sortedItems.length,
        config: {},
      };

      const nextIdx = findDrawerInsertIndex({
        existingItems: sortedItems,
        previewItem,
        currentInsertIndex: drawerInsertIndexRef.current,
        pointX: state.clientX,
        pointY: state.clientY,
        metrics: drawerMetricsRef.current,
      });

      if (nextIdx !== drawerInsertIndexRef.current) {
        drawerInsertIndexRef.current = nextIdx;
        setDrawerInsertIndex(nextIdx);
      }
    },
    [measureBoardMetrics, sortedItems]
  );

  const getDrawerDropTarget = useCallback((): DrawerDropTargetInfo => {
    const slotEl = cardRefs.current.get(DRAWER_PREVIEW_INSTANCE_ID);
    return {
      rect: slotEl ? slotEl.getBoundingClientRect() : null,
      insertIndex: drawerInsertIndexRef.current,
    };
  }, []);

  const handleWidgetPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    item: WidgetLayoutItem,
    def: WidgetDefinition
  ) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea, [role="button"]')) {
      return;
    }

    const cardEl = cardRefs.current.get(item.instanceId);
    if (!cardEl) return;

    // Cancel any settling drop-flight immediately if user grabs a widget mid-flight
    stopDropFlight();

    const startX = e.clientX;
    const startY = e.clientY;
    const rect = cardEl.getBoundingClientRect();
    const origRect = {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
    };
    let dragStarted = false;
    let boardMetrics: BoardGridMetrics | null = null;

    const finalizeDrag = () => {
      previewOrderRef.current = null;
      dragX.set(0);
      dragY.set(0);
      setActiveDrag(null);
      setPreviewOrder(null);
    };

    const onPointerMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;

      if (!dragStarted) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        dragStarted = true;
        boardMetrics = measureBoardMetrics();
        dragX.set(dx);
        dragY.set(dy);
        const initialOrder = [...sortedItems];
        previewOrderRef.current = initialOrder;
        setPreviewOrder(initialOrder);
        setActiveDrag({
          instanceId: item.instanceId,
          item,
          def,
          origRect,
          phase: 'dragging',
        });
        return;
      }

      dragX.set(dx);
      dragY.set(dy);

      const currentList = previewOrderRef.current;
      if (!currentList || !boardMetrics) return;

      // Evaluate dragged card center against static logical slot centers with ~20% hysteresis dead-zone
      const cardCenterX = origRect.left + origRect.width / 2 + dx;
      const cardCenterY = origRect.top + origRect.height / 2 + dy;

      const toIdx = findHysteresisReorderIndex({
        list: currentList,
        draggedInstanceId: item.instanceId,
        pointX: cardCenterX,
        pointY: cardCenterY,
        metrics: boardMetrics,
      });

      if (toIdx === null) return;
      const fromIdx = currentList.findIndex((w) => w.instanceId === item.instanceId);
      if (fromIdx === -1 || fromIdx === toIdx) return;

      const next = [...currentList];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved!);
      previewOrderRef.current = next;
      setPreviewOrder(next);
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      if (dragCleanupRef.current === cleanup) dragCleanupRef.current = null;
    };

    const onPointerUp = () => {
      cleanup();
      if (!dragStarted) return;

      if (previewOrderRef.current) {
        const committed = previewOrderRef.current;
        const orderChanged = committed.some(
          (w, idx) => sortedItems[idx]?.instanceId !== w.instanceId
        );
        if (orderChanged) {
          workspace.updatePreferences((prev) => {
            const byId = new Map(prev.widgets.items.map((w) => [w.instanceId, w]));
            const reordered: WidgetLayoutItem[] = [];
            for (const entry of committed) {
              const existing = byId.get(entry.instanceId);
              if (existing) {
                reordered.push(existing);
                byId.delete(entry.instanceId);
              }
            }
            // Preserve any currently hidden/unauthorized items at the end without clobbering
            for (const remaining of byId.values()) {
              reordered.push(remaining);
            }
            return {
              ...prev,
              widgets: {
                items: reordered.map((w, idx) => ({ ...w, order: idx })),
              },
            };
          });
        }
      }

      if (reduceMotion) {
        finalizeDrag();
        return;
      }

      // Spring drop-flight: measure target slot's live rect and fly overlay smoothly into place
      const targetSlotEl = cardRefs.current.get(item.instanceId);
      const slotRect = targetSlotEl?.getBoundingClientRect();
      if (!slotRect || slotRect.width === 0 || slotRect.height === 0) {
        finalizeDrag();
        return;
      }

      const targetDx = slotRect.left - origRect.left;
      const targetDy = slotRect.top - origRect.top;
      setActiveDrag((prev) => (prev ? { ...prev, phase: 'dropping' } : null));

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

    dragCleanupRef.current?.();
    dragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  };

  const availableToAdd = effectiveCatalog.filter(
    (def) => !sortedItems.some((item) => item.widgetId === def.id)
  );

  // Pluggable renderer dispatch based purely on WidgetDefinition.rendererKind + dataProviderKey
  const renderByDefinition = (def: WidgetDefinition, options?: { preview?: boolean }) => {
    if (def.rendererKind === 'clock') {
      return <ClockWidgetView timezone={timezone} />;
    }
    if (def.rendererKind === 'calendar') {
      return <CalendarWidgetView timezone={timezone} />;
    }
    if (def.dataProviderKey) {
      return (
        <ProviderBackedWidgetView
          definition={def}
          preview={options?.preview}
          onAction={(appId, route) => {
            workspace.openDeepLink(appId, route);
          }}
        />
      );
    }
    return <StandardDataWidgetView rawData={{ invalid: true }} />;
  };

  // Multi-column desktop flow + adaptive placement for the `+` Add-Widget tile
  const { widgetColumns, addTileColIndex, addTileSpanClass, addTileHeightClass } = useMemo(() => {
    const cols = computeColumnLayout(displayItems);
    const lastCol = cols[cols.length - 1]!;

    // If the current row in the last column has 1 sm widget (1 half-row slot open),
    // the `+` tile fills that exact remaining slot and matches the sibling widget height (160px).
    if (lastCol.lastRowUsed === 1) {
      return {
        widgetColumns: cols,
        addTileColIndex: cols.length - 1,
        addTileSpanClass: 'col-span-1',
        addTileHeightClass: 'min-h-[160px] h-full',
      };
    }

    // Current row is full (or board is empty): if last column is at capacity, start a fresh column.
    if (lastCol.units >= MAX_UNITS_PER_COL) {
      cols.push({ items: [], units: 0, lastRowUsed: 0 });
    }

    return {
      widgetColumns: cols,
      addTileColIndex: cols.length - 1,
      addTileSpanClass: 'col-span-2',
      addTileHeightClass: displayItems.length === 0 ? 'min-h-[112px]' : 'h-[76px]',
    };
  }, [displayItems]);

  return (
    <section
      aria-label="桌面小组件面板"
      data-testid="widget-board"
      className="flex flex-col items-start overflow-visible"
    >
      <LayoutGroup id="desktop-widgets">
        <div ref={boardGridRef} className="flex flex-wrap items-start gap-4 overflow-visible">
          {widgetColumns.map((col, colIdx) => (
            <div
              key={colIdx}
              className="grid w-[344px] max-w-[calc(100vw-48px)] grid-cols-2 gap-[14px] overflow-visible"
            >
              <AnimatePresence initial={false} mode="popLayout">
                {col.items.map((item) => {
                  const def = catalogById.get(item.widgetId)!;
                  const spanClass = item.size === 'sm' ? 'col-span-1' : 'col-span-2';
                  const isDraggingThis = activeDrag?.instanceId === item.instanceId;
                  const isDrawerPreview = item.instanceId === DRAWER_PREVIEW_INSTANCE_ID;
                  const skipEntryMotion =
                    reduceMotion ||
                    isDrawerPreview ||
                    recentlyDroppedWidgetIdRef.current === item.widgetId;

                  return (
                    <motion.div
                      key={item.instanceId}
                      ref={(el) => {
                        if (el) cardRefs.current.set(item.instanceId, el);
                        else cardRefs.current.delete(item.instanceId);
                      }}
                      layout={!reduceMotion}
                      initial={skipEntryMotion ? false : { opacity: 0, scale: 0.92, y: 10 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={
                        reduceMotion
                          ? { opacity: 0, transition: REDUCED_OPACITY_TRANSITION }
                          : {
                              opacity: 0,
                              scale: 0.9,
                              y: -6,
                              transition: motionTransitions.dismiss,
                            }
                      }
                      transition={pickTransition(reduceMotion, SPRING_REFLOW)}
                      className={`${spanClass} overflow-visible`}
                    >
                      {isDraggingThis || isDrawerPreview ? (
                        <div
                          data-testid={`widget-drop-slot-${item.widgetId}`}
                          data-drawer-preview={isDrawerPreview ? 'true' : undefined}
                          className={`flex h-full min-h-[160px] w-full items-center justify-center rounded-[22px] border border-dashed backdrop-blur-sm ${
                            isDrawerPreview
                              ? 'border-primary/70 bg-primary/12 text-supporting font-medium text-primary'
                              : 'border-foreground/25 bg-foreground/[0.06]'
                          }`}
                        >
                          {isDrawerPreview ? `放置「${def.title}」` : null}
                        </div>
                      ) : (
                        <div
                          data-testid={`widget-card-${item.widgetId}`}
                          data-interactive="true"
                          onPointerDown={(e) => handleWidgetPointerDown(e, item, def)}
                          className="swhi-widget-glass group relative h-full cursor-grab select-none rounded-[22px] p-[14px] text-foreground active:cursor-grabbing"
                        >
                          <CloseButton
                            size="sm"
                            tone="surface"
                            aria-label={`移除 ${def.title}`}
                            data-testid={`widget-remove-${item.widgetId}`}
                            onClick={() => removeWidget(item.instanceId)}
                            className="absolute right-2 top-2 z-20 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"
                          />

                          <ShellErrorBoundary areaLabel={`小组件「${def.title}」`}>
                            {renderByDefinition(def)}
                          </ShellErrorBoundary>
                        </div>
                      )}
                    </motion.div>
                  );
                })}
              </AnimatePresence>

              {/* Adaptive in-grid '+' Add Widget tile (opens Animate UI right-side Widget Gallery Drawer) */}
              {colIdx === addTileColIndex && (
                <m.div
                  key="widget-add-tile"
                  layout={!reduceMotion}
                  transition={pickTransition(reduceMotion, SPRING_REFLOW)}
                  className={`${addTileSpanClass} relative overflow-visible`}
                >
                  <button
                    type="button"
                    aria-label="添加小组件"
                    title="打开小组件库"
                    aria-expanded={drawerOpen}
                    data-testid="widget-add-trigger"
                    onClick={() => setDrawerOpen((o) => !o)}
                    className={`group flex w-full items-center justify-center rounded-[22px] border border-dashed backdrop-blur-xl transition-[background-color,border-color,transform] duration-200 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      drawerDrag?.overDesktop
                        ? 'border-primary bg-primary/20 shadow-lg ring-2 ring-primary/40'
                        : 'border-white/40 bg-white/20 hover:bg-white/28 dark:border-white/18 dark:bg-white/[0.06] dark:hover:bg-white/[0.11]'
                    } ${addTileHeightClass}`}
                  >
                    {drawerDrag?.overDesktop ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1 text-supporting font-medium text-primary-foreground shadow-sm">
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        松开添加到桌面
                      </span>
                    ) : (
                      <span className="flex h-10 w-10 items-center justify-center rounded-full border border-border/50 bg-background/85 text-foreground shadow-sm transition-transform duration-200 group-hover:scale-110 group-hover:bg-background">
                        <Plus className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
                      </span>
                    )}
                  </button>
                </m.div>
              )}
            </div>
          ))}
        </div>
      </LayoutGroup>

      {/* Desktop Drop Zone Halo when dragging a widget from the Drawer */}
      <AnimatePresence>
        {drawerDrag && (
          <motion.div
            key="desktop-dropzone-indicator"
            aria-hidden="true"
            data-testid="widget-desktop-dropzone"
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0 }}
            animate={{
              opacity: 1,
              transition: reduceMotion ? REDUCED_OPACITY_TRANSITION : motionTransitions.feedback,
            }}
            exit={{
              opacity: 0,
              transition: reduceMotion ? REDUCED_OPACITY_TRANSITION : motionTransitions.dismiss,
            }}
            className={`pointer-events-none fixed bottom-24 left-6 right-[420px] top-12 z-[510] flex items-end justify-center rounded-3xl border-2 border-dashed pb-6 transition-colors ${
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
                ? `松开以放置「${drawerDrag.def.title}」到当前位置`
                : `拖至左侧桌面区域添加「${drawerDrag.def.title}」`}
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Animate UI Right-Side Visual Widget Gallery Drawer (stays open for continuous multi-add) */}
      <WidgetGalleryDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        availableWidgets={availableToAdd}
        reduceMotion={reduceMotion}
        renderPreview={(def) => renderByDefinition(def, { preview: true })}
        onAddWidget={(widgetId, insertIndex) => {
          addWidget(widgetId, insertIndex);
        }}
        onDragStateChange={handleDrawerDragStateChange}
        getDropTarget={getDrawerDropTarget}
      />

      {/* Floating GPU-composited dragged widget overlay (spring lift + spring drop-flight settling) */}
      {activeDrag && (
        <motion.div
          aria-hidden="true"
          data-testid="widget-board-drag-overlay"
          data-drag-phase={activeDrag.phase}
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
              scale: reduceMotion || activeDrag.phase === 'dropping' ? 1 : 1.035,
            }}
            transition={pickTransition(reduceMotion, SPRING_REFLOW)}
            className="swhi-widget-glass h-full w-full rounded-[22px] p-3.5 text-foreground"
            style={{
              boxShadow:
                activeDrag.phase === 'dropping'
                  ? '0 10px 24px -8px rgba(0, 0, 0, 0.24)'
                  : '0 24px 56px -12px rgba(0, 0, 0, 0.42), 0 0 1px rgba(255, 255, 255, 0.25) inset',
            }}
          >
            <ShellErrorBoundary areaLabel={`小组件「${activeDrag.def.title}」`}>
              {renderByDefinition(activeDrag.def)}
            </ShellErrorBoundary>
          </m.div>
        </motion.div>
      )}
    </section>
  );
};
