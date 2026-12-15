"use client"

import * as React from "react"
import * as ProgressPrimitive from "@animate-ui/react/primitives/radix-ui/progress"

import { cn } from "../lib/cn"
import { motionTransitions } from "../motion/tokens"

export interface ProgressProps
  extends React.ComponentPropsWithoutRef<typeof ProgressPrimitive.Root> {
  /** Optional class override for the progress indicator fill (e.g. semantic status tone). */
  indicatorClassName?: string
}

const Progress = React.forwardRef<
  React.ElementRef<typeof ProgressPrimitive.Root>,
  ProgressProps
>(({ className, indicatorClassName, value, max = 100, ...props }, ref) => {
  const safeMax = max > 0 ? max : 100
  const pct = Math.min(100, Math.max(0, ((value ?? 0) / safeMax) * 100))
  return (
    <ProgressPrimitive.Root
      ref={ref}
      value={value}
      max={safeMax}
      data-slot="progress"
      className={cn(
        "relative h-2 w-full overflow-hidden rounded-full bg-primary/20",
        className
      )}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        transition={motionTransitions.reflow}
        className={cn(
          "h-full w-full flex-1 bg-primary transition-transform duration-(--motion-collapse) ease-out-soft",
          indicatorClassName
        )}
        style={{ transform: `translateX(-${100 - pct}%)` }}
      />
    </ProgressPrimitive.Root>
  )
})
Progress.displayName = ProgressPrimitive.Root.displayName

export { Progress }
