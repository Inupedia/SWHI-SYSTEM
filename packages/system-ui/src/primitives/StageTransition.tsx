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
 * Uses pure subtle opacity confirmation (`0.94 -> 1`, zero vertical translation) so page
 * headers, toolbars, and selectors stay rock-solid without sliding upward on route changes.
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
        initial={{ opacity: 0.94 }}
        animate={{ opacity: 1 }}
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
            : { duration: 0.12, ease: EASE_APPLE }
        }
        className={cn('min-h-0 min-w-0', className)}
      >
        {children}
      </m.div>
    </AnimatePresence>
  );
}
