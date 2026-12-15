import type { KeyboardEvent, ReactNode } from 'react'
import { cn } from '../lib/cn'
import { ScrollArea } from '../ui/scroll-area'
import { FileGlyph } from './file-glyph'

export interface MillerColumnItem {
  id: string
  name: string
  kind: 'file' | 'folder'
  extension?: string
  mimeType?: string
  selected?: boolean
  detail?: ReactNode
}

export interface MillerColumn {
  id: string
  title?: string
  items: MillerColumnItem[]
  loading?: boolean
  empty?: ReactNode
}

export interface ColumnMillerViewProps {
  columns: MillerColumn[]
  /** Focused column index for keyboard */
  focusedColumnIndex?: number
  onFocusColumn?: (index: number) => void
  onSelectItem?: (columnIndex: number, itemId: string) => void
  onOpenItem?: (columnIndex: number, itemId: string) => void
  preview?: ReactNode
  className?: string
  ariaLabel?: string
  columnWidth?: number
}

/**
 * Miller Columns browse surface (Arke Columns role × InupediaOS tokens).
 */
export function ColumnMillerView({
  columns,
  focusedColumnIndex = 0,
  onFocusColumn,
  onSelectItem,
  onOpenItem,
  preview,
  className,
  ariaLabel = '分栏浏览',
  columnWidth = 220,
}: ColumnMillerViewProps) {
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      onFocusColumn?.(Math.min(columns.length - 1, focusedColumnIndex + 1))
      return
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      onFocusColumn?.(Math.max(0, focusedColumnIndex - 1))
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const col = columns[focusedColumnIndex]
    if (!col || col.items.length === 0) return
    const selectedIndex = col.items.findIndex((i) => i.selected)
    const base = selectedIndex >= 0 ? selectedIndex : 0
    const next =
      event.key === 'ArrowDown'
        ? Math.min(col.items.length - 1, base + 1)
        : Math.max(0, base - 1)
    const item = col.items[next]
    if (item) {
      event.preventDefault()
      onSelectItem?.(focusedColumnIndex, item.id)
    }
  }

  return (
    <div
      data-slot="column-miller-view"
      role="group"
      aria-label={ariaLabel}
      tabIndex={0}
      className={cn('flex min-h-0 min-w-0 flex-1 outline-none', className)}
      onKeyDown={onKeyDown}
    >
      <div className="flex min-h-0 min-w-0 flex-1 overflow-x-auto">
        {columns.map((column, columnIndex) => (
          <div
            key={column.id}
            className={cn(
              'flex h-full shrink-0 flex-col border-r border-border/50',
              columnIndex === focusedColumnIndex && 'bg-muted/20'
            )}
            style={{ width: columnWidth }}
            onClick={() => onFocusColumn?.(columnIndex)}
          >
            {column.title ? (
              <div className="truncate border-b border-border/40 px-2 py-1 text-caption font-medium text-muted-foreground">
                {column.title}
              </div>
            ) : null}
            <ScrollArea className="min-h-0 flex-1" contentClassName="p-1">
              {column.loading ? (
                <p className="px-2 py-4 text-caption text-muted-foreground">加载中…</p>
              ) : column.items.length === 0 ? (
                <div className="px-2 py-4">{column.empty ?? <p className="text-caption text-muted-foreground">空</p>}</div>
              ) : (
                <ul role="listbox" aria-label={column.title ?? `列 ${columnIndex + 1}`} className="flex flex-col gap-0.5">
                  {column.items.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={Boolean(item.selected)}
                        className={cn(
                          'flex w-full items-center gap-2 rounded-[2px] px-2 py-1 text-left text-control transition-[background-color]',
                          item.selected
                            ? 'bg-secondary font-medium text-foreground'
                            : 'text-foreground hover:bg-muted/55'
                        )}
                        onClick={(event) => {
                          event.stopPropagation()
                          onFocusColumn?.(columnIndex)
                          onSelectItem?.(columnIndex, item.id)
                        }}
                        onDoubleClick={(event) => {
                          event.stopPropagation()
                          onOpenItem?.(columnIndex, item.id)
                        }}
                      >
                        <FileGlyph
                          kind={item.kind}
                          name={item.name}
                          extension={item.extension}
                          mimeType={item.mimeType}
                          size="sm"
                        />
                        <span className="min-w-0 flex-1 truncate">{item.name}</span>
                      </button>
                      {item.detail ? (
                        <div className="px-2 pb-1 text-caption text-muted-foreground">{item.detail}</div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </ScrollArea>
          </div>
        ))}
        {preview ? (
          <div className="flex h-full min-w-[12rem] flex-1 flex-col border-l border-border/50 p-3">
            {preview}
          </div>
        ) : null}
      </div>
    </div>
  )
}
