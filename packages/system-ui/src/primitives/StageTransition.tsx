import * as React from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { cn } from '../lib/cn';
import { EASE_APPLE, MOTION_DURATIONS, REDUCED_OPACITY_TRANSITION } from '../motion/tokens';
import { useEffectiveReduceMotion } from '../provider';

export interface StageTransitionProps {
  /** Key identifying the active view or route; changing it triggers a subtle enter glide. */
  transitionKey: React.Key;
  /** Optional AnimatePresence coordination mode (default: `'sync'`). */
  mode?: 'sync' | 'wait' | 'popLayout';
  /** Animate on initial mount as well as key changes (default: false, avoiding load latency). */
  animateInitial?: boolean;
  /** Optional reduced-motion override; defaults to dual-source `useEffectiveReduceMotion()`. */
  reduceMotion?: boolean;
  role?: React.AriaRole;
  'aria-label'?: string;
  testId?: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * Iframe- and OOPIF-safe view/route transition primitive.
 * Uses subtle macOS desktop enter (`opacity: 0.88 -> 1`, `y: 4 -> 0`, `180ms`, `EASE_APPLE`)
 * without invoking `document.startViewTransition`, and collapses spatial movement to gentle
 * opacity confirmation when reduced motion is active.
 */
export function StageTransition({
  transitionKey,
  mode = 'sync',
  animateInitial = false,
  reduceMotion,
  role,
  'aria-label': ariaLabel,
  testId,
  className,
  children,
}: StageTransitionProps) {
  const reduced = useEffectiveReduceMotion(reduceMotion);

  return (
    <AnimatePresence mode={mode} initial={animateInitial}>
      <m.div
        key={transitionKey}
        role={role}
        aria-label={ariaLabel}
        data-slot="stage-transition"
        data-testid={testId}
        initial={reduced ? { opacity: 0.94 } : { opacity: 0.88, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={
          mode === 'wait'
            ? {
                opacity: 0,
                transition: reduced
                  ? { duration: 0.06 }
                  : { duration: MOTION_DURATIONS.dismiss, ease: EASE_APPLE },
              }
            : undefined
        }
        transition={
          reduced
            ? REDUCED_OPACITY_TRANSITION
            : { duration: MOTION_DURATIONS.stage, ease: EASE_APPLE }
        }
        className={cn('min-h-0 min-w-0', className)}
      >
        {children}
      </m.div>
    </AnimatePresence>
  );
}
