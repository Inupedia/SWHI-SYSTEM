'use client';

import * as React from 'react';
import * as PopoverPrimitive from '@animate-ui/react/primitives/radix-ui/popover';

import { cn } from '../lib/cn';
import { LiquidGlassPaneLayer } from '../lib/liquid-glass-surface';

const Popover = PopoverPrimitive.Root;
const PopoverTrigger = PopoverPrimitive.Trigger;
const PopoverAnchor = PopoverPrimitive.Anchor;

const PopoverContent = React.forwardRef<
  React.ElementRef<typeof PopoverPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>
>(({ className, align = 'center', sideOffset = 6, children, ...props }, ref) => (
  <PopoverPrimitive.Portal>
    <PopoverPrimitive.Content
      ref={ref}
      data-glass-host=""
      data-slot="popover-content"
      align={align}
      sideOffset={sideOffset}
      className={cn(
        'macos-popover-glass relative isolate z-[var(--z-popover)] w-72 overflow-hidden rounded-3xl border border-border/80 p-4 text-popover-foreground shadow-float outline-none origin-(--radix-popover-content-transform-origin)',
        className
      )}
      {...props}
    >
      <LiquidGlassPaneLayer kind="pane" />
      <div className="relative z-10">{children}</div>
    </PopoverPrimitive.Content>
  </PopoverPrimitive.Portal>
));
PopoverContent.displayName = PopoverPrimitive.Content.displayName;

export { Popover, PopoverTrigger, PopoverContent, PopoverAnchor };
