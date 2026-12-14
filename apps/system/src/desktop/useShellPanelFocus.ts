import { useEffect, type RefObject } from 'react';

/**
 * Move focus into a non-modal shell panel and return it to the opener on close
 * only when focus was still inside the panel (or dropped to body), avoiding
 * stealing focus from a window/dialog the user explicitly switched to.
 */
export function useShellPanelFocus(open: boolean, panelRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const rawPrevious = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previous = (() => {
      if (!rawPrevious || rawPrevious === document.body || rawPrevious === document.documentElement) {
        return null;
      }
      if (
        rawPrevious.tagName === 'INPUT' ||
        rawPrevious.tagName === 'TEXTAREA' ||
        rawPrevious.tagName === 'SELECT' ||
        rawPrevious.isContentEditable
      ) {
        return rawPrevious;
      }
      try {
        return rawPrevious.matches(':focus-visible') ? rawPrevious : null;
      } catch {
        return null;
      }
    })();
    const panel = panelRef.current;
    const frame = window.requestAnimationFrame(() => {
      panelRef.current?.focus({ preventScroll: true });
    });
    return () => {
      window.cancelAnimationFrame(frame);
      if (!previous?.isConnected) return;
      const active = document.activeElement;
      const shouldRestore =
        !active ||
        active === document.body ||
        active === document.documentElement ||
        (panel !== null && panel.contains(active));
      if (shouldRestore && !previous.closest('[inert]')) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [open, panelRef]);
}
