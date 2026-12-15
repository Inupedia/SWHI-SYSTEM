import type { LucideIcon } from 'lucide-react'
import { cn } from '../lib/cn'
import { Button } from '../ui/button'

export interface ContextMenuQuickAction {
  id: string
  label: string
  icon: LucideIcon
  onSelect: () => void
  disabled?: boolean
  destructive?: boolean
}

export interface ContextMenuActionRowProps {
  actions: ContextMenuQuickAction[]
  className?: string
  /** When true, row is visually anchored to the bottom of an upward-opening menu */
  attachBottom?: boolean
}

/**
 * Horizontal strip of up to four icon+label actions for context menus.
 */
export function ContextMenuActionRow({
  actions,
  className,
  attachBottom = false,
}: ContextMenuActionRowProps) {
  const row = actions.slice(0, 4)

  return (
    <div
      data-slot="context-menu-action-row"
      role="toolbar"
      aria-label="快捷操作"
      className={cn(
        'flex items-stretch gap-1 border-border bg-muted/40 p-1',
        attachBottom ? 'border-t' : 'border-b',
        className
      )}
    >
      {row.map((action) => {
        const Icon = action.icon
        return (
          <Button
            key={action.id}
            type="button"
            variant="ghost"
            size="sm"
            disabled={action.disabled}
            className={cn(
              'h-auto min-w-0 flex-1 flex-col gap-1 px-1 py-2 text-supporting',
              action.destructive && 'text-destructive hover:text-destructive'
            )}
            onClick={action.onSelect}
          >
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            <span className="max-w-full truncate">{action.label}</span>
          </Button>
        )
      })}
    </div>
  )
}