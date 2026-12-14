import * as React from 'react';
import { cn } from '../lib/cn.js';

export interface GlassPanelProps extends React.HTMLAttributes<HTMLDivElement> {
  strength?: 'normal' | 'strong' | 'regular' | 'clear';
}

export const GlassPanel = React.forwardRef<HTMLDivElement, GlassPanelProps>(
  ({ className, strength = 'regular', ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        strength === 'clear'
          ? 'swhi-glass-clear'
          : strength === 'strong'
            ? 'swhi-glass-strong'
            : 'swhi-glass-regular',
        'rounded-2xl',
        className
      )}
      {...props}
    />
  )
);
GlassPanel.displayName = 'GlassPanel';
