"use client"

import * as React from "react"
import * as DialogPrimitive from "@animate-ui/react/primitives/radix-ui/dialog"
import { X } from "lucide-react"

import { cn } from "../lib/cn"
import { ScrollArea } from "./scroll-area"

const Dialog = DialogPrimitive.Root

const DialogTrigger = DialogPrimitive.Trigger

const DialogPortal = DialogPrimitive.Portal

const DialogClose = DialogPrimitive.Close

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      "fixed inset-0 z-[var(--z-dialog)] bg-black/30 backdrop-blur-[2px]",
      className
    )}
    {...props}
  />
))
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    scrollContentClassName?: string
    footer?: React.ReactNode
    /** Set false when children manage their own full-height flex layout (e.g. DocumentViewer). */
    scrollable?: boolean
    hideCloseButton?: boolean
  }
>(({ className, children, scrollContentClassName, footer, scrollable = true, hideCloseButton = false, ...props }, ref) => (
  <DialogPortal>
    <DialogOverlay />
    <DialogPrimitive.Content
      ref={ref}
      data-slot="dialog-content"
      className={cn(
        "fixed left-[50%] top-[50%] z-[var(--z-dialog)] flex max-h-[88dvh] w-[calc(100vw-2rem)] max-w-lg translate-x-[-50%] translate-y-[-50%] flex-col rounded-2xl border border-border bg-card p-5 shadow-modal sm:rounded-3xl sm:p-6",
        className
      )}
      {...props}
    >
      {scrollable ? (
        <ScrollArea className="-mx-1 -mt-1 min-h-0 flex-1" contentClassName={cn("grid gap-4 px-1 pt-1 pb-2", scrollContentClassName)}>
          {children}
        </ScrollArea>
      ) : (
        children
      )}
      {footer ? (
        <div
          data-slot="dialog-footer-bar"
          className="mt-4 shrink-0 border-t border-border/75 pt-4"
        >
          {footer}
        </div>
      ) : null}
      {!hideCloseButton && (
        <DialogPrimitive.Close className="absolute right-4 top-4 z-10 flex size-8 items-center justify-center rounded-full text-muted-foreground opacity-80 ring-offset-background transition-colors hover:bg-secondary hover:text-foreground hover:opacity-100 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none data-[state=open]:bg-accent data-[state=open]:text-muted-foreground">
          <X className="h-4 w-4" aria-hidden="true" />
          <span className="sr-only">关闭</span>
        </DialogPrimitive.Close>
      )}
    </DialogPrimitive.Content>
  </DialogPortal>
))
DialogContent.displayName = DialogPrimitive.Content.displayName

const DialogHeader = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      "flex flex-col gap-2 pr-8 text-left",
      className
    )}
    {...props}
  />
)
DialogHeader.displayName = "DialogHeader"

const DialogFooter = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    data-slot="dialog-footer"
    className={cn(
      "mt-6 flex flex-col-reverse gap-2 border-t border-border/75 pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end",
      "[[data-slot=dialog-footer-bar]>&]:mt-0 [[data-slot=dialog-footer-bar]>&]:border-t-0 [[data-slot=dialog-footer-bar]>&]:pt-0",
      className
    )}
    {...props}
  />
)
DialogFooter.displayName = "DialogFooter"

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn(
      "text-detail-title font-semibold wrap-anywhere",
      className
    )}
    {...props}
  />
))
DialogTitle.displayName = DialogPrimitive.Title.displayName

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn("max-w-[42ic] text-control wrap-anywhere text-muted-foreground", className)}
    {...props}
  />
))
DialogDescription.displayName = DialogPrimitive.Description.displayName

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogTrigger,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
}
