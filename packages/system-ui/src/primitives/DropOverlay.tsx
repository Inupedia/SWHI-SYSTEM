import * as React from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { cn } from '../lib/cn';
import {
  EASE_APPLE,
  MOTION_DURATIONS,
  REDUCED_OPACITY_TRANSITION,
  motionTransitions,
} from '../motion/tokens';
import { useEffectiveReduceMotion } from '../provider';

export interface DropOverlayProps {
  /** Controls visibility of the file drag-and-drop overlay. */
  open: boolean;
  /** Primary drop prompt heading (ignored when custom `children` are provided). */
  title?: React.ReactNode;
  /** Secondary drop hint text (ignored when custom `children` are provided). */
  description?: React.ReactNode;
  /** Leading icon rendered above `title`. */
  icon?: React.ReactNode;
  /** Optional reduced-motion override; defaults to dual-source `useEffectiveReduceMotion()`. */
  reduceMotion?: boolean;
  testId?: string;
  className?: string;
  cardClassName?: string;
  children?: React.ReactNode;
}

/**
 * `AnimatePresence`-driven drag-and-drop overlay (`opacity` + `scale: 0.985 -> 1`)
 * for file drop zones across InupediaOS apps.
 */
export function DropOverlay({
  open,
  title = '释放以上传文件',
  description,
  icon,
  reduceMotion,
  testId,
  className,
  cardClassName,
  children,
}: DropOverlayProps) {
  const reduced = useEffectiveReduceMotion(reduceMotion);

  return (
    <AnimatePresence>
      {open ? (
        <m.div
          key="drop-overlay"
          role="status"
          aria-live="polite"
          data-slot="drop-overlay"
          data-testid={testId}
          initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.985 }}
          animate={{
            opacity: 1,
            scale: 1,
            transition: reduced
              ? REDUCED_OPACITY_TRANSITION
              : { duration: MOTION_DURATIONS.feedback, ease: EASE_APPLE },
          }}
          exit={
            reduced
              ? { opacity: 0, transition: { duration: 0.06 } }
              : {
                  opacity: 0,
                  scale: 0.985,
                  transition: motionTransitions.dismiss,
                }
          }
          className={cn(
            'pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-background/75 p-4 backdrop-blur-sm',
            className
          )}
        >
          {children ?? (
            <div
              data-slot="drop-overlay-card"
              className={cn(
                'flex max-w-sm flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-primary/60 bg-card/95 px-8 py-6 text-center shadow-float',
                cardClassName
              )}
            >
              {icon ? (
                <div className="text-primary" aria-hidden="true">
                  {icon}
                </div>
              ) : null}
              {title ? (
                <p className="text-section-title font-semibold text-foreground">{title}</p>
              ) : null}
              {description ? (
                <p className="text-caption text-muted-foreground">{description}</p>
              ) : null}
            </div>
          )}
        </m.div>
      ) : null}
    </AnimatePresence>
  );
}
