"use client"

import * as React from "react"
import * as SwitchPrimitives from "@animate-ui/react/primitives/radix-ui/switch"

import { cn } from "../lib/cn"

const Switch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root>
>(({ className, ...props }, ref) => (
  <SwitchPrimitives.Root
    data-slot="switch"
    className={cn(
      "peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-[background-color,box-shadow] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=checked]:shadow-[inset_0_0.5px_1px_rgb(0_0_0/0.12)] data-[state=unchecked]:bg-foreground/[0.15] data-[state=unchecked]:ring-1 data-[state=unchecked]:ring-inset data-[state=unchecked]:ring-foreground/[0.08] data-[state=unchecked]:shadow-[inset_0_0.5px_1.5px_rgb(0_0_0/0.12)] dark:data-[state=unchecked]:bg-white/[0.20] dark:data-[state=unchecked]:ring-white/[0.10]",
      className
    )}
    {...props}
    ref={ref}
  >
    <SwitchPrimitives.Thumb
      data-slot="switch-thumb"
      className={cn(
        "pointer-events-none block h-4 w-4 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.22),0_0.5px_1px_rgb(0_0_0/0.12)] ring-0 data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0"
      )}
    />
  </SwitchPrimitives.Root>
))
Switch.displayName = SwitchPrimitives.Root.displayName

export { Switch }
