import { useRef, type DragEvent } from 'react';
import type { FileNode } from '@swhi/system-contracts';
import type { FileDestination } from '../file-operations/DestinationDialog';

const fileDragType = 'application/x-swhi-files-nodes';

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

export function useFileDrag(move: (items: FileNode[], destination: FileDestination) => void) {
  const activeDrag = useRef<{ sourceId: string; items: FileNode[] } | null>(null);

  const start = (event: DragEvent, source: FileNode, selection: FileNode[]) => {
    const items = selection.filter((node) => node.capabilities.includes('move'));
    if (!items.length) {
      event.preventDefault();
      return false;
    }
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData(fileDragType, source.id);
    activeDrag.current = { sourceId: source.id, items };
    return true;
  };

  const end = () => { activeDrag.current = null; };

  const dropHandlers = (destination: FileDestination, parentPath?: string) => ({
    onDragOver: (event: DragEvent) => {
      const drag = activeDrag.current;
      if (!drag || !event.dataTransfer.types.includes(fileDragType)) return;
      if (!canDropItemsAt(drag.items, destination, parentPath)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
    },
    onDrop: (event: DragEvent) => {
      const drag = activeDrag.current;
      if (!drag || event.dataTransfer.getData(fileDragType) !== drag.sourceId) return;
      event.preventDefault();
      event.stopPropagation();
      end();
      const items = filterDropCandidates(drag.items, destination, parentPath);
      if (items.length) move(items, destination);
    },
  });

  return { start, end, dropHandlers };
}
