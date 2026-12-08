import * as React from 'react';
import { domMax, LazyMotion, MotionConfig } from 'motion/react';
import { AnimateUIProvider } from '@animate-ui/react/provider';
import { motionTransitions } from './lib/motion';
import { TooltipProvider } from './ui/tooltip';
import { Toaster } from './ui/sonner';
import { ConfirmProvider } from './patterns/confirm-dialog';

export interface SystemUIProviderProps {
  children: React.ReactNode;
  /** Render the shared Sonner toaster (default: true). */
  toaster?: boolean;
  /** Vertical top offset for the toaster (default: 68px, matches S01 header). */
  toasterTopOffset?: number;
  /** Tooltip hover delay in ms (default: 240). */
  tooltipDelayDuration?: number;
  /** AnimateUI animation tempo multiplier (default: 0.8, matches S01 DESIGN.md). */
  tempo?: number;
}

/**
 * Shared root provider for all InupediaOS apps (S01, Files, System, and future apps).
 * Provides MotionConfig, AnimateUIProvider, LazyMotion, TooltipProvider, ConfirmProvider,
 * pointer-vs-keyboard focus ring tracking, and Sonner Toaster in one consistent wrapper.
 */
export function SystemUIProvider({
  children,
  toaster = true,
  toasterTopOffset = 68,
  tooltipDelayDuration = 240,
  tempo = 0.8,
}: SystemUIProviderProps) {
  React.useEffect(() => {
    const root = document.documentElement;
    const markPointerInput = () => root.setAttribute('data-pointer-input', '');
    const markKeyboardInput = (event: KeyboardEvent) => {
      if (!event.altKey && !event.ctrlKey && !event.metaKey) {
        root.removeAttribute('data-pointer-input');
      }
    };
    document.addEventListener('pointerdown', markPointerInput, true);
    document.addEventListener('keydown', markKeyboardInput, true);
    return () => {
      document.removeEventListener('pointerdown', markPointerInput, true);
      document.removeEventListener('keydown', markKeyboardInput, true);
      root.removeAttribute('data-pointer-input');
    };
  }, []);

  return (
    <MotionConfig reducedMotion="user" transition={motionTransitions.feedback}>
      <AnimateUIProvider reducedMotion="user" tempo={tempo}>
        <LazyMotion features={domMax}>
          <TooltipProvider delayDuration={tooltipDelayDuration}>
            <ConfirmProvider>
              {children}
              {toaster && (
                <Toaster
                  position="top-center"
                  offset={{ top: toasterTopOffset }}
                  mobileOffset={{ top: Math.max(48, toasterTopOffset - 4), left: 12, right: 12 }}
                />
              )}
            </ConfirmProvider>
          </TooltipProvider>
        </LazyMotion>
      </AnimateUIProvider>
    </MotionConfig>
  );
}
