import * as React from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  horizontalListSortingStrategy,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

export type SortableOrientation = 'horizontal' | 'vertical' | 'grid';

export interface SortableListProps {
  items: UniqueIdentifier[];
  orientation?: SortableOrientation;
  disabled?: boolean;
  activationDistance?: number;
  onDragStart?: (activeId: string) => void;
  onDragCancel?: () => void;
  onReorder: (nextIds: string[], activeId: string, overId: string) => void;
  children: React.ReactNode;
}

const STRATEGY_BY_ORIENTATION = {
  horizontal: horizontalListSortingStrategy,
  vertical: verticalListSortingStrategy,
  grid: rectSortingStrategy,
} as const;

/**
 * Shared accessible drag-to-reorder wrapper encapsulating @dnd-kit inside @swhi/system-ui.
 * Activation distance prevents accidental drags on normal clicks.
 */
export function SortableList({
  items,
  orientation = 'horizontal',
  disabled = false,
  activationDistance = 7,
  onDragStart,
  onDragCancel,
  onReorder,
  children,
}: SortableListProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: activationDistance },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragStart = (event: DragStartEvent) => {
    onDragStart?.(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) {
      onDragCancel?.();
      return;
    }
    const oldIndex = items.findIndex((id) => String(id) === String(active.id));
    const newIndex = items.findIndex((id) => String(id) === String(over.id));
    if (oldIndex < 0 || newIndex < 0) {
      onDragCancel?.();
      return;
    }
    const next = arrayMove(
      items.map((id) => String(id)),
      oldIndex,
      newIndex
    );
    onReorder(next, String(active.id), String(over.id));
  };

  return (
    <DndContext
      sensors={disabled ? undefined : sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => onDragCancel?.()}
    >
      <SortableContext
        items={items}
        strategy={STRATEGY_BY_ORIENTATION[orientation]}
        disabled={disabled}
      >
        {children}
      </SortableContext>
    </DndContext>
  );
}

export interface SortableItemRenderState {
  setNodeRef: (node: HTMLElement | null) => void;
  attributes: ReturnType<typeof useSortable>['attributes'];
  listeners: ReturnType<typeof useSortable>['listeners'];
  style: React.CSSProperties;
  isDragging: boolean;
}

export interface SortableItemProps {
  id: UniqueIdentifier;
  disabled?: boolean;
  children: (state: SortableItemRenderState) => React.ReactNode;
}

export function SortableItem({ id, disabled = false, children }: SortableItemProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled,
  });

  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
    zIndex: isDragging ? 40 : undefined,
    opacity: isDragging ? 0.88 : undefined,
  };

  return (
    <>
      {children({
        setNodeRef,
        attributes,
        listeners,
        style,
        isDragging,
      })}
    </>
  );
}

export { arrayMove };
