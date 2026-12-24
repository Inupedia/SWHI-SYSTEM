'use client';

import * as React from 'react';
import { cva } from 'class-variance-authority';
import { ChevronDown } from 'lucide-react';

import { cn } from '../lib/cn';
import { useLiquidGlassTheme } from '../lib/liquid-glass-surface';
import {
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
} from '#liquid-glass/glass-button-group';
import { Button } from './button';
import { useControlSize, type ControlSize } from './control-size';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from './dropdown-menu';

export const splitButtonVariants = cva('inline-flex shrink-0 items-stretch', {
  variants: {
    size: {
      md: 'h-(--control-height) rounded-full',
      lg: 'h-(--control-height-lg) rounded-full',
    },
  },
  defaultVariants: {
    size: 'md',
  },
});

export interface SplitButtonProps {
  /** Primary action content (icon + label). */
  children: React.ReactNode;
  /** Primary button click handler. */
  onClick?: React.MouseEventHandler<HTMLButtonElement>;
  /** Menu items rendered inside `DropdownMenuContent`. */
  menuContent: React.ReactNode;
  /** Shared visual variant for both primary button and dropdown trigger (default: `'default'`). */
  variant?: 'default' | 'outline' | 'secondary' | 'destructive';
  /** Explicit control height (`md` = 40px, `lg` = 48px); inherits `ControlSizeContext` when omitted. */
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
 * Unified Liquid Glass split button built on `bilalgursen/liquid-glass` `GlassButtonGroup`.
 * Both primary action and dropdown chevron share one seamless refracting glass body (`40px` / `48px`).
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
    const glass = useLiquidGlassTheme();
    const resolvedSize = useControlSize(size);
    const isPrimaryDisabled = disabled || Boolean(primaryDisabled);
    const isMenuDisabled = disabled || Boolean(menuDisabled);
    const isTinted = variant === 'default' || variant === 'destructive';
    const toneClass =
      variant === 'default'
        ? 'bg-primary text-primary-foreground'
        : variant === 'destructive'
          ? 'bg-destructive text-destructive-foreground'
          : 'text-foreground';

    if (glass.isSolid) {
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
                className={cn('h-full w-10 rounded-l-none border-l px-0 focus-visible:z-10', menuTriggerClassName)}
              >
                <ChevronDown className="size-4" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align={menuAlign} className={menuContentClassName}>
              {menuContent}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      );
    }

    return (
      <div
        ref={ref}
        data-slot="split-button"
        data-control-size={resolvedSize}
        data-testid={testId}
        className={cn(splitButtonVariants({ size: resolvedSize }), className)}
      >
        <GlassButtonGroup
          aria-label={menuAriaLabel}
          size={resolvedSize}
          material={isTinted ? 'tinted' : 'clear'}
          surface={glass.surface}
          disabled={disabled}
          className={cn(toneClass, 'h-full')}
        >
          <GlassButtonGroupItem
            disabled={isPrimaryDisabled}
            onClick={onClick}
            data-testid={primaryTestId}
            className={cn('gap-1.5 text-control font-medium', primaryClassName)}
          >
            {children}
          </GlassButtonGroupItem>
          <GlassButtonGroupSeparator />
          <DropdownMenu open={open} onOpenChange={onOpenChange}>
            <DropdownMenuTrigger asChild>
              <GlassButtonGroupItem
                disabled={isMenuDisabled}
                aria-label={menuAriaLabel}
                data-testid={menuTestId}
                className={cn('px-2.5', menuTriggerClassName)}
              >
                <ChevronDown className="size-4" aria-hidden="true" />
              </GlassButtonGroupItem>
            </DropdownMenuTrigger>
            <DropdownMenuContent align={menuAlign} className={menuContentClassName}>
              {menuContent}
            </DropdownMenuContent>
          </DropdownMenu>
        </GlassButtonGroup>
      </div>
    );
  }
);
SplitButton.displayName = 'SplitButton';
