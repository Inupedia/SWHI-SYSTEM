'use client';

import * as React from 'react';
import * as HoverCardPrimitive from '@animate-ui/react/primitives/radix-ui/hover-card';

import { cn } from '../lib/cn';
import { LiquidGlassPaneLayer } from '../lib/liquid-glass-surface';

function HoverCard({
  openDelay = 250,
  closeDelay = 120,
  ...props
}: React.ComponentPropsWithoutRef<typeof HoverCardPrimitive.Root>) {
  return (
    <HoverCardPrimitive.Root openDelay={openDelay} closeDelay={closeDelay} {...props} />
  );
}

const HoverCardTrigger = HoverCardPrimitive.Trigger;
const HoverCardPortal = HoverCardPrimitive.Portal;

const HoverCardContent = React.forwardRef<
  React.ElementRef<typeof HoverCardPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof HoverCardPrimitive.Content>
>(({ className, align = 'start', sideOffset = 6, children, ...props }, ref) => (
  <HoverCardPrimitive.Portal>
    <HoverCardPrimitive.Content
      ref={ref}
      data-glass-host=""
      data-slot="hover-card-content"
      align={align}
      sideOffset={sideOffset}
      className={cn(
        'macos-popover-glass relative isolate z-[var(--z-popover)] w-72 overflow-hidden rounded-3xl border border-border/80 p-4 text-popover-foreground shadow-float outline-none origin-(--radix-hover-card-content-transform-origin)',
        className
      )}
      {...props}
    >
      <LiquidGlassPaneLayer kind="pane" />
      <div className="relative z-10">{children}</div>
    </HoverCardPrimitive.Content>
  </HoverCardPrimitive.Portal>
));
HoverCardContent.displayName = HoverCardPrimitive.Content.displayName;

export { HoverCard, HoverCardTrigger, HoverCardContent, HoverCardPortal };
