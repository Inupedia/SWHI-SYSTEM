import * as React from 'react';
import { cva } from 'class-variance-authority';
import { ChevronDown } from 'lucide-react';

import { cn } from '../lib/cn';
import { Button } from './button';
import { useControlSize, type ControlSize } from './control-size';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from './dropdown-menu';

export const splitButtonVariants = cva('inline-flex shrink-0 items-stretch', {
  variants: {
    size: {
      default: 'h-(--control-height) rounded-md',
      sm: 'h-(--control-height-sm) rounded-md',
      xs: 'h-(--control-height-xs) rounded-sm',
    },
  },
  defaultVariants: {
    size: 'default',
  },
});

const SEAM_CLASSES: Record<'default' | 'outline' | 'secondary' | 'destructive', string> = {
  default: 'border-l border-primary-foreground/25',
  destructive: 'border-l border-destructive-foreground/25',
  outline: '-ml-px',
  secondary: 'border-l border-border',
};

const TRIGGER_WIDTH_CLASSES: Record<ControlSize, string> = {
  xs: 'w-7',
  sm: 'w-8',
  default: 'w-9',
};

export interface SplitButtonProps {
  /** Primary action content (icon + label). */
  children: React.ReactNode;
  /** Primary button click handler. */
  onClick?: React.MouseEventHandler<HTMLButtonElement>;
  /** Menu items rendered inside `DropdownMenuContent`. */
  menuContent: React.ReactNode;
  /** Shared visual variant for both primary button and dropdown trigger (default: `'default'`). */
  variant?: 'default' | 'outline' | 'secondary' | 'destructive';
  /** Explicit control height; inherits `ControlSizeContext` when omitted. */
  size?: ControlSize;
  /** Disables both primary action and dropdown trigger. */
  disabled?: boolean;
  /** Disables only the primary action button. */
  primaryDisabled?: boolean;
  /** Disables only the dropdown trigger button. */
  menuDisabled?: boolean;
  /** Accessible label for the dropdown trigger (default: `'更多选项'`). */
  menuAriaLabel?: string;
  /** Dropdown menu horizontal alignment (default: `'end'`). */
  menuAlign?: 'start' | 'center' | 'end';
  /** Extra classes on `DropdownMenuContent`. */
  menuContentClassName?: string;
  /** Test ID on the outer split-button group. */
  testId?: string;
  /** Test ID on the primary action button. */
  primaryTestId?: string;
  /** Test ID on the dropdown trigger button. */
  menuTestId?: string;
  /** Extra classes on the outer wrapper. */
  className?: string;
  /** Extra classes on the primary action button. */
  primaryClassName?: string;
  /** Extra classes on the dropdown trigger button. */
  menuTriggerClassName?: string;
  /** Controlled dropdown open state. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/**
 * Seamless primary action + dropdown menu trigger group obeying `@swhi/system-ui`
 * `ControlSize` (`32px / 36px / 40px`) and inheriting `ControlSizeContext`.
 */
export const SplitButton = React.forwardRef<HTMLDivElement, SplitButtonProps>(
  (
    {
      children,
      onClick,
      menuContent,
      variant = 'default',
      size,
      disabled = false,
      primaryDisabled,
      menuDisabled,
      menuAriaLabel = '更多选项',
      menuAlign = 'end',
      menuContentClassName,
      testId,
      primaryTestId,
      menuTestId,
      className,
      primaryClassName,
      menuTriggerClassName,
      open,
      onOpenChange,
    },
    ref
  ) => {
    const resolvedSize = useControlSize(size);
    const isPrimaryDisabled = disabled || Boolean(primaryDisabled);
    const isMenuDisabled = disabled || Boolean(menuDisabled);

    return (
      <div
        ref={ref}
        role="group"
        data-slot="split-button"
        data-control-size={resolvedSize}
        data-testid={testId}
        className={cn(splitButtonVariants({ size: resolvedSize }), className)}
      >
        <Button
          type="button"
          variant={variant}
          size={resolvedSize}
          disabled={isPrimaryDisabled}
          onClick={onClick}
          data-testid={primaryTestId}
          className={cn('h-full rounded-r-none focus-visible:z-10', primaryClassName)}
        >
          {children}
        </Button>
        <DropdownMenu open={open} onOpenChange={onOpenChange}>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant={variant}
              size={resolvedSize}
              disabled={isMenuDisabled}
              aria-label={menuAriaLabel}
              data-testid={menuTestId}
              className={cn(
                'h-full rounded-l-none px-0 focus-visible:z-10',
                TRIGGER_WIDTH_CLASSES[resolvedSize],
                SEAM_CLASSES[variant],
                menuTriggerClassName
              )}
            >
              <ChevronDown className="size-3.5" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align={menuAlign} className={menuContentClassName}>
            {menuContent}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    );
  }
);
SplitButton.displayName = 'SplitButton';
