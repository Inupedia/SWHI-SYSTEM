import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
} from '@swhi/system-ui/motion';
import * as m from '@swhi/system-ui/motion/m';
import type { WidgetDefinition } from '@swhi/system-contracts';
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
  motionTransitions,
  pickTransition,
  useEffectiveReduceMotion,
} from '@swhi/system-ui';
import { GripVertical, LayoutGrid, Plus, Search, X } from '@swhi/system-ui/icons';
import { useSystemSelector } from '../bindings/useSystemCore';
import { ShellErrorBoundary } from '../shell/ShellErrorBoundary';

export interface DrawerWidgetDragState {
  def: WidgetDefinition;
  overDesktop: boolean;
  clientX: number;
  clientY: number;
}

export interface DrawerDropTargetInfo {
  rect: DOMRect | null;
  insertIndex: number | null;
}

export interface WidgetGalleryDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  availableWidgets: WidgetDefinition[];
  reduceMotion?: boolean;
  renderPreview: (def: WidgetDefinition) => React.ReactNode;
  onAddWidget: (widgetId: string, insertIndex?: number) => void;
  onDragStateChange?: (state: DrawerWidgetDragState | null) => void;
  getDropTarget?: () => DrawerDropTargetInfo;
}

type DrawerDragPhase = 'dragging' | 'dropping' | 'returning';

interface ActiveDrawerDrag {
  def: WidgetDefinition;
  origRect: { left: number; top: number; width: number; height: number };
  overDesktop: boolean;
  phase: DrawerDragPhase;
}

const DRAG_THRESHOLD_PX = 6;
const FLIGHT_FALLBACK_MS = 360;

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

function formatSizeLabel(size: WidgetDefinition['defaultSize']): string {
  return size === 'sm' ? '1×1 紧凑' : '2×1 宽幅';
}

export const WidgetGalleryDrawer: React.FC<WidgetGalleryDrawerProps> = ({
  open,
  onOpenChange,
  availableWidgets,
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

  const filteredWidgets = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return availableWidgets;
    return availableWidgets.filter(
      (def) =>
        def.title.toLowerCase().includes(q) ||
        def.description.toLowerCase().includes(q) ||
        def.source.toLowerCase().includes(q) ||
        def.id.toLowerCase().includes(q)
    );
  }, [availableWidgets, query]);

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
    def: WidgetDefinition
  ) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, [role="button"]')) return;

    stopFlight();

    const previewEl =
      e.currentTarget.querySelector<HTMLElement>('[data-widget-preview-box]') ?? e.currentTarget;
    const rect = previewEl.getBoundingClientRect();
    const origRect = {
      left: rect.left,
      top: rect.top,
      width: Math.min(rect.width || (def.defaultSize === 'sm' ? 168 : 344), def.defaultSize === 'sm' ? 168 : 344),
      height: rect.height || 160,
    };
    const startX = e.clientX;
    const startY = e.clientY;
    let dragStarted = false;
    let lastOverDesktop = false;

    const getDrawerLeft = () => {
      const box = drawerContentRef.current?.getBoundingClientRect();
      return box && box.width > 0 ? box.left : window.innerWidth - 400;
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
          origRect,
          overDesktop,
          phase: 'dragging',
        });
        onDragStateChange?.({
          def,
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
          overDesktop,
          clientX: moveEvent.clientX,
          clientY: moveEvent.clientY,
        });
      } else if (overDesktop) {
        onDragStateChange?.({
          def,
          overDesktop: true,
          clientX: moveEvent.clientX,
          clientY: moveEvent.clientY,
        });
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      if (dragCleanupRef.current === cleanup) dragCleanupRef.current = null;
    };

    const onPointerUp = (upEvent: PointerEvent) => {
      cleanup();
      if (!dragStarted) return;

      const droppedOnDesktop =
        upEvent.type !== 'pointercancel' && upEvent.clientX < getDrawerLeft() - 12;

      if (droppedOnDesktop) {
        const dropTarget = getDropTarget?.();
        const insertIndex = dropTarget?.insertIndex ?? undefined;
        const targetRect = dropTarget?.rect ?? null;

        if (!reduceMotion && targetRect && targetRect.width > 0 && targetRect.height > 0) {
          const targetDx = targetRect.left - origRect.left;
          const targetDy = targetRect.top - origRect.top;
          setActiveDrag((prev) => (prev ? { ...prev, phase: 'dropping', overDesktop: true } : null));
          runSpringFlight(targetDx, targetDy, () => {
            onAddWidget(def.id, insertIndex);
            dragX.set(0);
            dragY.set(0);
            setActiveDrag(null);
            onDragStateChange?.(null);
          });
          return;
        }

        onAddWidget(def.id, insertIndex);
        dragX.set(0);
        dragY.set(0);
        setActiveDrag(null);
        onDragStateChange?.(null);
        return;
      }

      // Canceled drag: clear desktop preview immediately and spring ghost back to origin drawer card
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
    window.addEventListener('pointercancel', onPointerUp);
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
          className="swhi-glass-strong top-[28px] bottom-0 z-[660] flex w-[min(396px,calc(100vw-24px))] max-w-none flex-col overflow-hidden rounded-l-2xl border-l border-border/90 p-0 text-foreground sm:max-w-[396px]"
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
                  将小组件拖拽到左侧桌面指定位置，或连续点击直接添加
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
                inputSize="sm"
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
                  未找到匹配「{query.trim()}」的小组件
                </p>
                <Button
                  size="xs"
                  variant="outline"
                  className="mt-3"
                  onClick={() => setQuery('')}
                >
                  重置搜索
                </Button>
              </div>
            ) : (
              <AnimatePresence initial={false} mode="popLayout">
                {filteredWidgets.map((def) => {
                  const isBeingDragged = activeDrag?.def.id === def.id;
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
                      onPointerDown={(e) => handleCardPointerDown(e, def)}
                      className="group cursor-grab rounded-2xl border border-border/80 bg-card/65 p-3.5 transition-colors hover:bg-card/90 active:cursor-grabbing"
                    >
                      {/* Metadata Header + Quick Add */}
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <GripVertical
                            className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60 transition-colors group-hover:text-primary"
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-control font-semibold text-foreground">
                                {def.title}
                              </span>
                              <span className="shrink-0 rounded-md bg-secondary px-1.5 py-0.5 text-caption font-medium leading-none text-muted-foreground">
                                {formatSizeLabel(def.defaultSize)}
                              </span>
                            </div>
                            <div className="mt-0.5 truncate text-caption text-muted-foreground">
                              {formatSourceLabel(def.source, catalog)} · {def.description}
                            </div>
                          </div>
                        </div>

                        <Button
                          type="button"
                          size="xs"
                          variant="secondary"
                          data-testid={`widget-add-option-${def.id}`}
                          onClick={() => onAddWidget(def.id)}
                          className="h-7 shrink-0 gap-1 rounded-full px-2.5 text-caption"
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />
                          添加
                        </Button>
                      </div>

                      {/* Visualized Live Widget Preview Stage */}
                      <div className="flex justify-center rounded-xl bg-muted/45 p-3">
                        <div
                          data-widget-preview-box=""
                          className={`swhi-widget-glass pointer-events-none select-none rounded-[20px] p-3.5 text-foreground ${
                            def.defaultSize === 'sm' ? 'w-[172px]' : 'w-full'
                          }`}
                        >
                          <ShellErrorBoundary areaLabel={`小组件预览「${def.title}」`}>
                            {renderPreview(def)}
                          </ShellErrorBoundary>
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
          style={{
            position: 'fixed',
            left: activeDrag.origRect.left,
            top: activeDrag.origRect.top,
            width: activeDrag.origRect.width,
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
            className={`swhi-widget-glass rounded-[22px] p-3.5 text-foreground ${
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
              {renderPreview(activeDrag.def)}
            </ShellErrorBoundary>
          </m.div>
        </motion.div>
      )}
    </>
  );
};
