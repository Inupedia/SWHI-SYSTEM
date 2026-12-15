import type { ReactNode } from 'react'
import { cn } from '../lib/cn'

export interface StatusStripProps {
  left?: ReactNode
  center?: ReactNode
  right?: ReactNode
  className?: string
  /** Accessible name when no visible title is provided */
  ariaLabel?: string
}

/**
 * Compact three-slot footer strip for selection counts, coordinates, and actions.
 */
export function StatusStrip({
  left,
  center,
  right,
  className,
  ariaLabel = '状态栏',
}: StatusStripProps) {
  return (
    <footer
      data-slot="status-strip"
      role="status"
      aria-label={ariaLabel}
      className={cn(
        'flex h-7 min-h-7 shrink-0 items-center gap-2 border-t border-border bg-card px-2 text-caption text-muted-foreground',
        className
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2 tabular">{left}</div>
      <div className="flex shrink-0 items-center justify-center tabular">{center}</div>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2 tabular">{right}</div>
    </footer>
  )
}