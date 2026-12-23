import * as React from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useEffectiveReduceMotion } from '../provider';
import {
  REDUCED_OPACITY_TRANSITION,
  motionTransitions,
} from '../motion/tokens';

export type AnimatedListItemOrigin =
  | 'top-center'
  | 'bottom-start'
  | 'bottom-end'
  | 'bottom-center';

export interface AnimatedListProps {
  children: React.ReactNode;
  className?: string;
  /** Wrap items in `AnimatePresence` for exit animations. Set `false` for search-filtered lists needing synchronous unmount while keeping spring enter & FLIP layout reorder. Defaults to `true`. */
  presence?: boolean;
  /** AnimatePresence coordination mode. Defaults to `'sync'` (use `'popLayout'` when items animate out during reorder). */
  mode?: 'sync' | 'popLayout';
  /** Whether items present on initial mount animate in. Defaults to `false` so initial loads feel instant. */
  animateInitial?: boolean;
  'data-testid'?: string;
}

/**
 * Magic UI-inspired spring-animated list container built on `motion/react-m` (`LazyMotion` compatible).
 * Pair with `<AnimatedListItem key={...}>` for smooth pop-in entries and optional FLIP position reflow.
 */
export function AnimatedList({
  children,
  className,
  presence = true,
  mode = 'sync',
  animateInitial = false,
  'data-testid': testId,
}: AnimatedListProps) {
  return (
    <div className={className} data-slot="animated-list" data-testid={testId}>
      {presence ? (
        <AnimatePresence initial={animateInitial} mode={mode}>
          {children}
        </AnimatePresence>
      ) : (
        children
      )}
    </div>
  );
}

export interface AnimatedListItemProps {
  children: React.ReactNode;
  className?: string;
  /** Enable FLIP layout animation on reorder (use `'position'` for live lists; leave `false` for long chat logs). */
  layout?: boolean | 'position' | 'size';
  /** Set `false` to skip entrance animation for historical/prepended items. Defaults to `true`. */
  animateEnter?: boolean;
  /** Transform origin & entrance direction. Defaults to `'top-center'`. */
  origin?: AnimatedListItemOrigin;
  /** Whether exit plays a crisp scale+fade out. Defaults to `true`. */
  animateExit?: boolean;
  /** Optional item index used with `staggerDelayMs` for Magic UI-style cascade reveals (capped at 8). */
  index?: number;
  /** Per-item cascade delay in milliseconds (e.g. `45`). Defaults to `0` (immediate). */
  staggerDelayMs?: number;
  /** Optional reduced-motion override; defaults to dual-source `useEffectiveReduceMotion()`. */
  reduceMotion?: boolean;
  'data-testid'?: string;
}

const MAGIC_LIST_SPRING = {
  type: 'spring' as const,
  stiffness: 350,
  damping: 28,
  mass: 0.78,
};

const MAGIC_LAYOUT_SPRING = {
  type: 'spring' as const,
  stiffness: 380,
  damping: 30,
  mass: 0.8,
};

function getOriginStyle(origin: AnimatedListItemOrigin): { originX: number; originY: number; enterY: number } {
  switch (origin) {
    case 'bottom-start':
      return { originX: 0, originY: 1, enterY: 16 };
    case 'bottom-end':
      return { originX: 1, originY: 1, enterY: 16 };
    case 'bottom-center':
      return { originX: 0.5, originY: 1, enterY: 14 };
    case 'top-center':
    default:
      return { originX: 0.5, originY: 0, enterY: -12 };
  }
}

export function AnimatedListItem({
  children,
  className,
  layout = false,
  animateEnter = true,
  origin = 'top-center',
  animateExit = true,
  index = 0,
  staggerDelayMs = 0,
  reduceMotion: reduceMotionProp,
  'data-testid': testId,
}: AnimatedListItemProps) {
  const reduced = useEffectiveReduceMotion(reduceMotionProp);
  const { originX, originY, enterY } = getOriginStyle(origin);
  const cappedDelaySec =
    !reduced && staggerDelayMs > 0 ? (Math.min(Math.max(index, 0), 8) * staggerDelayMs) / 1000 : 0;

  const initial = !animateEnter
    ? false
    : reduced
      ? { opacity: 0 }
      : { opacity: 0, scale: 0.84, y: enterY };

  const animate = reduced
    ? { opacity: 1 }
    : { opacity: 1, scale: 1, y: 0 };

  const exit = !animateExit
    ? undefined
    : reduced
      ? { opacity: 0, transition: REDUCED_OPACITY_TRANSITION }
      : { opacity: 0, scale: 0.88, transition: motionTransitions.dismiss };

  const transition = reduced
    ? REDUCED_OPACITY_TRANSITION
    : {
        ...MAGIC_LIST_SPRING,
        ...(cappedDelaySec > 0 ? { delay: cappedDelaySec } : {}),
        layout: MAGIC_LAYOUT_SPRING,
      };

  return (
    <m.div
      layout={reduced ? false : layout}
      initial={initial}
      animate={animate}
      exit={exit}
      transition={transition}
      style={reduced ? undefined : { originX, originY }}
      className={className}
      data-slot="animated-list-item"
      data-testid={testId}
    >
      {children}
    </m.div>
  );
}
