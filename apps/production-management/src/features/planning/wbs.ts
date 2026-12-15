import type { PlanNode } from '@/types/domain'

/** A stable, pure hierarchy model shared by the tree, the Gantt and the inspector. */
export interface WbsContext {
  nodes: PlanNode[]
  byId: Map<string, PlanNode>
  children: Map<string | null, PlanNode[]>
  wbs: Map<string, string>
  depth: Map<string, number>
}

export interface WbsRow {
  node: PlanNode
  depth: number
  wbs: string
  childCount: number
}

export interface WbsMutation {
  nodes: PlanNode[]
  error: string | null
}

export function compareNodes(a: PlanNode, b: PlanNode) {
  // Stable sibling order: explicit order wins, ties keep source sequence.
  return a.order - b.order
}

export function wbsContext(nodes: PlanNode[]): WbsContext {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const children = new Map<string | null, PlanNode[]>()
  for (const node of nodes) {
    const parentId = node.parentId && byId.has(node.parentId) ? node.parentId : null
    const list = children.get(parentId) ?? []
    list.push(node)
    children.set(parentId, list)
  }
  for (const list of children.values()) list.sort(compareNodes)

  const wbs = new Map<string, string>()
  const depth = new Map<string, number>()
  const visit = (parentId: string | null, prefix: string, level: number, seen: Set<string>) => {
    const list = children.get(parentId) ?? []
    list.forEach((node, index) => {
      if (seen.has(node.id)) return
      const number = prefix ? `${prefix}.${index + 1}` : `${index + 1}`
      wbs.set(node.id, number)
      depth.set(node.id, level)
      const nextSeen = new Set(seen).add(node.id)
      visit(node.id, number, level + 1, nextSeen)
    })
  }
  visit(null, '', 1, new Set())
  return { nodes, byId, children, wbs, depth }
}

export function flattenWbs(ctx: WbsContext, expanded?: ReadonlySet<string> | null): WbsRow[] {
  const rows: WbsRow[] = []
  const visit = (parentId: string | null) => {
    for (const node of ctx.children.get(parentId) ?? []) {
      rows.push({
        node,
        depth: ctx.depth.get(node.id) ?? 1,
        wbs: ctx.wbs.get(node.id) ?? '',
        childCount: ctx.children.get(node.id)?.length ?? 0,
      })
      if (!expanded || expanded.has(node.id)) visit(node.id)
    }
  }
  visit(null)
  return rows
}

export function allNodeIds(ctx: WbsContext): string[] {
  return flattenWbs(ctx).map((row) => row.node.id)
}

export function descendantIds(ctx: WbsContext, id: string): Set<string> {
  const ids = new Set<string>()
  const visit = (parentId: string) => {
    for (const child of ctx.children.get(parentId) ?? []) {
      if (ids.has(child.id)) continue
      ids.add(child.id)
      visit(child.id)
    }
  }
  visit(id)
  return ids
}

export function siblingIds(ctx: WbsContext, node: PlanNode): string[] {
  return (ctx.children.get(node.parentId) ?? []).map((item) => item.id)
}

export function isNodeDescendant(ctx: WbsContext, ancestorId: string, id: string): boolean {
  let current = ctx.byId.get(id)
  const seen = new Set<string>()
  while (current?.parentId) {
    if (current.parentId === ancestorId) return true
    if (seen.has(current.parentId)) return false
    seen.add(current.parentId)
    current = ctx.byId.get(current.parentId)
  }
  return false
}

function siblingsWithout(nodes: PlanNode[], parentId: string | null, id: string): PlanNode[] {
  return nodes
    .filter((node) => node.parentId === parentId && node.id !== id)
    .sort(compareNodes)
}

function applyOrders(ordered: PlanNode[]): Map<string, number> {
  return new Map(ordered.map((node, index) => [node.id, index]))
}

/**
 * Move one node (and therefore its whole subtree) under a new parent at a
 * specific index. The new parent may be null for the root level. The index is
 * interpreted among the target parent's children after the moved node is
 * removed, which matches the drop-line shown by the tree.
 */
export function moveNode(nodes: PlanNode[], dragId: string, newParentId: string | null, index: number): WbsMutation {
  const drag = nodes.find((node) => node.id === dragId)
  if (!drag) return { nodes, error: '要移动的目录已不存在。' }
  const parent = newParentId ? nodes.find((node) => node.id === newParentId) : null
  if (newParentId && !parent) return { nodes, error: '目标上级目录已不存在。' }
  if (dragId === newParentId) return { nodes, error: '目录不能移动到自己下面。' }

  const ctx = wbsContext(nodes)
  if (newParentId && isNodeDescendant(ctx, dragId, newParentId))
    return { nodes, error: '不能把目录移动到自己的子目录中。' }
  if (parent?.isMilestone) return { nodes, error: '里程碑是末级节点，不能作为上级目录。' }

  const oldParentId = drag.parentId
  const oldOrdered = siblingsWithout(nodes, oldParentId, dragId)
  const newOrdered = oldParentId === newParentId
    ? oldOrdered
    : siblingsWithout(nodes, newParentId, dragId)
  const insertAt = Math.max(0, Math.min(Number.isFinite(index) ? index : newOrdered.length, newOrdered.length))
  newOrdered.splice(insertAt, 0, drag)

  const orderMap = new Map<string, number>()
  for (const [id, order] of applyOrders(newOrdered)) orderMap.set(id, order)
  if (oldParentId !== newParentId) {
    for (const [id, order] of applyOrders(oldOrdered)) orderMap.set(id, order)
  }

  return {
    nodes: nodes.map((node) => {
      if (node.id === dragId) return { ...node, parentId: newParentId, order: orderMap.get(node.id) ?? insertAt }
      return orderMap.has(node.id) ? { ...node, order: orderMap.get(node.id)! } : node
    }),
    error: null,
  }
}

export function moveSibling(nodes: PlanNode[], id: string, delta: -1 | 1): WbsMutation {
  const ctx = wbsContext(nodes)
  const node = ctx.byId.get(id)
  if (!node) return { nodes, error: '目录已不存在。' }
  const siblings = ctx.children.get(node.parentId) ?? []
  const index = siblings.findIndex((item) => item.id === id)
  const nextIndex = index + delta
  if (index < 0 || nextIndex < 0 || nextIndex >= siblings.length) return { nodes, error: null }
  return moveNode(nodes, id, node.parentId, nextIndex)
}

export function indentNode(nodes: PlanNode[], id: string): WbsMutation {
  const ctx = wbsContext(nodes)
  const node = ctx.byId.get(id)
  if (!node) return { nodes, error: '目录已不存在。' }
  const siblings = ctx.children.get(node.parentId) ?? []
  const index = siblings.findIndex((item) => item.id === id)
  const previous = siblings[index - 1]
  if (!previous) return { nodes, error: '已经是同级第一项，不能再缩进。' }
  if (previous.isMilestone) return { nodes, error: '上一项是里程碑，不能作为上级目录。' }
  const targetChildren = ctx.children.get(previous.id) ?? []
  return moveNode(nodes, id, previous.id, targetChildren.length)
}

export function outdentNode(nodes: PlanNode[], id: string): WbsMutation {
  const ctx = wbsContext(nodes)
  const node = ctx.byId.get(id)
  if (!node) return { nodes, error: '目录已不存在。' }
  const parent = node.parentId ? ctx.byId.get(node.parentId) : null
  if (!parent) return { nodes, error: '已经是一级目录，不能再提升。' }
  const parentSiblings = ctx.children.get(parent.parentId) ?? []
  const parentIndex = parentSiblings.findIndex((item) => item.id === parent.id)
  return moveNode(nodes, id, parent.parentId, parentIndex + 1)
}

export function duplicateSubtree(nodes: PlanNode[], id: string, planVersionId: string): { nodes: PlanNode[]; newId: string | null; error: string | null } {
  const ctx = wbsContext(nodes)
  const source = ctx.byId.get(id)
  if (!source) return { nodes, newId: null, error: '要复制的目录已不存在。' }
  const ids = [id, ...descendantIds(ctx, id)]
  const newIds = new Map(ids.map((oldId) => [oldId, `node-${crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`}`]))
  const cloned = ids.map((oldId) => {
    const original = ctx.byId.get(oldId)!
    const nextParentId = oldId === id
      ? source.parentId
      : original.parentId && newIds.has(original.parentId)
        ? newIds.get(original.parentId)!
        : original.parentId
    return {
      ...original,
      id: newIds.get(oldId)!,
      planVersionId,
      parentId: nextParentId,
      name: oldId === id ? `${original.name} 副本` : original.name,
      predecessorIds: original.predecessorIds
        .map((predecessorId) => newIds.get(predecessorId) ?? predecessorId)
        .filter((predecessorId) => predecessorId !== newIds.get(oldId)),
    }
  })
  const siblings = (ctx.children.get(source.parentId) ?? []).filter((node) => node.id !== id)
  const sourceIndex = (ctx.children.get(source.parentId) ?? []).findIndex((node) => node.id === id)
  const insertAt = sourceIndex < 0 ? siblings.length : sourceIndex + 1
  const rootClone = cloned.find((node) => node.id === newIds.get(id))!
  siblings.splice(insertAt, 0, rootClone)
  const orderMap = applyOrders(siblings)
  const next = [...nodes, ...cloned].map((node) => orderMap.has(node.id) ? { ...node, order: orderMap.get(node.id)! } : node)
  return { nodes: next, newId: newIds.get(id) ?? null, error: null }
}

export function deleteSubtree(nodes: PlanNode[], id: string): { nodes: PlanNode[]; removedIds: string[] } {
  const ctx = wbsContext(nodes)
  const node = ctx.byId.get(id)
  if (!node) return { nodes, removedIds: [] }
  const removed = new Set([id, ...descendantIds(ctx, id)])
  const survivors = nodes
    .filter((item) => !removed.has(item.id))
    .map((item) => {
      const predecessorIds = item.predecessorIds.filter((id) => !removed.has(id))
      return predecessorIds.length === item.predecessorIds.length
        ? item
        : { ...item, predecessorIds, handoffDate: predecessorIds.length ? item.handoffDate : '' }
    })
  const siblings = survivors
    .filter((item) => item.parentId === node.parentId)
    .sort(compareNodes)
  const orderMap = applyOrders(siblings)
  return {
    nodes: survivors.map((item) => orderMap.has(item.id) ? { ...item, order: orderMap.get(item.id)! } : item),
    removedIds: [...removed],
  }
}

/** Rebuild PlanNodes from a Gantt resource tree (resource ids are node ids). */
export function nodesFromTree(nodes: PlanNode[], tree: { id: string; children?: unknown[] }[]): PlanNode[] {
  const order = new Map<string, { parentId: string | null; order: number }>()
  const walk = (items: { id: string; children?: unknown[] }[], parentId: string | null) => {
    items.forEach((item, index) => {
      order.set(item.id, { parentId, order: index })
      if (Array.isArray(item.children)) walk(item.children as { id: string; children?: unknown[] }[], item.id)
    })
  }
  walk(tree, null)
  return nodes.map((node) => {
    const next = order.get(node.id)
    return next ? { ...node, parentId: next.parentId, order: next.order } : node
  })
}

export function progressOf(node: PlanNode): number {
  if (typeof node.progress === 'number' && Number.isFinite(node.progress)) return Math.max(0, Math.min(100, Math.round(node.progress)))
  return node.done ? 100 : 0
}

/** Leaf progress rolled up through the subtree; parents show what their work adds up to. */
export function aggregateProgress(ctx: WbsContext, node: PlanNode): number {
  const children = ctx.children.get(node.id) ?? []
  if (!children.length) return progressOf(node)
  const values = children.map((child) => aggregateProgress(ctx, child))
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
}

export function parentDateRange(node: PlanNode, ctx: WbsContext): [string, string] {
  // V1.2 §6.2: time-control nodes keep lead-configured dates; regular summary nodes roll up child dates.
  if (node.nodeKind === 'time-control' && (node.startDate || node.endDate)) {
    return [node.startDate, node.endDate]
  }
  const children = ctx.children.get(node.id) ?? []
  if (!children.length) return [node.startDate, node.endDate]
  const ranges = children.map((child) => parentDateRange(child, ctx)).filter(([start, end]) => start && end)
  if (!ranges.length) return [node.startDate, node.endDate]
  return [ranges.map(([start]) => start).sort()[0], ranges.map(([, end]) => end).sort().at(-1) ?? '']
}

export interface TimeControlConflict {
  controlNodeId: string
  controlName: string
  childNodeId: string
  childName: string
  message: string
}

/**
 * V1.2 §6.2: detect any descendant whose dates overflow its enclosing time-control node
 * without auto-mutating the time-control node's lead-configured dates.
 */
export function findTimeControlConflicts(nodes: PlanNode[]): TimeControlConflict[] {
  const ctx = wbsContext(nodes)
  const conflicts: TimeControlConflict[] = []
  for (const node of nodes) {
    if (node.nodeKind !== 'time-control') continue
    if (!node.startDate && !node.endDate) continue
    for (const descId of descendantIds(ctx, node.id)) {
      const child = ctx.byId.get(descId)
      if (!child) continue
      if (node.startDate && child.startDate && child.startDate < node.startDate) {
        conflicts.push({
          controlNodeId: node.id,
          controlName: node.name,
          childNodeId: child.id,
          childName: child.name,
          message: `明细「${child.name}」开始日期（${child.startDate}）早于时间控制节点「${node.name}」起始日期（${node.startDate}）`,
        })
      }
      if (node.endDate && child.endDate && child.endDate > node.endDate) {
        conflicts.push({
          controlNodeId: node.id,
          controlName: node.name,
          childNodeId: child.id,
          childName: child.name,
          message: `明细「${child.name}」结束日期（${child.endDate}）晚于时间控制节点「${node.name}」截止日期（${node.endDate}）`,
        })
      }
    }
  }
  return conflicts
}

/**
 * V1.2 §6.2: work packages are extracted only from business detail leaf nodes
 * (never from upper discipline root folders or empty time-control nodes).
 */
export function isWorkPackageLeaf(ctx: WbsContext, node: PlanNode): boolean {
  const hasChildren = (ctx.children.get(node.id)?.length ?? 0) > 0
  if (hasChildren) return false
  if (node.isMilestone || node.nodeKind === 'time-control' || node.nodeKind === 'milestone') return false
  return Boolean(node.disciplineId || node.disciplineIds?.length)
}
