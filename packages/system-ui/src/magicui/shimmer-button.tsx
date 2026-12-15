import React, { type ComponentPropsWithoutRef, type CSSProperties } from "react"

import { cn } from "../lib/cn"

export interface ShimmerButtonProps extends ComponentPropsWithoutRef<"button"> {
  shimmerColor?: string
  shimmerSize?: string
  borderRadius?: string
  shimmerDuration?: string
  background?: string
  className?: string
  children?: React.ReactNode
}

export const ShimmerButton = React.forwardRef<
  HTMLButtonElement,
  ShimmerButtonProps
>(
  (
    {
      shimmerColor = "var(--primary-foreground)",
      shimmerSize = "0.05em",
      shimmerDuration = "1.2s",
      borderRadius = "var(--radius-md)",
      background = "var(--primary)",
      className,
      children,
      ...props
    },
    ref
  ) => {
    return (
      <button
        style={
          {
            "--spread": "90deg",
            "--shimmer-color": shimmerColor,
            "--radius": borderRadius,
            "--speed": shimmerDuration,
            "--cut": shimmerSize,
            "--bg": background,
          } as CSSProperties
        }
        className={cn(
          "group relative z-0 flex cursor-pointer items-center justify-center overflow-hidden [border-radius:var(--radius)] border border-white/10 px-6 py-3 whitespace-nowrap text-control text-primary-foreground [background:var(--bg)]",
          "transition-transform duration-(--motion-feedback) ease-out-soft focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:active:translate-y-px disabled:pointer-events-none disabled:opacity-50",
          className
        )}
        ref={ref}
        {...props}
      >
        {/* spark container */}
        <div
          aria-hidden="true"
          className={cn(
            "-z-30 blur-[2px]",
            "@container-[size] absolute inset-0 overflow-visible opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:hidden"
          )}
        >
          {/* spark */}
          <div className="absolute inset-0 aspect-[1] h-[100cqh] rounded-none [mask:none] group-hover:animate-shimmer-slide group-focus-visible:animate-shimmer-slide">
            {/* spark before */}
            <div className="absolute -inset-full w-auto [translate:0_0] rotate-0 [background:conic-gradient(from_calc(270deg-(var(--spread)*0.5)),transparent_0,var(--shimmer-color)_var(--spread),transparent_var(--spread))] group-hover:animate-spin-around group-focus-visible:animate-spin-around" />
          </div>
        </div>
        {children}

        {/* Highlight */}
        <div
          className={cn(
            "absolute inset-0 size-full",

            "rounded-2xl px-4 py-1.5 text-control font-medium shadow-[inset_0_-8px_10px_#ffffff1f]",

            // transition
            "transform-gpu transition-shadow duration-300 ease-out-soft",

            // on hover
            "group-hover:shadow-[inset_0_-6px_10px_#ffffff3f]",

            // on click
            "group-active:shadow-[inset_0_-10px_10px_#ffffff3f]"
          )}
        />

        {/* backdrop */}
        <div
          className={cn(
            "absolute inset-(--cut) -z-20 [border-radius:var(--radius)] [background:var(--bg)]"
          )}
        />
      </button>
    )
  }
)

ShimmerButton.displayName = "ShimmerButton"
