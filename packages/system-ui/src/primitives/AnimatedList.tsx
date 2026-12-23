import * as React from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useEffectiveReduceMotion } from '../provider';
import {
  MOTION_SPRINGS,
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
  /** Enable FLIP layout animation on reorder (use `'position'` for sidebar lists; leave `false` for long chat logs). */
  layout?: boolean | 'position' | 'size';
  /** Set `false` to skip entrance animation for historical/prepended items. Defaults to `true`. */
  animateEnter?: boolean;
  /** Transform origin & entrance direction. Defaults to `'top-center'`. */
  origin?: AnimatedListItemOrigin;
  /** Whether exit plays a soft scale+fade out. Defaults to `true`. */
  animateExit?: boolean;
  /** Optional reduced-motion override; defaults to dual-source `useEffectiveReduceMotion()`. */
  reduceMotion?: boolean;
  'data-testid'?: string;
}

function getOriginStyle(origin: AnimatedListItemOrigin): { originX: number; originY: number; enterY: number } {
  switch (origin) {
    case 'bottom-start':
      return { originX: 0, originY: 1, enterY: 12 };
    case 'bottom-end':
      return { originX: 1, originY: 1, enterY: 12 };
    case 'bottom-center':
      return { originX: 0.5, originY: 1, enterY: 10 };
    case 'top-center':
    default:
      return { originX: 0.5, originY: 0, enterY: -8 };
  }
}

export function AnimatedListItem({
  children,
  className,
  layout = false,
  animateEnter = true,
  origin = 'top-center',
  animateExit = true,
  reduceMotion: reduceMotionProp,
  'data-testid': testId,
}: AnimatedListItemProps) {
  const reduced = useEffectiveReduceMotion(reduceMotionProp);
  const { originX, originY, enterY } = getOriginStyle(origin);

  const initial = !animateEnter
    ? false
    : reduced
      ? { opacity: 0 }
      : { opacity: 0, scale: 0.94, y: enterY };

  const animate = reduced
    ? { opacity: 1 }
    : { opacity: 1, scale: 1, y: 0 };

  const exit = !animateExit
    ? undefined
    : reduced
      ? { opacity: 0, transition: REDUCED_OPACITY_TRANSITION }
      : { opacity: 0, scale: 0.95, transition: motionTransitions.dismiss };

  const transition = reduced
    ? REDUCED_OPACITY_TRANSITION
    : {
        ...MOTION_SPRINGS.notification,
        layout: MOTION_SPRINGS.reflow,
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
