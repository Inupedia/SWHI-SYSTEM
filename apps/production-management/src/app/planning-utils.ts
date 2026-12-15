import type { Milestone, PlanNode, PlanVersion } from '../types/domain'
import type { PlanningData } from '../services/planning'

export function currentPublishedPlan(data: PlanningData | null, projectId: string, stageId: string) {
  return (data?.versions ?? [])
    .filter((version) => version.projectId === projectId && version.stageId === stageId && version.status === '已发布')
    .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))[0] ?? null
}

export function planVersionNodes(data: PlanningData | null, plan: PlanVersion | null): PlanNode[] {
  if (!plan) return []
  return structuredClone(
    plan.publishedSnapshot?.nodes ?? (data?.nodes ?? []).filter((node) => node.planVersionId === plan.id),
  )
}

export function planMilestones(data: PlanningData | null, plan: PlanVersion | null): Milestone[] {
  return planVersionNodes(data, plan)
    .filter((node) => node.isMilestone && node.endDate)
    .sort((a, b) => a.endDate.localeCompare(b.endDate) || a.order - b.order)
    .map((node) => ({ id: node.id, title: node.name, date: node.endDate, done: node.done }))
}

export function movePlanNodeAfterSibling(nodes: PlanNode[], cutId: string, targetId: string) {
  const cut = nodes.find((node) => node.id === cutId)
  const target = nodes.find((node) => node.id === targetId)
  if (!cut || !target) return { nodes, error: '目录或目标行不存在，请刷新后重试。' }
  if (cut.id === target.id) return { nodes, error: '请选择另一项目录作为移动目标。' }

  const descendants = new Set([cut.id])
  let grew = true
  while (grew) {
    grew = false
    for (const node of nodes) {
      if (node.parentId && descendants.has(node.parentId) && !descendants.has(node.id)) {
        descendants.add(node.id)
        grew = true
      }
    }
  }
  if (descendants.has(target.id)) return { nodes, error: '不能把目录移动到自己的子目录中。' }

  const byId = new Map(nodes.map((node) => [node.id, node]))
  const depth = (id: string) => {
    let value = 1
    let parentId = byId.get(id)?.parentId ?? null
    const seen = new Set([id])
    while (parentId) {
      if (seen.has(parentId)) return Number.POSITIVE_INFINITY
      seen.add(parentId)
      value += 1
      parentId = byId.get(parentId)?.parentId ?? null
    }
    return value
  }
  const rootDepth = depth(cut.id)
  const subtreeDepth = Math.max(...[...descendants].map((id) => depth(id) - rootDepth + 1))
  const parentDepth = target.parentId ? depth(target.parentId) : 0
  // V1.2 §6.1: WBS numbering follows hierarchy without a 3-level cap; still guard against cycles.
  if (!Number.isFinite(rootDepth + subtreeDepth + parentDepth))
    return { nodes, error: '目录层级存在循环引用，无法移动。' }

  const next = nodes.map((node) => node.id === cut.id ? { ...node, parentId: target.parentId } : node)
  const originalIndex = new Map(nodes.map((node, index) => [node.id, index]))
  const orderedSiblings = next
    .filter((node) => node.parentId === target.parentId && node.id !== cut.id)
    .sort((a, b) => a.order - b.order || (originalIndex.get(a.id) ?? 0) - (originalIndex.get(b.id) ?? 0))
  const targetIndex = orderedSiblings.findIndex((node) => node.id === target.id)
  if (targetIndex < 0) return { nodes, error: '目标目录已变化，请重新选择移动位置。' }
  orderedSiblings.splice(targetIndex + 1, 0, next.find((node) => node.id === cut.id)!)

  const nextOrder = new Map(orderedSiblings.map((node, index) => [node.id, index]))
  if (cut.parentId !== target.parentId) {
    next
      .filter((node) => node.parentId === cut.parentId)
      .sort((a, b) => a.order - b.order || (originalIndex.get(a.id) ?? 0) - (originalIndex.get(b.id) ?? 0))
      .forEach((node, index) => nextOrder.set(node.id, index))
  }
  return {
    nodes: next.map((node) => nextOrder.has(node.id) ? { ...node, order: nextOrder.get(node.id)! } : node),
    error: null,
  }
}
