import { assertScopeOpen, mockDatabase, ServiceError } from './production'
import type {
  PlanChange,
  PlanChangeImpactReview,
  PlanChangeItem,
  PlanNode,
  PlanVersion,
  ProgressCorrection,
  ProgressReport,
} from '../types/domain'

export interface ProgressData {
  reports: ProgressReport[]
  corrections: ProgressCorrection[]
  changes: PlanChange[]
}

export interface ProgressInput {
  reportedProgress: number
  progressEvidence: string
  actualStart: string
  actualEnd: string
  forecastStart: string
  forecastEnd: string
}

export interface PlanChangeItemInput {
  nodeId: string
  proposedStartDate: string
  proposedEndDate: string
  proposedHandoffDate: string
  proposedOutputRequirement: string
  impactScope: string
  deliverableImpact: string
}

export interface PlanChangeInput {
  reason: string
  items: PlanChangeItemInput[]
}

export const changeApprovalConfig: Record<string, string[]> = {
  'project-1': ['person-li'],
}

export const now = () => new Date().toISOString()
export const makeId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

export function requireProjectStage(projectId: string, stageId: string) {
  const project = mockDatabase.projects.find((item) => item.id === projectId && item.accessible)
  const stage = mockDatabase.stages.find(
    (item) => item.id === stageId && item.projectId === projectId,
  )
  if (!project || !stage) {
    throw new ServiceError('NOT_FOUND', '项目或阶段不存在，或当前演示身份没有访问范围。')
  }
  return { project, stage }
}

export function latestPublished(projectId: string, stageId: string) {
  return mockDatabase.planVersions
    .filter(
      (item) => item.projectId === projectId && item.stageId === stageId && item.status === '已发布',
    )
    .sort(
      (a, b) =>
        (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '') ||
        b.versionNo.localeCompare(a.versionNo, 'zh-CN', { numeric: true }),
    )[0]
}

export function nodesFor(plan: PlanVersion): PlanNode[] {
  return structuredClone(
    plan.publishedSnapshot?.nodes ??
      mockDatabase.planNodes.filter((item) => item.planVersionId === plan.id),
  )
}

function currentBusinessDate() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())
}

export function activeLeadAppointments(projectId: string, stageId: string) {
  const date = currentBusinessDate()
  return mockDatabase.teamAppointments.filter(
    (item) =>
      item.projectId === projectId &&
      item.stageId === stageId &&
      item.role === '专业负责人' &&
      item.active &&
      item.effectiveFrom <= date &&
      (!item.effectiveTo || item.effectiveTo >= date),
  )
}

export function activeAppointment(
  projectId: string,
  stageId: string,
  personId: string,
  disciplineId: string,
) {
  const currentDate = currentBusinessDate()
  return mockDatabase.teamAppointments.find(
    (item) =>
      item.projectId === projectId &&
      item.stageId === stageId &&
      item.personId === personId &&
      item.disciplineId === disciplineId &&
      item.active &&
      item.effectiveFrom <= currentDate &&
      (!item.effectiveTo || item.effectiveTo >= currentDate),
  )
}

function disciplineForNode(nodeId: string, nodes: PlanNode[]) {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  let node = byId.get(nodeId)
  const seen = new Set<string>()
  while (node && !seen.has(node.id)) {
    seen.add(node.id)
    if (node.disciplineId) return node.disciplineId
    node = node.parentId ? byId.get(node.parentId) : undefined
  }
  return null
}

export function latestReport(projectId: string, stageId: string, nodeId: string | null) {
  return mockDatabase.progressReports
    .filter(
      (item) => item.projectId === projectId && item.stageId === stageId && item.nodeId === nodeId,
    )
    .sort((a, b) => b.reportedAt.localeCompare(a.reportedAt))[0]
}

export function requireChange(changeId: string) {
  const change = mockDatabase.planChanges.find((item) => item.id === changeId)
  if (!change) throw new ServiceError('NOT_FOUND', '没有找到这项计划变更。')
  assertScopeOpen(change.projectId, change.stageId)
  return change
}

export function assertProjectLead(projectId: string, stageId: string, actorId: string) {
  assertScopeOpen(projectId, stageId)
  const { project } = requireProjectStage(projectId, stageId)
  if (project.leadId !== actorId) {
    throw new ServiceError('FORBIDDEN', '此操作仅限当前项目设总办理。')
  }
  return project
}

export function normalizeParentDates(nodes: PlanNode[]) {
  const next = nodes.map((node) => ({ ...node }))
  for (const parent of [...next].reverse()) {
    const children = next.filter(
      (node) => node.parentId === parent.id && node.startDate && node.endDate,
    )
    if (!children.length) continue
    const earliestChild = children.map((node) => node.startDate).sort()[0]
    const latestChild = children.map((node) => node.endDate).sort().at(-1) ?? ''
    parent.startDate = parent.startDate
      ? parent.startDate < earliestChild
        ? parent.startDate
        : earliestChild
      : earliestChild
    parent.endDate = parent.endDate > latestChild ? parent.endDate : latestChild
  }
  return next
}

export function buildImpactReviews(
  projectId: string,
  stageId: string,
  nodes: PlanNode[],
  items: PlanChangeItem[],
): PlanChangeImpactReview[] {
  const impacted = new Set<string>()
  for (const item of items) {
    const disciplineId = disciplineForNode(item.nodeId, nodes)
    if (disciplineId) impacted.add(disciplineId)
  }
  if (!impacted.size) {
    for (const item of activeLeadAppointments(projectId, stageId)) impacted.add(item.disciplineId)
  }
  const appointments = activeLeadAppointments(projectId, stageId).filter((item) =>
    impacted.has(item.disciplineId),
  )
  for (const disciplineId of impacted) {
    if (!appointments.some((item) => item.disciplineId === disciplineId)) {
      const name =
        mockDatabase.disciplines.find((item) => item.id === disciplineId)?.name ?? disciplineId
      throw new ServiceError('VALIDATION', `受影响专业“${name}”没有有效负责人任命。`)
    }
  }
  return appointments.map((item) => ({
    id: makeId('change-review'),
    disciplineId: item.disciplineId,
    reviewerId: item.personId,
    status: '待核对',
    opinion: '',
  }))
}

export function normalizeChangeItems(base: PlanVersion, input: PlanChangeInput): PlanChangeItem[] {
  const nodes = nodesFor(base)
  const seen = new Set<string>()
  const items = input.items.map((entry) => {
    if (seen.has(entry.nodeId)) {
      throw new ServiceError('VALIDATION', '同一计划节点不能在一次变更中重复。')
    }
    seen.add(entry.nodeId)
    const node = nodes.find((item) => item.id === entry.nodeId)
    if (!node) {
      throw new ServiceError('VALIDATION', '受影响节点不属于当前批准计划，请刷新后重新选择。')
    }
    if (nodes.some((item) => item.parentId === node.id)) {
      throw new ServiceError(
        'VALIDATION',
        `“${node.name}”由子节点日期汇总，请在末级计划节点上提出变更。`,
      )
    }
    const proposedStartDate = entry.proposedStartDate || node.startDate
    const proposedEndDate = entry.proposedEndDate || node.endDate
    const proposedHandoffDate = entry.proposedHandoffDate || node.handoffDate
    const proposedOutputRequirement = entry.proposedOutputRequirement || node.outputRequirement
    const changed =
      proposedStartDate !== node.startDate ||
      proposedEndDate !== node.endDate ||
      proposedHandoffDate !== node.handoffDate ||
      proposedOutputRequirement !== node.outputRequirement
    if (!changed) {
      throw new ServiceError('VALIDATION', `“${node.name}”没有填写不同于批准版的拟改值。`)
    }
    if (!entry.impactScope.trim()) {
      throw new ServiceError('VALIDATION', `请填写“${node.name}”的任务影响范围。`)
    }
    if (!entry.deliverableImpact.trim()) {
      throw new ServiceError(
        'VALIDATION',
        `请填写“${node.name}”的成果及交接影响；无影响时请明确填写“无”。`,
      )
    }
    return {
      nodeId: node.id,
      originalStartDate: node.startDate,
      originalEndDate: node.endDate,
      proposedStartDate,
      proposedEndDate,
      originalHandoffDate: node.handoffDate,
      proposedHandoffDate,
      originalOutputRequirement: node.outputRequirement,
      proposedOutputRequirement,
      impactScope: entry.impactScope.trim(),
      deliverableImpact: entry.deliverableImpact.trim(),
    }
  })
  if (!items.length) throw new ServiceError('VALIDATION', '至少选择一个受影响计划节点。')
  return items
}

export function isIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

export function validateNewSnapshot(nodes: PlanNode[]) {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const errors: string[] = []
  const root = nodes.find((node) => node.parentId === null)
  if (!root) throw new ServiceError('VALIDATION', '新版本缺少阶段根节点，不能发布。')
  nodes.forEach((node) => {
    if (!isIsoDate(node.startDate) || !isIsoDate(node.endDate) || node.startDate > node.endDate) {
      errors.push(`“${node.name}”的计划起止日期无效。`)
    }
    if (node.startDate < root.startDate || node.endDate > root.endDate) {
      errors.push(`“${node.name}”超出拟发布的阶段工期。`)
    }
    if (node.isMilestone && node.startDate !== node.endDate) {
      errors.push(`里程碑“${node.name}”起止日期必须相同。`)
    }
    if (
      node.handoffDate &&
      (!isIsoDate(node.handoffDate) ||
        node.handoffDate > node.startDate ||
        node.handoffDate < root.startDate ||
        node.handoffDate > root.endDate)
    ) {
      errors.push(`“${node.name}”的交接日期不在拟发布阶段范围内。`)
    }
    if (node.parentId) {
      const parent = byId.get(node.parentId)
      if (parent && (node.startDate < parent.startDate || node.endDate > parent.endDate)) {
        errors.push(`“${node.name}”的日期超出上级目录范围。`)
      }
    }
  })
  if (errors.length) throw new ServiceError('VALIDATION', [...new Set(errors)].slice(0, 6).join('；'))
}

export function nextVersionNumber(projectId: string, stageId: string, current: PlanVersion) {
  const match = current.versionNo.match(/^V(\d+)\.(\d+)$/)
  const major = Number(match?.[1] ?? 1)
  const minor = Math.max(
    Number(match?.[2] ?? 0),
    ...mockDatabase.planVersions
      .filter((item) => item.projectId === projectId && item.stageId === stageId)
      .map((item) => Number(item.versionNo.match(new RegExp(`^V${major}\\.(\\d+)$`))?.[1] ?? 0)),
  )
  return `V${major}.${minor + 1}`
}

export function updateStageData(projectId: string, stageId: string): ProgressData {
  return {
    reports: structuredClone(
      mockDatabase.progressReports.filter(
        (item) => item.projectId === projectId && item.stageId === stageId,
      ),
    ),
    corrections: structuredClone(
      mockDatabase.progressCorrections.filter(
        (item) => item.projectId === projectId && item.stageId === stageId,
      ),
    ),
    changes: structuredClone(
      mockDatabase.planChanges.filter(
        (item) => item.projectId === projectId && item.stageId === stageId,
      ),
    ),
  }
}
