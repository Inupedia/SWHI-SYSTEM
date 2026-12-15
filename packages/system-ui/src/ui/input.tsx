import * as React from "react"
import { cva } from "class-variance-authority"

import { cn } from "../lib/cn"
import { useControlSize, type ControlSize } from "./control-size"

const rawInputVariants = cva(
  "flex w-full rounded-md border border-input aria-invalid:border-destructive aria-invalid:focus:border-destructive bg-card px-3 py-1 text-control max-sm:text-section-title shadow-none transition-[border-color,box-shadow,background-color] file:border-0 file:bg-transparent file:text-control file:font-medium file:text-foreground placeholder:text-muted-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/15 focus:outline-none focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
  {
    variants: {
      size: {
        default: "h-(--control-height) rounded-md",
        sm: "h-(--control-height-sm) rounded-md",
        xs: "h-(--control-height-xs) rounded-sm px-2.5",
      },
    },
    defaultVariants: {
      size: "default",
    },
  }
)

export interface InputVariantOptions {
  size?: ControlSize | null
  /** @deprecated Use `size` instead. */
  inputSize?: ControlSize | null
  className?: string
}

function inputVariants(options?: InputVariantOptions) {
  const resolved = options?.size ?? options?.inputSize ?? undefined
  return rawInputVariants({ size: resolved, className: options?.className })
}

export interface InputProps extends Omit<React.ComponentProps<"input">, "size"> {
  /** Explicit control height; inherits `ControlSizeContext` when omitted. */
  size?: ControlSize
  /** @deprecated Use `size` instead. */
  inputSize?: ControlSize
  /** Native HTML `size` attribute (character width). */
  htmlSize?: number
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, size, inputSize, htmlSize, ...props }, ref) => {
    const resolvedSize = useControlSize(size ?? inputSize)
    return (
      <input
        type={type}
        size={htmlSize}
        data-slot="input"
        data-control-size={resolvedSize}
        className={cn(inputVariants({ size: resolvedSize }), className)}
        ref={ref}
        {...props}
      />
    )
  }
)
Input.displayName = "Input"

export { Input, inputVariants }
