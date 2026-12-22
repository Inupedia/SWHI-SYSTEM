import { useEffect, useRef, useSyncExternalStore } from 'react';
import { desktopPetStageBus } from './pet-stage-bus';

export interface WidgetBoardPetBridgeInput {
  cardRefs: React.RefObject<Map<string, HTMLDivElement>>;
  items: ReadonlyArray<{ instanceId: string; widgetId: string }>;
  activeDragInstanceId: string | null;
  unreadCount: number;
  layoutKey: string;
}

/**
 * Connects WidgetBoard cards to the DesktopPetStage bus:
 * - publishes real widget DOMRects for pet perching & drop hit-testing
 * - reports active widget drag so a perched pet jumps off in surprise
 * - triggers pet alert walk-over when unread notifications increase or on hourly chime
 */
export function useWidgetBoardPetBridge({
  cardRefs,
  items,
  activeDragInstanceId,
  unreadCount,
  layoutKey,
}: WidgetBoardPetBridgeInput): { perchedWidgetId: string | null; perchLandingSeq: number } {
  const stage = useSyncExternalStore(
    desktopPetStageBus.subscribe,
    desktopPetStageBus.getSnapshot,
    desktopPetStageBus.getSnapshot
  );

  // Publish live widget DOMRects whenever layout/viewport updates
  useEffect(() => {
    const syncRects = () => {
      const map = cardRefs.current;
      if (!map) return;
      const aliveIds = new Set<string>();
      for (const item of items) {
        aliveIds.add(item.instanceId);
        const el = map.get(item.instanceId);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        desktopPetStageBus.registerWidgetSurface({
          instanceId: item.instanceId,
          widgetId: item.widgetId,
          rect: {
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
          },
        });
      }
      for (const registered of desktopPetStageBus.getWidgetSurfaces()) {
        if (!aliveIds.has(registered.instanceId)) {
          desktopPetStageBus.unregisterWidgetSurface(registered.instanceId);
        }
      }
    };

    const rafId = window.requestAnimationFrame(syncRects);
    const timer = window.setTimeout(syncRects, 260);
    window.addEventListener('resize', syncRects);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timer);
      window.removeEventListener('resize', syncRects);
    };
  }, [cardRefs, items, layoutKey]);

  // Notify pet immediately when the user grabs a widget
  useEffect(() => {
    desktopPetStageBus.setDraggingWidget(activeDragInstanceId);
  }, [activeDragInstanceId]);

  // Notify pet when unread notifications jump upward
  const prevUnreadRef = useRef(unreadCount);
  useEffect(() => {
    const prev = prevUnreadRef.current;
    prevUnreadRef.current = unreadCount;
    if (unreadCount <= prev) return;
    const target =
      items.find((it) => it.widgetId.includes('message') || it.widgetId.includes('todo')) ??
      items[0];
    if (!target) return;
    desktopPetStageBus.notifyWidgetAlert({
      instanceId: target.instanceId,
      widgetId: target.widgetId,
      reason: 'unread',
      label: `有 ${unreadCount} 条新消息！`,
    });
  }, [unreadCount, items]);

  // Hourly chime alert on the clock widget
  const lastHourRef = useRef<number>(new Date().getHours());
  useEffect(() => {
    const clockItem = items.find((it) => it.widgetId === 'system.clock');
    if (!clockItem) return;
    const interval = window.setInterval(() => {
      const now = new Date();
      if (now.getMinutes() === 0 && now.getHours() !== lastHourRef.current) {
        lastHourRef.current = now.getHours();
        desktopPetStageBus.notifyWidgetAlert({
          instanceId: clockItem.instanceId,
          widgetId: clockItem.widgetId,
          reason: 'clock-chime',
          label: `${now.getHours()}:00 整点啦！`,
        });
      }
    }, 15_000);
    return () => window.clearInterval(interval);
  }, [items]);

  return {
    perchedWidgetId: stage.perchedWidgetId,
    perchLandingSeq: stage.perchLandingSeq,
  };
}
