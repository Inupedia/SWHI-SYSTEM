import { useEffect, type RefObject } from 'react';
import {
  OPEN_MODAL_OVERLAY_SELECTOR,
  OPEN_OVERLAY_SELECTOR,
  isOverlayOpen,
} from '@swhi/system-ui';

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

/**
 * Dismisses a non-modal shell panel on outside click or Escape while ignoring
 * menubar triggers (and optionally active modal dialogs opened from the panel).
 */
export function useShellPanelDismiss(
  open: boolean,
  panelRef: RefObject<HTMLElement | null>,
  onDismiss: () => void,
  options?: { ignoreModalDialogs?: boolean; disableEscape?: boolean }
) {
  const ignoreModalDialogs = options?.ignoreModalDialogs ?? false;
  const disableEscape = options?.disableEscape ?? false;
  useEffect(() => {
    if (!open) return;
    const menuIgnore = '[data-overlay-trigger], [role="menu"][data-state="open"], [data-slot="system-context-menu"]';
    const ignoreSelector = ignoreModalDialogs
      ? `${menuIgnore}, ${OPEN_MODAL_OVERLAY_SELECTOR}, ${OPEN_OVERLAY_SELECTOR}, [role="alertdialog"], [role="dialog"], [role="menu"]`
      : menuIgnore;
    const onDown = (e: MouseEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest(ignoreSelector)) return;
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onDismiss();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (disableEscape || e.key !== 'Escape') return;
      if (isOverlayOpen({ includeMenus: true })) {
        return;
      }
      if (ignoreModalDialogs && isOverlayOpen()) {
        return;
      }
      onDismiss();
    };
    const t = window.setTimeout(() => document.addEventListener('mousedown', onDown), 0);
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, panelRef, onDismiss, ignoreModalDialogs, disableEscape]);
}
