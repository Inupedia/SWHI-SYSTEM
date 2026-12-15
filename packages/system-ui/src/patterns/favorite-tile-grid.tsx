import type { ComponentType, KeyboardEvent, ReactNode, SVGProps } from 'react'
import { cn } from '../lib/cn'

export type FavoriteTileIcon = ComponentType<SVGProps<SVGSVGElement>>

export interface FavoriteTileItem {
  id: string
  label: string
  icon?: FavoriteTileIcon
  /** Public URL for Arke (or other) SVG art — preferred over Lucide `icon`. */
  iconSrc?: string
  /** Optional short caption under the label */
  detail?: ReactNode
}

export interface FavoriteTileGridProps {
  items: FavoriteTileItem[]
  columns?: 2 | 3
  onActivate?: (id: string) => void
  className?: string
  ariaLabel?: string
  emptyLabel?: string
}

/**
 * Compact quick-entry tiles (SWHI Liquid Glass tokens).
 * Drag-and-drop sorting is intentionally deferred.
 */
export function FavoriteTileGrid({
  items,
  columns = 3,
  onActivate,
  className,
  ariaLabel = '快捷入口',
  emptyLabel = '暂无快捷入口',
}: FavoriteTileGridProps) {
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, id: string) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onActivate?.(id)
    }
  }

  return (
    <div
      data-slot="favorite-tile-grid"
      role="list"
      aria-label={ariaLabel}
      className={cn(
        'grid gap-1',
        columns === 2 ? 'grid-cols-2' : 'grid-cols-3',
        className
      )}
    >
      {items.length === 0 ? (
        <p className="col-span-full px-1 py-2 text-center text-caption text-muted-foreground">
          {emptyLabel}
        </p>
      ) : (
        items.map((item) => {
          const Icon = item.icon
          return (
            <button
              key={item.id}
              type="button"
              role="listitem"
              className={cn(
                'group flex flex-col items-center gap-0.5 rounded-[2px] px-1 py-1.5 text-center',
                'transition-[background-color,transform]',
                'hover:bg-muted/55',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                'active:scale-[0.98]'
              )}
              onClick={() => onActivate?.(item.id)}
              onKeyDown={(event) => onKeyDown(event, item.id)}
            >
              <span className="flex size-8 items-center justify-center rounded-[2px] bg-secondary">
                {item.iconSrc ? (
                  <img
                    src={item.iconSrc}
                    alt=""
                    className="size-5 object-contain"
                    draggable={false}
                    aria-hidden="true"
                  />
                ) : Icon ? (
                  <Icon className="size-4 text-foreground/80" aria-hidden="true" />
                ) : null}
              </span>
              <span className="w-full truncate text-caption font-medium leading-tight text-foreground">
                {item.label}
              </span>
              {item.detail ? (
                <span className="w-full truncate text-caption text-muted-foreground">{item.detail}</span>
              ) : null}
            </button>
          )
        })
      )}
    </div>
  )
}
