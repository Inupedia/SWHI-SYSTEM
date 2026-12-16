"use client"

import * as React from "react"
import * as TabsPrimitive from "@animate-ui/react/primitives/radix-ui/tabs"
import { cva } from "class-variance-authority"

import { cn } from "../lib/cn"
import { useControlSize, type ControlSize } from "./control-size"
import { ScrollArea } from "./scroll-area"

const Tabs = TabsPrimitive.Root

const tabsListVariants = cva(
  "relative inline-flex items-center justify-center gap-0.5 border border-border/80 bg-foreground/[0.055] text-foreground/65 shadow-[inset_0_0.5px_1px_rgb(0_0_0/0.05)] dark:border-white/[0.08] dark:bg-white/[0.08] dark:shadow-[inset_0_0.5px_1px_rgb(0_0_0/0.22)]",
  {
    variants: {
      size: {
        default: "h-(--control-height) rounded-md p-1",
        sm: "h-(--control-height-sm) rounded-md p-0.5",
        xs: "h-(--control-height-xs) rounded-sm p-0.5",
      },
    },
    defaultVariants: {
      size: "default",
    },
  }
)

const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List> & {
    size?: ControlSize
  }
>(({ className, size, ...props }, ref) => {
  const resolvedSize = useControlSize(size)
  return (
    <TabsPrimitive.List
      ref={ref}
      data-slot="tabs-list"
      data-control-size={resolvedSize}
      className={cn(tabsListVariants({ size: resolvedSize }), className)}
      {...props}
    />
  )
})
TabsList.displayName = TabsPrimitive.List.displayName

const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    data-slot="tabs-trigger"
    className={cn(
      "relative z-10 inline-flex h-full items-center justify-center gap-1.5 whitespace-nowrap rounded-sm px-3 py-1 text-control font-medium ring-offset-background app-press hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:border data-[state=active]:border-black/[0.06] data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-soft dark:data-[state=active]:border-white/[0.12] dark:data-[state=active]:bg-white/[0.16] dark:data-[state=active]:shadow-[0_1px_2px_rgb(0_0_0/0.28),inset_0_0.5px_0_rgb(255_255_255/0.12)]",
      className
    )}
    {...props}
  />
))
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName

const TabsContent = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    data-tabs-content=""
    className={cn(
      "mt-2 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
      className
    )}
    {...props}
  />
))
TabsContent.displayName = TabsPrimitive.Content.displayName

function ScrollableTabsContent({
  contentClassName,
  viewportClassName,
  children,
  ...props
}: Omit<React.ComponentPropsWithoutRef<typeof TabsContent>, "asChild"> & {
  contentClassName?: string
  viewportClassName?: string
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
  )
}

export { Tabs, TabsList, tabsListVariants, TabsTrigger, TabsContent, ScrollableTabsContent }
