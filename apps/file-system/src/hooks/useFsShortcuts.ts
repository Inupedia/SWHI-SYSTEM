import { useEffect } from 'react';
import type { FsBrowserState } from '../state/useFsBrowser';

export function useFsShortcuts(options: {
  browser: FsBrowserState;
  onQuickLook?: () => void;
  onRename?: () => void;
  onToggleSidebar?: () => void;
  /** Interim find until system Spotlight owns search (Ctrl/⌘+K). */
  onOpenPalette?: () => void;
  enabled?: boolean;
}) {
  const {
    browser,
    onQuickLook,
    onRename,
    onToggleSidebar,
    onOpenPalette,
    enabled = true,
  } = options;

  useEffect(() => {
    if (!enabled) return;

    let jumpBuffer = '';
    let jumpTimer: ReturnType<typeof setTimeout> | undefined;

    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const typing =
        tag === 'input' || tag === 'textarea' || target?.isContentEditable === true;

      if (event.key === 'F5' || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'r')) {
        event.preventDefault();
        void browser.loadDir(browser.currentParentId);
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        onOpenPalette?.();
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 't' && !event.shiftKey) {
        event.preventDefault();
        browser.openNewTab();
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'w') {
        event.preventDefault();
        if (browser.activeTabId) browser.closeTab(browser.activeTabId);
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 't') {
        event.preventDefault();
        browser.restoreClosedTab();
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key === 'Tab') {
        event.preventDefault();
        browser.cycleTab(event.shiftKey ? -1 : 1);
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'i') {
        event.preventDefault();
        browser.setInspectorOpen((v) => !v);
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'b') {
        event.preventDefault();
        onToggleSidebar?.();
        return;
      }

      if (event.key === 'F2') {
        event.preventDefault();
        onRename?.();
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a' && !typing) {
        event.preventDefault();
        browser.selectAllEntries();
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c' && !typing) {
        event.preventDefault();
        browser.copySelected();
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'x' && !typing) {
        event.preventDefault();
        browser.cutSelected();
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v' && !typing) {
        event.preventDefault();
        void browser.pasteClipboard();
        return;
      }

      if (
        (event.ctrlKey || event.metaKey) &&
        event.shiftKey &&
        event.key.toLowerCase() === 'a' &&
        !typing
      ) {
        event.preventDefault();
        browser.addSelectedToShelf();
        return;
      }

      /* Arke Alt+C / Alt+M — copy / move to other pane */
      if (event.altKey && !typing && event.key.toLowerCase() === 'c') {
        event.preventDefault();
        browser.copyToPeer();
        return;
      }
      if (event.altKey && !typing && event.key.toLowerCase() === 'm') {
        event.preventDefault();
        browser.moveToPeer();
        return;
      }

      if (event.key === 'F6') {
        event.preventDefault();
        document.getElementById('file-system-app')?.focus();
        return;
      }

      if (typing) return;

      if (event.key === 'Backspace' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        browser.goUp();
        return;
      }

      if (event.key === ' ' && !event.ctrlKey && !event.metaKey) {
        if (browser.selectionCount === 1 && browser.selectedEntry?.kind === 'file') {
          event.preventDefault();
          onQuickLook?.();
        }
        return;
      }

      if (event.altKey && event.key === 'ArrowLeft') {
        event.preventDefault();
        browser.goBack();
        return;
      }

      if (event.altKey && event.key === 'ArrowRight') {
        event.preventDefault();
        browser.goForward();
        return;
      }

      if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        jumpBuffer += event.key.toLowerCase();
        clearTimeout(jumpTimer);
        jumpTimer = setTimeout(() => {
          jumpBuffer = '';
        }, 600);
        const hit = browser.entries.find((e) => e.name.toLowerCase().startsWith(jumpBuffer));
        if (hit) browser.activateEntry(hit.id, 'replace');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      clearTimeout(jumpTimer);
    };
  }, [browser, enabled, onOpenPalette, onQuickLook, onRename, onToggleSidebar]);
}
