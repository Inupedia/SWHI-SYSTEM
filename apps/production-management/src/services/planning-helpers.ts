import { assertScopeOpen, hasProjectScopePermission, mockDatabase, ServiceError } from './production'
import { findTimeControlConflicts } from '../features/planning/wbs'
import type { PlanNode, PlanVersion } from '../types/domain'

export function now() {
  return new Date().toISOString()
}

export function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())
}

export function makeId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

export function requireProjectStage(projectId: string, stageId: string) {
  const project = mockDatabase.projects.find((item) => item.id === projectId && item.accessible)
  const stage = mockDatabase.stages.find((item) => item.id === stageId && item.projectId === projectId)
  if (!project || !stage)
    throw new ServiceError('NOT_FOUND', '项目或阶段不存在，或当前演示身份没有访问范围。')
  return { project, stage }
}

export function requirePlan(planId: string) {
  const plan = mockDatabase.planVersions.find((item) => item.id === planId)
  if (!plan) throw new ServiceError('NOT_FOUND', '没有找到这份策划计划。')
  assertScopeOpen(plan.projectId, plan.stageId)
  return plan
}

export function activeLeadAppointments(projectId: string, stageId: string) {
  const date = today()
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

function canManageProject(projectId: string, stageId: string, actorId: string) {
  const { project } = requireProjectStage(projectId, stageId)
  return (
    project.leadId === actorId ||
    hasProjectScopePermission(projectId, actorId, '策划草稿编辑', stageId) ||
    activeLeadAppointments(projectId, stageId).some((item) => item.personId === actorId)
  )
}

export function assertCanManageProject(projectId: string, stageId: string, actorId: string) {
  assertScopeOpen(projectId, stageId)
  if (!canManageProject(projectId, stageId, actorId))
    throw new ServiceError(
      'FORBIDDEN',
      '仅设总、获“策划草稿编辑”委派的副设总或本阶段有效专业负责人可以办理策划计划。',
    )
}

export function assertProjectLead(projectId: string, stageId: string, actorId: string) {
  assertScopeOpen(projectId, stageId)
  const { project } = requireProjectStage(projectId, stageId)
  if (project.leadId !== actorId)
    throw new ServiceError('FORBIDDEN', '此操作仅限当前项目设总办理。')
}

export function latestPublished(projectId: string, stageId: string) {
  return mockDatabase.planVersions
    .filter((item) => item.projectId === projectId && item.stageId === stageId && item.status === '已发布')
    .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))[0]
}

export function assertCurrentBase(plan: PlanVersion) {
  const current = latestPublished(plan.projectId, plan.stageId)
  if ((plan.basedOnVersionId ?? null) !== (current?.id ?? null)) {
    throw new ServiceError(
      'CONFLICT',
      `此版本所依据的批准基线已变化，当前为 ${current?.versionNo ?? '尚无已发布计划'}；请基于当前基线新建计划后继续。`,
    )
  }
}

export function nodesFor(version: PlanVersion): PlanNode[] {
  return structuredClone(
    version.publishedSnapshot?.nodes ??
      mockDatabase.planNodes.filter((item) => item.planVersionId === version.id),
  )
}

export function latestVersionNumber(projectId: string, stageId: string) {
  const versions = mockDatabase.planVersions.filter(
    (item) => item.projectId === projectId && item.stageId === stageId,
  )
  const published = latestPublished(projectId, stageId)
  const current = published?.versionNo.match(/^V(\d+)\.(\d+)$/)
  const major = Number(current?.[1] ?? 1)
  const minor = Math.max(
    0,
    ...versions.map((item) => {
      const match = item.versionNo.match(new RegExp(`^V${major}\\.(\\d+)$`))
      return Number(match?.[1] ?? 0)
    }),
  )
  return `V${major}.${minor + 1}`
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

export function assertNodeEditPermission(
  current: PlanNode[],
  next: PlanNode[],
  projectId: string,
  stageId: string,
  actorId: string,
) {
  const { project } = requireProjectStage(projectId, stageId)
  if (project.leadId === actorId || hasProjectScopePermission(projectId, actorId, '策划草稿编辑', stageId))
    return
  const allowed = new Set(
    activeLeadAppointments(projectId, stageId)
      .filter((item) => item.personId === actorId)
      .map((item) => item.disciplineId),
  )
  if (!allowed.size) throw new ServiceError('FORBIDDEN', '当前身份没有可编辑的专业策划范围。')
  const currentById = new Map(current.map((node) => [node.id, node]))
  const nextById = new Map(next.map((node) => [node.id, node]))
  for (const id of new Set([...currentById.keys(), ...nextById.keys()])) {
    const before = currentById.get(id)
    const after = nextById.get(id)
    if (JSON.stringify(before) === JSON.stringify(after)) continue
    const disciplineId = after
      ? disciplineForNode(id, next)
      : before
        ? disciplineForNode(id, current)
        : null
    if (!disciplineId || !allowed.has(disciplineId))
      throw new ServiceError('FORBIDDEN', '本专业负责人只能调整本专业目录；跨专业结构请由设总处理。')
  }
}

export function validateTree(nodes: PlanNode[]) {
  const errors: string[] = []
  const byId = new Map<string, PlanNode>()
  nodes.forEach((node, index) => {
    if (byId.has(node.id)) errors.push(`第 ${index + 1} 行：目录 ID 重复。`)
    byId.set(node.id, node)
    if (!node.name.trim()) errors.push(`第 ${index + 1} 行「目录名称」不能为空。`)
    if (node.name.length > 200) errors.push(`第 ${index + 1} 行「目录名称」不能超过 200 字。`)
    if (node.parentId && !nodes.some((candidate) => candidate.id === node.parentId))
      errors.push(`第 ${index + 1} 行：上级目录不存在。`)
    if ((node.startDate && !/^\d{4}-\d{2}-\d{2}$/.test(node.startDate)) ||
        (node.endDate && !/^\d{4}-\d{2}-\d{2}$/.test(node.endDate)))
      errors.push(`第 ${index + 1} 行：日期格式应为 YYYY-MM-DD。`)
    if (node.startDate && node.endDate && node.startDate > node.endDate)
      errors.push(`第 ${index + 1} 行：计划结束日期早于开始日期。`)
    if (node.isMilestone && node.startDate && node.endDate && node.startDate !== node.endDate)
      errors.push(`第 ${index + 1} 行：里程碑起止日期必须相同。`)
    if (node.isMilestone && nodes.some((candidate) => candidate.parentId === node.id))
      errors.push(`第 ${index + 1} 行：里程碑不能包含子目录。`)
    if (node.predecessorIds.includes(node.id)) errors.push(`第 ${index + 1} 行：节点不能以前置关系依赖自身。`)
    if (node.progress !== undefined && (!Number.isFinite(node.progress) || node.progress < 0 || node.progress > 100))
      errors.push(`第 ${index + 1} 行：进度应为 0–100。`)
    for (const predecessorId of node.predecessorIds) {
      if (!nodes.some((candidate) => candidate.id === predecessorId))
        errors.push(`第 ${index + 1} 行：前置节点已不存在。`)
      const predecessor = nodes.find((candidate) => candidate.id === predecessorId)
      if (node.handoffDate && predecessor?.endDate && node.handoffDate < predecessor.endDate)
        errors.push(`第 ${index + 1} 行：资料交接日期不能早于前置工作结束日期。`)
    }
    if (node.predecessorIds.length && !node.handoffDate)
      errors.push(`第 ${index + 1} 行：填写前置关系后必须填写交接日期。`)
    if (node.handoffDate && node.startDate && node.handoffDate > node.startDate)
      errors.push(`第 ${index + 1} 行：资料交接日期不能晚于本项开始日期。`)
  })

  for (const node of nodes) {
    const seen = new Set<string>([node.id])
    let parentId = node.parentId
    while (parentId) {
      if (seen.has(parentId)) {
        errors.push(`「${node.name}」的上级关系形成循环。`)
        break
      }
      seen.add(parentId)
      const parent = byId.get(parentId)
      if (!parent) break
      parentId = parent.parentId
    }
  }

  const visiting = new Set<string>()
  const visited = new Set<string>()
  const visit = (id: string): boolean => {
    if (visiting.has(id)) return false
    if (visited.has(id)) return true
    visiting.add(id)
    const node = byId.get(id)
    for (const predecessorId of node?.predecessorIds ?? []) {
      if (!visit(predecessorId)) return false
    }
    visiting.delete(id)
    visited.add(id)
    return true
  }
  for (const node of nodes) {
    if (!visit(node.id)) {
      errors.push('前置关系形成循环，请调整节点依赖。')
      break
    }
  }
  return errors
}

export function normalizeParentDates(nodes: PlanNode[]) {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const children = new Map<string | null, PlanNode[]>()
  for (const node of nodes) {
    const parentId = node.parentId && byId.has(node.parentId) ? node.parentId : null
    const list = children.get(parentId) ?? []
    list.push(node)
    children.set(parentId, list)
  }
  const seen = new Set<string>()
  const visit = (node: PlanNode) => {
    if (seen.has(node.id)) return
    seen.add(node.id)
    const childNodes = children.get(node.id) ?? []
    childNodes.forEach(visit)
    if (node.nodeKind === 'time-control') return
    const dated = childNodes.filter((child) => child.startDate && child.endDate)
    if (!dated.length) return
    node.startDate = dated.map((child) => child.startDate).sort()[0]
    node.endDate = dated.map((child) => child.endDate).sort().at(-1) ?? ''
  }
  ;(children.get(null) ?? []).forEach(visit)
  return nodes
}

export function validateForSubmission(plan: PlanVersion, nodes: PlanNode[]) {
  const { stage } = requireProjectStage(plan.projectId, plan.stageId)
  const errors = validateTree(nodes)
  const roots = nodes.filter((node) => !node.parentId)
  if (!roots.length) errors.push('计划至少需要一个一级目录。')
  if (!plan.designScheme.trim()) errors.push('请填写设计方案。')
  if (!plan.reviewScope.trim()) errors.push('请填写公司级评审范围。')
  if (!plan.riskAssessment.trim()) errors.push('请填写风险评价。')
  if (!plan.distributionIds.length) errors.push('请至少选择一名计划接收人。')

  const children = new Set(nodes.flatMap((node) => (node.parentId ? [node.parentId] : [])))
  const leaves = nodes.filter((node) => !children.has(node.id))
  if (!nodes.some((node) => node.disciplineId)) errors.push('请至少建立一个专业工作包目录。')
  nodes.forEach((node, index) => {
    if (node.startDate && (node.startDate < stage.start || node.startDate > stage.end))
      errors.push(`第 ${index + 1} 行：计划开始日期超出阶段工期。`)
    if (node.endDate && (node.endDate < stage.start || node.endDate > stage.end))
      errors.push(`第 ${index + 1} 行：计划结束日期超出阶段工期。`)
    if (node.disciplineId) {
      if (!node.ownerId) errors.push(`第 ${index + 1} 行：专业目录必须指定负责人。`)
      const date = today()
      const assigned = mockDatabase.teamAppointments.some(
        (item) =>
          item.projectId === plan.projectId &&
          item.stageId === plan.stageId &&
          item.disciplineId === node.disciplineId &&
          item.personId === node.ownerId &&
          item.active &&
          item.effectiveFrom <= date &&
          (!item.effectiveTo || item.effectiveTo >= date),
      )
      if (node.ownerId && !assigned) errors.push(`第 ${index + 1} 行：负责人没有该专业的有效团队任命。`)
      if (!node.inputRefs.trim()) errors.push(`第 ${index + 1} 行：请填写专业所需输入。`)
    }
    if (node.parentId && node.startDate && node.endDate) {
      const parent = nodes.find((candidate) => candidate.id === node.parentId)
      if (parent?.startDate && node.startDate < parent.startDate)
        errors.push(`第 ${index + 1} 行：子目录开始日期早于上级目录。`)
      if (parent?.endDate && node.endDate > parent.endDate)
        errors.push(`第 ${index + 1} 行：子目录结束日期晚于上级目录。`)
    }
  })
  leaves.forEach((node) => {
    if (node.nodeKind === 'time-control') {
      if (!node.startDate || !node.endDate) errors.push(`时间控制节点「${node.name}」请填写起止日期。`)
      return
    }
    if (!node.startDate || !node.endDate) errors.push(`「${node.name}」是末级目录，请填写计划起止日期。`)
    if (!node.outputRequirement.trim()) errors.push(`「${node.name}」是末级目录，请填写成果要求。`)
  })
  for (const conflict of findTimeControlConflicts(nodes)) {
    errors.push(`${conflict.message}，请由设总调整明细或时间控制节点。`)
  }
  return [...new Set(errors)]
}

export function latestReviewRound(plan: PlanVersion) {
  return Math.max(0, ...plan.reviews.map((item) => item.round))
}

export function latestApprovalRound(plan: PlanVersion) {
  return Math.max(0, ...plan.approvalSteps.map((item) => item.round))
}
