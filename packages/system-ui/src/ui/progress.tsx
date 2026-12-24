'use client';

import * as React from 'react';
import * as ProgressPrimitive from '@animate-ui/react/primitives/radix-ui/progress';

import { cn } from '../lib/cn';
import { useLiquidGlassTheme } from '../lib/liquid-glass-surface';
import { motionTransitions } from '../motion/tokens';
import { GlassLayer } from '#liquid-glass/glass-layer';

export interface ProgressProps
  extends React.ComponentPropsWithoutRef<typeof ProgressPrimitive.Root> {
  /** Optional class override for the progress indicator fill (e.g. semantic status tone). */
  indicatorClassName?: string;
}

const Progress = React.forwardRef<
  React.ElementRef<typeof ProgressPrimitive.Root>,
  ProgressProps
>(({ className, indicatorClassName, value, max = 100, ...props }, ref) => {
  const glass = useLiquidGlassTheme();
  const safeMax = max > 0 ? max : 100;
  const pct = Math.min(100, Math.max(0, ((value ?? 0) / safeMax) * 100));
  return (
    <ProgressPrimitive.Root
      ref={ref}
      value={value}
      max={safeMax}
      data-slot="progress"
      className={cn(
        'relative h-2.5 w-full overflow-hidden rounded-full bg-foreground/[0.10] shadow-[inset_0_0.5px_1px_rgb(0_0_0/0.08)] dark:bg-white/[0.14]',
        className
      )}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-glass-host={glass.isSolid ? undefined : ''}
        data-slot="progress-indicator"
        transition={motionTransitions.reflow}
        className={cn(
          'relative isolate h-full w-full flex-1 rounded-full bg-primary transition-transform duration-(--motion-collapse) ease-out-soft',
          indicatorClassName
        )}
        style={{ transform: `translateX(-${100 - pct}%)` }}
      >
        {!glass.isSolid ? (
          <GlassLayer material="tinted" surface={glass.surface} swell={false} pull={false} />
        ) : null}
      </ProgressPrimitive.Indicator>
    </ProgressPrimitive.Root>
  );
});
Progress.displayName = ProgressPrimitive.Root.displayName;

export { Progress };
