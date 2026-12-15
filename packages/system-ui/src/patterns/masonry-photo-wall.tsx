import type { KeyboardEvent, ReactNode } from 'react'
import { cn } from '../lib/cn'
import { ScrollArea } from '../ui/scroll-area'

export interface MasonryPhotoItem {
  id: string
  name: string
  /** Group key shown as sticky header, e.g. "2024年3月" */
  groupLabel: string
  /** Optional image URL; when absent a semantic placeholder is shown */
  src?: string
  aspectRatio?: number
  selected?: boolean
}

export interface MasonryPhotoWallProps {
  items: MasonryPhotoItem[]
  selectedId?: string | null
  onSelect?: (id: string) => void
  onOpen?: (id: string) => void
  empty?: ReactNode
  className?: string
  ariaLabel?: string
}

function groupItems(items: MasonryPhotoItem[]): Array<{ label: string; items: MasonryPhotoItem[] }> {
  const order: string[] = []
  const map = new Map<string, MasonryPhotoItem[]>()
  for (const item of items) {
    const label = item.groupLabel || '未分组'
    if (!map.has(label)) {
      map.set(label, [])
      order.push(label)
    }
    map.get(label)!.push(item)
  }
  return order.map((label) => ({ label, items: map.get(label)! }))
}

/**
 * Non-virtualized masonry photo wall with sticky month headers (demo-scale).
 */
export function MasonryPhotoWall({
  items,
  selectedId,
  onSelect,
  onOpen,
  empty,
  className,
  ariaLabel = '照片墙',
}: MasonryPhotoWallProps) {
  const groups = groupItems(items)

  const onItemKeyDown = (event: KeyboardEvent<HTMLButtonElement>, id: string) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onOpen?.(id)
    }
  }

  return (
    <div
      data-slot="masonry-photo-wall"
      aria-label={ariaLabel}
      className={cn('flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden', className)}
    >
      {items.length === 0 ? (
        <div className="flex min-h-0 flex-1 flex-col">{empty}</div>
      ) : (
        <ScrollArea className="min-h-0 flex-1" contentClassName="p-3">
          <div className="flex flex-col gap-5">
            {groups.map((group) => (
              <section key={group.label} className="flex flex-col gap-3">
                <header className="sticky top-0 z-10 -mx-1 bg-card/90 px-1 py-1.5 backdrop-blur-sm">
                  <h3 className="text-supporting font-semibold text-foreground">{group.label}</h3>
                </header>
                <div className="columns-2 gap-3 sm:columns-3 lg:columns-4">
                  {group.items.map((item) => {
                    const selected = item.selected ?? item.id === selectedId
                    const ratio = item.aspectRatio && item.aspectRatio > 0 ? item.aspectRatio : 4 / 3
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={cn(
                          'group mb-3 w-full break-inside-avoid overflow-hidden rounded-xl border text-left transition-[box-shadow,border-color]',
                          selected
                            ? 'border-primary shadow-soft ring-2 ring-ring'
                            : 'border-border/80 hover:border-border hover:shadow-soft'
                        )}
                        onClick={() => onSelect?.(item.id)}
                        onDoubleClick={() => onOpen?.(item.id)}
                        onKeyDown={(event) => onItemKeyDown(event, item.id)}
                        aria-pressed={selected}
                      >
                        <span
                          className="relative block w-full overflow-hidden bg-secondary"
                          style={{ aspectRatio: String(ratio) }}
                        >
                          {item.src ? (
                            <img
                              src={item.src}
                              alt=""
                              className="size-full object-cover"
                              loading="lazy"
                            />
                          ) : (
                            <span
                              className="flex size-full items-end bg-gradient-to-br from-secondary to-muted p-2"
                              aria-hidden="true"
                            >
                              <span className="truncate text-caption text-muted-foreground">
                                {item.name}
                              </span>
                            </span>
                          )}
                          <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-background/80 to-transparent px-2 py-1.5 opacity-0 transition-opacity group-hover:opacity-100 [[aria-pressed=true]_&]:opacity-100">
                            <span className="truncate text-caption font-medium text-foreground">
                              {item.name}
                            </span>
                          </span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              </section>
            ))}
          </div>
        </ScrollArea>
      )}
    </div>
  )
}
