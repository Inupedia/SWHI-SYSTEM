"use client"

import * as React from "react"
import * as TabsPrimitive from "@animate-ui/react/primitives/radix-ui/tabs"
import { motion } from "motion/react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "../lib/cn"
import { motionTransitions } from "../motion/tokens"
import { ScrollArea } from "./scroll-area"

interface TabsHighlightContextValue {
  layoutId: string
  activeValue: string | undefined
}

const TabsHighlightContext = React.createContext<TabsHighlightContextValue | null>(null)

const Tabs = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Root>
>(({ value, defaultValue, onValueChange, ...props }, ref) => {
  const layoutId = React.useId()
  const [uncontrolledValue, setUncontrolledValue] = React.useState<string | undefined>(defaultValue)
  const activeValue = value !== undefined ? value : uncontrolledValue

  const handleValueChange = React.useCallback(
    (next: string) => {
      if (value === undefined) {
        setUncontrolledValue(next)
      }
      onValueChange?.(next)
    },
    [value, onValueChange]
  )

  const ctxValue = React.useMemo(
    () => ({ layoutId: `tabs-indicator-${layoutId}`, activeValue }),
    [layoutId, activeValue]
  )

  return (
    <TabsHighlightContext.Provider value={ctxValue}>
      <TabsPrimitive.Root
        ref={ref}
        value={value}
        defaultValue={defaultValue}
        onValueChange={handleValueChange}
        {...props}
      />
    </TabsHighlightContext.Provider>
  )
})
Tabs.displayName = TabsPrimitive.Root.displayName

const tabsListVariants = cva(
  "inline-flex items-center justify-center rounded-[10px] bg-muted p-1 text-muted-foreground",
  {
    variants: {
      size: {
        default: "h-(--control-height)",
        sm: "h-9",
      },
    },
    defaultVariants: {
      size: "default",
    },
  }
)

const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List> &
    VariantProps<typeof tabsListVariants>
>(({ className, size, ...props }, ref) => (
  <TabsPrimitive.List
    ref={ref}
    data-slot="tabs-list"
    className={cn(tabsListVariants({ size }), className)}
    {...props}
  />
))
TabsList.displayName = TabsPrimitive.List.displayName

const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, children, asChild, value, ...props }, ref) => {
  const ctx = React.useContext(TabsHighlightContext)
  const useAnimatedPill = Boolean(ctx && ctx.activeValue !== undefined && !asChild)
  const isActive = useAnimatedPill && ctx?.activeValue === value

  return (
    <TabsPrimitive.Trigger
      ref={ref}
      value={value}
      asChild={asChild}
      data-slot="tabs-trigger"
      className={cn(
        "relative inline-flex h-full items-center justify-center whitespace-nowrap rounded-[7px] px-3 py-1 text-control font-medium ring-offset-background app-press hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:text-foreground",
        !useAnimatedPill && "data-[state=active]:bg-card data-[state=active]:shadow-soft",
        className
      )}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {isActive && ctx && (
            <motion.span
              aria-hidden="true"
              layoutId={ctx.layoutId}
              transition={motionTransitions.selection}
              className="pointer-events-none absolute inset-0 rounded-[7px] bg-card shadow-soft"
            />
          )}
          <span className="relative z-10 inline-flex items-center justify-center gap-1.5">
            {children}
          </span>
        </>
      )}
    </TabsPrimitive.Trigger>
  )
})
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

export { Tabs, TabsList, TabsTrigger, TabsContent, ScrollableTabsContent }
