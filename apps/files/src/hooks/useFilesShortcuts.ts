import { useEffect, useRef } from 'react';
import type { FileNode } from '@swhi/system-contracts';
import type { LocalEntry } from '../local-fs';
import type { FileClipboard } from '../features/file-operations/useFileOperations';
import type { FileDestination } from '../features/file-operations/DestinationDialog';
import type { Directory } from '../features/navigator/useFilesNavigation';

export interface UseFilesShortcutsOptions {
  disabled: boolean;
  section: Directory;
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
  onCopyOrCut: (items: FileNode[], mode: FileClipboard['mode']) => void;
  onPaste: (clipboard: FileClipboard, destination: FileDestination) => void | Promise<void>;
  onToggleSelection: (id: string, ordered: string[], extend: boolean, additive: boolean) => void;
  onOpenLocal: (entry: LocalEntry, mode: 'quick' | 'document') => void;
  onOpenRemote: (node: FileNode, mode: 'quick' | 'document') => void;
  onTrash: (items: FileNode[]) => void | Promise<void>;
}

export function useFilesShortcuts(options: UseFilesShortcutsOptions) {
  const latest = useRef(options);
  latest.current = options;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const state = latest.current;
      if (event.defaultPrevented || event.isComposing || state.disabled) return;
      if ((event.target as HTMLElement | null)?.closest('input, textarea, select, button, [contenteditable="true"]')) return;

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

      const local = state.section.kind === 'local';
      const shown = local ? state.localVisibleEntries : state.nodes;
      const index = shown.findIndex((item) => item.id === state.selectedId);
      if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && shown.length) {
        event.preventDefault();
        const next = shown[Math.min(shown.length - 1, Math.max(0, index + (event.key === 'ArrowDown' ? 1 : -1)))]!;
        state.onToggleSelection(next.id, shown.map((item) => item.id), event.shiftKey, false);
      } else if ((event.key === ' ' || event.key === 'Enter') && index >= 0) {
        const item = shown[index]!;
        if (event.key === ' ' && item.kind === 'folder') return;
        event.preventDefault();
        const mode = event.key === 'Enter' ? 'document' : 'quick';
        if (local) state.onOpenLocal(item as LocalEntry, mode);
        else state.onOpenRemote(item as FileNode, mode);
      } else if (event.key === 'Delete' && state.selectedNodes.length) {
        event.preventDefault();
        void state.onTrash(state.selectedNodes);
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
