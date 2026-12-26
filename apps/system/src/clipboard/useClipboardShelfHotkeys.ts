import { useEffect, type RefObject } from 'react';
import { isOverlayOpen } from '@swhi/system-ui';
import type { ClipboardDisplayCard } from './clipboard-presentation';

export function useClipboardShelfHotkeys(input: {
  open: boolean;
  blockedByModal: boolean;
  query: string;
  visibleCards: readonly ClipboardDisplayCard[];
  selectedIndex: number;
  searchInputRef: RefObject<HTMLInputElement | null>;
  setQuery: (next: string) => void;
  setSelectedIndex: (updater: number | ((prev: number) => number)) => void;
  setPreviewItem: (item: ClipboardDisplayCard | null) => void;
  onCloseShelf: () => void;
  onActivatePaste: (card: ClipboardDisplayCard) => void;
}): void {
  const {
    open,
    blockedByModal,
    query,
    visibleCards,
    selectedIndex,
    searchInputRef,
    setQuery,
    setSelectedIndex,
    setPreviewItem,
    onCloseShelf,
    onActivatePaste,
  } = input;

  useEffect(() => {
    if (!open || blockedByModal) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || isOverlayOpen()) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      const inTextInput = Boolean(
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')
      );

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (query.trim().length > 0) {
          setQuery('');
          return;
        }
        onCloseShelf();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (visibleCards.length === 0) return;

      if (e.key === 'ArrowRight' && !inTextInput) {
        e.preventDefault();
        setSelectedIndex((idx) => Math.min(visibleCards.length - 1, idx + 1));
        return;
      }
      if (e.key === 'ArrowLeft' && !inTextInput) {
        e.preventDefault();
        setSelectedIndex((idx) => Math.max(0, idx - 1));
        return;
      }
      if (e.key === 'Enter' && (!inTextInput || target === searchInputRef.current)) {
        const current = visibleCards[selectedIndex];
        if (current) {
          e.preventDefault();
          onActivatePaste(current);
        }
        return;
      }
      if (e.key === ' ' && !inTextInput) {
        const current = visibleCards[selectedIndex];
        if (current) {
          e.preventDefault();
          setPreviewItem(current);
        }
        return;
      }
      if (!inTextInput && !e.altKey && /^[1-9]$/.test(e.key)) {
        const slot = Number.parseInt(e.key, 10) - 1;
        const picked = visibleCards[slot];
        if (picked) {
          e.preventDefault();
          setSelectedIndex(slot);
          onActivatePaste(picked);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    open,
    blockedByModal,
    query,
    visibleCards,
    selectedIndex,
    searchInputRef,
    setQuery,
    setSelectedIndex,
    setPreviewItem,
    onCloseShelf,
    onActivatePaste,
  ]);
}
