'use client';

import * as React from 'react';
import * as TooltipPrimitive from '@animate-ui/react/primitives/radix-ui/tooltip';

import { cn } from '../lib/cn';
import { LiquidGlassPaneLayer } from '../lib/liquid-glass-surface';

const HasTooltipProviderContext = React.createContext(false);

function TooltipProvider({
  children,
  ...props
}: React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Provider>) {
  return (
    <HasTooltipProviderContext.Provider value={true}>
      <TooltipPrimitive.Provider {...props}>{children}</TooltipPrimitive.Provider>
    </HasTooltipProviderContext.Provider>
  );
}

function Tooltip(props: React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Root>) {
  const hasProvider = React.useContext(HasTooltipProviderContext);
  if (hasProvider) {
    return <TooltipPrimitive.Root {...props} />;
  }
  return (
    <TooltipProvider delayDuration={240}>
      <TooltipPrimitive.Root {...props} />
    </TooltipProvider>
  );
}

const TooltipTrigger = TooltipPrimitive.Trigger;

const TooltipContent = React.forwardRef<
  React.ElementRef<typeof TooltipPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Content>
>(({ className, sideOffset = 6, children, ...props }, ref) => (
  <TooltipPrimitive.Portal>
    <TooltipPrimitive.Content
      ref={ref}
      data-glass-host=""
      data-slot="tooltip-content"
      sideOffset={sideOffset}
      className={cn(
        'relative isolate z-[var(--z-tooltip)] overflow-hidden rounded-full border border-border/80 bg-popover px-3 py-1.5 text-caption font-medium text-popover-foreground shadow-float origin-(--radix-tooltip-content-transform-origin)',
        className
      )}
      {...props}
    >
      <LiquidGlassPaneLayer kind="pane" />
      <span className="relative z-10">{children}</span>
    </TooltipPrimitive.Content>
  </TooltipPrimitive.Portal>
));
TooltipContent.displayName = TooltipPrimitive.Content.displayName;

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider };
