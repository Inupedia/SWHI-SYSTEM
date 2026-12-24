'use client';

import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '../lib/cn';
import { useLiquidGlassTheme } from '../lib/liquid-glass-surface';
import { GlassButton, type GlassButtonSize } from '#liquid-glass/glass-button';
import { ControlSizeContext, useControlSize, type ControlSize } from './control-size';
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-control font-medium focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground shadow-soft hover:bg-primary-hover',
        destructive:
          'bg-destructive text-destructive-foreground shadow-soft hover:bg-destructive/90',
        outline:
          'border border-input bg-card/80 text-foreground shadow-soft hover:bg-surface-secondary',
        secondary:
          'bg-secondary/85 text-secondary-foreground shadow-soft hover:bg-secondary',
        ghost:
          'transition-colors hover:bg-muted/80 hover:text-foreground',
        link:
          'text-primary underline-offset-4 transition-colors hover:underline',
        glass:
          'border border-white/25 bg-white/15 text-foreground shadow-soft',
      },
      size: {
        md: 'h-(--control-height) rounded-full px-5',
        lg: 'h-(--control-height-lg) rounded-full px-6 text-body',
        icon: 'size-(--control-height) rounded-full p-0',
        'icon-lg': 'size-(--control-height-lg) rounded-full p-0',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'md',
    },
  }
);

export type ButtonVariant = NonNullable<VariantProps<typeof buttonVariants>['variant']>;
export type ButtonSize = NonNullable<VariantProps<typeof buttonVariants>['size']>;

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /** Optional themed tooltip content rendered via `@swhi/system-ui` Tooltip instead of native `title=`. */
  tooltip?: React.ReactNode;
  tooltipSide?: 'top' | 'right' | 'bottom' | 'left';
  /** Allow pointer-drag gel stretch on Liquid Glass buttons (default: `true`). */
  pull?: boolean;
}

const GLASS_VARIANTS = new Set<ButtonVariant>([
  'default',
  'destructive',
  'outline',
  'secondary',
  'glass',
]);

function toGlassSize(size: ButtonSize): GlassButtonSize {
  return size === 'lg' || size === 'icon-lg' ? 'lg' : 'md';
}

function isIconButtonSize(size: ButtonSize): boolean {
  return size === 'icon' || size === 'icon-lg';
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = 'default',
      size,
      asChild = false,
      tooltip,
      tooltipSide = 'top',
      pull = true,
      children,
      disabled,
      type,
      ...props
    },
    ref
  ) => {
    const glassTheme = useLiquidGlassTheme();
    const inheritedSize = React.useContext(ControlSizeContext);
    const resolvedVariant: ButtonVariant = variant ?? 'default';
    const resolvedSize: ButtonSize = size ?? inheritedSize ?? 'md';
    const controlSizeTag: ControlSize =
      resolvedSize === 'lg' || resolvedSize === 'icon-lg' ? 'lg' : 'md';

    const useGlassSurfaceEngine =
      !glassTheme.isSolid && GLASS_VARIANTS.has(resolvedVariant);

    let buttonNode: React.ReactElement;

    if (useGlassSurfaceEngine) {
      const isTinted = resolvedVariant === 'default' || resolvedVariant === 'destructive';
      const isIcon = isIconButtonSize(resolvedSize);
      const toneClass =
        resolvedVariant === 'default'
          ? 'bg-primary text-primary-foreground'
          : resolvedVariant === 'destructive'
            ? 'bg-destructive text-destructive-foreground'
            : resolvedVariant === 'secondary'
              ? 'text-secondary-foreground'
              : 'text-foreground';

      buttonNode = (
        <GlassButton
          ref={ref as React.Ref<HTMLButtonElement>}
          data-slot="button"
          data-variant={resolvedVariant}
          data-control-size={controlSizeTag}
          material={isTinted ? 'tinted' : 'clear'}
          surface={resolvedVariant === 'glass' ? 'liquid' : glassTheme.surface}
          size={toGlassSize(resolvedSize)}
          pull={pull}
          asChild={asChild}
          disabled={disabled}
          type={asChild ? undefined : (type ?? 'button')}
          className={cn(
            'rounded-full text-control font-medium [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
            isIcon
              ? resolvedSize === 'icon-lg'
                ? 'size-(--control-height-lg) px-0'
                : 'size-(--control-height) px-0'
              : resolvedSize === 'lg'
                ? 'h-(--control-height-lg) px-6'
                : 'h-(--control-height) px-5',
            toneClass,
            className
          )}
          {...(props as Record<string, unknown>)}
        >
          {children}
        </GlassButton>
      );
    } else {
      const Comp = asChild ? Slot : 'button';
      buttonNode = (
        <Comp
          data-slot="button"
          data-variant={resolvedVariant}
          data-control-size={controlSizeTag}
          disabled={disabled}
          type={asChild ? undefined : (type ?? 'button')}
          className={cn(buttonVariants({ variant: resolvedVariant, size: resolvedSize, className }))}
          ref={ref}
          {...props}
        >
          {children}
        </Comp>
      );
    }

    if (!tooltip || disabled) {
      return buttonNode;
    }

    return (
      <Tooltip>
        <TooltipTrigger asChild>{buttonNode}</TooltipTrigger>
        <TooltipContent side={tooltipSide}>{tooltip}</TooltipContent>
      </Tooltip>
    );
  }
);
Button.displayName = 'Button';

const ICON_BUTTON_SIZE_MAP: Record<ControlSize, 'icon' | 'icon-lg'> = {
  md: 'icon',
  lg: 'icon-lg',
};

export interface IconButtonProps extends Omit<ButtonProps, 'size'> {
  /** Explicit square control size (`md` = 40px, `lg` = 48px); inherits `ControlSizeContext` when omitted. */
  size?: ControlSize;
}

const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ size, ...props }, ref) => {
    const resolvedControlSize = useControlSize(size);
    return (
      <Button
        ref={ref}
        size={ICON_BUTTON_SIZE_MAP[resolvedControlSize]}
        data-icon-button=""
        {...props}
      />
    );
  }
);
IconButton.displayName = 'IconButton';

export { Button, IconButton, buttonVariants };
