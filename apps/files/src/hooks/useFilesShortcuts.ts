import { useEffect, useRef } from 'react';
import type { FileNode } from '@swhi/system-contracts';
import type { LocalEntry } from '../local-fs';
import type { FileClipboard } from '../features/file-operations/useFileOperations';
import type { FileDestination } from '../features/file-operations/DestinationDialog';
import type { Directory } from '../features/navigator/useFilesNavigation';

export interface UseFilesShortcutsOptions {
  disabled: boolean;
  pickerMode?: boolean;
  section: Directory;
  viewMode: 'list' | 'grid' | 'split';
  gridColumns: number;
  nodes: FileNode[];
  localVisibleEntries: LocalEntry[];
  selectedId: string | null;
  selectedNodes: FileNode[];
  clipboard: FileClipboard | null;
  currentDestination: FileDestination | null;
  canWriteHere: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  onStepNavigation: (direction: -1 | 1) => void;
  onSelectAll: () => void | Promise<void>;
  onClearSelection: () => void;
  onCopyOrCut: (items: FileNode[], mode: FileClipboard['mode']) => void;
  onPaste: (clipboard: FileClipboard, destination: FileDestination) => void | Promise<unknown>;
  onToggleSelection: (id: string, ordered: string[], extend: boolean, additive: boolean) => void;
  onKeyboardNavigate?: (id: string) => void;
  onOpenLocal: (entry: LocalEntry, mode: 'quick' | 'document') => void;
  onOpenRemote: (node: FileNode, mode: 'quick' | 'document') => void;
  onTrash: (items: FileNode[]) => void | Promise<void>;
  onPurge: (items: FileNode[]) => void;
}

const EDITABLE_SELECTOR =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="searchbox"], [role="combobox"]';
const OPEN_OVERLAY_SELECTOR =
  '[role="menu"][data-state="open"], [role="listbox"][data-state="open"], [role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"], dialog[open]';
const DIALOG_CONTAINER_SELECTOR = '[role="dialog"], [role="alertdialog"], dialog[open]';
const INTERACTIVE_ACTIVATION_SELECTOR =
  'button, a, summary, [role="button"], [role="tab"], [role="radio"], [role="menuitem"], [role="combobox"], [role="checkbox"], [role="switch"], [role="slider"]';
const ARROW_OWNING_WIDGET_SELECTOR =
  '[role="radiogroup"], [role="tablist"], [role="menu"], [role="menubar"], [role="slider"]';
const BROWSER_SCOPE_SELECTOR = '[data-files-browser="true"], [data-file-item="true"], [data-local-item="true"]';

export function resolveRovingTabStopId(
  items: ReadonlyArray<{ id: string }>,
  activeId: string | null | undefined
): string | null {
  if (items.length === 0) return null;
  if (activeId && items.some((item) => item.id === activeId)) {
    return activeId;
  }
  return items[0]!.id;
}

function getFocusedNodeId(target: HTMLElement | null): string | null {
  const item = target?.closest?.('[data-node-id]') as HTMLElement | null | undefined;
  return item?.getAttribute?.('data-node-id') ?? null;
}

function isTargetInBrowserOrNeutral(target: HTMLElement | null): boolean {
  if (!target) return true;
  if (target.closest?.(BROWSER_SCOPE_SELECTOR)) return true;
  if (typeof document !== 'undefined') {
    if (target === document.body || target === document.documentElement) return true;
  }
  return target.id === 'main';
}

export function handleFilesShortcutKeyDown(
  event: Pick<
    KeyboardEvent,
    'defaultPrevented' | 'isComposing' | 'keyCode' | 'key' | 'altKey' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'target' | 'preventDefault'
  >,
  state: UseFilesShortcutsOptions
): void {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || state.disabled) return;
  const target = (event.target as HTMLElement | null) ?? null;
  if (
    target?.isContentEditable ||
    target?.closest?.(EDITABLE_SELECTOR) ||
    target?.closest?.(DIALOG_CONTAINER_SELECTOR)
  ) {
    return;
  }
  if (typeof document !== 'undefined' && document.querySelector?.(OPEN_OVERLAY_SELECTOR)) {
    return;
  }

  if (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
    const back = event.key === 'ArrowLeft';
    if (back ? state.canGoBack : state.canGoForward) {
      event.preventDefault();
      state.onStepNavigation(back ? -1 : 1);
    }
    return;
  }

  if (event.metaKey || event.ctrlKey) {
    const key = event.key.toLowerCase();
    if (key === 'a') {
      if (state.pickerMode) return;
      event.preventDefault();
      void state.onSelectAll();
    } else if (key === 'c' || key === 'x') {
      if (state.pickerMode) return;
      const textSelection = typeof window !== 'undefined' ? window.getSelection?.()?.toString() : '';
      if (textSelection && textSelection.trim().length > 0) return;
      if (state.selectedNodes.length) {
        event.preventDefault();
        state.onCopyOrCut(state.selectedNodes, key === 'c' ? 'copy' : 'move');
      }
    } else if (key === 'v' && !state.pickerMode && state.clipboard && state.currentDestination && state.canWriteHere) {
      event.preventDefault();
      void state.onPaste(state.clipboard, state.currentDestination);
    }
    return;
  }

  if (event.key === 'Escape') {
    if (state.selectedId || state.selectedNodes.length) {
      event.preventDefault();
      state.onClearSelection();
    }
    return;
  }

  const local = state.section.kind === 'local';
  const shown = local ? state.localVisibleEntries : state.nodes;
  const selectedIndex = shown.findIndex((item) => item.id === state.selectedId);
  const focusedNodeId = getFocusedNodeId(target);
  const focusedIndex = focusedNodeId ? shown.findIndex((item) => item.id === focusedNodeId) : -1;
  const isGrid = !local && state.viewMode === 'grid';
  const cols = Math.max(1, state.gridColumns);

  const isArrowNavKey =
    event.key === 'ArrowDown' ||
    event.key === 'ArrowUp' ||
    (isGrid && (event.key === 'ArrowLeft' || event.key === 'ArrowRight'));
  const isBoundaryNavKey =
    (event.key === 'Home' || event.key === 'End') && Boolean(target?.closest?.(BROWSER_SCOPE_SELECTOR));

  if (shown.length && (isArrowNavKey || isBoundaryNavKey)) {
    if (target?.closest?.(ARROW_OWNING_WIDGET_SELECTOR)) return;
    if (!isTargetInBrowserOrNeutral(target)) return;
    event.preventDefault();

    const baseIndex = selectedIndex >= 0 ? selectedIndex : focusedIndex;
    let nextIndex: number;
    if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = shown.length - 1;
    } else if (baseIndex < 0) {
      nextIndex = event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? shown.length - 1 : 0;
    } else if (event.key === 'ArrowDown') {
      nextIndex = Math.min(shown.length - 1, baseIndex + (isGrid ? cols : 1));
    } else if (event.key === 'ArrowUp') {
      nextIndex = Math.max(0, baseIndex - (isGrid ? cols : 1));
    } else if (event.key === 'ArrowRight') {
      nextIndex = Math.min(shown.length - 1, baseIndex + 1);
    } else {
      nextIndex = Math.max(0, baseIndex - 1);
    }

    const next = shown[nextIndex]!;
    state.onToggleSelection(next.id, shown.map((item) => item.id), event.shiftKey, false);
    state.onKeyboardNavigate?.(next.id);
    return;
  }

  if ((event.key === ' ' || event.key === 'Enter') && !event.shiftKey && !event.altKey) {
    if (target?.closest?.(INTERACTIVE_ACTIVATION_SELECTOR)) return;
    if (!isTargetInBrowserOrNeutral(target)) return;

    const targetIndex = focusedIndex >= 0 ? focusedIndex : selectedIndex;
    if (targetIndex < 0) return;

    const item = shown[targetIndex]!;
    event.preventDefault();
    if (event.key === ' ' && item.kind === 'folder') return;
    const mode = event.key === 'Enter' ? 'document' : 'quick';
    if (local) state.onOpenLocal(item as LocalEntry, mode);
    else state.onOpenRemote(item as FileNode, mode);
    return;
  }

  if (event.key === 'Delete' && state.selectedNodes.length) {
    if (state.pickerMode) return;
    if (target?.closest?.(INTERACTIVE_ACTIVATION_SELECTOR)) return;
    if (!isTargetInBrowserOrNeutral(target)) return;
    event.preventDefault();
    if (state.section.kind === 'smart' && state.section.view === 'trash') {
      const purgeable = state.selectedNodes.filter((n) => n.capabilities.includes('purge'));
      if (purgeable.length) state.onPurge(purgeable);
    } else {
      const trashable = state.selectedNodes.filter((n) => n.capabilities.includes('trash'));
      if (trashable.length) void state.onTrash(trashable);
    }
  }
}

export function useFilesShortcuts(options: UseFilesShortcutsOptions) {
  const latest = useRef(options);
  latest.current = options;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      handleFilesShortcutKeyDown(event, latest.current);
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
