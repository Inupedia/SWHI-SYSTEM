'use client';

import * as React from 'react';
import { cn } from '../lib/cn';
import { useLiquidGlassTheme } from '../lib/liquid-glass-surface';
import { GlassCard } from '#liquid-glass/glass-card';

export interface GlassPanelProps extends React.HTMLAttributes<HTMLDivElement> {
  strength?: 'normal' | 'strong' | 'regular' | 'clear';
  live?: boolean;
}

/**
 * Floating Liquid Glass panel surface powered by `bilalgursen/liquid-glass` `GlassCard`.
 * Automatically degrades to opaque solid popover surfaces when `solid`,
 * `reduce-transparency`, or `high-contrast` mode is active.
 */
export const GlassPanel = React.forwardRef<HTMLDivElement, GlassPanelProps>(
  ({ className, strength = 'regular', live = false, children, ...props }, ref) => {
    const glass = useLiquidGlassTheme();
    const classPrefix =
      strength === 'clear'
        ? 'swhi-glass-clear'
        : strength === 'strong'
          ? 'swhi-glass-strong'
          : 'swhi-glass-regular';

    if (glass.isSolid) {
      return (
        <div
          ref={ref}
          data-slot="glass-panel"
          className={cn(classPrefix, 'rounded-2xl border border-border bg-popover text-popover-foreground shadow-float', className)}
          {...props}
        >
          {children}
        </div>
      );
    }

    return (
      <div ref={ref} data-slot="glass-panel" className={cn('relative', className)} {...props}>
        <GlassCard
          surface={strength === 'clear' ? 'clear' : glass.surface}
          live={live}
          className={cn(classPrefix, 'relative h-full w-full rounded-2xl')}
        >
          {children}
        </GlassCard>
      </div>
    );
  }
);
GlassPanel.displayName = 'GlassPanel';
