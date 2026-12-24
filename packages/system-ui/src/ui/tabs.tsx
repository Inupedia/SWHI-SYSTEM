'use client';

import * as React from 'react';
import * as TabsPrimitive from '@animate-ui/react/primitives/radix-ui/tabs';
import { cva } from 'class-variance-authority';

import { cn } from '../lib/cn';
import { useLiquidGlassTheme } from '../lib/liquid-glass-surface';
import { GlassLayer } from '#liquid-glass/glass-layer';
import { GlassLens } from '#liquid-glass/glass-lens';
import { useControlSize, type ControlSize } from './control-size';
import { ScrollArea } from './scroll-area';

const TabsActiveValueContext = React.createContext<string | undefined>(undefined);

const TRACK_OPTICS = {
  shadow: 0,
  light: 0,
  rim: 0.7,
  mirror: 0.25,
  pointerLight: false,
} as const;

function Tabs({
  value,
  defaultValue,
  onValueChange,
  ...props
}: React.ComponentPropsWithoutRef<typeof TabsPrimitive.Root>) {
  const [uncontrolled, setUncontrolled] = React.useState<string | undefined>(defaultValue);
  const activeValue = value !== undefined ? value : uncontrolled;

  const handleValueChange = React.useCallback(
    (next: string) => {
      if (value === undefined) setUncontrolled(next);
      onValueChange?.(next);
    },
    [value, onValueChange]
  );

  return (
    <TabsActiveValueContext.Provider value={activeValue}>
      <TabsPrimitive.Root
        value={value}
        defaultValue={defaultValue}
        onValueChange={handleValueChange}
        {...props}
      />
    </TabsActiveValueContext.Provider>
  );
}

const tabsListVariants = cva(
  'relative isolate inline-flex items-center justify-center gap-1 rounded-full border border-border/80 bg-foreground/[0.055] text-foreground/65 shadow-[inset_0_0.5px_1px_rgb(0_0_0/0.05)] dark:border-white/[0.10] dark:bg-white/[0.08] dark:shadow-[inset_0_0.5px_1px_rgb(0_0_0/0.22)]',
  {
    variants: {
      size: {
        md: 'h-(--control-height) rounded-full p-1',
        lg: 'h-(--control-height-lg) rounded-full p-1',
      },
    },
    defaultVariants: {
      size: 'md',
    },
  }
);

const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List> & {
    size?: ControlSize;
  }
>(({ className, size, children, ...props }, ref) => {
  const glass = useLiquidGlassTheme();
  const activeValue = React.useContext(TabsActiveValueContext);
  const resolvedSize = useControlSize(size);
  const showGlass = !glass.isSolid;
  const frostedTrack = showGlass && (glass.surface === 'frosted' || glass.surface === 'hybrid');

  return (
    <TabsPrimitive.List
      ref={ref}
      data-glass-host=""
      data-slot="tabs-list"
      data-control-size={resolvedSize}
      className={cn(tabsListVariants({ size: resolvedSize }), className)}
      {...props}
    >
      {frostedTrack ? (
        <GlassLayer surface={glass.surface} swell={false} pull={false} optics={TRACK_OPTICS} />
      ) : null}
      {showGlass && activeValue !== undefined ? (
        <GlassLens value={activeValue} surface={glass.surface} />
      ) : null}
      {children}
    </TabsPrimitive.List>
  );
});
TabsList.displayName = TabsPrimitive.List.displayName;

const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, value, children, ...props }, ref) => {
  const activeValue = React.useContext(TabsActiveValueContext);
  const isActive = activeValue !== undefined && activeValue === value;

  return (
    <TabsPrimitive.Trigger
      ref={ref}
      value={value}
      data-slot="tabs-trigger"
      className={cn(
        'relative z-10 inline-flex h-full cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1 text-control font-medium ring-offset-background transition-colors duration-200 select-none [[data-glass-moving]_&]:transition-none hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:text-foreground [[data-glass-traveling]_&]:data-[state=active]:text-muted-foreground',
        !isActive &&
          'data-[state=active]:border data-[state=active]:border-black/[0.06] data-[state=active]:bg-card data-[state=active]:shadow-soft dark:data-[state=active]:border-white/[0.12] dark:data-[state=active]:bg-white/[0.16]',
        className
      )}
      {...props}
    >
      {isActive ? (
        <span
          aria-hidden="true"
          data-glass-highlight=""
          className="pointer-events-none absolute inset-0 rounded-full border border-black/[0.06] bg-card shadow-soft [[data-glass-moving]_&]:opacity-0 dark:border-white/[0.12] dark:bg-white/[0.16] dark:shadow-[0_1px_2px_rgb(0_0_0/0.28),inset_0_0.5px_0_rgb(255_255_255/0.12)]"
        />
      ) : null}
      <span className="relative z-20 inline-flex items-center justify-center gap-1.5">
        {children}
      </span>
    </TabsPrimitive.Trigger>
  );
});
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

const TabsContent = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    data-tabs-content=""
    className={cn(
      'mt-2 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
      className
    )}
    {...props}
  />
));
TabsContent.displayName = TabsPrimitive.Content.displayName;

function ScrollableTabsContent({
  contentClassName,
  viewportClassName,
  children,
  ...props
}: Omit<React.ComponentPropsWithoutRef<typeof TabsContent>, 'asChild'> & {
  contentClassName?: string;
  viewportClassName?: string;
}) {
  return (
    <TabsContent {...props} asChild>
      <ScrollArea
        contentClassName={contentClassName}
        viewportProps={viewportClassName ? { className: viewportClassName } : undefined}
      >
        {children}
      </ScrollArea>
    </TabsContent>
  );
}

export { Tabs, TabsList, tabsListVariants, TabsTrigger, TabsContent, ScrollableTabsContent };
