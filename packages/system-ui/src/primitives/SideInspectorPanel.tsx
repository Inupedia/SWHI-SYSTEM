import * as React from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { cn } from '../lib/cn';
import {
  MOTION_SPRINGS,
  REDUCED_OPACITY_TRANSITION,
  motionTransitions,
} from '../motion/tokens';
import { useEffectiveReduceMotion } from '../provider';

export interface SideInspectorPanelProps {
  /** Controls visibility of the docked side inspector panel. */
  open: boolean;
  /** Docked side edge (default: `'right'`). */
  side?: 'right' | 'left';
  /** Target panel width in pixels or CSS length (default: `288` -> `w-72`). */
  width?: number | string;
  /** Accessible landmark label for the `<aside>` element. */
  ariaLabel?: string;
  /** Optional reduced-motion override; defaults to dual-source `useEffectiveReduceMotion()`. */
  reduceMotion?: boolean;
  testId?: string;
  className?: string;
  contentClassName?: string;
  children: React.ReactNode;
}

/**
 * `AnimatePresence`-driven smooth right/left side inspector panel.
 * Animates outer width (`0 <-> targetWidth`) alongside a subtle horizontal glide and opacity fade
 * using critically damped macOS `drawer` spring on enter and fast `dismiss` exit, while keeping
 * inner content fixed at `width` so child layouts never squish mid-transition.
 */
export function SideInspectorPanel({
  open,
  side = 'right',
  width = 288,
  ariaLabel = '属性面板',
  reduceMotion,
  testId,
  className,
  contentClassName,
  children,
}: SideInspectorPanelProps) {
  const reduced = useEffectiveReduceMotion(reduceMotion);
  const resolvedWidth = typeof width === 'number' ? `${width}px` : width;
  const xOffset = side === 'right' ? 12 : -12;

  return (
    <AnimatePresence initial={false}>
      {open ? (
        <m.aside
          key="side-inspector-panel"
          aria-label={ariaLabel}
          data-slot="side-inspector-panel"
          data-side={side}
          data-testid={testId}
          initial={
            reduced
              ? { opacity: 0, width: resolvedWidth }
              : { opacity: 0, width: '0px' }
          }
          animate={{
            opacity: 1,
            width: resolvedWidth,
            transition: reduced ? REDUCED_OPACITY_TRANSITION : MOTION_SPRINGS.drawer,
          }}
          exit={
            reduced
              ? { opacity: 0, transition: { duration: 0.06 } }
              : {
                  opacity: 0,
                  width: '0px',
                  transition: motionTransitions.dismiss,
                }
          }
          className={cn(
            'shrink-0 overflow-hidden bg-card text-control text-foreground',
            side === 'right' ? 'border-s border-border' : 'border-e border-border',
            className
          )}
        >
          <m.div
            initial={reduced ? false : { x: xOffset, opacity: 0 }}
            animate={{
              x: 0,
              opacity: 1,
              transition: reduced ? REDUCED_OPACITY_TRANSITION : MOTION_SPRINGS.drawer,
            }}
            exit={
              reduced
                ? { opacity: 0, transition: { duration: 0.06 } }
                : {
                    x: xOffset * 0.5,
                    opacity: 0,
                    transition: motionTransitions.dismiss,
                  }
            }
            style={{ width: resolvedWidth }}
            className={cn('flex h-full min-h-0 flex-col', contentClassName)}
          >
            {children}
          </m.div>
        </m.aside>
      ) : null}
    </AnimatePresence>
  );
}
