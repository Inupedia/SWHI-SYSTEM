import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useMotionValue } from '@swhi/system-ui/motion';
import type { WidgetDefinition, WidgetLayoutItem } from '@swhi/system-contracts';
import { CloseButton, GlassPanel } from '@swhi/system-ui';
import { Plus } from '@swhi/system-ui/icons';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { EASE_APPLE, SPRING_POPOVER, pickTransition } from '../motion/tokens';
import { ShellErrorBoundary } from '../shell/ShellErrorBoundary';
import { ProviderBackedWidgetView } from './ProviderBackedWidgetView';
import { resolveEffectiveWidgetCatalog } from './widget-registry';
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

  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [activeDrag, setActiveDrag] = useState<ActiveWidgetDrag | null>(null);
  const [previewOrder, setPreviewOrder] = useState<WidgetLayoutItem[] | null>(null);

  const addWrapperRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef(new Map<string, HTMLDivElement>());
  const previewOrderRef = useRef<WidgetLayoutItem[] | null>(null);
  const lastSwapAtRef = useRef(0);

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

  // Close the Add-Widget menu on outside click or Escape
  useEffect(() => {
    if (!addMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (addWrapperRef.current && !addWrapperRef.current.contains(e.target as Node)) {
        setAddMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAddMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [addMenuOpen]);

  const addWidget = (widgetId: string) => {
    const def = catalogById.get(widgetId);
    if (!def) return;
    workspace.updatePreferences((prev) => ({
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
    }));
    setAddMenuOpen(false);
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
        setAddMenuOpen(false);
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

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  };

  const availableToAdd = effectiveCatalog.filter(
    (def) => !sortedItems.some((item) => item.widgetId === def.id)
  );

  // Pluggable renderer dispatch based purely on WidgetDefinition.rendererKind + dataProviderKey
  const renderByDefinition = (def: WidgetDefinition) => {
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
            className="grid w-[344px] max-w-[calc(100vw-48px)] grid-cols-2 gap-3.5 overflow-visible"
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
                        onPointerDown={(e) => handleWidgetPointerDown(e, item, def)}
                        className="swhi-widget-glass group relative h-full cursor-grab select-none rounded-[22px] p-3.5 text-foreground transition-transform duration-200 hover:-translate-y-0.5 active:cursor-grabbing"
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

            {/* Adaptive in-grid '+' Add Widget tile */}
            {colIdx === addTileColIndex && (
              <div
                ref={addWrapperRef}
                className={`${addTileSpanClass} relative overflow-visible`}
              >
                <button
                  type="button"
                  aria-label="添加小组件"
                  title="添加小组件"
                  data-testid="widget-add-trigger"
                  onClick={() => setAddMenuOpen((o) => !o)}
                  className={`group flex w-full items-center justify-center rounded-[22px] border border-dashed border-white/45 bg-white/20 backdrop-blur-xl transition-all duration-200 hover:border-white/70 hover:bg-white/30 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:border-white/20 dark:bg-white/[0.06] dark:hover:border-white/35 dark:hover:bg-white/[0.12] ${addTileHeightClass}`}
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-full border border-border/50 bg-background/80 text-foreground shadow-sm backdrop-blur-md transition-transform duration-200 group-hover:scale-110 group-hover:bg-background">
                    <Plus className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
                  </span>
                </button>

                <AnimatePresence>
                  {addMenuOpen && (
                    <motion.div
                      initial={
                        reduceMotion
                          ? false
                          : { opacity: 0, y: col.units >= 5 ? 8 : -8, scale: 0.94 }
                      }
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={
                        reduceMotion
                          ? undefined
                          : { opacity: 0, y: col.units >= 5 ? 6 : -6, scale: 0.95 }
                      }
                      transition={pickTransition(reduceMotion, SPRING_POPOVER)}
                      style={{ transformOrigin: col.units >= 5 ? 'bottom left' : 'top left' }}
                      className={`absolute left-0 z-30 ${col.units >= 5 ? 'bottom-full mb-2' : 'top-full mt-2'}`}
                    >
                      <GlassPanel
                        strength="strong"
                        data-testid="widget-add-menu"
                        className="w-72 p-2 text-foreground"
                      >
                        {availableToAdd.length === 0 ? (
                          <div className="px-2 py-2 text-xs text-muted-foreground">
                            全部可用授权小组件均已添加到桌面
                          </div>
                        ) : (
                          <div className="space-y-1">
                            {availableToAdd.map((def) => (
                              <button
                                key={def.id}
                                type="button"
                                data-testid={`widget-add-option-${def.id}`}
                                onClick={() => addWidget(def.id)}
                                className="flex w-full flex-col rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-primary hover:text-primary-foreground"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-semibold">{def.title}</span>
                                  <span className="rounded bg-black/10 px-1.5 py-0.5 text-[10px] opacity-75 dark:bg-white/10">
                                    {def.source === 'system' ? '系统' : def.source}
                                  </span>
                                </div>
                                <span className="text-[11px] opacity-75">{def.description}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </GlassPanel>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}
          </div>
        ))}
      </div>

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
