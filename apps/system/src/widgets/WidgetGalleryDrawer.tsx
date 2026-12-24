import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
} from '@swhi/system-ui/motion';
import * as m from '@swhi/system-ui/motion/m';
import {
  getWidgetPixelSize,
  resolveWidgetSize,
  type WidgetDefinition,
  type WidgetGridPosition,
  type WidgetSize,
} from '@swhi/system-contracts';
import {
  Button,
  CloseButton,
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  Input,
  REDUCED_OPACITY_TRANSITION,
  SPRING_REFLOW,
  ScrollArea,
  SegmentedControl,
  WIDGET_SIZE_META,
  WIDGET_SIZE_ORDER,
  formatWidgetSizeLabel,
  motionTransitions,
  pickTransition,
  useEffectiveReduceMotion,
} from '@swhi/system-ui';
import { Copy, GripVertical, LayoutGrid, Plus, Search, X } from '@swhi/system-ui/icons';
import { useSystemSelector } from '../bindings/useSystemCore';
import { ShellErrorBoundary } from '../shell/ShellErrorBoundary';

export interface DrawerWidgetDragState {
  def: WidgetDefinition;
  size: WidgetSize;
  overDesktop: boolean;
  clientX: number;
  clientY: number;
}

export interface DrawerDropTargetInfo {
  rect: DOMRect | null;
  position: WidgetGridPosition | null;
}

export interface WidgetGalleryDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  availableWidgets: WidgetDefinition[];
  placedCounts: Readonly<Record<string, number>>;
  reduceMotion?: boolean;
  renderPreview: (def: WidgetDefinition, size: WidgetSize) => React.ReactNode;
  onAddWidget: (widgetId: string, size: WidgetSize, position?: WidgetGridPosition) => void;
  onDragStateChange?: (state: DrawerWidgetDragState | null) => void;
  getDropTarget?: () => DrawerDropTargetInfo;
}

type DrawerDragPhase = 'dragging' | 'dropping' | 'returning';

interface ActiveDrawerDrag {
  def: WidgetDefinition;
  size: WidgetSize;
  origRect: { left: number; top: number; width: number; height: number };
  overDesktop: boolean;
  phase: DrawerDragPhase;
}

const DRAG_THRESHOLD_PX = 6;
const FLIGHT_FALLBACK_MS = 360;
const DRAWER_PREVIEW_STAGE_WIDTH = 312;

function formatSourceLabel(
  source: string,
  catalog: Record<string, { manifest: { name: string } }>
): string {
  if (source === 'system') return '系统';
  const entry = catalog[source];
  if (entry?.manifest.name) return entry.manifest.name;
  const lastSegment = source.split('.').pop();
  return lastSegment || source;
}

export const WidgetGalleryDrawer: React.FC<WidgetGalleryDrawerProps> = ({
  open,
  onOpenChange,
  availableWidgets,
  placedCounts,
  reduceMotion: reduceMotionProp,
  renderPreview,
  onAddWidget,
  onDragStateChange,
  getDropTarget,
}) => {
  const catalog = useSystemSelector((s) => s.catalog);
  const systemReduceMotion = useEffectiveReduceMotion();
  const reduceMotion = systemReduceMotion || Boolean(reduceMotionProp);

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedSizes, setSelectedSizes] = useState<Record<string, WidgetSize>>({});
  const [activeDrag, setActiveDrag] = useState<ActiveDrawerDrag | null>(null);

  const drawerContentRef = useRef<HTMLDivElement>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const flightCancelRef = useRef<(() => void) | null>(null);
  const activeDragRef = useRef<ActiveDrawerDrag | null>(null);
  const dragX = useMotionValue(0);
  const dragY = useMotionValue(0);

  activeDragRef.current = activeDrag;

  const stopFlight = useCallback(() => {
    flightCancelRef.current?.();
    flightCancelRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
      flightCancelRef.current?.();
      flightCancelRef.current = null;
    };
  }, []);

  // Keyboard Escape and outside-backdrop dismissal while drawer stays open for continuous adding
  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !activeDragRef.current) {
        event.preventDefault();
        onOpenChange(false);
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      if (activeDragRef.current) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      if (drawerContentRef.current?.contains(target)) return;
      if (target.closest('[data-testid="widget-add-trigger"]')) return;
      onOpenChange(false);
    };

    window.addEventListener('keydown', onKeyDown);
    const timer = window.setTimeout(() => {
      document.addEventListener('pointerdown', onPointerDown);
    }, 0);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(timer);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open, onOpenChange]);

  const categories = useMemo(() => {
    const sources = new Set<string>();
    for (const def of availableWidgets) {
      sources.add(def.source);
    }
    const items: Array<{ id: string; label: string }> = [{ id: 'all', label: '全部' }];
    if (sources.has('system')) {
      items.push({ id: 'system', label: '系统' });
    }
    for (const src of [...sources].filter((s) => s !== 'system').sort()) {
      items.push({ id: src, label: formatSourceLabel(src, catalog) });
    }
    return items;
  }, [availableWidgets, catalog]);

  useEffect(() => {
    if (selectedCategory !== 'all' && !categories.some((c) => c.id === selectedCategory)) {
      setSelectedCategory('all');
    }
  }, [categories, selectedCategory]);

  const getSelectedSize = useCallback(
    (def: WidgetDefinition): WidgetSize =>
      resolveWidgetSize(selectedSizes[def.id], def.allowedSizes, def.defaultSize),
    [selectedSizes]
  );

  const filteredWidgets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return availableWidgets.filter((def) => {
      if (selectedCategory !== 'all' && def.source !== selectedCategory) return false;
      if (!q) return true;
      const sourceLabel = formatSourceLabel(def.source, catalog).toLowerCase();
      return (
        def.title.toLowerCase().includes(q) ||
        def.description.toLowerCase().includes(q) ||
        def.source.toLowerCase().includes(q) ||
        sourceLabel.includes(q) ||
        def.id.toLowerCase().includes(q)
      );
    });
  }, [availableWidgets, catalog, query, selectedCategory]);

  const runSpringFlight = (
    targetX: number,
    targetY: number,
    onDone: () => void
  ) => {
    stopFlight();
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(fallbackTimer);
      flightCancelRef.current = null;
      onDone();
    };

    const animX = animate(dragX, targetX, SPRING_REFLOW);
    const animY = animate(dragY, targetY, SPRING_REFLOW);
    const fallbackTimer = window.setTimeout(finish, FLIGHT_FALLBACK_MS);

    flightCancelRef.current = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(fallbackTimer);
      animX.stop();
      animY.stop();
      flightCancelRef.current = null;
    };

    void Promise.all([animX, animY]).then(finish, finish);
  };

  const handleCardPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    def: WidgetDefinition,
    size: WidgetSize
  ) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, [role="button"], [role="radio"], [role="radiogroup"]')) {
      return;
    }

    stopFlight();

    const previewEl =
      e.currentTarget.querySelector<HTMLElement>('[data-widget-preview-box]') ?? e.currentTarget;
    const rect = previewEl.getBoundingClientRect();
    const targetDims = getWidgetPixelSize(size);
    const origRect = {
      left: rect.left,
      top: rect.top,
      width: targetDims.width,
      height: targetDims.height,
    };
    const startX = e.clientX;
    const startY = e.clientY;
    let dragStarted = false;
    let lastOverDesktop = false;

    const getDrawerLeft = () => {
      const box = drawerContentRef.current?.getBoundingClientRect();
      return box && box.width > 0 ? box.left : window.innerWidth - 400;
    };

    const cancelDrag = () => {
      cleanup();
      if (!dragStarted) return;
      onDragStateChange?.(null);
      if (!reduceMotion) {
        setActiveDrag((prev) => (prev ? { ...prev, phase: 'returning', overDesktop: false } : null));
        runSpringFlight(0, 0, () => {
          dragX.set(0);
          dragY.set(0);
          setActiveDrag(null);
        });
        return;
      }
      dragX.set(0);
      dragY.set(0);
      setActiveDrag(null);
    };

    const onPointerMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;

      if (!dragStarted) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        dragStarted = true;
        dragX.set(dx);
        dragY.set(dy);
        const overDesktop = moveEvent.clientX < getDrawerLeft() - 12;
        lastOverDesktop = overDesktop;
        setActiveDrag({
          def,
          size,
          origRect,
          overDesktop,
          phase: 'dragging',
        });
        onDragStateChange?.({
          def,
          size,
          overDesktop,
          clientX: moveEvent.clientX,
          clientY: moveEvent.clientY,
        });
        return;
      }

      dragX.set(dx);
      dragY.set(dy);

      const overDesktop = moveEvent.clientX < getDrawerLeft() - 12;
      if (overDesktop !== lastOverDesktop) {
        lastOverDesktop = overDesktop;
        setActiveDrag((prev) => (prev ? { ...prev, overDesktop } : null));
        onDragStateChange?.({
          def,
          size,
          overDesktop,
          clientX: moveEvent.clientX,
          clientY: moveEvent.clientY,
        });
      } else if (overDesktop) {
        onDragStateChange?.({
          def,
          size,
          overDesktop: true,
          clientX: moveEvent.clientX,
          clientY: moveEvent.clientY,
        });
      }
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

    const onPointerUp = (upEvent: PointerEvent) => {
      cleanup();
      if (!dragStarted) return;

      const droppedOnDesktop = upEvent.clientX < getDrawerLeft() - 12;

      if (droppedOnDesktop) {
        const dropTarget = getDropTarget?.();
        const dropPosition = dropTarget?.position ?? undefined;
        const targetRect = dropTarget?.rect ?? null;

        if (!reduceMotion && targetRect && targetRect.width > 0 && targetRect.height > 0) {
          const targetDx = targetRect.left - origRect.left;
          const targetDy = targetRect.top - origRect.top;
          setActiveDrag((prev) => (prev ? { ...prev, phase: 'dropping', overDesktop: true } : null));
          runSpringFlight(targetDx, targetDy, () => {
            onAddWidget(def.id, size, dropPosition);
            dragX.set(0);
            dragY.set(0);
            setActiveDrag(null);
            onDragStateChange?.(null);
          });
          return;
        }

        onAddWidget(def.id, size, dropPosition);
        dragX.set(0);
        dragY.set(0);
        setActiveDrag(null);
        onDragStateChange?.(null);
        return;
      }

      // Released inside drawer -> cancel and spring back
      onDragStateChange?.(null);
      if (!reduceMotion) {
        setActiveDrag((prev) => (prev ? { ...prev, phase: 'returning', overDesktop: false } : null));
        runSpringFlight(0, 0, () => {
          dragX.set(0);
          dragY.set(0);
          setActiveDrag(null);
        });
        return;
      }

      dragX.set(0);
      dragY.set(0);
      setActiveDrag(null);
    };

    dragCleanupRef.current?.();
    dragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', cancelDrag);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', onWindowBlur);
  };

  return (
    <>
      <Drawer
        direction="right"
        open={open}
        onOpenChange={(nextOpen) => {
          onOpenChange(nextOpen);
          if (!nextOpen) {
            setQuery('');
          }
        }}
        modal={false}
        dismissible
      >
        <DrawerContent
          ref={drawerContentRef}
          showOverlay={false}
          showHandle={false}
          data-testid="widget-add-menu"
          className="swhi-glass-strong top-[28px] bottom-0 z-[var(--z-widget-gallery)] flex w-[min(412px,calc(100vw-24px))] max-w-none flex-col overflow-hidden rounded-l-2xl border-l border-border/90 p-0 text-foreground sm:max-w-[412px]"
        >
          {/* Official Animate UI Right-Side Drawer Handle Pill */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1.5 top-1/2 h-12 w-1 -translate-y-1/2 rounded-full bg-muted-foreground/25"
          />

          <DrawerHeader className="shrink-0 border-b border-border/80 px-5 py-4 text-left">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <DrawerTitle className="text-section-title font-semibold text-foreground">
                    小组件库
                  </DrawerTitle>
                  <span className="inline-flex h-5 items-center rounded-full bg-primary/10 px-2 text-caption font-medium tabular-nums text-primary">
                    {availableWidgets.length}
                  </span>
                </div>
                <DrawerDescription className="mt-1 text-supporting text-muted-foreground">
                  选择小 / 中 / 大尺寸后拖至桌面任意网格，或点击直接添加
                </DrawerDescription>
              </div>
              <DrawerClose asChild>
                <CloseButton size="md" aria-label="关闭小组件库" />
              </DrawerClose>
            </div>

            {/* Search Input */}
            <div className="relative mt-3" data-vaul-no-drag="">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                size="md"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索小组件名称、功能或来源…"
                aria-label="搜索小组件"
                data-testid="widget-drawer-search"
                className="pl-8 pr-8"
              />
              {query && (
                <button
                  type="button"
                  aria-label="清空搜索"
                  onClick={() => setQuery('')}
                  className="absolute right-2.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            {/* Application Category Filter Tabs */}
            {categories.length > 2 && (
              <div
                role="tablist"
                aria-label="按应用筛选小组件"
                data-vaul-no-drag=""
                data-testid="widget-drawer-categories"
                className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-0.5"
              >
                {categories.map((cat) => {
                  const active = selectedCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      data-testid={`widget-drawer-category-${cat.id}`}
                      onClick={() => setSelectedCategory(cat.id)}
                      className={`shrink-0 rounded-full px-2.5 py-1 text-caption font-medium transition-colors ${
                        active
                          ? 'bg-primary text-primary-foreground shadow-sm'
                          : 'bg-secondary/75 text-muted-foreground hover:bg-secondary hover:text-foreground'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>
            )}
          </DrawerHeader>

          {/* Visualized Widget Gallery */}
          <ScrollArea
            showFade={false}
            className="min-h-0 flex-1"
            contentClassName="space-y-4 px-5 py-4 pb-8"
          >
            {availableWidgets.length === 0 ? (
              <div
                data-testid="widget-drawer-empty"
                className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-muted/30 px-5 py-12 text-center"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <LayoutGrid className="h-5 w-5" aria-hidden="true" />
                </span>
                <p className="mt-3 text-body font-medium text-foreground">
                  全部可用小组件已添加到桌面
                </p>
                <p className="mt-1 text-supporting text-muted-foreground">
                  从桌面移除任意小组件后，它会自动回到此处供随时再次添加。
                </p>
              </div>
            ) : filteredWidgets.length === 0 ? (
              <div
                data-testid="widget-drawer-no-match"
                className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-muted/30 px-5 py-10 text-center"
              >
                <p className="text-body font-medium text-foreground">
                  未找到匹配条件的小组件
                </p>
                <Button
                  size="md"
                  variant="outline"
                  className="mt-3"
                  onClick={() => {
                    setQuery('');
                    setSelectedCategory('all');
                  }}
                >
                  重置筛选
                </Button>
              </div>
            ) : (
              <AnimatePresence initial={false} mode="popLayout">
                {filteredWidgets.map((def) => {
                  const isBeingDragged = activeDrag?.def.id === def.id;
                  const currentSize = getSelectedSize(def);
                  const placedCount = placedCounts[def.id] ?? 0;
                  const allowedOrdered = WIDGET_SIZE_ORDER.filter((s) =>
                    def.allowedSizes.includes(s)
                  );
                  const dims = getWidgetPixelSize(currentSize);
                  const previewScale = Math.min(1, DRAWER_PREVIEW_STAGE_WIDTH / dims.width);
                  const scaledWidth = Math.round(dims.width * previewScale);
                  const scaledHeight = Math.round(dims.height * previewScale);

                  return (
                    <motion.div
                      key={def.id}
                      layout={!reduceMotion}
                      initial={reduceMotion ? false : { opacity: 0, y: 8, scale: 0.97 }}
                      animate={{ opacity: isBeingDragged ? 0.35 : 1, y: 0, scale: 1 }}
                      exit={
                        reduceMotion
                          ? { opacity: 0, transition: REDUCED_OPACITY_TRANSITION }
                          : {
                              opacity: 0,
                              scale: 0.94,
                              x: -20,
                              transition: motionTransitions.dismiss,
                            }
                      }
                      transition={pickTransition(reduceMotion, SPRING_REFLOW)}
                      data-vaul-no-drag=""
                      data-testid={`widget-drawer-card-${def.id}`}
                      onPointerDown={(e) => handleCardPointerDown(e, def, currentSize)}
                      className="group cursor-grab rounded-2xl border border-border/80 bg-card/65 p-3.5 transition-colors hover:bg-card/90 active:cursor-grabbing"
                    >
                      {/* Metadata Header + Quick Add */}
                      <div className="mb-2.5 flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-start gap-1.5">
                          <GripVertical
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground/60 transition-colors group-hover:text-primary"
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate text-control font-semibold text-foreground">
                                {def.title}
                              </span>
                              <span className="shrink-0 rounded-md bg-secondary px-1.5 py-0.5 text-caption font-medium leading-none text-muted-foreground">
                                {formatWidgetSizeLabel(currentSize)}
                              </span>
                              {def.allowMultiple && (
                                <span
                                  data-testid={`widget-multi-badge-${def.id}`}
                                  className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-primary/12 px-1.5 py-0.5 text-caption font-medium leading-none text-primary"
                                >
                                  <Copy className="h-2.5 w-2.5" aria-hidden="true" />
                                  {placedCount > 0 ? `已放 ${placedCount} 个` : '可多实例'}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 truncate text-caption text-muted-foreground">
                              {formatSourceLabel(def.source, catalog)} · {def.description}
                            </div>
                          </div>
                        </div>

                        <Button
                          type="button"
                          size="md"
                          variant="secondary"
                          data-testid={`widget-add-option-${def.id}`}
                          onClick={() => onAddWidget(def.id, currentSize)}
                          className="h-7 shrink-0 gap-1 rounded-full px-2.5 text-caption"
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />
                          添加
                        </Button>
                      </div>

                      {/* Segmented Size Selector (小 / 中 / 大) */}
                      {allowedOrdered.length > 1 && (
                        <div className="mb-3 flex items-center justify-between gap-2">
                          <span className="text-caption text-muted-foreground">
                            预览与添加尺寸
                          </span>
                          <SegmentedControl
                            size="md"
                            ariaLabel={`选择 ${def.title} 尺寸`}
                            value={currentSize}
                            onValueChange={(nextSize) =>
                              setSelectedSizes((prev) => ({ ...prev, [def.id]: nextSize }))
                            }
                            options={allowedOrdered.map((sz) => ({
                              value: sz,
                              label: WIDGET_SIZE_META[sz].shortLabel,
                              testId: `widget-drawer-size-${def.id}-${sz}`,
                            }))}
                          />
                        </div>
                      )}

                      {/* Visualized Size-Accurate Live Widget Preview Stage */}
                      <div className="flex justify-center rounded-xl bg-muted/45 p-3">
                        <div
                          data-widget-preview-box=""
                          data-preview-size={currentSize}
                          style={{ width: scaledWidth, height: scaledHeight }}
                          className="relative shrink-0 overflow-visible"
                        >
                          <div
                            className="swhi-widget-glass pointer-events-none select-none rounded-xl p-[14px] text-foreground"
                            style={{
                              width: dims.width,
                              height: dims.height,
                              transform: previewScale < 1 ? `scale(${previewScale})` : undefined,
                              transformOrigin: 'top left',
                            }}
                          >
                            <ShellErrorBoundary areaLabel={`小组件预览「${def.title}」`}>
                              {renderPreview(def, currentSize)}
                            </ShellErrorBoundary>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            )}
          </ScrollArea>
        </DrawerContent>
      </Drawer>

      {/* GPU-Composited Floating Ghost while dragging a widget from Drawer onto Desktop */}
      {activeDrag && (
        <motion.div
          aria-hidden="true"
          data-testid="widget-drawer-drag-ghost"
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
            zIndex: 760,
            pointerEvents: 'none',
            willChange: 'transform',
          }}
        >
          <m.div
            initial={reduceMotion ? false : { scale: 1 }}
            animate={{
              scale:
                reduceMotion || activeDrag.phase !== 'dragging'
                  ? 1
                  : activeDrag.overDesktop
                    ? 1.035
                    : 1.01,
              opacity: activeDrag.phase === 'dragging' && !activeDrag.overDesktop ? 0.92 : 1,
            }}
            transition={pickTransition(reduceMotion, SPRING_REFLOW)}
            className={`swhi-widget-glass h-full w-full rounded-xl p-[14px] text-foreground ${
              activeDrag.phase === 'dragging' && activeDrag.overDesktop ? 'ring-2 ring-primary' : ''
            }`}
            style={{
              boxShadow:
                activeDrag.phase === 'dragging'
                  ? '0 24px 56px -12px rgba(0, 0, 0, 0.42), 0 0 1px rgba(255, 255, 255, 0.25) inset'
                  : '0 10px 24px -8px rgba(0, 0, 0, 0.22)',
            }}
          >
            <ShellErrorBoundary areaLabel={`拖拽小组件「${activeDrag.def.title}」`}>
              {renderPreview(activeDrag.def, activeDrag.size)}
            </ShellErrorBoundary>
          </m.div>
        </motion.div>
      )}
    </>
  );
};
