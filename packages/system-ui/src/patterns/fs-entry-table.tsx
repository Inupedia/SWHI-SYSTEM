import { useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { cn } from '../lib/cn'
import { FileGlyph } from './file-glyph'

export interface FsEntryTableRow {
  id: string
  name: string
  kind: 'file' | 'folder'
  extension?: string
  mimeType?: string
  modifiedLabel?: string
  sizeLabel?: string
  typeLabel?: string
  selected?: boolean
}

export interface FsEntryActivateEvent {
  id: string
  /** Ctrl/Meta click → toggle; Shift → range; plain → replace */
  mode: 'replace' | 'toggle' | 'range'
  event: MouseEvent | KeyboardEvent
}

export interface FsEntryTableProps {
  rows: FsEntryTableRow[]
  /** Single-select (legacy). Ignored when `selectedIds` is provided. */
  selectedId?: string | null
  /** Multi-select set */
  selectedIds?: ReadonlySet<string> | readonly string[]
  onSelect?: (id: string) => void
  onActivate?: (detail: FsEntryActivateEvent) => void
  onOpen?: (id: string) => void
  /** When false, selection wash uses muted token (inactive pane). Default true. */
  paneFocused?: boolean
  empty?: ReactNode
  className?: string
  ariaLabel?: string
  /** Optional wrapper per data row (e.g. ContextMenu). */
  wrapRow?: (row: FsEntryTableRow, children: ReactNode) => ReactNode
  /** Estimated row height for virtualization (px). */
  estimateRowHeight?: number
}

const ROW_HEIGHT = 28

function formatFallbackType(kind: 'file' | 'folder', typeLabel?: string): string {
  if (typeLabel) return typeLabel
  return kind === 'folder' ? '文件夹' : '文件'
}

function isSelected(
  id: string,
  rowSelected: boolean | undefined,
  selectedId: string | null | undefined,
  selectedIds: ReadonlySet<string> | readonly string[] | undefined
): boolean {
  if (rowSelected != null) return rowSelected
  if (selectedIds) {
    if ('has' in selectedIds && typeof selectedIds.has === 'function') {
      return selectedIds.has(id)
    }
    return (selectedIds as readonly string[]).includes(id)
  }
  return id === selectedId
}

/**
 * Details-view entry table (Name / Date modified / Size / Type).
 * Virtualized rows for large directories; full-row inset wash.
 */
export function FsEntryTable({
  rows,
  selectedId,
  selectedIds,
  onSelect,
  onActivate,
  onOpen,
  paneFocused = true,
  empty,
  className,
  ariaLabel = '文件列表',
  wrapRow,
  estimateRowHeight = ROW_HEIGHT,
}: FsEntryTableProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => estimateRowHeight,
    overscan: 12,
    useFlushSync: false,
  })

  const emitActivate = (
    id: string,
    event: MouseEvent | KeyboardEvent,
    modeOverride?: FsEntryActivateEvent['mode']
  ) => {
    const mode =
      modeOverride ??
      (event.shiftKey ? 'range' : event.ctrlKey || event.metaKey ? 'toggle' : 'replace')
    if (onActivate) onActivate({ id, mode, event })
    else if (mode === 'replace') onSelect?.(id)
  }

  const onRowKeyDown = (event: KeyboardEvent<HTMLDivElement>, id: string) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      onOpen?.(id)
      return
    }
    if (event.key === ' ') {
      event.preventDefault()
      emitActivate(id, event, event.ctrlKey || event.metaKey ? 'toggle' : 'replace')
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const index = rows.findIndex((row) => row.id === id)
      if (index < 0) return
      const nextIndex = event.key === 'ArrowDown' ? index + 1 : index - 1
      const next = rows[nextIndex]
      if (!next) return
      emitActivate(next.id, event, event.shiftKey ? 'range' : 'replace')
      virtualizer.scrollToIndex(nextIndex, { align: 'auto' })
    }
  }

  return (
    <div
      data-slot="fs-entry-table"
      data-pane-focused={paneFocused ? '' : undefined}
      className={cn('flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden', className)}
    >
      {rows.length === 0 ? (
        <div className="flex flex-1 items-center justify-center p-6">{empty}</div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-1 py-0.5">
          <div className="sticky top-0 z-10 grid min-w-[36rem] grid-cols-[minmax(0,1fr)_7rem_4.5rem_7rem] gap-0 bg-card/90 px-1.5 py-1 text-caption font-medium text-muted-foreground/70 backdrop-blur-sm">
            <span>名称</span>
            <span>修改日期</span>
            <span className="tabular">大小</span>
            <span>类型</span>
          </div>
          <div
            ref={scrollRef}
            className="min-h-0 flex-1 overflow-auto"
            role="grid"
            aria-label={ariaLabel}
            aria-rowcount={rows.length}
          >
            <div
              className="relative min-w-[36rem] w-full"
              style={{ height: `${virtualizer.getTotalSize()}px` }}
            >
              {virtualizer.getVirtualItems().map((virtualRow) => {
                const row = rows[virtualRow.index]
                if (!row) return null
                const selected = isSelected(row.id, row.selected, selectedId, selectedIds)
                const wash = (
                  <div
                    className={cn(
                      'grid w-full grid-cols-[minmax(0,1fr)_7rem_4.5rem_7rem] items-center gap-0 rounded-[2px] px-1.5 py-0.5 transition-[background-color]',
                      selected
                        ? paneFocused
                          ? 'bg-secondary'
                          : 'bg-muted'
                        : 'group-hover:bg-muted/55'
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <FileGlyph
                        kind={row.kind}
                        name={row.name}
                        extension={row.extension}
                        mimeType={row.mimeType}
                        size="sm"
                      />
                      <span
                        className="min-w-0 truncate text-control font-medium text-foreground"
                        title={row.name}
                      >
                        {row.name}
                      </span>
                    </span>
                    <span className="truncate px-1 text-caption text-muted-foreground">
                      {row.modifiedLabel ?? '—'}
                    </span>
                    <span className="truncate px-1 text-caption tabular text-muted-foreground">
                      {row.kind === 'folder' ? '' : (row.sizeLabel ?? '—')}
                    </span>
                    <span className="truncate px-1 text-caption text-muted-foreground">
                      {formatFallbackType(row.kind, row.typeLabel)}
                    </span>
                  </div>
                )
                return (
                  <div
                    key={row.id}
                    role="row"
                    aria-rowindex={virtualRow.index + 1}
                    aria-selected={selected}
                    tabIndex={0}
                    className="group absolute left-0 top-0 w-full cursor-default outline-none"
                    style={{
                      height: `${virtualRow.size}px`,
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                    onClick={(event) => emitActivate(row.id, event)}
                    onDoubleClick={() => onOpen?.(row.id)}
                    onKeyDown={(event) => onRowKeyDown(event, row.id)}
                  >
                    {wrapRow ? wrapRow(row, wash) : wash}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
