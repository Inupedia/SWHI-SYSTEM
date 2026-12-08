"use client"

import * as React from "react"
import * as ScrollAreaPrimitive from "@radix-ui/react-scroll-area"

import { cn } from "../lib/cn"

function ScrollFeedback({ header }: { header?: string }) {
  const feedbackRef = React.useRef<HTMLDivElement>(null)
  const viewportRef = React.useRef<HTMLElement | null>(null)

  React.useLayoutEffect(() => {
    const feedback = feedbackRef.current
    const viewport = feedback?.parentElement?.querySelector<HTMLElement>(
      ":scope > [data-slot=scroll-area-viewport]",
    )
    if (!viewport || !feedback) return
    viewportRef.current = viewport

    let scrollable = false
    const update = () => {
      const max = viewport.scrollHeight - viewport.clientHeight
      const top = Math.max(0, Math.min(max, viewport.scrollTop))
      const active = scrollable && viewport.clientHeight > 0 && max > 1
      feedback.toggleAttribute("data-overflow", active)
      feedback.style.setProperty("--scroll-progress", String(active ? top / max : 0))
      feedback.style.setProperty("--scroll-fade-top", String(active ? Math.min(1, top / 12) : 0))
      feedback.style.setProperty("--scroll-fade-bottom", String(active ? Math.min(1, (max - top) / 12) : 0))
    }

    const measure = () => {
      scrollable = /^(auto|scroll)$/.test(getComputedStyle(viewport).overflowY)
      if (header) {
        const stickyHeader = viewport.querySelector<HTMLElement>(header)
        feedback.style.setProperty("--scroll-header-height", `${stickyHeader ? stickyHeader.offsetHeight : 0}px`)
      }
      update()
    }

    const resize = new ResizeObserver(measure)
    const observeContent = () => {
      resize.disconnect()
      resize.observe(viewport)
      for (const child of viewport.children) resize.observe(child)
      const stickyHeader = header && viewport.querySelector<HTMLElement>(header)
      if (stickyHeader) resize.observe(stickyHeader)
      measure()
    }
    const mutation = new MutationObserver((records) => {
      if (records.some((record) => record.target === viewport)) observeContent()
      else measure()
    })
    mutation.observe(viewport, { childList: true, subtree: true })
    viewport.addEventListener("scroll", update, { passive: true })
    window.addEventListener("resize", measure, { passive: true })
    observeContent()

    return () => {
      viewportRef.current = null
      resize.disconnect()
      mutation.disconnect()
      viewport.removeEventListener("scroll", update)
      window.removeEventListener("resize", measure)
    }
  }, [header])

  const seek = (event: React.PointerEvent<HTMLDivElement>) => {
    const viewport = viewportRef.current
    if (!viewport) return
    const { top, height } = event.currentTarget.getBoundingClientRect()
    if (!height) return
    const progress = Math.min(1, Math.max(0, (event.clientY - top) / height))
    viewport.scrollTop = progress * (viewport.scrollHeight - viewport.clientHeight)
  }

  return (
    <div ref={feedbackRef} className="app-scroll-feedback" data-orientation="vertical" aria-hidden="true">
      <div className="app-scroll-fade" data-edge="top" />
      <div className="app-scroll-fade" data-edge="bottom" />
      <div
        className="app-scroll-progress"
        data-slot="scroll-progress"
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.preventDefault()
          event.currentTarget.setPointerCapture(event.pointerId)
          seek(event)
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) seek(event)
        }}
      />
    </div>
  )
}

const ScrollArea = React.forwardRef<
  React.ElementRef<typeof ScrollAreaPrimitive.Root>,
  Omit<React.ComponentPropsWithoutRef<typeof ScrollAreaPrimitive.Root>, "asChild"> & {
    as?: "div" | "aside" | "main" | "section"
    axis?: "vertical" | "horizontal" | "both"
    contentClassName?: string
    scrollHeader?: string
    showProgress?: boolean
    "data-slot"?: string
    viewportProps?: React.ComponentPropsWithRef<typeof ScrollAreaPrimitive.Viewport>
  }
>(({ as: Tag = "div", axis = "vertical", type = "hover", className, contentClassName, scrollHeader, showProgress = true, "data-slot": slot = "scroll-area", viewportProps, children, ...props }, ref) => {
  const { className: viewportClassName, asChild: viewportAsChild, disableImplicitContentElement, style, ...viewportAttributes } = viewportProps ?? {}

  return (
    <ScrollAreaPrimitive.Root asChild ref={ref} type={type} {...props}>
      <Tag
        data-scroll-area=""
        data-scroll-progress={showProgress ? undefined : "hidden"}
        data-slot={slot}
        className={cn("relative isolate flex min-h-0 min-w-0 flex-col overflow-hidden", className)}
      >
        <ScrollAreaPrimitive.Viewport
          {...viewportAttributes}
          asChild={viewportAsChild}
          disableImplicitContentElement={disableImplicitContentElement ?? !viewportAsChild}
          data-slot="scroll-area-viewport"
          style={axis === "horizontal" ? style : { overflowY: "auto", ...style }}
          className={cn("min-h-0 min-w-0 flex-auto rounded-[inherit]", viewportClassName)}
        >
          {viewportAsChild ? children : (
            <ScrollAreaPrimitive.Content
              data-slot="scroll-area-content"
              className={contentClassName}
              style={axis === "vertical" ? { display: undefined, minWidth: 0 } : undefined}
            >
              {children}
            </ScrollAreaPrimitive.Content>
          )}
        </ScrollAreaPrimitive.Viewport>
        {axis !== "horizontal" && <ScrollFeedback header={scrollHeader} />}
        {axis !== "vertical" && <ScrollBar orientation="horizontal" />}
        <ScrollAreaPrimitive.Corner />
      </Tag>
    </ScrollAreaPrimitive.Root>
  )
})
ScrollArea.displayName = ScrollAreaPrimitive.Root.displayName

const ScrollBar = React.forwardRef<
  React.ElementRef<typeof ScrollAreaPrimitive.ScrollAreaScrollbar>,
  React.ComponentPropsWithoutRef<typeof ScrollAreaPrimitive.ScrollAreaScrollbar>
>(({ className, orientation = "vertical", ...props }, ref) => (
  <ScrollAreaPrimitive.ScrollAreaScrollbar
    ref={ref}
    data-slot="scroll-area-scrollbar"
    orientation={orientation}
    className={cn(
      "z-20 flex touch-none select-none transition-colors print:hidden",
      orientation === "vertical" &&
        "h-full w-2 border-l border-l-transparent p-[1px]",
      orientation === "horizontal" &&
        "h-2 flex-col border-t border-t-transparent p-[1px]",
      className
    )}
    {...props}
  >
    <ScrollAreaPrimitive.ScrollAreaThumb data-slot="scroll-area-thumb" className="relative flex-1 rounded-full bg-muted-foreground/35 hover:bg-muted-foreground/60" />
  </ScrollAreaPrimitive.ScrollAreaScrollbar>
))
ScrollBar.displayName = ScrollAreaPrimitive.ScrollAreaScrollbar.displayName

export { ScrollArea, ScrollBar }
