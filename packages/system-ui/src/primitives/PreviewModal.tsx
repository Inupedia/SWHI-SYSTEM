import * as React from 'react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { cn } from '../lib/cn';
import { containTabKey, resolveSurfaceOpener } from '../lib/focus-trap';
import {
  EASE_APPLE,
  EASE_DISMISS,
  REDUCED_OPACITY_TRANSITION,
} from '../motion/tokens';
import { useEffectiveReduceMotion } from '../provider';

export interface PreviewModalProps {
  /** Controls visibility of the preview modal. */
  open: boolean;
  /** Called when the modal requests dismissal via Escape or backdrop click. */
  onOpenChange: (open: boolean) => void;
  /** Accessible dialog label (e.g., `快速预览 ${fileName}`). */
  ariaLabel: string;
  /** Optional top bar slot (title, badges, navigation/action controls). */
  header?: React.ReactNode;
  /** Optional bottom footer slot. */
  footer?: React.ReactNode;
  /** Optional additional keydown handler (e.g., arrow-key stepping or zoom shortcuts). */
  onKeyDown?: (event: KeyboardEvent) => void;
  /** Dismiss when clicking the backdrop outside the modal surface (default: true). */
  closeOnBackdropClick?: boolean;
  /** Dismiss on Escape key press (default: true). */
  closeOnEscape?: boolean;
  /** Optional reduced-motion override; defaults to dual-source `useEffectiveReduceMotion()`. */
  reduceMotion?: boolean;
  testId?: string;
  backdropClassName?: string;
  panelClassName?: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * Unified SDK media/document preview modal shell (replacing ad-hoc `fixed inset-0` modals).
 * Built with `AnimatePresence`, `EASE_APPLE` backdrop fade + `scale: 0.95 -> 1` enter,
 * crisp `140ms` exit, Escape/backdrop dismissal, and Tab focus trapping + opener restoration.
 */
export function PreviewModal({
  open,
  onOpenChange,
  ariaLabel,
  header,
  footer,
  onKeyDown,
  closeOnBackdropClick = true,
  closeOnEscape = true,
  reduceMotion,
  testId,
  backdropClassName,
  panelClassName,
  className,
  children,
}: PreviewModalProps) {
  const reduced = useEffectiveReduceMotion(reduceMotion);
  const dialogRef = React.useRef<HTMLDivElement>(null);
  const onOpenChangeRef = React.useRef(onOpenChange);
  const onKeyDownRef = React.useRef(onKeyDown);
  onOpenChangeRef.current = onOpenChange;
  onKeyDownRef.current = onKeyDown;

  React.useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const container = dialogRef.current;
    const opener = resolveSurfaceOpener(container);

    if (container && !container.contains(document.activeElement)) {
      container.focus({ preventScroll: true });
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (container) {
        containTabKey(event, container);
      }
      onKeyDownRef.current?.(event);
      if (closeOnEscape && !event.defaultPrevented && event.key === 'Escape') {
        event.preventDefault();
        onOpenChangeRef.current(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (opener?.isConnected) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [open, closeOnEscape]);

  return (
    <AnimatePresence>
      {open ? (
        <m.div
          key="preview-modal-backdrop"
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
          tabIndex={-1}
          data-slot="preview-modal"
          data-testid={testId}
          initial={{ opacity: 0 }}
          animate={{
            opacity: 1,
            transition: reduced
              ? REDUCED_OPACITY_TRANSITION
              : { duration: 0.18, ease: EASE_APPLE },
          }}
          exit={{
            opacity: 0,
            transition: reduced
              ? { duration: 0.06 }
              : { duration: 0.14, ease: EASE_DISMISS },
          }}
          onClick={() => {
            if (closeOnBackdropClick) onOpenChange(false);
          }}
          className={cn(
            'fixed inset-0 z-[var(--z-dialog)] flex items-center justify-center bg-black/42 p-4 outline-none backdrop-blur-[2px] sm:p-6',
            backdropClassName
          )}
        >
          <m.div
            data-slot="preview-modal-panel"
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 6 }}
            animate={{
              opacity: 1,
              scale: 1,
              y: 0,
              transition: reduced
                ? REDUCED_OPACITY_TRANSITION
                : { duration: 0.2, ease: EASE_APPLE },
            }}
            exit={
              reduced
                ? { opacity: 0, transition: { duration: 0.06 } }
                : {
                    opacity: 0,
                    scale: 0.97,
                    y: 4,
                    transition: { duration: 0.14, ease: EASE_DISMISS },
                  }
            }
            onClick={(event) => event.stopPropagation()}
            className={cn(
              'flex h-[min(86vh,780px)] w-[min(92vw,1060px)] flex-col overflow-hidden rounded-2xl border border-border bg-card text-foreground shadow-modal sm:rounded-3xl',
              panelClassName,
              className
            )}
          >
            {header}
            {children}
            {footer}
          </m.div>
        </m.div>
      ) : null}
    </AnimatePresence>
  );
}
