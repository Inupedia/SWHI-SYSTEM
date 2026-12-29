import {
  Copy,
  CopyPlus,
  IndentDecrease,
  IndentIncrease,
  Plus,
  Trash2,
} from '@swhi/system-ui/icons'
import { Button, FloatingActionBar, IconButton } from '@swhi/system-ui'
import type { PlanNode } from '@/types/domain'

export function PlanningWbsStructureActions({
  selectedNode,
  onAdd,
  onIndent,
  onOutdent,
  onDuplicate,
  onDelete,
}: {
  selectedNode?: PlanNode
  onAdd: (parentId: string | null) => void
  onIndent: (id: string) => void
  onOutdent: (id: string) => void
  onDuplicate: (id: string) => void
  onDelete: (id: string) => void
}) {
  return (
    <div
      className="ml-1 flex items-center gap-0.5 border-l border-border pl-2"
      role="group"
      aria-label="WBS 结构操作"
    >
      <IconButton
        type="button"
        variant="ghost"
        size="xs"
        aria-label="新增同级目录"
        tooltip="新增同级"
        onClick={() => onAdd(selectedNode?.parentId ?? null)}
      >
        <Plus size={14} aria-hidden="true" />
      </IconButton>
      <IconButton
        type="button"
        variant="ghost"
        size="xs"
        aria-label="新增子级目录"
        tooltip="新增子级"
        disabled={!selectedNode || selectedNode.isMilestone}
        onClick={() => onAdd(selectedNode?.id ?? null)}
      >
        <CopyPlus size={14} aria-hidden="true" />
      </IconButton>
      <IconButton
        type="button"
        variant="ghost"
        size="xs"
        aria-label="缩进一级"
        tooltip="缩进一级"
        disabled={!selectedNode}
        onClick={() => selectedNode && onIndent(selectedNode.id)}
      >
        <IndentIncrease size={14} aria-hidden="true" />
      </IconButton>
      <IconButton
        type="button"
        variant="ghost"
        size="xs"
        aria-label="提升一级"
        tooltip="提升一级"
        disabled={!selectedNode?.parentId}
        onClick={() => selectedNode && onOutdent(selectedNode.id)}
      >
        <IndentDecrease size={14} aria-hidden="true" />
      </IconButton>
      <IconButton
        type="button"
        variant="ghost"
        size="xs"
        aria-label="复制目录及子树"
        tooltip="复制目录及子树"
        disabled={!selectedNode}
        onClick={() => selectedNode && onDuplicate(selectedNode.id)}
      >
        <Copy size={14} aria-hidden="true" />
      </IconButton>
      <IconButton
        type="button"
        variant="ghost"
        size="xs"
        className="text-muted-foreground hover:bg-danger-soft hover:text-danger"
        aria-label="删除目录及子树"
        tooltip="删除目录及子树"
        disabled={!selectedNode}
        onClick={() => selectedNode && onDelete(selectedNode.id)}
      >
        <Trash2 size={14} aria-hidden="true" />
      </IconButton>
    </div>
  )
}

export function PlanningBatchSelectionBar({
  open,
  count,
  onCopy,
  onDelete,
  onClear,
}: {
  open: boolean
  count: number
  onCopy: () => void
  onDelete: () => void
  onClear: () => void
}) {
  return (
    <FloatingActionBar
      open={open}
      variant="docked"
      controlSize="xs"
      ariaLabel="WBS 批量操作"
      testId="planning-selection-bar"
      className="mb-2 shrink-0 rounded-lg border border-primary/20 bg-accent/55 px-2.5 py-1.5 text-accent-foreground shadow-none"
    >
      <span className="tabular">已选 {count} 项</span>
      <div className="flex items-center gap-1">
        <Button type="button" variant="ghost" size="xs" className="gap-1 px-2" onClick={onCopy}>
          <Copy size={12} aria-hidden="true" />
          复制
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          className="gap-1 px-2 text-danger hover:bg-danger-soft hover:text-danger"
          onClick={onDelete}
        >
          <Trash2 size={12} aria-hidden="true" />
          删除
        </Button>
        <Button type="button" variant="ghost" size="xs" className="px-2" onClick={onClear}>
          清除
        </Button>
      </div>
    </FloatingActionBar>
  )
}
