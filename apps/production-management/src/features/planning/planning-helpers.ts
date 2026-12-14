import type { PlanNode, PlanVersion } from '@/types/domain'

export type ViewMode = '目录编制' | '甘特视图' | '编审发布'

export interface PlanMeta {
  designScheme: string
  reviewScope: string
  riskAssessment: string
  distributionIds: string[]
}

export interface PlanDiffItem {
  id: string
  name: string
  kind: '新增' | '删除' | '修改'
  detail: string
}

export type StateUpdate<T> = T | ((current: T) => T)

export const blankNode = (planId: string, parentId: string | null, order: number): PlanNode => ({
  id: `node-${crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`}`,
  planVersionId: planId,
  parentId,
  order,
  name: '新建目录',
  disciplineId: null,
  ownerId: null,
  scope: '',
  startDate: '',
  endDate: '',
  inputRefs: '',
  outputRequirement: '',
  predecessorIds: [],
  handoffDate: '',
  isMilestone: false,
  note: '',
  done: false,
})

export function childrenOf(nodes: PlanNode[], parentId: string | null) {
  return nodes.filter((node) => node.parentId === parentId).sort((a, b) => a.order - b.order)
}

export function inheritedDiscipline(node: PlanNode, nodes: PlanNode[]) {
  let current: PlanNode | undefined = node
  const seen = new Set<string>()
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    if (current.disciplineId) return current.disciplineId
    current = current.parentId ? nodes.find((item) => item.id === current?.parentId) : undefined
  }
  return null
}

export function normalizeOrders(nodes: PlanNode[], parentId: string | null) {
  const siblings = childrenOf(nodes, parentId)
  return nodes.map((node) => {
    const order = siblings.findIndex((item) => item.id === node.id)
    return node.parentId === parentId && order >= 0 ? { ...node, order } : node
  })
}

export function isValidIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  const parsed = new Date(Date.UTC(y, m - 1, d))
  return parsed.getUTCFullYear() === y && parsed.getUTCMonth() + 1 === m && parsed.getUTCDate() === d
}

export function todayDate() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())
}

export function personName(id: string | null, people: { id: string; name: string }[]) {
  return people.find((person) => person.id === id)?.name ?? '待指定'
}

export function getPlanDiff(
  baseNodes: PlanNode[],
  nextNodes: PlanNode[],
  baseVersion: PlanVersion | null,
  nextMeta: PlanMeta,
): PlanDiffItem[] {
  const base = new Map(baseNodes.map((node) => [node.id, node]))
  const next = new Map(nextNodes.map((node) => [node.id, node]))
  const changed: PlanDiffItem[] = []
  for (const node of nextNodes) {
    const previous = base.get(node.id)
    if (!previous) {
      changed.push({ id: node.id, name: node.name, kind: '新增', detail: '新增目录节点' })
    } else {
      const parts: string[] = []
      if (previous.name !== node.name) parts.push('名称')
      if (previous.startDate !== node.startDate || previous.endDate !== node.endDate) parts.push('计划日期')
      if (previous.disciplineId !== node.disciplineId || previous.ownerId !== node.ownerId) parts.push('专业／负责人')
      if (previous.inputRefs !== node.inputRefs) parts.push('所需输入')
      if (previous.outputRequirement !== node.outputRequirement) parts.push('成果要求')
      if (previous.parentId !== node.parentId || previous.order !== node.order) parts.push('层级／顺序')
      if (previous.isMilestone !== node.isMilestone) parts.push('里程碑标记')
      if ((previous.progress ?? (previous.done ? 100 : 0)) !== (node.progress ?? (node.done ? 100 : 0))) {
        parts.push('完成反馈')
      }
      if (parts.length) changed.push({ id: node.id, name: node.name, kind: '修改', detail: parts.join('、') })
    }
  }
  for (const node of baseNodes) {
    if (!next.has(node.id)) {
      changed.push({ id: node.id, name: node.name, kind: '删除', detail: '从新版本移除' })
    }
  }
  if (baseVersion) {
    const baseMeta = baseVersion.publishedSnapshot ?? baseVersion
    if (baseMeta.designScheme !== nextMeta.designScheme) {
      changed.push({ id: 'meta-design', name: '设计方案', kind: '修改', detail: '策划书说明已调整' })
    }
    if (baseMeta.reviewScope !== nextMeta.reviewScope) {
      changed.push({ id: 'meta-review', name: '公司级评审范围', kind: '修改', detail: '评审范围已调整' })
    }
    if (baseMeta.riskAssessment !== nextMeta.riskAssessment) {
      changed.push({ id: 'meta-risk', name: '风险评价', kind: '修改', detail: '风险评价已调整' })
    }
    if (JSON.stringify(baseMeta.distributionIds) !== JSON.stringify(nextMeta.distributionIds)) {
      changed.push({ id: 'meta-distribution', name: '计划发放范围', kind: '修改', detail: '接收人员范围已调整' })
    }
  }
  return changed
}
