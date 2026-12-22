import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "../lib/cn"
import { ControlSizeContext, useControlSize, type ControlSize } from "./control-size"
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-control font-medium app-press focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-soft hover:bg-primary-hover",
        destructive:
          "bg-destructive text-destructive-foreground shadow-soft hover:bg-destructive/90",
        outline:
          "border border-input bg-card text-foreground shadow-soft hover:bg-surface-secondary",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        ghost: "hover:bg-muted/80 hover:text-foreground",
        link: "text-primary underline-offset-4 hover:underline",
        glass:
          "border border-white/20 bg-white/15 text-white backdrop-blur-md shadow-soft hover:bg-white/25",
      },
      size: {
        default: "h-(--control-height) rounded-md px-4 py-2",
        sm: "touch-target h-(--control-height-sm) rounded-md px-3",
        xs: "touch-target h-(--control-height-xs) rounded-sm px-2.5",
        lg: "h-11 rounded-md px-6",
        icon: "size-(--control-height) rounded-md",
        "icon-sm": "touch-target size-(--control-height-sm) rounded-md",
        "icon-xs": "touch-target size-(--control-height-xs) rounded-sm",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
  /** Optional themed tooltip content rendered via `@swhi/system-ui` Tooltip instead of native `title=`. */
  tooltip?: React.ReactNode
  tooltipSide?: "top" | "right" | "bottom" | "left"
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, tooltip, tooltipSide = "top", ...props }, ref) => {
    const inheritedSize = React.useContext(ControlSizeContext)
    const resolvedSize = size ?? inheritedSize ?? "default"
    const Comp = asChild ? Slot : "button"
    const buttonNode = (
      <Comp
        data-slot="button"
        data-control-size={resolvedSize}
        className={cn(buttonVariants({ variant, size: resolvedSize, className }))}
        ref={ref}
        {...props}
      />
    )
    if (!tooltip || props.disabled) {
      return buttonNode
    }
    return (
      <Tooltip>
        <TooltipTrigger asChild>{buttonNode}</TooltipTrigger>
        <TooltipContent side={tooltipSide}>{tooltip}</TooltipContent>
      </Tooltip>
    )
  }
)
Button.displayName = "Button"

const ICON_BUTTON_SIZE_MAP: Record<ControlSize, "icon-xs" | "icon-sm" | "icon"> = {
  xs: "icon-xs",
  sm: "icon-sm",
  default: "icon",
}

export interface IconButtonProps extends Omit<ButtonProps, "size"> {
  /** Explicit square control size; inherits `ControlSizeContext` when omitted. */
  size?: ControlSize
}

const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ size, ...props }, ref) => {
    const resolvedControlSize = useControlSize(size)
    return (
      <Button
        ref={ref}
        size={ICON_BUTTON_SIZE_MAP[resolvedControlSize]}
        data-icon-button=""
        {...props}
      />
    )
  }
)
IconButton.displayName = "IconButton"

export { Button, IconButton, buttonVariants }
