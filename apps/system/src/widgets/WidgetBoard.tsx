import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useMotionValue } from '@swhi/system-ui/motion';
import type { WidgetDefinition, WidgetLayoutItem } from '@swhi/system-contracts';
import { CloseButton } from '@swhi/system-ui';
import { Plus } from '@swhi/system-ui/icons';
import { useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { EASE_APPLE, SPRING_POPOVER, pickTransition } from '../motion/tokens';
import { ShellErrorBoundary } from '../shell/ShellErrorBoundary';
import { ProviderBackedWidgetView } from './ProviderBackedWidgetView';
import { resolveEffectiveWidgetCatalog } from './widget-registry';
import { WidgetGalleryDrawer, type DrawerWidgetDragState } from './WidgetGalleryDrawer';
import { CalendarWidgetView, ClockWidgetView, StandardDataWidgetView } from './WidgetRenderers';

interface ActiveWidgetDrag {
  instanceId: string;
  item: WidgetLayoutItem;
  def: WidgetDefinition;
  origRect: { left: number; top: number; width: number; height: number };
}

const MAX_UNITS_PER_COL = 6;
const DRAG_THRESHOLD_PX = 5;

function computeColumnLayout(list: WidgetLayoutItem[]) {
  const cols: Array<{ items: WidgetLayoutItem[]; units: number; lastRowUsed: 0 | 1 }> = [
    { items: [], units: 0, lastRowUsed: 0 },
  ];

  for (const item of list) {
    const units = item.size === 'sm' ? 1 : 2;
    let current = cols[cols.length - 1]!;

    // If a full-width (md/lg) widget arrives while current row has 1 sm widget, pad row to keep grid alignment accurate
    const effectiveAdd = units === 2 && current.lastRowUsed === 1 ? 3 : units;
    if (current.units > 0 && current.units + effectiveAdd > MAX_UNITS_PER_COL) {
      current = { items: [], units: 0, lastRowUsed: 0 };
      cols.push(current);
    }

    if (units === 1) {
      current.items.push(item);
      current.units += 1;
      current.lastRowUsed = current.lastRowUsed === 0 ? 1 : 0;
    } else {
      current.items.push(item);
      current.units += current.lastRowUsed === 1 ? 3 : 2;
      current.lastRowUsed = 0;
    }
  }

  return cols;
}

/**
 * Extensible Desktop Widget Host (P1-02, ADR-012):
 * - Zero hardcoded `switch(widgetId)` logic
 * - Driven dynamically by server-authorized Widget Catalog (system + granted app widgets)
 * - Direct pointer drag-and-drop positioning (replaces clunky arrow buttons) with smooth sibling reflow
 * - Adaptive in-grid `+` widget tile matching the current row's remaining space
 * - Unified CloseButton matching all other Shell surfaces
 * - Zero desktop scrollbars or clipped ambient shadows
 */
export const WidgetBoard: React.FC = () => {
  const workspace = useWorkspace();

  const items = useWorkspaceSnapshot((s) => s.preferences.widgets.items);
  const serverCatalog = useWorkspaceSnapshot((s) => s.widgetCatalog);
  const reduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const timezone = useWorkspaceSnapshot((s) => s.session?.timezone ?? 'Asia/Shanghai');

  const activeOverlay = useSystemSelector((s) => s.activeOverlay);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerDrag, setDrawerDrag] = useState<DrawerWidgetDragState | null>(null);
  const [activeDrag, setActiveDrag] = useState<ActiveWidgetDrag | null>(null);
  const [previewOrder, setPreviewOrder] = useState<WidgetLayoutItem[] | null>(null);

  const cardRefs = useRef(new Map<string, HTMLDivElement>());
  const previewOrderRef = useRef<WidgetLayoutItem[] | null>(null);
  const lastSwapAtRef = useRef(0);
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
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

  const displayItems = previewOrder ?? sortedItems;

  const addWidget = (widgetId: string) => {
    const def = catalogById.get(widgetId);
    if (!def) return;
    workspace.updatePreferences((prev) => {
      if (prev.widgets.items.some((item) => item.widgetId === def.id)) {
        return prev;
      }
      return {
        ...prev,
        widgets: {
          items: [
            ...prev.widgets.items,
            {
              instanceId: `w-${crypto.getRandomValues(new Uint32Array(4)).join('-')}`,
              widgetId: def.id,
              size: def.defaultSize,
              order: prev.widgets.items.length,
              config: {},
            },
          ],
        },
      };
    });
  };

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

    const startX = e.clientX;
    const startY = e.clientY;
    const rect = cardEl.getBoundingClientRect();
    let dragStarted = false;

    const onPointerMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;

      if (!dragStarted) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        dragStarted = true;
        dragX.set(dx);
        dragY.set(dy);
        const initialOrder = [...sortedItems];
        previewOrderRef.current = initialOrder;
        setPreviewOrder(initialOrder);
        setActiveDrag({
          instanceId: item.instanceId,
          item,
          def,
          origRect: {
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
          },
        });
        return;
      }

      dragX.set(dx);
      dragY.set(dy);

      // Hit-test pointer against sibling widget slots for live reordering
      const now = performance.now();
      if (now - lastSwapAtRef.current < 120) return;
      const currentList = previewOrderRef.current;
      if (!currentList) return;

      const cx = moveEvent.clientX;
      const cy = moveEvent.clientY;
      let targetInstanceId: string | null = null;

      for (const candidate of currentList) {
        if (candidate.instanceId === item.instanceId) continue;
        const el = cardRefs.current.get(candidate.instanceId);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) {
          targetInstanceId = candidate.instanceId;
          break;
        }
      }

      if (!targetInstanceId) return;
      const fromIdx = currentList.findIndex((w) => w.instanceId === item.instanceId);
      const toIdx = currentList.findIndex((w) => w.instanceId === targetInstanceId);
      if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;

      const next = [...currentList];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved!);
      lastSwapAtRef.current = now;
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
      if (dragStarted && previewOrderRef.current) {
        const committed = previewOrderRef.current;
        const orderChanged = committed.some((w, idx) => sortedItems[idx]?.instanceId !== w.instanceId);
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
      previewOrderRef.current = null;
      dragX.set(0);
      dragY.set(0);
      setActiveDrag(null);
      setPreviewOrder(null);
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
      <div className="flex flex-wrap items-start gap-4 overflow-visible">
        {widgetColumns.map((col, colIdx) => (
          <div
            key={colIdx}
            className="grid w-[344px] max-w-[calc(100vw-48px)] grid-cols-2 gap-[14px] overflow-visible"
          >
            <AnimatePresence initial={false}>
              {col.items.map((item) => {
                const def = catalogById.get(item.widgetId)!;
                const spanClass = item.size === 'sm' ? 'col-span-1' : 'col-span-2';
                const isDraggingThis = activeDrag?.instanceId === item.instanceId;

                return (
                  <motion.div
                    key={item.instanceId}
                    ref={(el) => {
                      if (el) cardRefs.current.set(item.instanceId, el);
                      else cardRefs.current.delete(item.instanceId);
                    }}
                    layout={!reduceMotion && !isDraggingThis}
                    initial={reduceMotion ? false : { opacity: 0, scale: 0.9, y: 12 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={
                      reduceMotion
                        ? undefined
                        : { opacity: 0, scale: 0.88, y: -8, transition: { duration: 0.18, ease: EASE_APPLE } }
                    }
                    transition={pickTransition(reduceMotion, SPRING_POPOVER)}
                    className={`${spanClass} overflow-visible`}
                  >
                    {isDraggingThis ? (
                      <div
                        data-testid={`widget-drop-slot-${item.widgetId}`}
                        className="flex h-full min-h-[160px] w-full items-center justify-center rounded-[22px] border border-dashed border-foreground/25 bg-foreground/[0.06] backdrop-blur-sm"
                      />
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
              <div className={`${addTileSpanClass} relative overflow-visible`}>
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
                      : 'border-white/45 bg-white/20 hover:border-white/70 hover:bg-white/30 dark:border-white/20 dark:bg-white/[0.06] dark:hover:border-white/35 dark:hover:bg-white/[0.12]'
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
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Desktop Drop Zone Halo when dragging a widget from the Drawer */}
      <AnimatePresence>
        {drawerDrag && (
          <motion.div
            key="desktop-dropzone-indicator"
            aria-hidden="true"
            data-testid="widget-desktop-dropzone"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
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
                ? `松开以添加「${drawerDrag.def.title}」到桌面`
                : `拖至左侧桌面区域添加「${drawerDrag.def.title}」`}
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Animate UI Right-Side Visual Widget Gallery Drawer */}
      <WidgetGalleryDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        availableWidgets={availableToAdd}
        reduceMotion={reduceMotion}
        renderPreview={(def) => renderByDefinition(def, { preview: true })}
        onAddWidget={(widgetId) => {
          addWidget(widgetId);
          setDrawerOpen(false);
        }}
        onDragStateChange={setDrawerDrag}
      />

      {/* Floating GPU-composited dragged widget overlay (lands cleanly in drop slot with zero flash) */}
      {activeDrag && (
        <motion.div
          aria-hidden="true"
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
          <div
            className="swhi-widget-glass h-full w-full scale-[1.03] rounded-[22px] p-3.5 text-foreground"
            style={{
              boxShadow: '0 24px 56px -12px rgba(0, 0, 0, 0.45), 0 0 1px rgba(255, 255, 255, 0.25) inset',
            }}
          >
            <ShellErrorBoundary areaLabel={`小组件「${activeDrag.def.title}」`}>
              {renderByDefinition(activeDrag.def)}
            </ShellErrorBoundary>
          </div>
        </motion.div>
      )}
    </section>
  );
};
