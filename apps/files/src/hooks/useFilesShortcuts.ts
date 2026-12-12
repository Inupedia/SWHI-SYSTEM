import { useEffect, useRef } from 'react';
import type { FileNode } from '@swhi/system-contracts';
import type { LocalEntry } from '../local-fs';
import type { FileClipboard } from '../features/file-operations/useFileOperations';
import type { FileDestination } from '../features/file-operations/DestinationDialog';
import type { Directory } from '../features/navigator/useFilesNavigation';

export interface UseFilesShortcutsOptions {
  disabled: boolean;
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
  onOpenLocal: (entry: LocalEntry, mode: 'quick' | 'document') => void;
  onOpenRemote: (node: FileNode, mode: 'quick' | 'document') => void;
  onTrash: (items: FileNode[]) => void | Promise<void>;
  onPurge: (items: FileNode[]) => void;
}

export function useFilesShortcuts(options: UseFilesShortcutsOptions) {
  const latest = useRef(options);
  latest.current = options;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const state = latest.current;
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || state.disabled) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (
        document.querySelector(
          '[role="menu"][data-state="open"], [role="listbox"][data-state="open"], [role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]'
        )
      ) {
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
          event.preventDefault();
          void state.onSelectAll();
        } else if (key === 'c' || key === 'x') {
          const textSelection = window.getSelection()?.toString();
          if (textSelection && textSelection.trim().length > 0) return;
          if (state.selectedNodes.length) {
            event.preventDefault();
            state.onCopyOrCut(state.selectedNodes, key === 'c' ? 'copy' : 'move');
          }
        } else if (key === 'v' && state.clipboard && state.currentDestination && state.canWriteHere) {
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
      const index = shown.findIndex((item) => item.id === state.selectedId);
      const isGrid = !local && state.viewMode === 'grid';
      const cols = Math.max(1, state.gridColumns);

      if (
        shown.length &&
        (event.key === 'ArrowDown' ||
          event.key === 'ArrowUp' ||
          (isGrid && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')))
      ) {
        event.preventDefault();
        let nextIndex: number;
        if (index < 0) {
          nextIndex = event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? shown.length - 1 : 0;
        } else if (event.key === 'ArrowDown') {
          nextIndex = Math.min(shown.length - 1, index + (isGrid ? cols : 1));
        } else if (event.key === 'ArrowUp') {
          nextIndex = Math.max(0, index - (isGrid ? cols : 1));
        } else if (event.key === 'ArrowRight') {
          nextIndex = Math.min(shown.length - 1, index + 1);
        } else {
          nextIndex = Math.max(0, index - 1);
        }
        const next = shown[nextIndex]!;
        state.onToggleSelection(next.id, shown.map((item) => item.id), event.shiftKey, false);
        return;
      }

      if ((event.key === ' ' || event.key === 'Enter') && !event.shiftKey && !event.altKey && index >= 0) {
        if (target?.closest('button, a, [role="button"], [role="tab"]')) return;
        const item = shown[index]!;
        event.preventDefault();
        if (event.key === ' ' && item.kind === 'folder') return;
        const mode = event.key === 'Enter' ? 'document' : 'quick';
        if (local) state.onOpenLocal(item as LocalEntry, mode);
        else state.onOpenRemote(item as FileNode, mode);
        return;
      }

      if (event.key === 'Delete' && state.selectedNodes.length) {
        event.preventDefault();
        if (state.section.kind === 'smart' && state.section.view === 'trash') {
          const purgeable = state.selectedNodes.filter((n) => n.capabilities.includes('purge'));
          if (purgeable.length) state.onPurge(purgeable);
        } else {
          const trashable = state.selectedNodes.filter((n) => n.capabilities.includes('trash'));
          if (trashable.length) void state.onTrash(trashable);
        }
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
