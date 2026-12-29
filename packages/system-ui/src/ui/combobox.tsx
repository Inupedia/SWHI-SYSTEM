'use client';

import * as React from 'react';
import { Combobox as ComboboxPrimitive } from '@base-ui/react/combobox';
import { Check, ChevronDown, X } from 'lucide-react';

import { cn } from '../lib/cn';
import { useControlSize, type ControlSize } from './control-size';
import { ScrollArea } from './scroll-area';

const Combobox = ComboboxPrimitive.Root;
const ComboboxValue = ComboboxPrimitive.Value;
const ComboboxCollection = ComboboxPrimitive.Collection;

function useComboboxAnchor<T extends HTMLElement = HTMLDivElement>() {
  return React.useRef<T | null>(null);
}

const INPUT_HEIGHT_BY_SIZE: Record<ControlSize, string> = {
  xs: 'h-(--control-height-xs) rounded-sm text-control',
  sm: 'h-(--control-height-sm) rounded-md text-control',
  default: 'h-(--control-height) rounded-md text-control',
};

const CHIPS_MIN_HEIGHT_BY_SIZE: Record<ControlSize, string> = {
  xs: 'min-h-(--control-height-xs) rounded-sm py-0.5',
  sm: 'min-h-(--control-height-sm) rounded-md py-1',
  default: 'min-h-(--control-height) rounded-md py-1.5',
};

export interface ComboboxInputProps
  extends Omit<React.ComponentPropsWithoutRef<typeof ComboboxPrimitive.Input>, 'className' | 'size'> {
  className?: string;
  inputClassName?: string;
  size?: ControlSize;
  showTrigger?: boolean;
  showClear?: boolean;
}

const ComboboxInput = React.forwardRef<HTMLInputElement, ComboboxInputProps>(
  (
    {
      className,
      inputClassName,
      size,
      disabled = false,
      showTrigger = true,
      showClear = false,
      ...props
    },
    ref
  ) => {
    const resolvedSize = useControlSize(size);
    return (
      <div
        data-slot="combobox-input-group"
        data-control-size={resolvedSize}
        data-disabled={disabled ? 'true' : undefined}
        className={cn(
          'relative flex w-full min-w-0 items-center border border-input bg-card px-2.5 transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/15',
          INPUT_HEIGHT_BY_SIZE[resolvedSize],
          disabled && 'cursor-not-allowed opacity-50',
          className
        )}
      >
        <ComboboxPrimitive.Input
          ref={ref}
          disabled={disabled}
          data-slot="combobox-input"
          className={cn(
            'h-full min-w-0 flex-1 bg-transparent text-control text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed',
            inputClassName
          )}
          {...props}
        />
        {showClear ? (
          <ComboboxPrimitive.Clear
            aria-label="清空选择"
            data-slot="combobox-clear"
            className="ml-1 inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-3.5" aria-hidden="true" />
          </ComboboxPrimitive.Clear>
        ) : null}
        {showTrigger ? (
          <ComboboxPrimitive.Trigger
            aria-label="展开选项"
            data-slot="combobox-trigger"
            className="ml-1 inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronDown className="size-4 opacity-60" aria-hidden="true" />
          </ComboboxPrimitive.Trigger>
        ) : null}
      </div>
    );
  }
);
ComboboxInput.displayName = 'ComboboxInput';

export interface ComboboxContentProps
  extends Omit<React.ComponentPropsWithoutRef<typeof ComboboxPrimitive.Popup>, 'className'> {
  className?: string;
  side?: React.ComponentPropsWithoutRef<typeof ComboboxPrimitive.Positioner>['side'];
  sideOffset?: number;
  align?: React.ComponentPropsWithoutRef<typeof ComboboxPrimitive.Positioner>['align'];
  alignOffset?: number;
  anchor?: React.ComponentPropsWithoutRef<typeof ComboboxPrimitive.Positioner>['anchor'];
}

const ComboboxContent = React.forwardRef<HTMLDivElement, ComboboxContentProps>(
  (
    {
      className,
      side = 'bottom',
      sideOffset = 6,
      align = 'start',
      alignOffset = 0,
      anchor,
      children,
      ...props
    },
    ref
  ) => (
    <ComboboxPrimitive.Portal>
      <ComboboxPrimitive.Positioner
        side={side}
        sideOffset={sideOffset}
        align={align}
        alignOffset={alignOffset}
        anchor={anchor}
        className="pointer-events-auto z-[var(--z-popover)] outline-none"
      >
        <ComboboxPrimitive.Popup
          ref={ref}
          data-slot="combobox-content"
          onWheel={(e) => {
            e.stopPropagation();
          }}
          className={cn(
            'macos-popover-glass pointer-events-auto relative flex max-h-72 w-[var(--anchor-width)] min-w-[12rem] flex-col overflow-hidden rounded-xl border border-border/80 text-popover-foreground shadow-float outline-none',
            className
          )}
          {...props}
        >
          {children}
        </ComboboxPrimitive.Popup>
      </ComboboxPrimitive.Positioner>
    </ComboboxPrimitive.Portal>
  )
);
ComboboxContent.displayName = 'ComboboxContent';

export interface ComboboxListProps
  extends Omit<React.ComponentPropsWithoutRef<typeof ComboboxPrimitive.List>, 'className'> {
  className?: string;
}

function ComboboxList({ className, ...props }: ComboboxListProps) {
  return (
    <ScrollArea
      showProgress={false}
      viewportProps={{
        className: 'max-h-60 overscroll-contain',
      }}
    >
      <ComboboxPrimitive.List
        data-slot="combobox-list"
        className={cn('space-y-0.5 p-1 outline-none', className)}
        {...props}
      />
    </ScrollArea>
  );
}

export interface ComboboxItemProps
  extends Omit<React.ComponentPropsWithoutRef<typeof ComboboxPrimitive.Item>, 'className'> {
  className?: string;
}

const ComboboxItem = React.forwardRef<HTMLDivElement, ComboboxItemProps>(
  ({ className, children, ...props }, ref) => (
    <ComboboxPrimitive.Item
      ref={ref}
      data-slot="combobox-item"
      className={cn(
        'relative flex w-full cursor-default select-none items-center gap-2 rounded-lg py-1.5 pl-2.5 pr-8 text-control outline-none transition-colors data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
        className
      )}
      {...props}
    >
      {children}
      <ComboboxPrimitive.ItemIndicator
        data-slot="combobox-item-indicator"
        className="pointer-events-none absolute right-2.5 flex size-4 items-center justify-center text-primary"
      >
        <Check className="size-4" aria-hidden="true" />
      </ComboboxPrimitive.ItemIndicator>
    </ComboboxPrimitive.Item>
  )
);
ComboboxItem.displayName = 'ComboboxItem';

function ComboboxGroup({
  className,
  ...props
}: Omit<React.ComponentPropsWithoutRef<typeof ComboboxPrimitive.Group>, 'className'> & {
  className?: string;
}) {
  return <ComboboxPrimitive.Group data-slot="combobox-group" className={cn('py-0.5', className)} {...props} />;
}

function ComboboxGroupLabel({
  className,
  ...props
}: Omit<React.ComponentPropsWithoutRef<typeof ComboboxPrimitive.GroupLabel>, 'className'> & {
  className?: string;
}) {
  return (
    <ComboboxPrimitive.GroupLabel
      data-slot="combobox-group-label"
      className={cn('px-2.5 py-1 text-caption font-medium text-muted-foreground', className)}
      {...props}
    />
  );
}

function ComboboxEmpty({
  className,
  ...props
}: Omit<React.ComponentPropsWithoutRef<typeof ComboboxPrimitive.Empty>, 'className'> & {
  className?: string;
}) {
  return (
    <ComboboxPrimitive.Empty
      data-slot="combobox-empty"
      className={cn('py-6 text-center text-supporting text-muted-foreground empty:hidden', className)}
      {...props}
    />
  );
}

function ComboboxStatus({
  className,
  ...props
}: Omit<React.ComponentPropsWithoutRef<typeof ComboboxPrimitive.Status>, 'className'> & {
  className?: string;
}) {
  return (
    <ComboboxPrimitive.Status
      data-slot="combobox-status"
      className={cn('px-2.5 py-1.5 text-caption text-muted-foreground empty:hidden', className)}
      {...props}
    />
  );
}

function ComboboxSeparator({
  className,
  ...props
}: Omit<React.ComponentPropsWithoutRef<typeof ComboboxPrimitive.Separator>, 'className'> & {
  className?: string;
}) {
  return (
    <ComboboxPrimitive.Separator
      data-slot="combobox-separator"
      className={cn('-mx-1 my-1 h-px bg-border/80', className)}
      {...props}
    />
  );
}

export interface ComboboxChipsProps
  extends Omit<React.ComponentPropsWithoutRef<typeof ComboboxPrimitive.Chips>, 'className'> {
  className?: string;
  size?: ControlSize;
}

const ComboboxChips = React.forwardRef<HTMLDivElement, ComboboxChipsProps>(
  ({ className, size, ...props }, ref) => {
    const resolvedSize = useControlSize(size);
    return (
      <ComboboxPrimitive.Chips
        ref={ref}
        data-slot="combobox-chips"
        data-control-size={resolvedSize}
        className={cn(
          'flex flex-wrap items-center gap-1.5 border border-input bg-card px-2.5 transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/15',
          CHIPS_MIN_HEIGHT_BY_SIZE[resolvedSize],
          className
        )}
        {...props}
      />
    );
  }
);
ComboboxChips.displayName = 'ComboboxChips';

export interface ComboboxChipProps
  extends Omit<React.ComponentPropsWithoutRef<typeof ComboboxPrimitive.Chip>, 'className'> {
  className?: string;
  showRemove?: boolean;
  removeLabel?: string;
}

function ComboboxChip({
  className,
  children,
  showRemove = true,
  removeLabel = '移除',
  ...props
}: ComboboxChipProps) {
  return (
    <ComboboxPrimitive.Chip
      data-slot="combobox-chip"
      className={cn(
        'inline-flex h-6 max-w-full items-center gap-1 rounded-full bg-secondary pl-2 pr-1 text-caption font-medium text-secondary-foreground outline-none focus-within:ring-2 focus-within:ring-ring',
        !showRemove && 'pr-2',
        className
      )}
      {...props}
    >
      <span className="truncate">{children}</span>
      {showRemove ? (
        <ComboboxPrimitive.ChipRemove
          aria-label={removeLabel}
          data-slot="combobox-chip-remove"
          className="inline-flex size-4 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted-foreground/20 hover:text-foreground"
        >
          <X className="size-3" aria-hidden="true" />
        </ComboboxPrimitive.ChipRemove>
      ) : null}
    </ComboboxPrimitive.Chip>
  );
}

const ComboboxChipsInput = React.forwardRef<
  HTMLInputElement,
  Omit<React.ComponentPropsWithoutRef<typeof ComboboxPrimitive.Input>, 'className'> & {
    className?: string;
  }
>(({ className, ...props }, ref) => (
  <ComboboxPrimitive.Input
    ref={ref}
    data-slot="combobox-chips-input"
    className={cn(
      'min-w-20 flex-1 bg-transparent py-0.5 text-control text-foreground outline-none placeholder:text-muted-foreground',
      className
    )}
    {...props}
  />
));
ComboboxChipsInput.displayName = 'ComboboxChipsInput';

const ComboboxTrigger = ComboboxPrimitive.Trigger;
const ComboboxClear = ComboboxPrimitive.Clear;

export {
  Combobox,
  ComboboxValue,
  ComboboxInput,
  ComboboxContent,
  ComboboxList,
  ComboboxItem,
  ComboboxGroup,
  ComboboxGroupLabel,
  ComboboxCollection,
  ComboboxEmpty,
  ComboboxStatus,
  ComboboxSeparator,
  ComboboxChips,
  ComboboxChip,
  ComboboxChipsInput,
  ComboboxTrigger,
  ComboboxClear,
  useComboboxAnchor,
};
