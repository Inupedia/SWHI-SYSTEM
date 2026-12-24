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
import { ControlSizeProvider, type ControlSize } from '../ui/control-size';

export interface FloatingActionBarProps {
  /** Controls visibility of the selection / batch action bar. */
  open: boolean;
  /**
   * `'floating'` renders a centered elevated capsule bar at the bottom;
   * `'docked'` renders a full-width bottom docked bar.
   */
  variant?: 'floating' | 'docked';
  /** Control size propagated via `ControlSizeProvider` (default: `'sm'` -> `36px`). */
  controlSize?: ControlSize;
  /** Accessible label for the action bar region (default: `'批量操作栏'`). */
  ariaLabel?: string;
  /** Optional reduced-motion override; defaults to dual-source `useEffectiveReduceMotion()`. */
  reduceMotion?: boolean;
  testId?: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * `AnimatePresence`-driven bottom floating or docked batch-selection action bar.
 * Enters with a crisp upward glide (`y: 12 -> 0`, `opacity: 0 -> 1`, `drawer` spring)
 * and exits strictly faster (`dismiss` `150ms`), wrapping child controls in `ControlSizeProvider`.
 */
export function FloatingActionBar({
  open,
  variant = 'floating',
  controlSize = 'md',
  ariaLabel = '批量操作栏',
  reduceMotion,
  testId,
  className,
  children,
}: FloatingActionBarProps) {
  const reduced = useEffectiveReduceMotion(reduceMotion);

  return (
    <AnimatePresence initial={false}>
      {open ? (
        <m.div
          key="floating-action-bar"
          role="region"
          aria-label={ariaLabel}
          data-slot="floating-action-bar"
          data-variant={variant}
          data-testid={testId}
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
          animate={{
            opacity: 1,
            y: 0,
            transition: reduced ? REDUCED_OPACITY_TRANSITION : MOTION_SPRINGS.drawer,
          }}
          exit={
            reduced
              ? { opacity: 0, transition: { duration: 0.06 } }
              : {
                  opacity: 0,
                  y: 8,
                  transition: motionTransitions.dismiss,
                }
          }
          className={cn(
            variant === 'floating'
              ? 'pointer-events-auto mx-auto flex flex-wrap items-center gap-2 rounded-2xl border border-border/85 bg-card/95 px-3.5 py-2 text-control text-foreground shadow-float backdrop-blur-md'
              : 'flex flex-wrap items-center justify-between gap-2 border-t border-border bg-card px-4 py-2.5 text-control text-foreground shadow-soft',
            className
          )}
        >
          <ControlSizeProvider value={controlSize}>{children}</ControlSizeProvider>
        </m.div>
      ) : null}
    </AnimatePresence>
  );
}
