import type { PmPlanNodeVo, PmTaskGanttRowVo } from '@swhi/api-client/legacy/enterprise-pm'
import { createRuoYiCondition } from '@swhi/api-client/legacy'
import { enterpriseApi } from '@/integration/enterprise-api'
import { toIdString } from './enterprise-archiving'
import { requiredId } from './enterprise-project-operations'

export const PLAN_NODE_USAGES = [
  { value: 'SUMMARY', label: '普通汇总节点' },
  { value: 'TIME_CONTROL', label: '时间控制节点' },
  { value: 'MILESTONE', label: '里程碑' },
] as const

export interface PlanTreeRow extends PmPlanNodeVo {
  depth: number
}

type NestedPlanNode = PmPlanNodeVo & { children?: NestedPlanNode[] }

function asList<T>(value: readonly T[] | null | undefined): T[] {
  return Array.isArray(value) ? [...value] : []
}

function nodeId(row: PmPlanNodeVo) {
  return toIdString(row.id)
}

export function flattenPlanTree(rows: readonly NestedPlanNode[] | null | undefined): PlanTreeRow[] {
  const source = asList(rows)
  if (source.some((row) => Array.isArray(row.children) && row.children.length)) {
    const walk = (nodes: NestedPlanNode[], depth: number): PlanTreeRow[] =>
      nodes.flatMap((node) => [{ ...node, depth }, ...walk(asList(node.children), depth + 1)])
    return walk(source, 0)
  }
  const byParent = new Map<string, NestedPlanNode[]>()
  for (const row of source) {
    const parentId = toIdString(row.parentId)
    const bucket = byParent.get(parentId) ?? []
    bucket.push(row)
    byParent.set(parentId, bucket)
  }
  const walk = (parentId: string, depth: number): PlanTreeRow[] =>
    (byParent.get(parentId) ?? []).flatMap((node) => [
      { ...node, depth },
      ...walk(nodeId(node), depth + 1),
    ])
  const roots = walk('', 0)
  return roots.length ? roots : source.map((row) => ({ ...row, depth: 0 }))
}

export function isPlanTask(row: PmPlanNodeVo) {
  return ['设计子任务', '子任务', '设计任务'].includes(String(row.nodeType ?? ''))
}

export function isPlanPackage(row: PmPlanNodeVo) {
  if (isPlanTask(row)) return false
  const nodeType = String(row.nodeType ?? '')
  return nodeType === '工作包' || nodeType === '踏勘工作包' || Boolean(row.taskType || row.specialtyValues)
}

export function isPlanGroup(row: PmPlanNodeVo) {
  return !isPlanPackage(row) && !isPlanTask(row)
}

export async function loadPlanTree(pmProjectId: string) {
  return flattenPlanTree(await enterpriseApi.pm.planNode.tree({ pmProjectId: requiredId(pmProjectId) }))
}

export async function loadPlanGantt(pmProjectId: string): Promise<PmTaskGanttRowVo[]> {
  return asList(await enterpriseApi.pm.planNode.taskGantt({ pmProjectId: requiredId(pmProjectId) }))
}

export async function loadPlanNodeDetail(id: string) {
  return enterpriseApi.pm.planNode.details({
    conditions: [createRuoYiCondition('id', 'eq', requiredId(id))],
  })
}

export async function addPlanNode(input: {
  pmProjectId: string
  nodeName: string
  nodeUsage: string
  parentId?: string
  plannedStartDate?: string
  plannedEndDate?: string
  workContent?: string
  remark?: string
}) {
  const nodeName = input.nodeName.trim()
  if (!nodeName) throw new Error('请填写节点名称。')
  return enterpriseApi.pm.planNode.add({
    pmProjectId: requiredId(input.pmProjectId),
    nodeName,
    nodeUsage: input.nodeUsage || 'SUMMARY',
    ...(input.parentId ? { parentId: requiredId(input.parentId) } : {}),
    ...(input.plannedStartDate ? { plannedStartDate: input.plannedStartDate } : {}),
    ...(input.plannedEndDate ? { plannedEndDate: input.plannedEndDate } : {}),
    ...(input.workContent?.trim() ? { workContent: input.workContent.trim() } : {}),
    ...(input.remark?.trim() ? { remark: input.remark.trim() } : {}),
  })
}

export async function updatePlanNode(input: {
  id: string
  pmProjectId: string
  nodeName: string
  nodeUsage: string
  parentId?: string
  plannedStartDate?: string
  plannedEndDate?: string
  workContent?: string
  remark?: string
}) {
  const nodeName = input.nodeName.trim()
  if (!nodeName) throw new Error('请填写节点名称。')
  return enterpriseApi.pm.planNode.update({
    id: requiredId(input.id),
    pmProjectId: requiredId(input.pmProjectId),
    nodeName,
    nodeUsage: input.nodeUsage || 'SUMMARY',
    ...(input.parentId ? { parentId: requiredId(input.parentId) } : {}),
    ...(input.plannedStartDate ? { plannedStartDate: input.plannedStartDate } : {}),
    ...(input.plannedEndDate ? { plannedEndDate: input.plannedEndDate } : {}),
    ...(input.workContent?.trim() ? { workContent: input.workContent.trim() } : {}),
    ...(input.remark?.trim() ? { remark: input.remark.trim() } : {}),
  })
}

export async function deletePlanNode(id: string) {
  await enterpriseApi.pm.planNode.delete({
    conditions: [createRuoYiCondition('id', 'eq', requiredId(id))],
  })
}

export async function savePlanPackage(input: {
  pmProjectId: string
  parentId: string
  nodeName: string
  specialtyValues: string
  taskType: string
  plannedStartDate?: string
  plannedEndDate?: string
  resultRequirement?: string
  workContent?: string
}) {
  const nodeName = input.nodeName.trim()
  if (!nodeName) throw new Error('请填写工作包名称。')
  if (!input.specialtyValues.trim()) throw new Error('请选择工作包所属专业。')
  return enterpriseApi.pm.planNode.package({
    pmProjectId: requiredId(input.pmProjectId),
    parentId: requiredId(input.parentId),
    nodeName,
    specialtyValues: input.specialtyValues.trim(),
    taskType: input.taskType.trim() || '设计',
    ...(input.plannedStartDate ? { plannedStartDate: input.plannedStartDate } : {}),
    ...(input.plannedEndDate ? { plannedEndDate: input.plannedEndDate } : {}),
    ...(input.resultRequirement?.trim() ? { resultRequirement: input.resultRequirement.trim() } : {}),
    ...(input.workContent?.trim() ? { workContent: input.workContent.trim() } : {}),
  })
}

export async function savePlanTask(input: {
  pmProjectId: string
  parentId: string
  nodeName: string
  plannedStartDate?: string
  plannedEndDate?: string
  resultRequirement?: string
  workContent?: string
}) {
  const nodeName = input.nodeName.trim()
  if (!nodeName) throw new Error('请填写子任务名称。')
  return enterpriseApi.pm.planNode.task({
    pmProjectId: requiredId(input.pmProjectId),
    parentId: requiredId(input.parentId),
    nodeName,
    ...(input.plannedStartDate ? { plannedStartDate: input.plannedStartDate } : {}),
    ...(input.plannedEndDate ? { plannedEndDate: input.plannedEndDate } : {}),
    ...(input.resultRequirement?.trim() ? { resultRequirement: input.resultRequirement.trim() } : {}),
    ...(input.workContent?.trim() ? { workContent: input.workContent.trim() } : {}),
  })
}
