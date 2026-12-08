import { addDays, format, parseISO, subDays } from '@swhi/system-ui/date-fns'
import type { GanttEvent, GanttResource } from '@swhi/system-ui/reui/gantt/gantt-types'
import type { PlanNode } from '@/types/domain'
import { descendantIds, progressOf, wbsContext, type WbsContext } from './wbs'

export interface PlanningGanttEventData {
  nodeId: string
}

const DISCIPLINE_COLORS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
]

function dateValue(value: string): Date | null {
  if (!value) return null
  const parsed = parseISO(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function toEventRange(node: PlanNode): { start: Date; end: Date } | null {
  const start = dateValue(node.startDate || node.endDate)
  const end = dateValue(node.endDate || node.startDate)
  if (!start || !end) return null
  if (node.isMilestone || start.getTime() === end.getTime()) return { start, end: start }
  return { start, end: addDays(end, 1) }
}

function baselineRange(node: PlanNode | undefined): { start: Date; end: Date } | null {
  if (!node) return null
  return toEventRange(node)
}

export function resourceTreeFor(ctx: WbsContext, baseline?: Map<string, PlanNode>): GanttResource[] {
  const build = (parentId: string | null): GanttResource[] =>
    (ctx.children.get(parentId) ?? []).map((node) => {
      const children = build(node.id)
      const base = baseline?.get(node.id)
      const baseRange = children.length ? baselineRange(base) : null
      return {
        id: node.id,
        title: node.name,
        children: children.length ? children : undefined,
        baselineStart: baseRange?.start,
        baselineEnd: baseRange?.end,
      }
    })
  return build(null)
}

export function eventListFor(ctx: WbsContext, baseline?: Map<string, PlanNode>): GanttEvent<PlanningGanttEventData>[] {
  const leafIds = new Set(
    ctx.nodes.filter((node) => (ctx.children.get(node.id)?.length ?? 0) === 0).map((node) => node.id),
  )
  const disciplineOrder = new Map<string, number>()
  const events: GanttEvent<PlanningGanttEventData>[] = []
  for (const node of ctx.nodes) {
    if (!leafIds.has(node.id)) continue
    const range = toEventRange(node)
    if (!range) continue
    const baseRange = baselineRange(baseline?.get(node.id))
    const disciplineId = node.disciplineId ?? ''
    if (disciplineId && !disciplineOrder.has(disciplineId)) disciplineOrder.set(disciplineId, disciplineOrder.size)
    const colorIndex = disciplineId ? (disciplineOrder.get(disciplineId) ?? 0) % DISCIPLINE_COLORS.length : 0
    events.push({
      id: node.id,
      resourceId: node.id,
      title: node.name,
      start: range.start,
      end: range.end,
      allDay: true,
      progress: progressOf(node),
      color: DISCIPLINE_COLORS[colorIndex],
      dependencies: node.predecessorIds.filter((id) => leafIds.has(id)),
      baselineStart: baseRange?.start,
      baselineEnd: baseRange?.end,
      data: { nodeId: node.id },
    })
  }
  return events
}

export function eventRangeToDates(update: { start: Date; end: Date; source: string }, node: PlanNode) {
  const startDate = format(update.start, 'yyyy-MM-dd')
  const endDate = node.isMilestone
    ? startDate
    : update.end.getTime() <= update.start.getTime()
      ? startDate
      : format(subDays(update.end, 1), 'yyyy-MM-dd')
  return { startDate, endDate: endDate < startDate ? startDate : endDate }
}

export function baselineMap(nodes: PlanNode[]): Map<string, PlanNode> {
  return new Map(nodes.map((node) => [node.id, node]))
}

export function canDropDates(update: { start: Date; end: Date }, node: PlanNode, stageStart: string, stageEnd: string) {
  if (node.isMilestone) {
    const day = format(update.start, 'yyyy-MM-dd')
    return day >= stageStart && day <= stageEnd
  }
  const start = format(update.start, 'yyyy-MM-dd')
  const end = format(subDays(update.end, 1), 'yyyy-MM-dd')
  return start >= stageStart && end <= stageEnd && start <= end
}

/** Immutable map from the Gantt's reorder proposal back to PlanNodes. */
export function applyResourceTree(nodes: PlanNode[], tree: GanttResource[]): PlanNode[] {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const next = new Map<string, { parentId: string | null; order: number }>()
  const walk = (items: GanttResource[], parentId: string | null) => {
    items.forEach((item, index) => {
      if (!byId.has(item.id)) return
      next.set(item.id, { parentId, order: index })
      if (item.children?.length) walk(item.children, item.id)
    })
  }
  walk(tree, null)
  return nodes.map((node) => {
    const position = next.get(node.id)
    return position ? { ...node, parentId: position.parentId, order: position.order } : node
  })
}

/** Count of leaves/descendants for zero-state and delete copy. */
export function subtreeStats(nodes: PlanNode[], id: string) {
  const ctx = wbsContext(nodes)
  return { descendants: descendantIds(ctx, id).size }
}
