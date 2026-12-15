import { useEffect, useRef, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '../lib/cn'
import { containTabKey, resolveSurfaceOpener } from '../lib/focus-trap'
import { Button } from '../ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog'
import { Kbd } from '../ui/kbd'
import { ScrollArea } from '../ui/scroll-area'

export interface QuickLookDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  subtitle?: string
  meta?: ReactNode
  children: ReactNode
  onPrevious?: () => void
  onNext?: () => void
  hasPrevious?: boolean
  hasNext?: boolean
  className?: string
}

export function QuickLookDialog({
  open,
  onOpenChange,
  title,
  subtitle,
  meta,
  children,
  onPrevious,
  onNext,
  hasPrevious = Boolean(onPrevious),
  hasNext = Boolean(onNext),
  className,
}: QuickLookDialogProps) {
  const contentRef = useRef<HTMLDivElement>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  const wasOpenRef = useRef(false)

  useEffect(() => {
    if (open) {
      wasOpenRef.current = true
      openerRef.current = resolveSurfaceOpener(contentRef.current, '[data-quick-look-opener]')
      return
    }
    if (wasOpenRef.current) {
      openerRef.current?.focus({ preventScroll: true })
      wasOpenRef.current = false
    }
  }, [open])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        ref={contentRef}
        scrollable={false}
        data-testid="quick-look-dialog"
        className={cn('max-w-2xl gap-0 p-0', className)}
        onKeyDown={(event) => {
          if (contentRef.current) containTabKey(event.nativeEvent, contentRef.current)
          if (event.key === ' ' && !event.metaKey && !event.ctrlKey && !event.altKey) {
            const target = event.target instanceof HTMLElement ? event.target : null
            if (
              target?.closest(
                'input, textarea, select, button, a, video, audio, [contenteditable="true"]'
              )
            ) {
              return
            }
            event.preventDefault()
            onOpenChange(false)
          }
          if ((event.key === 'n' || event.key === 'ArrowRight') && hasNext && onNext) {
            event.preventDefault()
            onNext()
          }
          if ((event.key === 'm' || event.key === 'ArrowLeft') && hasPrevious && onPrevious) {
            event.preventDefault()
            onPrevious()
          }
        }}
      >
        <DialogHeader className="gap-1 border-b border-border px-5 pb-3 pt-5">
          <DialogTitle className="pr-8 text-section-title">{title}</DialogTitle>
          {subtitle ? (
            <DialogDescription className="text-caption">{subtitle}</DialogDescription>
          ) : (
            <DialogDescription className="sr-only">{title} 快览</DialogDescription>
          )}
          {meta ? <div className="mt-2 text-supporting text-muted-foreground">{meta}</div> : null}
        </DialogHeader>

        <ScrollArea className="max-h-[min(32rem,60dvh)]" contentClassName="p-5">
          {children}
        </ScrollArea>

        <DialogFooter className="flex-row items-center justify-between gap-2 border-t border-border px-5 py-3">
          <div className="flex items-center gap-2 text-caption text-muted-foreground">
            <Kbd>Space</Kbd>
            <span>关闭</span>
            {(hasPrevious || hasNext) && (
              <>
                <span className="text-border">·</span>
                <Kbd>N</Kbd>
                <span>/</span>
                <Kbd>M</Kbd>
                <span>切换</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!hasPrevious}
              aria-label="上一项"
              onClick={onPrevious}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!hasNext}
              aria-label="下一项"
              onClick={onNext}
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => onOpenChange(false)}>
              关闭
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}