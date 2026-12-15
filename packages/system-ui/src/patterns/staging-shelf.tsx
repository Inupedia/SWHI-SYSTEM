import { useState, type DragEvent, type ReactNode } from 'react'
import { Trash2, X } from 'lucide-react'
import { cn } from '../lib/cn'
import { Button } from '../ui/button'
import { ScrollArea } from '../ui/scroll-area'

export interface StagingShelfItem {
  id: string
  label: string
  detail?: ReactNode
  /** When true, row is shown subdued and actions may be limited */
  inactive?: boolean
}

export interface StagingShelfProps {
  title?: ReactNode
  items: StagingShelfItem[]
  onRemoveItem?: (id: string) => void
  onClear?: () => void
  footer?: ReactNode
  className?: string
  ariaLabel?: string
  emptyLabel?: string
  /** Wrap each row (e.g. context menu). Receives item and the default row node. */
  wrapItem?: (item: StagingShelfItem, row: ReactNode) => ReactNode
  /** Return true when the drag payload is acceptable for drop. */
  canAcceptDrop?: (types: readonly string[]) => boolean
  onDrop?: (event: DragEvent<HTMLElement>) => void
}

export function StagingShelf({
  title = '暂存架',
  items,
  onRemoveItem,
  onClear,
  footer,
  className,
  ariaLabel = '文件暂存架',
  emptyLabel = '拖入文件或使用快捷键加入暂存架',
  wrapItem,
  canAcceptDrop,
  onDrop,
}: StagingShelfProps) {
  const count = items.length
  const [dropActive, setDropActive] = useState(false)
  const dropEnabled = Boolean(canAcceptDrop && onDrop)

  const onDragOver = (event: DragEvent<HTMLElement>) => {
    if (!dropEnabled || !canAcceptDrop?.(Array.from(event.dataTransfer.types))) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    setDropActive(true)
  }

  const onDragLeave = (event: DragEvent<HTMLElement>) => {
    if (!dropEnabled) return
    const related = event.relatedTarget as Node | null
    if (related && event.currentTarget.contains(related)) return
    setDropActive(false)
  }

  const handleDrop = (event: DragEvent<HTMLElement>) => {
    if (!dropEnabled || !canAcceptDrop?.(Array.from(event.dataTransfer.types))) return
    event.preventDefault()
    setDropActive(false)
    onDrop?.(event)
  }

  return (
    <aside
      data-slot="staging-shelf"
      data-drop-active={dropActive ? '' : undefined}
      aria-label={ariaLabel}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={handleDrop}
      className={cn(
        'flex min-h-0 min-w-0 flex-col overflow-hidden border border-border bg-card transition-[border-color,background-color]',
        dropActive && 'border-primary/70 bg-primary/5',
        className
      )}
    >
      <header className="flex shrink-0 items-center justify-between gap-1.5 border-b border-border px-2.5 py-1.5">
        <h2 className="text-supporting font-semibold text-foreground">{title}</h2>
        <div className="flex items-center gap-2">
          <span className="text-supporting tabular text-muted-foreground" aria-live="polite">
            {count}
          </span>
          {onClear && count > 0 ? (
            <Button type="button" variant="ghost" size="icon-xs" aria-label="清空暂存架" onClick={onClear}>
              <Trash2 className="size-3.5" aria-hidden="true" />
            </Button>
          ) : null}
        </div>
      </header>
      <ScrollArea className="min-h-0 flex-1" contentClassName="p-2">
        {count === 0 ? (
          <p className="px-2 py-6 text-center text-supporting text-muted-foreground">{emptyLabel}</p>
        ) : (
          <ul role="list" className="flex flex-col gap-1">
            {items.map((item) => {
              const row = (
                <li
                  className={cn(
                    'flex items-center gap-2 rounded-lg border border-border/80 px-2 py-1.5 text-control',
                    item.inactive && 'text-muted-foreground'
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-foreground">{item.label}</div>
                    {item.detail ? (
                      <div className="truncate text-supporting text-muted-foreground">{item.detail}</div>
                    ) : null}
                  </div>
                  {onRemoveItem ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`从暂存架移除 ${item.label}`}
                      onClick={() => onRemoveItem(item.id)}
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </Button>
                  ) : null}
                </li>
              )
              return (
                <div key={item.id}>{wrapItem ? wrapItem(item, row) : row}</div>
              )
            })}
          </ul>
        )}
      </ScrollArea>
      {footer ? (
        <footer className="shrink-0 border-t border-border px-3 py-2 text-supporting text-muted-foreground">
          {footer}
        </footer>
      ) : null}
    </aside>
  )
}