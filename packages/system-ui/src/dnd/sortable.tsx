import * as React from 'react';
import { createPortal } from 'react-dom';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  defaultDropAnimationSideEffects,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
  type DropAnimation,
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
import { cn } from '../lib/cn';
import { useEffectiveReduceMotion } from '../provider';

export type SortableOrientation = 'horizontal' | 'vertical' | 'grid';

const SortableOverlayContext = React.createContext<boolean>(false);

const DEFAULT_DROP_ANIMATION: DropAnimation = {
  duration: 210,
  easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
  sideEffects: defaultDropAnimationSideEffects({
    styles: {
      active: {
        opacity: '0.4',
      },
    },
  }),
};

export interface SortableListProps {
  items: UniqueIdentifier[];
  orientation?: SortableOrientation;
  disabled?: boolean;
  activationDistance?: number;
  onDragStart?: (activeId: string) => void;
  onDragCancel?: () => void;
  onReorder: (nextIds: string[], activeId: string, overId: string) => void;
  /**
   * Optional lifted drag overlay renderer powered by `@dnd-kit/core`'s `DragOverlay`.
   * Renders with tactile lift (`scale: 1.035` + `shadow-float`) and smooth drop animation.
   */
  renderOverlay?: (activeId: string) => React.ReactNode;
  /** Extra classes on the lifted DragOverlay container. */
  overlayClassName?: string;
  /** Optional reduced-motion override; disables drop animation when active. */
  reduceMotion?: boolean;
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
  renderOverlay,
  overlayClassName,
  reduceMotion,
  children,
}: SortableListProps) {
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const reduced = useEffectiveReduceMotion(reduceMotion);
  const hasOverlay = typeof renderOverlay === 'function';

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: activationDistance },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragStart = (event: DragStartEvent) => {
    const id = String(event.active.id);
    setActiveId(id);
    onDragStart?.(id);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);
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

  const handleDragCancel = () => {
    setActiveId(null);
    onDragCancel?.();
  };

  return (
    <SortableOverlayContext.Provider value={hasOverlay}>
      <DndContext
        sensors={disabled ? undefined : sensors}
        collisionDetection={closestCenter}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <SortableContext
          items={items}
          strategy={STRATEGY_BY_ORIENTATION[orientation]}
          disabled={disabled}
        >
          {children}
        </SortableContext>
        {hasOverlay
          ? (() => {
              const overlayNode = (
                <DragOverlay dropAnimation={reduced ? null : DEFAULT_DROP_ANIMATION}>
                  {activeId ? (
                    <div
                      data-slot="sortable-drag-overlay"
                      className={cn(
                        'pointer-events-none origin-center scale-[1.035] shadow-float',
                        overlayClassName
                      )}
                    >
                      {renderOverlay(activeId)}
                    </div>
                  ) : null}
                </DragOverlay>
              );
              return typeof document !== 'undefined'
                ? createPortal(overlayNode, document.body)
                : overlayNode;
            })()
          : null}
      </DndContext>
    </SortableOverlayContext.Provider>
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
  const hasOverlay = React.useContext(SortableOverlayContext);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled,
  });

  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
    zIndex: isDragging ? 40 : undefined,
    opacity: isDragging ? (hasOverlay ? 0.35 : 0.88) : undefined,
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
