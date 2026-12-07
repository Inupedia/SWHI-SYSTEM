import * as React from 'react';
import { cn } from '../lib/cn.js';

export interface GlassPanelProps extends React.HTMLAttributes<HTMLDivElement> {
  strength?: 'normal' | 'strong';
}

export const GlassPanel = React.forwardRef<HTMLDivElement, GlassPanelProps>(
  ({ className, strength = 'normal', ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        strength === 'strong' ? 'swhi-glass-strong' : 'swhi-glass',
        'rounded-2xl',
        className
      )}
      {...props}
    />
  )
);
GlassPanel.displayName = 'GlassPanel';
