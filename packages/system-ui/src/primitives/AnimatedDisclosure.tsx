import * as React from 'react';
import { ChevronDown } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { cn } from '../lib/cn';
import {
  EASE_APPLE,
  EASE_DISMISS,
  MOTION_DURATIONS,
  REDUCED_OPACITY_TRANSITION,
} from '../motion/tokens';
import { useEffectiveReduceMotion } from '../provider';

export interface AnimatedDisclosureProps {
  /** Controlled open state. Omit to run uncontrolled with `summary`. */
  open?: boolean;
  /** Initial open state when uncontrolled (default: false). */
  defaultOpen?: boolean;
  /** Change callback when toggled via `summary`. */
  onOpenChange?: (open: boolean) => void;
  /**
   * Optional clickable summary trigger replacing native `<details><summary>`.
   * Omit when using `AnimatedDisclosure` purely as a smooth conditional reveal wrapper.
   */
  summary?: React.ReactNode;
  summaryClassName?: string;
  /** Optional reduced-motion override; defaults to dual-source `useEffectiveReduceMotion()`. */
  reduceMotion?: boolean;
  testId?: string;
  className?: string;
  contentClassName?: string;
  children: React.ReactNode;
}

/**
 * Smooth height + opacity disclosure primitive replacing raw `<details>` and abrupt
 * conditional forms. Uses critically damped macOS enter (`220ms`, `EASE_APPLE`) and
 * faster exit (`150ms`, `EASE_DISMISS`), respecting dual-source reduced motion.
 */
export function AnimatedDisclosure({
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  summary,
  summaryClassName,
  reduceMotion,
  testId,
  className,
  contentClassName,
  children,
}: AnimatedDisclosureProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen);
  const isOpen = controlledOpen ?? uncontrolledOpen;
  const reduced = useEffectiveReduceMotion(reduceMotion);
  const contentId = React.useId();

  const handleToggle = () => {
    const next = !isOpen;
    if (controlledOpen === undefined) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next);
  };

  return (
    <div
      data-slot="animated-disclosure"
      data-state={isOpen ? 'open' : 'closed'}
      data-testid={testId}
      className={cn(className)}
    >
      {summary !== undefined ? (
        <button
          type="button"
          data-slot="animated-disclosure-trigger"
          aria-expanded={isOpen}
          aria-controls={contentId}
          onClick={handleToggle}
          className={cn(
            'flex w-full items-center justify-between gap-2 rounded-md py-1.5 text-left text-control font-medium text-foreground transition-colors hover:text-foreground/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
            summaryClassName
          )}
        >
          <span className="min-w-0 flex-1">{summary}</span>
          <ChevronDown
            size={16}
            aria-hidden="true"
            className={cn(
              'shrink-0 text-muted-foreground transition-transform duration-(--motion-feedback) ease-out-soft',
              isOpen && 'rotate-180'
            )}
          />
        </button>
      ) : null}

      <AnimatePresence initial={false}>
        {isOpen ? (
          <m.div
            key="animated-disclosure-content"
            id={contentId}
            data-slot="animated-disclosure-content"
            initial={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
            animate={{
              height: 'auto',
              opacity: 1,
              transition: reduced
                ? REDUCED_OPACITY_TRANSITION
                : {
                    height: { duration: 0.22, ease: EASE_APPLE },
                    opacity: { duration: MOTION_DURATIONS.feedback, ease: EASE_APPLE },
                  },
            }}
            exit={
              reduced
                ? { opacity: 0, transition: { duration: 0.06 } }
                : {
                    height: 0,
                    opacity: 0,
                    transition: {
                      height: { duration: MOTION_DURATIONS.dismiss, ease: EASE_DISMISS },
                      opacity: { duration: 0.12, ease: EASE_DISMISS },
                    },
                  }
            }
            className="overflow-hidden"
          >
            <div className={cn(contentClassName)}>{children}</div>
          </m.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
