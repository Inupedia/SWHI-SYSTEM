import * as React from 'react';
import { useAnimation } from 'motion/react';
import { cn } from '../lib/cn';
import { useEffectiveReduceMotion } from '../provider';

export type AnimationControls = ReturnType<typeof useAnimation>;

/**
 * Imperative handle matching the `pqoqubbw/icons` (`lucide-animated`) convention
 * so callers can also trigger icons programmatically (e.g. on new notifications or clicks).
 */
export interface AnimatedIconHandle {
  startAnimation: () => void;
  stopAnimation: () => void;
}

export interface AnimatedIconProps
  extends Omit<React.SVGAttributes<SVGSVGElement>, 'children'> {
  /** Icon width & height in px (or CSS length), matching `lucide-react`. Defaults to `24`. */
  size?: number | string;
  /** Stroke width matching `lucide-react`. Defaults to `2`. */
  strokeWidth?: number;
  /** Disable automatic hover activation from the nearest interactive parent button/row. */
  disableHoverTrigger?: boolean;
  /** Optional changing key that replays the animation (e.g. notification count increment). */
  triggerKey?: number | string;
}

const INTERACTIVE_ANCESTOR_SELECTOR =
  'button, a, [role="button"], [role="menuitem"], [role="radio"], [data-slot="app-shell-nav-item"]';

function isTriggerDisabled(el: Element): boolean {
  if ('disabled' in el && Boolean((el as HTMLButtonElement).disabled)) {
    return true;
  }
  return el.getAttribute('aria-disabled') === 'true';
}

export interface UseAnimatedIconResult {
  svgRef: React.RefObject<SVGSVGElement | null>;
  controls: AnimationControls;
  svgProps: React.SVGAttributes<SVGSVGElement>;
}

/**
 * Shared runtime hook for all SWHI animated icons:
 * - Exposes `startAnimation()` / `stopAnimation()` via `useImperativeHandle` (`pqoqubbw/icons` API)
 * - Automatically attaches lightweight native `mouseenter`/`mouseleave` listeners to the nearest
 *   interactive ancestor (`<Button>`, `<IconButton>`, `<AppShellNavItem>`, `<MenubarItem>`, etc.)
 *   so `[&_svg]:pointer-events-none` buttons trigger icon motion effortlessly with zero React re-renders
 * - Respects OS + InupediaOS dual-source `useEffectiveReduceMotion()` and disabled controls
 */
export function useAnimatedIcon(
  ref: React.ForwardedRef<AnimatedIconHandle>,
  props: AnimatedIconProps
): UseAnimatedIconResult {
  const {
    size = 24,
    strokeWidth = 2,
    className,
    disableHoverTrigger = false,
    triggerKey,
    onMouseEnter,
    onMouseLeave,
    ...rest
  } = props;

  const controls = useAnimation();
  const svgRef = React.useRef<SVGSVGElement | null>(null);
  const reduced = useEffectiveReduceMotion();
  const reducedRef = React.useRef(reduced);
  reducedRef.current = reduced;

  const startAnimation = React.useCallback(() => {
    if (reducedRef.current) return;
    void controls.start('animate');
  }, [controls]);

  const stopAnimation = React.useCallback(() => {
    void controls.start('normal');
  }, [controls]);

  React.useImperativeHandle(
    ref,
    () => ({
      startAnimation,
      stopAnimation,
    }),
    [startAnimation, stopAnimation]
  );

  const prevTriggerKeyRef = React.useRef<number | string | undefined>(triggerKey);

  React.useEffect(() => {
    const prev = prevTriggerKeyRef.current;
    prevTriggerKeyRef.current = triggerKey;
    if (triggerKey !== undefined && triggerKey !== prev && !reducedRef.current) {
      void controls.start('animate');
    }
  }, [triggerKey, controls]);

  React.useEffect(() => {
    if (reduced) {
      controls.set('normal');
    }
  }, [reduced, controls]);

  React.useEffect(() => {
    if (disableHoverTrigger) return;
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const triggerEl = svgEl.closest(INTERACTIVE_ANCESTOR_SELECTOR) ?? svgEl;
    const handleEnter = () => {
      if (reducedRef.current || isTriggerDisabled(triggerEl)) return;
      void controls.start('animate');
    };
    const handleLeave = () => {
      void controls.start('normal');
    };

    triggerEl.addEventListener('mouseenter', handleEnter);
    triggerEl.addEventListener('mouseleave', handleLeave);
    return () => {
      triggerEl.removeEventListener('mouseenter', handleEnter);
      triggerEl.removeEventListener('mouseleave', handleLeave);
    };
  }, [controls, disableHoverTrigger]);

  const svgProps: React.SVGAttributes<SVGSVGElement> = {
    xmlns: 'http://www.w3.org/2000/svg',
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    className: cn('overflow-visible', className),
    onMouseEnter,
    onMouseLeave,
    ...rest,
  };

  return { svgRef, controls, svgProps };
}
