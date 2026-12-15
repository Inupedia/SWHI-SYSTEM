import * as React from "react"

import { cn } from "../lib/cn"

const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.ComponentProps<"textarea">
>(({ className, ...props }, ref) => {
  return (
    <textarea
      className={cn(
        "flex min-h-20 w-full rounded-[10px] border border-input aria-invalid:border-destructive aria-invalid:focus:border-destructive bg-card px-3 py-2 text-control max-sm:text-section-title shadow-none transition-[border-color,box-shadow,background-color] [field-sizing:content] placeholder:text-muted-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/15 focus:outline-none focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 supports-[field-sizing:content]:resize-none",
        className
      )}
      ref={ref}
      {...props}
    />
  )
})
Textarea.displayName = "Textarea"

export { Textarea }
