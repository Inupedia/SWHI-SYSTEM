import { useEffect, useRef, useState, type DragEvent } from 'react';
import type { FileClipboardEntry, FileNode } from '@swhi/system-contracts';
import type { ActiveClipboardDrag } from '@swhi/system-sdk';
import {
  extractDroppedClipboardEntries,
  isClipboardFileDragEvent,
} from '../file-operations/clipboardFileDrop';
import type { FileDestination } from '../file-operations/DestinationDialog';

const fileDragType = 'application/x-swhi-files-nodes';

export interface FileDropHandlers {
  onDragOver: (event: DragEvent) => void;
  onDragLeave?: (event: DragEvent) => void;
  onDrop: (event: DragEvent) => void;
  'data-drop-target'?: 'true';
}

function destinationKey(destination: FileDestination): string {
  return `${destination.locationId}:${destination.parentId ?? '__root__'}`;
}

export function filterDropCandidates(
  items: FileNode[],
  destination: FileDestination,
  parentPath?: string
): FileNode[] {
  return items.filter(
    (item) =>
      item.id !== destination.parentId &&
      (item.locationId !== destination.locationId ||
        (item.parentId !== destination.parentId && !parentPath?.startsWith(`${item.virtualPath}/`)))
  );
}

export function canDropItemsAt(
  items: FileNode[],
  destination: FileDestination,
  parentPath?: string
): boolean {
  return filterDropCandidates(items, destination, parentPath).some(
    (item) => item.locationId === destination.locationId || item.capabilities.includes('relocate')
  );
}

export interface ClipboardFolderDropSupport {
  activeClipboardDrag: ActiveClipboardDrag | null;
  canWriteDestination?: (destination: FileDestination) => boolean;
  onCopyEntries: (entries: readonly FileClipboardEntry[], destination: FileDestination) => void;
}

export function useFileDrag(
  move: (items: FileNode[], destination: FileDestination) => void,
  clipboardSupport?: ClipboardFolderDropSupport
) {
  const activeDrag = useRef<{ sourceId: string; items: FileNode[] } | null>(null);
  const [activeDropKey, setActiveDropKey] = useState<string | null>(null);

  useEffect(() => {
    if (!clipboardSupport?.activeClipboardDrag) {
      setActiveDropKey((cur) => (activeDrag.current ? cur : null));
    }
  }, [clipboardSupport?.activeClipboardDrag]);

  useEffect(() => {
    if (!activeDropKey) return;
    const clearDropKey = () => setActiveDropKey(null);
    window.addEventListener('dragend', clearDropKey, { capture: true });
    window.addEventListener('drop', clearDropKey, { capture: true });
    return () => {
      window.removeEventListener('dragend', clearDropKey, { capture: true });
      window.removeEventListener('drop', clearDropKey, { capture: true });
    };
  }, [activeDropKey]);

  const start = (event: DragEvent, source: FileNode, selection: FileNode[]) => {
    const items = selection.filter((node) => node.capabilities.includes('move'));
    if (!items.length) {
      event.preventDefault();
      return false;
    }
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData(fileDragType, source.id);
    activeDrag.current = { sourceId: source.id, items };
    setActiveDropKey(null);
    return true;
  };

  const end = () => {
    activeDrag.current = null;
    setActiveDropKey(null);
  };

  const dropHandlers = (destination: FileDestination, parentPath?: string): FileDropHandlers => {
    const key = destinationKey(destination);
    return {
      'data-drop-target': activeDropKey === key ? 'true' : undefined,
      onDragOver: (event: DragEvent) => {
        const drag = activeDrag.current;
        if (drag && event.dataTransfer.types.includes(fileDragType)) {
          if (!canDropItemsAt(drag.items, destination, parentPath)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          setActiveDropKey((current) => (current === key ? current : key));
          return;
        }
        if (
          clipboardSupport &&
          isClipboardFileDragEvent(event.dataTransfer, clipboardSupport.activeClipboardDrag) &&
          (clipboardSupport.canWriteDestination
            ? clipboardSupport.canWriteDestination(destination)
            : true)
        ) {
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = 'copy';
          setActiveDropKey((current) => (current === key ? current : key));
        }
      },
      onDragLeave: (event: DragEvent) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        setActiveDropKey((current) => (current === key ? null : current));
      },
      onDrop: (event: DragEvent) => {
        const drag = activeDrag.current;
        if (drag && event.dataTransfer.getData(fileDragType) === drag.sourceId) {
          event.preventDefault();
          event.stopPropagation();
          end();
          const items = filterDropCandidates(drag.items, destination, parentPath);
          if (items.length) move(items, destination);
          return;
        }
        if (clipboardSupport) {
          const entries = extractDroppedClipboardEntries(
            event.dataTransfer,
            clipboardSupport.activeClipboardDrag
          );
          if (
            entries &&
            entries.length > 0 &&
            (clipboardSupport.canWriteDestination
              ? clipboardSupport.canWriteDestination(destination)
              : true)
          ) {
            event.preventDefault();
            event.stopPropagation();
            end();
            clipboardSupport.onCopyEntries(entries, destination);
          }
        }
      },
    };
  };

  return { start, end, dropHandlers };
}
