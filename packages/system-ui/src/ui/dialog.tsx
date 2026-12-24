'use client';

import * as React from 'react';
import * as DialogPrimitive from '@animate-ui/react/primitives/radix-ui/dialog';
import { X } from 'lucide-react';

import { cn } from '../lib/cn';
import { LiquidGlassPaneLayer } from '../lib/liquid-glass-surface';
import { ScrollArea } from './scroll-area';

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogPortal = DialogPrimitive.Portal;
const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    data-glass-skip=""
    className={cn(
      'fixed inset-0 z-[var(--z-dialog)] bg-black/30',
      className
    )}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

const DialogHeader = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    data-slot="dialog-header"
    className={cn('flex flex-col gap-1.5 pr-8 text-left', className)}
    {...props}
  />
);
DialogHeader.displayName = 'DialogHeader';

const DialogFooter = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    data-slot="dialog-footer"
    className={cn(
      'mt-6 flex flex-col-reverse gap-2.5 border-t border-border/65 pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end',
      '[[data-slot=dialog-footer-bar]>&]:mt-0 [[data-slot=dialog-footer-bar]>&]:border-t-0 [[data-slot=dialog-footer-bar]>&]:pt-0',
      className
    )}
    {...props}
  />
);
DialogFooter.displayName = 'DialogFooter';

function partitionDialogChildren(children: React.ReactNode): {
  headers: React.ReactNode[];
  body: React.ReactNode[];
  footers: React.ReactNode[];
} {
  const headers: React.ReactNode[] = [];
  const body: React.ReactNode[] = [];
  const footers: React.ReactNode[] = [];

  const visit = (node: React.ReactNode) => {
    React.Children.forEach(node, (child) => {
      if (child === null || child === undefined || typeof child === 'boolean') return;
      if (React.isValidElement<{ children?: React.ReactNode }>(child)) {
        if (child.type === React.Fragment) {
          visit(child.props.children);
          return;
        }
        if (child.type === DialogHeader) {
          headers.push(child);
          return;
        }
        if (child.type === DialogFooter) {
          footers.push(child);
          return;
        }
      }
      body.push(child);
    });
  };

  visit(children);
  return { headers, body, footers };
}

const DIALOG_CLOSE_BUTTON_BASE =
  'flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground opacity-85 ring-offset-background transition-colors hover:bg-foreground/10 hover:text-foreground hover:opacity-100 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none';

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    scrollContentClassName?: string;
    /** Optional fixed header slot; top-level `<DialogHeader>` children are also auto-pinned above the scroll area. */
    header?: React.ReactNode;
    footer?: React.ReactNode;
    /** Set false when children manage their own full-height flex layout (e.g. DocumentViewer, ModelSettings). */
    scrollable?: boolean;
    hideCloseButton?: boolean;
  }
>(
  (
    {
      className,
      children,
      scrollContentClassName,
      header,
      footer,
      scrollable = true,
      hideCloseButton = false,
      ...props
    },
    ref
  ) => {
    if (!scrollable) {
      return (
        <DialogPortal>
          <DialogOverlay />
          <DialogPrimitive.Content
            ref={ref}
            data-glass-host=""
            data-slot="dialog-content"
            className={cn(
              'fixed left-[50%] top-[50%] z-[var(--z-dialog)] flex max-h-[88dvh] w-[calc(100vw-2rem)] max-w-lg translate-x-[-50%] translate-y-[-50%] flex-col overflow-hidden rounded-3xl border border-border/80 bg-card/85 p-5 shadow-modal sm:p-6',
              className
            )}
            {...props}
          >
            <LiquidGlassPaneLayer kind="pane" />
            <div className="relative z-10 flex min-h-0 flex-1 flex-col">
              {children}
              {footer ? (
                <div
                  data-slot="dialog-footer-bar"
                  className="mt-4 shrink-0 border-t border-border/65 pt-4"
                >
                  {footer}
                </div>
              ) : null}
            </div>
            {!hideCloseButton && (
              <DialogPrimitive.Close
                data-slot="dialog-close"
                className={cn(DIALOG_CLOSE_BUTTON_BASE, 'absolute right-4 top-4 z-20')}
              >
                <X className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only">关闭</span>
              </DialogPrimitive.Close>
            )}
          </DialogPrimitive.Content>
        </DialogPortal>
      );
    }

    const { headers, body, footers } = partitionDialogChildren(children);
    const resolvedHeader = header ?? (headers.length > 0 ? headers : null);
    const resolvedFooter = footer ?? (footers.length > 0 ? footers : null);
    const hasBody = body.length > 0;

    return (
      <DialogPortal>
        <DialogOverlay />
        <DialogPrimitive.Content
          ref={ref}
          data-glass-host=""
          data-slot="dialog-content"
          className={cn(
            'fixed left-[50%] top-[50%] z-[var(--z-dialog)] flex max-h-[88dvh] w-[calc(100vw-2rem)] max-w-lg translate-x-[-50%] translate-y-[-50%] flex-col overflow-hidden rounded-3xl border border-border/80 bg-card/85 p-0 shadow-modal',
            className
          )}
          {...props}
        >
          <LiquidGlassPaneLayer kind="pane" />
          {resolvedHeader ? (
            <div
              data-slot="dialog-header-bar"
              className={cn(
                'relative z-10 flex shrink-0 items-start justify-between gap-4 px-5 pt-5 sm:px-6 sm:pt-6',
                hasBody ? 'border-b border-border/65 pb-4' : 'pb-5 sm:pb-6'
              )}
            >
              <div className="min-w-0 flex-1 [&_[data-slot=dialog-header]]:pr-0">
                {resolvedHeader}
              </div>
              {!hideCloseButton && (
                <DialogPrimitive.Close
                  data-slot="dialog-close"
                  className={cn(DIALOG_CLOSE_BUTTON_BASE, '-mr-1.5 -mt-1.5')}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  <span className="sr-only">关闭</span>
                </DialogPrimitive.Close>
              )}
            </div>
          ) : null}

          {hasBody ? (
            <ScrollArea
              className={cn(
                'relative z-10 min-h-0 flex-1',
                !resolvedHeader && !hideCloseButton && '[--scroll-header-height:52px]'
              )}
              contentClassName={cn(
                'grid gap-4 px-5 py-4 sm:px-6 sm:py-5',
                !resolvedHeader && 'pt-5 sm:pt-6',
                scrollContentClassName
              )}
            >
              {body}
            </ScrollArea>
          ) : null}

          {resolvedFooter ? (
            <div
              data-slot="dialog-footer-bar"
              className="relative z-10 shrink-0 border-t border-border/65 px-5 py-3.5 sm:px-6 sm:py-4"
            >
              {resolvedFooter}
            </div>
          ) : null}

          {!resolvedHeader && !hideCloseButton ? (
            <DialogPrimitive.Close
              data-slot="dialog-close"
              className={cn(DIALOG_CLOSE_BUTTON_BASE, 'absolute right-4 top-4 z-20')}
            >
              <X className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">关闭</span>
            </DialogPrimitive.Close>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPortal>
    );
  }
);
DialogContent.displayName = DialogPrimitive.Content.displayName;

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn('text-detail-title font-semibold wrap-anywhere', className)}
    {...props}
  />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn('max-w-[42ic] text-control wrap-anywhere text-muted-foreground', className)}
    {...props}
  />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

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
};
