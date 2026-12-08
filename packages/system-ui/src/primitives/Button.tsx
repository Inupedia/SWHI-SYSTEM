import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn.js';

export const buttonVariants = cva(
  'app-press inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] text-[13px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground shadow-soft hover:bg-primary/90',
        destructive:
          'bg-destructive text-destructive-foreground shadow-soft hover:bg-destructive/90',
        outline:
          'border border-border bg-card text-foreground shadow-soft hover:border-input hover:bg-surface-secondary',
        secondary:
          'bg-secondary text-secondary-foreground hover:bg-secondary/80',
        accent:
          'border border-primary/25 bg-accent text-accent-foreground hover:bg-accent/85',
        ghost:
          'text-foreground hover:bg-muted/80',
        link:
          'text-primary underline-offset-4 hover:underline',
        glass:
          'border border-white/20 bg-white/15 text-white backdrop-blur-md shadow-soft hover:bg-white/25',
      },
      size: {
        default: 'h-9 px-4 py-2 text-sm',
        sm: 'h-8 rounded-[10px] px-3 text-[13px]',
        xs: 'h-7 rounded-[8px] px-2.5 text-xs',
        lg: 'h-11 rounded-[10px] px-6 text-sm',
        icon: 'h-9 w-9 rounded-[10px]',
        'icon-sm': 'h-8 w-8 rounded-[10px]',
        'icon-xs': 'h-7 w-7 rounded-[8px]',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';
