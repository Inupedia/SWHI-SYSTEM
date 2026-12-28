import * as React from 'react';
import { domMax, LazyMotion, MotionConfig } from 'motion/react';
import { AnimateUIProvider } from '@animate-ui/react/provider';
import { motionTransitions } from './lib/motion';
import { TooltipProvider } from './ui/tooltip';
import { Toaster } from './ui/sonner';
import { ConfirmProvider } from './patterns/confirm-dialog';
import { FeedbackDialogProvider } from './patterns/feedback-dialog';
import { StandaloneContextMenuController } from './components/StandaloneContextMenuController';

function readOsReduceMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function readDomReduceMotion(): boolean {
  if (typeof document === 'undefined' || !document.documentElement) {
    return false;
  }
  const root = document.documentElement;
  return (
    root.dataset?.reduceMotion === 'true' ||
    root.classList?.contains('swhi-reduce-motion') === true
  );
}

/**
 * Dual-source reduced-motion hook combining:
 * 1. OS media query `(prefers-reduced-motion: reduce)`
 * 2. InupediaOS Settings / SDK DOM flag (`html[data-reduce-motion="true"]` or `.swhi-reduce-motion`)
 * 3. Optional explicit boolean prop override
 */
export function useEffectiveReduceMotion(override?: boolean): boolean {
  const [osReduced, setOsReduced] = React.useState<boolean>(() => readOsReduceMotion());
  const [domReduced, setDomReduced] = React.useState<boolean>(() => readDomReduceMotion());

  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateOs = () => setOsReduced(mq.matches);
    updateOs();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', updateOs);
      return () => mq.removeEventListener('change', updateOs);
    }
    if (typeof mq.addListener === 'function') {
      mq.addListener(updateOs);
      return () => mq.removeListener(updateOs);
    }
    return undefined;
  }, []);

  React.useEffect(() => {
    if (typeof document === 'undefined' || !document.documentElement) return;
    const root = document.documentElement;
    const updateDom = () => setDomReduced(readDomReduceMotion());
    updateDom();
    if (typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(updateDom);
    observer.observe(root, {
      attributes: true,
      attributeFilter: ['data-reduce-motion', 'class'],
    });
    return () => observer.disconnect();
  }, []);

  if (typeof override === 'boolean') return override;
  return osReduced || domReduced;
}

export interface SystemUIProviderProps {
  children: React.ReactNode;
  /** Render the shared Sonner toaster (default: true). */
  toaster?: boolean;
  /** Vertical top offset for the toaster (default: 68px, matches Production Management header). */
  toasterTopOffset?: number;
  /** Tooltip hover delay in ms (default: 240). */
  tooltipDelayDuration?: number;
  /** AnimateUI animation tempo multiplier (default: 0.8, matches Production Management DESIGN.md). */
  tempo?: number;
  /** Optional explicit reduced-motion override; omits to inherit OS + InupediaOS DOM flags. */
  reducedMotion?: boolean;
  /**
   * Render standalone fallback SystemContextMenuSurface when no parent Workspace Host RPC bridge
   * handled the right-click (default `true`; set `false` in `apps/system` where `<SystemContextMenuHost />` owns desktop rendering).
   * Native browser `contextmenu` suppression remains active regardless.
   */
  standaloneContextMenu?: boolean;
}

/**
 * Shared root provider for all InupediaOS apps (Production Management, Files, System, and future apps).
 * Provides dual-source reduced-motion synchronization into MotionConfig and AnimateUIProvider,
 * LazyMotion, TooltipProvider, ConfirmProvider, pointer-vs-keyboard focus ring tracking,
 * and Sonner Toaster in one consistent wrapper.
 */
export function SystemUIProvider({
  children,
  toaster = true,
  toasterTopOffset = 68,
  tooltipDelayDuration = 240,
  tempo = 0.8,
  reducedMotion,
  standaloneContextMenu = true,
}: SystemUIProviderProps) {
  const effectiveReduce = useEffectiveReduceMotion(reducedMotion);
  const reducedMotionMode = effectiveReduce ? 'always' : 'user';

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
    <MotionConfig reducedMotion={reducedMotionMode} transition={motionTransitions.feedback}>
      <AnimateUIProvider reducedMotion={reducedMotionMode} tempo={tempo}>
        <LazyMotion features={domMax}>
          <TooltipProvider delayDuration={tooltipDelayDuration}>
            <FeedbackDialogProvider>
              <ConfirmProvider>
                {children}
                <StandaloneContextMenuController enabled={standaloneContextMenu} />
                {toaster && (
                  <Toaster
                    position="top-center"
                    offset={{ top: toasterTopOffset }}
                    mobileOffset={{ top: Math.max(48, toasterTopOffset - 4), left: 12, right: 12 }}
                  />
                )}
              </ConfirmProvider>
            </FeedbackDialogProvider>
          </TooltipProvider>
        </LazyMotion>
      </AnimateUIProvider>
    </MotionConfig>
  );
}
