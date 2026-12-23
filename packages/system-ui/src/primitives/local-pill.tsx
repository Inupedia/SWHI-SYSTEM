import * as React from 'react';
import { animate } from 'motion/react';
import { motionTransitions } from '../motion/tokens';
import { useEffectiveReduceMotion } from '../provider';

export const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? React.useLayoutEffect : React.useEffect;

export interface LocalPillRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Computes pure CSS-layout coordinates of `el` relative to `ancestor` using `offsetParent`
 * walking instead of viewport `getBoundingClientRect()`.
 *
 * Immune to ancestor `position: fixed; left/top` changes, GPU drag transforms (`translate3d`),
 * window open/overview `scale(...)`, and viewport scrolling.
 */
export function measureOffsetWithin(
  el: HTMLElement,
  ancestor: HTMLElement
): LocalPillRect | null {
  const width = el.offsetWidth;
  const height = el.offsetHeight;
  if (width <= 0 || height <= 0) return null;

  let elX = 0;
  let elY = 0;
  let cur: HTMLElement | null = el;
  while (cur && cur !== ancestor) {
    elX += cur.offsetLeft;
    elY += cur.offsetTop;
    cur = cur.offsetParent as HTMLElement | null;
  }
  if (cur === ancestor) {
    return { left: elX, top: elY, width, height };
  }

  let ancX = 0;
  let ancY = 0;
  let ancCur: HTMLElement | null = ancestor;
  while (ancCur) {
    ancX += ancCur.offsetLeft;
    ancY += ancCur.offsetTop;
    ancCur = ancCur.offsetParent as HTMLElement | null;
  }
  return {
    left: elX - ancX,
    top: elY - ancY,
    width,
    height,
  };
}

const groupPillRegistry = new WeakMap<HTMLElement, Map<string, LocalPillRect>>();

function findNavScopeContainer(el: HTMLElement): HTMLElement | null {
  return (
    el.closest<HTMLElement>(
      '[data-slot="sidebar-content"], [data-slot="app-shell-nav-track"], nav, aside'
    ) ?? el.parentElement
  );
}

export interface LocalSlidingPillProps {
  group: string;
  className?: string;
  'data-slot'?: string;
}

/**
 * Container-relative spring active indicator pill that replaces Framer Motion's global
 * viewport-projected `layoutId`. Slides smoothly between sibling nav items within the same
 * container without ever teleporting when an ancestor window is dragged, resized, or scaled.
 */
export function LocalSlidingPill({
  group,
  className,
  'data-slot': dataSlot,
}: LocalSlidingPillProps) {
  const pillRef = React.useRef<HTMLSpanElement | null>(null);
  const reduced = useEffectiveReduceMotion();

  useIsomorphicLayoutEffect(() => {
    const pillEl = pillRef.current;
    const itemEl = pillEl?.parentElement;
    if (!pillEl || !itemEl) return;

    const container = findNavScopeContainer(itemEl);
    if (!container) return;

    let groupMap = groupPillRegistry.get(container);
    if (!groupMap) {
      groupMap = new Map<string, LocalPillRect>();
      groupPillRegistry.set(container, groupMap);
    }

    const current = measureOffsetWithin(itemEl, container);
    if (!current) return;

    const previous = groupMap.get(group);
    groupMap.set(group, current);

    let cancelled = false;
    let controls: ReturnType<typeof animate> | null = null;

    if (previous && !reduced) {
      const dx = previous.left - current.left;
      const dy = previous.top - current.top;
      const sizeChanged =
        Math.abs(previous.width - current.width) > 0.5 ||
        Math.abs(previous.height - current.height) > 0.5;
      const moved = Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5;

      if (moved || sizeChanged) {
        const keyframes: Record<string, [number, number]> = {};
        if (Math.abs(dx) > 0.5) keyframes.x = [dx, 0];
        if (Math.abs(dy) > 0.5) keyframes.y = [dy, 0];
        if (sizeChanged) {
          keyframes.width = [previous.width, current.width];
          keyframes.height = [previous.height, current.height];
        }

        controls = animate(pillEl, keyframes, motionTransitions.selection);
        controls.then(() => {
          if (cancelled) return;
          pillEl.style.transform = '';
          pillEl.style.width = '';
          pillEl.style.height = '';
        });
      }
    }

    return () => {
      cancelled = true;
      controls?.stop();
      pillEl.style.transform = '';
      pillEl.style.width = '';
      pillEl.style.height = '';
      const latest = measureOffsetWithin(itemEl, container);
      if (latest) {
        groupMap.set(group, latest);
      }
    };
  }, [group, reduced]);

  return (
    <span
      ref={pillRef}
      aria-hidden="true"
      data-slot={dataSlot}
      className={className}
    />
  );
}
