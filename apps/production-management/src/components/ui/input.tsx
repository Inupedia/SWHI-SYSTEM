import * as React from "react"

import { cn } from "@/lib/utils"

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "flex h-(--control-height) w-full rounded-[10px] border border-input aria-invalid:border-destructive aria-invalid:focus:border-destructive bg-card px-3 py-1 text-control max-sm:text-base shadow-none transition-[border-color,box-shadow,background-color] hover:border-muted-foreground/45 file:border-0 file:bg-transparent file:text-control file:font-medium file:text-foreground placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/15 focus:outline-hidden disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        ref={ref}
        {...props}
      />
    )
  }
)
Input.displayName = "Input"

export { Input }
