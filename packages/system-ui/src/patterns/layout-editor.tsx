import { useMemo, useState } from 'react'
import { Eye, EyeOff, GripVertical } from 'lucide-react'
import { cn } from '../lib/cn'
import { SortableItem, SortableList } from '../dnd'
import { Button } from '../ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog'

export interface LayoutEditorBlock {
  id: string
  label: string
  hidden?: boolean
}

export interface LayoutEditorProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title?: string
  description?: string
  sidebarBlocks: LayoutEditorBlock[]
  toolbarButtons: LayoutEditorBlock[]
  onChangeSidebar: (next: LayoutEditorBlock[]) => void
  onChangeToolbar: (next: LayoutEditorBlock[]) => void
  onReset?: () => void
}

function BlockList({
  items,
  onChange,
  ariaLabel,
}: {
  items: LayoutEditorBlock[]
  onChange: (next: LayoutEditorBlock[]) => void
  ariaLabel: string
}) {
  const ids = useMemo(() => items.map((i) => i.id), [items])

  return (
    <div aria-label={ariaLabel}>
      <SortableList
        items={ids}
        orientation="vertical"
        onReorder={(nextIds) => {
          const map = new Map(items.map((i) => [i.id, i]))
          onChange(nextIds.map((id) => map.get(id)!).filter(Boolean))
        }}
      >
        <ul className="flex flex-col gap-1">
          {items.map((item) => (
            <SortableItem key={item.id} id={item.id}>
              {(state) => (
                <li
                  ref={state.setNodeRef}
                  style={state.style}
                  className={cn(
                    'flex items-center gap-2 rounded-lg border border-border/60 bg-card px-2 py-1.5',
                    state.isDragging && 'opacity-80 shadow-float'
                  )}
                >
                  <button
                    type="button"
                    className="touch-none text-muted-foreground"
                    aria-label={`拖动 ${item.label}`}
                    {...state.attributes}
                    {...state.listeners}
                  >
                    <GripVertical className="size-3.5" aria-hidden="true" />
                  </button>
                  <span className="min-w-0 flex-1 truncate text-control text-foreground">{item.label}</span>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    aria-label={item.hidden ? `显示 ${item.label}` : `隐藏 ${item.label}`}
                    onClick={() =>
                      onChange(
                        items.map((b) => (b.id === item.id ? { ...b, hidden: !b.hidden } : b))
                      )
                    }
                  >
                    {item.hidden ? (
                      <EyeOff className="size-3.5" aria-hidden="true" />
                    ) : (
                      <Eye className="size-3.5" aria-hidden="true" />
                    )}
                  </Button>
                </li>
              )}
            </SortableItem>
          ))}
        </ul>
      </SortableList>
    </div>
  )
}

/**
 * Layout Editor V1 — reorder/hide sidebar blocks + toolbar buttons (dnd-kit via SortableList).
 */
export function LayoutEditor({
  open,
  onOpenChange,
  title = '编辑布局',
  description = '拖拽调整侧栏区块与窗格工具按钮顺序；眼睛图标控制显隐。偏好仅保存在本机。',
  sidebarBlocks,
  toolbarButtons,
  onChangeSidebar,
  onChangeToolbar,
  onReset,
}: LayoutEditorProps) {
  const [tab, setTab] = useState<'sidebar' | 'toolbar'>('sidebar')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="macos-popover-glass max-w-md" data-slot="layout-editor">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="flex gap-1 border-b border-border/50 pb-2">
          <Button
            type="button"
            size="sm"
            variant={tab === 'sidebar' ? 'secondary' : 'ghost'}
            onClick={() => setTab('sidebar')}
          >
            侧栏
          </Button>
          <Button
            type="button"
            size="sm"
            variant={tab === 'toolbar' ? 'secondary' : 'ghost'}
            onClick={() => setTab('toolbar')}
          >
            工具条
          </Button>
        </div>
        <div className="max-h-72 overflow-auto py-2">
          {tab === 'sidebar' ? (
            <BlockList items={sidebarBlocks} onChange={onChangeSidebar} ariaLabel="侧栏区块" />
          ) : (
            <BlockList items={toolbarButtons} onChange={onChangeToolbar} ariaLabel="工具条按钮" />
          )}
        </div>
        <DialogFooter>
          {onReset ? (
            <Button type="button" variant="ghost" size="sm" onClick={onReset}>
              重置
            </Button>
          ) : null}
          <Button type="button" size="sm" onClick={() => onOpenChange(false)}>
            完成
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
