import type { KeyboardEvent, ReactNode } from 'react'
import { Pin, PinOff, X } from 'lucide-react'
import { cn } from '../lib/cn'
import { Button } from '../ui/button'
import { ScrollArea } from '../ui/scroll-area'

export interface SidebarTab {
  id: string
  label: ReactNode
  /** Native tooltip / accessibility hint (e.g. full path). */
  title?: string
  pinned?: boolean
  closable?: boolean
}

export interface SidebarTabListProps {
  tabs: SidebarTab[]
  activeId?: string
  onSelect?: (id: string) => void
  onClose?: (id: string) => void
  onPinToggle?: (id: string, pinned: boolean) => void
  header?: ReactNode
  className?: string
  ariaLabel?: string
}

/**
 * Vertical workspace tabs (Arc-like): full-width title row; pin/close overlay on
 * hover/focus instead of permanently reserving trailing button columns.
 */
export function SidebarTabList({
  tabs,
  activeId,
  onSelect,
  onClose,
  onPinToggle,
  header,
  className,
  ariaLabel = '工作区标签',
}: SidebarTabListProps) {
  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, id: string) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onSelect?.(id)
    }
  }

  return (
    <nav
      data-slot="sidebar-tab-list"
      aria-label={ariaLabel}
      className={cn('flex min-h-0 min-w-0 flex-col overflow-hidden bg-transparent', className)}
    >
      {header ? <div className="shrink-0 border-b border-border px-2 py-2">{header}</div> : null}
      <ScrollArea className="min-h-0 flex-1" contentClassName="p-1">
        <div role="tablist" aria-orientation="vertical" className="flex flex-col gap-px">
          {tabs.map((tab) => {
            const selected = tab.id === activeId
            const closable = tab.closable !== false
            const showActions = Boolean(onPinToggle || (closable && onClose))
            return (
              <div
                key={tab.id}
                className={cn(
                  'group relative flex min-h-8 min-w-0 items-stretch rounded-[2px]',
                  selected ? 'bg-secondary' : 'hover:bg-muted/80'
                )}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  id={`sidebar-tab-${tab.id}`}
                  title={tab.title}
                  aria-label={
                    tab.title && typeof tab.label === 'string'
                      ? `${tab.label} · ${tab.title}`
                      : undefined
                  }
                  className={cn(
                    'flex min-h-8 min-w-0 w-full flex-1 items-center gap-1.5 px-2 py-1 text-left text-control outline-none',
                    selected
                      ? 'font-medium text-foreground'
                      : 'text-muted-foreground group-hover:text-foreground'
                  )}
                  onClick={() => onSelect?.(tab.id)}
                  onKeyDown={(event) => onTabKeyDown(event, tab.id)}
                  onAuxClick={(event) => {
                    if (event.button === 1 && closable && onClose) {
                      event.preventDefault()
                      onClose(tab.id)
                    }
                  }}
                >
                  {tab.pinned ? (
                    <Pin className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                  ) : null}
                  <span className="min-w-0 flex-1 truncate" title={tab.title}>
                    {tab.label}
                  </span>
                </button>

                {showActions ? (
                  <div
                    className={cn(
                      'pointer-events-none absolute inset-y-0 right-0 flex items-center gap-0.5 pr-0.5',
                      'opacity-0 transition-opacity',
                      'group-hover:pointer-events-auto group-hover:opacity-100',
                      'group-focus-within:pointer-events-auto group-focus-within:opacity-100',
                      /* Soft fade so truncated title doesn't collide with icons */
                      selected
                        ? 'bg-gradient-to-l from-secondary from-60% to-transparent pl-4'
                        : 'bg-gradient-to-l from-muted/95 from-60% to-transparent pl-4 group-hover:from-muted'
                    )}
                  >
                    {onPinToggle ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        tabIndex={-1}
                        aria-label={tab.pinned ? '取消固定标签' : '固定标签'}
                        onClick={(event) => {
                          event.stopPropagation()
                          onPinToggle(tab.id, !tab.pinned)
                        }}
                      >
                        {tab.pinned ? (
                          <PinOff className="size-3.5" aria-hidden="true" />
                        ) : (
                          <Pin className="size-3.5" aria-hidden="true" />
                        )}
                      </Button>
                    ) : null}
                    {closable && onClose ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        tabIndex={-1}
                        aria-label="关闭标签"
                        onClick={(event) => {
                          event.stopPropagation()
                          onClose(tab.id)
                        }}
                        onMouseDown={(event) => {
                          if (event.button === 1) event.preventDefault()
                        }}
                      >
                        <X className="size-3.5" aria-hidden="true" />
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
      </ScrollArea>
    </nav>
  )
}
