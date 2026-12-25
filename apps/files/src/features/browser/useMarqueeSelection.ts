import { useCallback, useEffect, useRef, useState, type MouseEvent, type RefObject } from 'react';

export interface MarqueeRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface UseMarqueeSelectionOptions {
  viewportRef: RefObject<HTMLDivElement | null>;
  enabled: boolean;
  selected: string[];
  onSelectMany?: (ids: string[]) => void;
}

const INTERACTIVE_TARGET_SELECTOR =
  '[data-file-item="true"], button, a, input, thead, [role="menuitem"], [data-slot="scroll-area-scrollbar"], [data-slot="scroll-progress"]';

export function useMarqueeSelection({
  viewportRef,
  enabled,
  selected,
  onSelectMany,
}: UseMarqueeSelectionOptions) {
  const [marqueeRect, setMarqueeRect] = useState<MarqueeRect | null>(null);
  const suppressClickRef = useRef(false);
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => () => cleanupRef.current?.(), []);

  const consumeSuppressedClick = useCallback(() => {
    if (!suppressClickRef.current) return false;
    suppressClickRef.current = false;
    return true;
  }, []);

  const handleMouseDown = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      if (!enabled || !onSelectMany || event.button !== 0) return;
      const target = event.target as HTMLElement | null;
      if (!target || target.closest(INTERACTIVE_TARGET_SELECTOR)) return;
      const viewport = viewportRef.current;
      if (!viewport) return;

      const startBounds = viewport.getBoundingClientRect();
      const originX = event.clientX - startBounds.left + viewport.scrollLeft;
      const originY = event.clientY - startBounds.top + viewport.scrollTop;
      const baseIds = event.metaKey || event.ctrlKey || event.shiftKey ? selected : [];
      let active = false;

      const handleMove = (moveEvent: globalThis.MouseEvent) => {
        const vp = viewportRef.current;
        if (!vp) return;
        const bounds = vp.getBoundingClientRect();
        const curX = Math.max(0, Math.min(vp.scrollWidth, moveEvent.clientX - bounds.left + vp.scrollLeft));
        const curY = Math.max(0, Math.min(vp.scrollHeight, moveEvent.clientY - bounds.top + vp.scrollTop));

        if (!active) {
          if (Math.hypot(curX - originX, curY - originY) <= 4) return;
          active = true;
          suppressClickRef.current = true;
        }
        moveEvent.preventDefault();

        const left = Math.min(originX, curX);
        const top = Math.min(originY, curY);
        const width = Math.abs(curX - originX);
        const height = Math.abs(curY - originY);
        setMarqueeRect({ left, top, width, height });

        const hits: string[] = [];
        const items = vp.querySelectorAll<HTMLElement>('[data-file-item="true"][data-node-id]');
        for (const el of items) {
          const id = el.dataset.nodeId;
          if (!id) continue;
          const r = el.getBoundingClientRect();
          const elLeft = r.left - bounds.left + vp.scrollLeft;
          const elTop = r.top - bounds.top + vp.scrollTop;
          if (
            elLeft < left + width &&
            elLeft + r.width > left &&
            elTop < top + height &&
            elTop + r.height > top
          ) {
            hits.push(id);
          }
        }
        onSelectMany(baseIds.length ? [...new Set([...baseIds, ...hits])] : hits);
      };

      const handleUp = () => {
        window.removeEventListener('mousemove', handleMove);
        window.removeEventListener('mouseup', handleUp);
        cleanupRef.current = null;
        setMarqueeRect(null);
      };

      cleanupRef.current?.();
      window.addEventListener('mousemove', handleMove);
      window.addEventListener('mouseup', handleUp);
      cleanupRef.current = handleUp;
    },
    [enabled, onSelectMany, selected, viewportRef]
  );

  return { marqueeRect, handleMouseDown, consumeSuppressedClick };
}
