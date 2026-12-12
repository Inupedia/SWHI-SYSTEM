import * as m from '@swhi/system-ui/motion/m'
import { useReducedMotion } from '@swhi/system-ui/motion'
import { motionTransitions } from '@swhi/system-ui/lib/motion'
import { ScrollArea } from '@swhi/system-ui/ui/scroll-area'
import { onTableViewportKeyDown } from '@swhi/system-ui/patterns/workspace'
import { useMemo, useState } from 'react'
import {
  ChevronRight,
  Copy,
  FolderTree,
  GripVertical,
  IndentDecrease,
  IndentIncrease,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from '@swhi/system-ui/icons'
import {
  dragAndDropFeature,
  hotkeysCoreFeature,
  keyboardDragAndDropFeature,
  selectionFeature,
  syncDataLoaderFeature,
  type DragTarget,
} from '@swhi/system-ui/headless-tree/core'
import { useTree } from '@swhi/system-ui/headless-tree/react'
import { Tree, TreeDragLine, TreeItem } from '@swhi/system-ui/reui/tree'
import { Button } from '@swhi/system-ui/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@swhi/system-ui/ui/dropdown-menu'
import { Input } from '@swhi/system-ui/ui/input'
import { Checkbox } from '@swhi/system-ui/ui/checkbox'
import { Empty, ToneBadge } from '@swhi/system-ui/patterns/patterns'
import { cn } from '@swhi/system-ui/lib/cn'
import type { PlanNode } from '@/types/domain'
import { dateText } from '@/app/utils'
import { aggregateProgress, wbsContext } from './wbs'

const ROOT_ID = '__wbs_root__'

interface WbsTreeItem {
  id: string
  node: PlanNode | null
}

interface Props {
  nodes: PlanNode[]
  selectedId: string
  onSelect: (id: string) => void
  editable: boolean
  canEditNode?: (node: PlanNode) => boolean
  canAddRoot?: boolean
  expandedIds: Set<string>
  expandedInitialized: boolean
  onExpandedChange: (ids: Set<string>) => void
  checkedIds: Set<string>
  onToggleChecked: (id: string, checked: boolean) => void
  onMove: (dragId: string, parentId: string | null, index: number) => void
  onAdd: (parentId: string | null) => void
  onIndent: (id: string) => void
  onOutdent: (id: string) => void
  onDuplicate: (id: string) => void
  onDelete: (id: string) => void
  onRename: (id: string, name: string) => void
  disciplineName: (id: string | null) => string
  personName: (id: string | null) => string
  search: string
}

function TreeNodeAction({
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
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-7 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 data-[state=open]:opacity-100"
          aria-label={`${node.name} 目录操作`}
          onClick={(event) => event.stopPropagation()}
        >
          <MoreHorizontal size={14} aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
        <DropdownMenuItem onSelect={onRename}>
          <Pencil size={13} aria-hidden="true" />重命名
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onAdd}>
          <Plus size={13} aria-hidden="true" />新增子目录
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onIndent} disabled={node.isMilestone}>
          <IndentIncrease size={13} aria-hidden="true" />缩进一级
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onOutdent}>
          <IndentDecrease size={13} aria-hidden="true" />提升一级
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onDuplicate}>
          <Copy size={13} aria-hidden="true" />复制目录及子树
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onDelete}>
          <Trash2 size={13} aria-hidden="true" />删除目录及子树
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function TreeView({
  nodes,
  selectedId,
  onSelect,
  editable,
  canEditNode,
  canAddRoot,
  expandedIds,
  expandedInitialized,
  onExpandedChange,
  checkedIds,
  onToggleChecked,
  onMove,
  onAdd,
  onIndent,
  onOutdent,
  onDuplicate,
  onDelete,
  onRename,
  disciplineName,
  personName,
  search,
}: Props) {

  const [renamingId, setRenamingId] = useState('')
  const [renamingValue, setRenamingValue] = useState('')
  const ctx = useMemo(() => wbsContext(nodes), [nodes])
  const nodeEditable = (node: PlanNode) => editable && (canEditNode ? canEditNode(node) : true)
  const effectiveExpanded = useMemo(
    () =>
      expandedInitialized
        ? [...expandedIds]
        : nodes.filter((node) => (ctx.children.get(node.id)?.length ?? 0) > 0).map((node) => node.id),
    [ctx.children, expandedIds, expandedInitialized, nodes],
  )

  const tree = useTree<WbsTreeItem>({
    rootItemId: ROOT_ID,
    getItemName: (item) => item.getItemData().node?.name ?? '计划目录',
    isItemFolder: (item) => {
      if (item.getId() === ROOT_ID) return true
      return (ctx.children.get(item.getId())?.length ?? 0) > 0
    },
    dataLoader: {
      getItem: (id): WbsTreeItem => id === ROOT_ID
        ? { id: ROOT_ID, node: null }
        : { id, node: nodes.find((node) => node.id === id) ?? null },
      getChildren: (id) => id === ROOT_ID
        ? (ctx.children.get(null) ?? []).map((node) => node.id)
        : (ctx.children.get(id) ?? []).map((node) => node.id),
    },
    state: {
      expandedItems: effectiveExpanded,
      selectedItems: selectedId ? [selectedId] : [],
    },
    setExpandedItems: (updater) => {
      const next = typeof updater === 'function' ? updater(effectiveExpanded) : updater
      onExpandedChange(new Set(next))
    },
    features: [
      syncDataLoaderFeature,
      selectionFeature,
      hotkeysCoreFeature,
      dragAndDropFeature,
      keyboardDragAndDropFeature,
    ],
    canDrag: (items) => editable && items.every((item) => {
      const node = ctx.byId.get(item.getId())
      return Boolean(node && nodeEditable(node))
    }),
    canReorder: true,
    canDrop: (items, target) => {
      if (!editable) return false
      const targetId = target.item.getId()
      if (targetId === ROOT_ID) return canAddRoot ?? editable
      const targetNode = ctx.byId.get(targetId)
      if (!targetNode || targetNode.isMilestone || !nodeEditable(targetNode)) return false
      return !items.some((item) => {
        const id = item.getId()
        if (id === targetId) return true
        let parentId = targetNode.parentId
        const seen = new Set<string>()
        while (parentId) {
          if (parentId === id) return true
          if (seen.has(parentId)) break
          seen.add(parentId)
          parentId = ctx.byId.get(parentId)?.parentId ?? null
        }
        return false
      })
    },
    onDrop: (items, target: DragTarget<WbsTreeItem>) => {
      if (!items.length) return
      const parentId = target.item.getId() === ROOT_ID ? null : target.item.getId()
      const index = 'childIndex' in target ? target.childIndex : 0
      onMove(items[0].getId(), parentId, index)
    },
    openOnDropDelay: 500,
  })



  const structureKey = useMemo(
    () => nodes.map((node) => `${node.id}:${node.parentId}:${node.order}`).sort().join('|'),
    [nodes],
  )
  const query = search.trim().toLowerCase()
  const matchIds = useMemo(() => new Set(nodes.filter((node) =>
    !query || `${node.name} ${node.scope} ${node.outputRequirement}`.toLowerCase().includes(query),
  ).map((node) => node.id)), [nodes, query])

  const startRename = (node: PlanNode) => {
    if (!nodeEditable(node)) return
    setRenamingId(node.id)
    setRenamingValue(node.name)
  }
  const commitRename = (node: PlanNode) => {
    const next = renamingValue.trim()
    if (next && next !== node.name && nodeEditable(node)) onRename(node.id, next)
    setRenamingId('')
  }

  const rows = tree.getItems()
  const reduceMotion = useReducedMotion()
  const draggedItems = tree.getState().dnd?.draggedItems
  const arrangeRows = !reduceMotion && rows.length <= 48
  const layoutKey = `${structureKey}:${rows.length}`
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-structure-key={structureKey}>
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-3 py-2">
        <div className="flex min-w-0 items-center gap-2 text-supporting text-muted-foreground">
          <FolderTree size={14} aria-hidden="true" />
          <span className="truncate">WBS 目录 · {nodes.length} 项</span>
          {query ? <ToneBadge tone="info">{matchIds.size} 匹配</ToneBadge> : null}
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-control"
            onClick={() => onAdd(null)}
            disabled={!(canAddRoot ?? editable)}
          >
            <Plus size={13} aria-hidden="true" />一级目录
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7 text-muted-foreground"
            aria-label="展开全部"
            title="展开全部"
            onClick={() => onExpandedChange(new Set(nodes.filter((node) => (ctx.children.get(node.id)?.length ?? 0) > 0).map((node) => node.id)))}
          >
            <ChevronRight size={14} className="rotate-90" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7 text-muted-foreground"
            aria-label="折叠全部"
            title="折叠全部"
            onClick={() => onExpandedChange(new Set())}
          >
            <ChevronRight size={14} className="-rotate-90" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {!nodes.length ? (
        <div className="p-4">
          <Empty
            title="目录为空"
            detail="从一级目录开始搭建 WBS；新增后可在列表或甘特图中拖动调整层级。"
            className="min-h-[260px]"
            action={editable ? (
              <Button type="button" onClick={() => onAdd(null)}>
                <Plus size={14} aria-hidden="true" />新增一级目录
              </Button>
            ) : undefined}
          />
        </div>
      ) : (
        <ScrollArea
          axis="both"
          className="flex-1"
          contentClassName="px-3 py-2.5 max-sm:px-2"
          viewportProps={{
            role: 'region',
            tabIndex: 0,
            'aria-label': 'WBS 目录滚动区域',
            onKeyDown: onTableViewportKeyDown,
          }}
        >
          <Tree tree={tree} indent={18} className="relative w-full" aria-label="WBS 计划目录">
            {rows.map((item) => {
              // Read through the live node map: Headless Tree caches item
              // payloads, but inline edits must paint immediately.
              const node = ctx.byId.get(item.getId())
              if (!node) return null
              const depth = ctx.depth.get(node.id) ?? 1
              const wbs = ctx.wbs.get(node.id) ?? ''
              const children = ctx.children.get(node.id)?.length ?? 0
              const progress = aggregateProgress(ctx, node)
              const selected = node.id === selectedId
              const matched = !query || matchIds.has(node.id)
              const rowEditable = nodeEditable(node)
              return (
                <TreeItem
                  key={item.getId()}
                  item={item}
                  asChild
                  className="group relative block w-full text-left outline-hidden"
                >
                  <m.div
                    layout={arrangeRows ? 'position' : false}
                    layoutDependency={layoutKey}
                    transition={{ layout: motionTransitions.selection }}
                    className={cn(
                      'relative mb-1 flex min-h-10 items-center gap-1.5 rounded-lg border border-transparent py-1.5 ps-[calc(var(--tree-padding)+6px)] pr-2 transition-[background-color,border-color,opacity] duration-(--motion-feedback) last:mb-0 max-sm:gap-1 max-sm:pr-1',
                      'hover:bg-accent/55 focus-within:bg-accent/55',
                      selected && 'border-primary/30 bg-accent text-accent-foreground',
                      (!matched || draggedItems?.some((entry) => entry.getId() === node.id)) && 'opacity-50',
                      item.isDragTarget() && 'border-primary/35 bg-primary/[0.06]',
                    )}
                    data-depth={depth}
                    onClick={(event) => {
                      event.stopPropagation()
                      onSelect(node.id)
                      item.select()
                    }}
                  >
                    {editable ? <Checkbox
                      aria-label={`选择 ${node.name}`}
                      checked={checkedIds.has(node.id)}
                      disabled={!rowEditable}
                      className="size-3.5 shrink-0"
                      onClick={(event) => event.stopPropagation()}
                      onCheckedChange={(checked) => onToggleChecked(node.id, checked === true)}
                    /> : null}

                    <button
                      type="button"
                      className="grid size-6 shrink-0 cursor-grab place-items-center rounded text-muted-foreground/50 hover:bg-muted hover:text-foreground active:cursor-grabbing disabled:cursor-default disabled:opacity-35"
                      aria-label={`拖动 ${node.name}`}
                      title={rowEditable ? '拖动调整层级或顺序' : '无权调整此目录'}
                      disabled={!rowEditable}
                      {...item.getDragHandleProps()}
                      onClick={(event) => event.stopPropagation()}
                    >
                      <GripVertical size={13} aria-hidden="true" />
                    </button>

                    {children ? (
                      <button
                        type="button"
                        className="grid size-6 shrink-0 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                        aria-label={item.isExpanded() ? `折叠 ${node.name}` : `展开 ${node.name}`}
                        onClick={(event) => {
                          event.stopPropagation()
                          const next = new Set(effectiveExpanded)
                          if (item.isExpanded()) next.delete(node.id)
                          else next.add(node.id)
                          onExpandedChange(next)
                        }}
                      >
                        <ChevronRight
                          size={14}
                          className={cn('transition-transform', item.isExpanded() && 'rotate-90')}
                          aria-hidden="true"
                        />
                      </button>
                    ) : (
                      <span className="size-6 shrink-0" aria-hidden="true" />
                    )}

                    <span className="min-w-9 shrink-0 text-right text-supporting font-semibold tabular text-muted-foreground max-sm:min-w-7">
                      {wbs}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-1.5">
                        {renamingId === node.id ? (
                          <Input
                            autoFocus
                            className="h-6 min-w-0 flex-1 px-1.5 text-control"
                            value={renamingValue}
                            aria-label="目录名称"
                            onChange={(event) => setRenamingValue(event.target.value)}
                            onBlur={() => commitRename(node)}
                            onClick={(event) => event.stopPropagation()}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') { event.preventDefault(); commitRename(node) }
                              if (event.key === 'Escape') { event.preventDefault(); setRenamingId('') }
                            }}
                          />
                        ) : (
                          <button
                            type="button"
                            className="min-w-0 truncate text-left text-control font-medium text-foreground hover:text-primary"
                            onClick={(event) => { event.stopPropagation(); onSelect(node.id); item.select() }}
                            onDoubleClick={(event) => { event.stopPropagation(); startRename(node) }}
                            title={node.name}
                          >
                            {node.name}
                          </button>
                        )}
                        {node.isMilestone ? (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-warning-soft px-1.5 py-px text-supporting font-medium text-warning">
                            里程碑
                          </span>
                        ) : null}
                        {node.predecessorIds.length ? (
                          <span className="shrink-0 text-supporting text-muted-foreground" title={`${node.predecessorIds.length} 项前置`}>
                            ⇢{node.predecessorIds.length}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-supporting text-muted-foreground">
                        <span className="truncate">{disciplineName(node.disciplineId) || '项目节点'}</span>
                        {node.ownerId ? <span className="truncate">· {personName(node.ownerId)}</span> : null}
                        {node.startDate || node.endDate ? (
                          <span className="tabular">
                            · {node.startDate ? dateText(node.startDate) : '—'} – {node.endDate ? dateText(node.endDate) : '—'}
                          </span>
                        ) : null}
                        {children ? <span>· {children} 子项</span> : null}
                      </div>
                    </div>

                    <div
                      className="hidden w-20 shrink-0 items-center gap-1.5 sm:flex"
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={progress}
                      aria-label={children ? `汇总完成 ${progress}%` : `完成 ${progress}%`}
                    >
                      <span className="h-1 flex-1 overflow-hidden rounded-full bg-info-soft">
                        <span className={cn('block h-full rounded-full', progress >= 100 ? 'bg-success' : 'bg-info')} style={{ width: `${progress}%` }} />
                      </span>
                      <span className="w-7 text-right text-supporting tabular text-muted-foreground">{progress}%</span>
                    </div>

                    {rowEditable ? (
                      <TreeNodeAction
                        node={node}
                        onAdd={() => onAdd(node.id)}
                        onIndent={() => onIndent(node.id)}
                        onOutdent={() => onOutdent(node.id)}
                        onDuplicate={() => onDuplicate(node.id)}
                        onDelete={() => onDelete(node.id)}
                        onRename={() => startRename(node)}
                      />
                    ) : null}
                  </m.div>
                </TreeItem>
              )
            })}
            <TreeDragLine />
          </Tree>
        </ScrollArea>
      )}
    </div>
  )
}

/** Remounts on structural edits so Headless Tree rebuilds from the new data. */
export function WbsTree(props: Props) {
  const structureKey = useMemo(
    () => props.nodes.map((node) => `${node.id}:${node.parentId}:${node.order}`).sort().join('|'),
    [props.nodes],
  )
  return <TreeView key={structureKey} {...props} />
}
