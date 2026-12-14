import * as React from 'react';
import { X } from 'lucide-react';
import { cn } from '../lib/cn.js';

export interface CloseButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  size?: 'sm' | 'md';
  tone?: 'subtle' | 'surface' | 'on-dark';
}

const SIZE_CLASSES: Record<NonNullable<CloseButtonProps['size']>, { btn: string; icon: string }> = {
  sm: { btn: 'h-6 w-6', icon: 'h-3.5 w-3.5' },
  md: { btn: 'h-7 w-7', icon: 'h-4 w-4' },
};

const TONE_CLASSES: Record<NonNullable<CloseButtonProps['tone']>, string> = {
  subtle: 'text-muted-foreground hover:bg-foreground/10 hover:text-foreground',
  surface:
    'border border-border/60 bg-background/75 text-muted-foreground shadow-sm backdrop-blur-md hover:bg-background hover:text-foreground',
  'on-dark': 'text-white/75 hover:bg-white/20 hover:text-white',
};

/**
 * Unified circular close (X) button shared across dialogs, panels, widgets, and system banners
 * so every dismiss control maintains consistent geometry, stroke weight, hover state, and focus ring.
 */
export const CloseButton = React.forwardRef<HTMLButtonElement, CloseButtonProps>(
  ({ size = 'md', tone = 'subtle', className, type = 'button', 'aria-label': ariaLabel = '关闭', ...props }, ref) => {
    const dim = SIZE_CLASSES[size];
    return (
      <button
        ref={ref}
        type={type}
        aria-label={ariaLabel}
        className={cn(
          'touch-target inline-flex shrink-0 items-center justify-center rounded-full transition-[background-color,color,transform] duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40',
          dim.btn,
          TONE_CLASSES[tone],
          className
        )}
        {...props}
      >
        <X className={dim.icon} strokeWidth={2.2} aria-hidden="true" />
      </button>
    );
  }
);
CloseButton.displayName = 'CloseButton';
