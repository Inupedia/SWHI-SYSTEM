'use client';

import * as React from 'react';
import { Combobox as ComboboxPrimitive } from '@base-ui/react/combobox';
import { Check, ChevronDown, X } from 'lucide-react';

import { cn } from '../lib/cn';
import { LiquidGlassPaneLayer } from '../lib/liquid-glass-surface';
import { useControlSize, type ControlSize } from './control-size';
import { ScrollArea } from './scroll-area';

const Combobox = ComboboxPrimitive.Root;
const ComboboxValue = ComboboxPrimitive.Value;
const ComboboxCollection = ComboboxPrimitive.Collection;

function useComboboxAnchor<T extends HTMLElement = HTMLDivElement>() {
  return React.useRef<T | null>(null);
}

const INPUT_HEIGHT_BY_SIZE: Record<ControlSize, string> = {
  md: 'h-(--control-height) rounded-full text-control',
  lg: 'h-(--control-height-lg) rounded-full text-control',
};

const CHIPS_MIN_HEIGHT_BY_SIZE: Record<ControlSize, string> = {
  md: 'min-h-(--control-height) rounded-2xl py-1.5',
  lg: 'min-h-(--control-height-lg) rounded-2xl py-2',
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
        data-glass-host=""
        data-slot="combobox-input-group"
        data-control-size={resolvedSize}
        data-disabled={disabled ? 'true' : undefined}
        className={cn(
          'relative isolate flex w-full min-w-0 items-center border border-input bg-card/80 px-3.5 shadow-soft transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20',
          INPUT_HEIGHT_BY_SIZE[resolvedSize],
          disabled && 'cursor-not-allowed opacity-50',
          className
        )}
      >
        <LiquidGlassPaneLayer kind="field" />
        <ComboboxPrimitive.Input
          ref={ref}
          disabled={disabled}
          data-slot="combobox-input"
          className={cn(
            'relative z-10 h-full min-w-0 flex-1 bg-transparent text-control text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed',
            inputClassName
          )}
          {...props}
        />
        {showClear ? (
          <ComboboxPrimitive.Clear
            aria-label="清空选择"
            data-slot="combobox-clear"
            className="relative z-10 ml-1 inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-3.5" aria-hidden="true" />
          </ComboboxPrimitive.Clear>
        ) : null}
        {showTrigger ? (
          <ComboboxPrimitive.Trigger
            aria-label="展开选项"
            data-slot="combobox-trigger"
            className="relative z-10 ml-1 inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
        className="z-[var(--z-popover)] outline-none"
      >
        <ComboboxPrimitive.Popup
          ref={ref}
          data-glass-host=""
          data-slot="combobox-content"
          className={cn(
            'macos-popover-glass relative isolate flex max-h-72 w-[var(--anchor-width)] min-w-[12rem] flex-col overflow-hidden rounded-3xl border border-border/80 text-popover-foreground shadow-float outline-none',
            className
          )}
          {...props}
        >
          <LiquidGlassPaneLayer kind="pane" />
          <div className="relative z-10 flex min-h-0 flex-1 flex-col">{children}</div>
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
    <ScrollArea className="max-h-64 flex-1">
      <ComboboxPrimitive.List
        data-slot="combobox-list"
        className={cn('space-y-0.5 p-1.5 outline-none', className)}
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
        'relative flex min-h-10 w-full cursor-pointer select-none items-center gap-2 rounded-2xl py-2 pl-3 pr-9 text-control outline-none transition-colors data-[highlighted]:bg-foreground/8 data-[highlighted]:text-foreground dark:data-[highlighted]:bg-white/12 data-[disabled]:pointer-events-none data-[disabled]:opacity-40',
        className
      )}
      {...props}
    >
      {children}
      <ComboboxPrimitive.ItemIndicator
        data-slot="combobox-item-indicator"
        className="pointer-events-none absolute right-3 flex size-4 items-center justify-center text-primary"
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
      className={cn('px-3 py-1 text-caption font-medium text-muted-foreground', className)}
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
      className={cn('px-3 py-1.5 text-caption text-muted-foreground empty:hidden', className)}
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
      className={cn('mx-2 my-1 h-px bg-border/70', className)}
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
  ({ className, size, children, ...props }, ref) => {
    const resolvedSize = useControlSize(size);
    return (
      <ComboboxPrimitive.Chips
        ref={ref}
        data-glass-host=""
        data-slot="combobox-chips"
        data-control-size={resolvedSize}
        className={cn(
          'relative isolate flex flex-wrap items-center gap-1.5 border border-input bg-card/80 px-3 shadow-soft transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20',
          CHIPS_MIN_HEIGHT_BY_SIZE[resolvedSize],
          className
        )}
        {...props}
      >
        <LiquidGlassPaneLayer kind="field" />
        <div className="relative z-10 flex flex-1 flex-wrap items-center gap-1.5">{children}</div>
      </ComboboxPrimitive.Chips>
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
        'inline-flex h-7 max-w-full items-center gap-1 rounded-full bg-secondary pl-2.5 pr-1.5 text-caption font-medium text-secondary-foreground outline-none focus-within:ring-2 focus-within:ring-ring',
        !showRemove && 'pr-2.5',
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
