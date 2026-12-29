import {
  Copy,
  IndentDecrease,
  IndentIncrease,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from '@swhi/system-ui/icons'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconButton,
} from '@swhi/system-ui'
import type { PlanNode } from '@/types/domain'

export function WbsTreeNodeAction({
  node,
  onAdd,
  onIndent,
  onOutdent,
  onDuplicate,
  onDelete,
  onRename,
}: {
  node: PlanNode
  onAdd: () => void
  onIndent: () => void
  onOutdent: () => void
  onDuplicate: () => void
  onDelete: () => void
  onRename: () => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          type="button"
          variant="ghost"
          size="xs"
          className="shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 data-[state=open]:opacity-100"
          aria-label={`${node.name} 目录操作`}
          onClick={(event) => event.stopPropagation()}
        >
          <MoreHorizontal size={14} aria-hidden="true" />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
        <DropdownMenuItem onSelect={onRename}>
          <Pencil size={13} aria-hidden="true" />
          重命名
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onAdd}>
          <Plus size={13} aria-hidden="true" />
          新增子目录
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onIndent} disabled={node.isMilestone}>
          <IndentIncrease size={13} aria-hidden="true" />
          缩进一级
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onOutdent}>
          <IndentDecrease size={13} aria-hidden="true" />
          提升一级
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onDuplicate}>
          <Copy size={13} aria-hidden="true" />
          复制目录及子树
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onDelete}>
          <Trash2 size={13} aria-hidden="true" />
          删除目录及子树
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
