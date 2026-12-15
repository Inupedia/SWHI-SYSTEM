import { assertScopeOpen, hasProjectScopePermission, mockDatabase, ServiceError, simulate } from './production'
import { findTimeControlConflicts, isWorkPackageLeaf, wbsContext } from '../features/planning/wbs'
import { dispatchPublishedPlanWorkPackages } from './v12-workflows'
import type {
  PlanApprovalStep,
  PlanHandoff,
  PlanNode,
  PlanReview,
  PlanVersion,
  Scenario,
} from '../types/domain'

export interface PlanningData {
  versions: PlanVersion[]
  nodes: PlanNode[]
}

export type PlanDraftInput = Pick<
  PlanVersion,
  'designScheme' | 'reviewScope' | 'riskAssessment' | 'distributionIds'
> & { nodes: PlanNode[] }

const planApprovalConfig: Record<string, string[]> = {
  'project-1': ['person-li'],
}

function now() {
  return new Date().toISOString()
}

function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())
}

function requireProjectStage(projectId: string, stageId: string) {
  const project = mockDatabase.projects.find((item) => item.id === projectId && item.accessible)
  const stage = mockDatabase.stages.find((item) => item.id === stageId && item.projectId === projectId)
  if (!project || !stage)
    throw new ServiceError('NOT_FOUND', '项目或阶段不存在，或当前演示身份没有访问范围。')
  return { project, stage }
}

function requirePlan(planId: string) {
  const plan = mockDatabase.planVersions.find((item) => item.id === planId)
  if (!plan) throw new ServiceError('NOT_FOUND', '没有找到这份策划计划。')
  assertScopeOpen(plan.projectId, plan.stageId)
  return plan
}

function activeLeadAppointments(projectId: string, stageId: string) {
  const date = today()
  return mockDatabase.teamAppointments.filter(
    (item) => item.projectId === projectId && item.stageId === stageId &&
      item.role === '专业负责人' && item.active && item.effectiveFrom <= date &&
      (!item.effectiveTo || item.effectiveTo >= date),
  )
}

function canManageProject(projectId: string, stageId: string, actorId: string) {
  const { project } = requireProjectStage(projectId, stageId)
  return project.leadId === actorId ||
    hasProjectScopePermission(projectId, actorId, '策划草稿编辑', stageId) ||
    activeLeadAppointments(projectId, stageId).some((item) => item.personId === actorId)
}

function assertCanManageProject(projectId: string, stageId: string, actorId: string) {
  assertScopeOpen(projectId, stageId)
  if (!canManageProject(projectId, stageId, actorId))
    throw new ServiceError('FORBIDDEN', '仅设总、获“策划草稿编辑”委派的副设总或本阶段有效专业负责人可以办理策划计划。')
}

function assertProjectLead(projectId: string, stageId: string, actorId: string) {
  assertScopeOpen(projectId, stageId)
  const { project } = requireProjectStage(projectId, stageId)
  if (project.leadId !== actorId)
    throw new ServiceError('FORBIDDEN', '此操作仅限当前项目设总办理。')
}

function latestPublished(projectId: string, stageId: string) {
  return mockDatabase.planVersions
    .filter((item) => item.projectId === projectId && item.stageId === stageId && item.status === '已发布')
    .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))[0]
}

function assertCurrentBase(plan: PlanVersion) {
  const current = latestPublished(plan.projectId, plan.stageId)
  if ((plan.basedOnVersionId ?? null) !== (current?.id ?? null)) {
    throw new ServiceError('CONFLICT', `此版本所依据的批准基线已变化，当前为 ${current?.versionNo ?? '尚无已发布计划'}；请基于当前基线新建计划后继续。`)
  }
}

function nodesFor(version: PlanVersion): PlanNode[] {
  return structuredClone(
    version.publishedSnapshot?.nodes ?? mockDatabase.planNodes.filter((item) => item.planVersionId === version.id),
  )
}

function latestVersionNumber(projectId: string, stageId: string) {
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

function assertNodeEditPermission(
  current: PlanNode[],
  next: PlanNode[],
  projectId: string,
  stageId: string,
  actorId: string,
) {
  const { project } = requireProjectStage(projectId, stageId)
  if (project.leadId === actorId || hasProjectScopePermission(projectId, actorId, '策划草稿编辑', stageId)) return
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

function validateTree(nodes: PlanNode[]) {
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
    let level = 1
    while (parentId) {
      if (seen.has(parentId)) {
        errors.push(`「${node.name}」的上级关系形成循环。`)
        break
      }
      seen.add(parentId)
      const parent = byId.get(parentId)
      if (!parent) break
      level += 1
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

function normalizeParentDates(nodes: PlanNode[]) {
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
    // V1.2 §6.2: time-control nodes keep lead-set boundaries; do NOT auto-overwrite from children.
    if (node.nodeKind === 'time-control') return
    const dated = childNodes.filter((child) => child.startDate && child.endDate)
    if (!dated.length) return
    node.startDate = dated.map((child) => child.startDate).sort()[0]
    node.endDate = dated.map((child) => child.endDate).sort().at(-1) ?? ''
  }
  ;(children.get(null) ?? []).forEach(visit)
  return nodes
}

function validateForSubmission(plan: PlanVersion, nodes: PlanNode[]) {
  const { stage } = requireProjectStage(plan.projectId, plan.stageId)
  const errors = validateTree(nodes)
  const roots = nodes.filter((node) => !node.parentId)
  if (!roots.length) errors.push('计划至少需要一个一级目录。')
  if (!plan.designScheme.trim()) errors.push('请填写设计方案。')
  if (!plan.reviewScope.trim()) errors.push('请填写公司级评审范围。')
  if (!plan.riskAssessment.trim()) errors.push('请填写风险评价。')
  if (!plan.distributionIds.length) errors.push('请至少选择一名计划接收人。')

  const children = new Set(nodes.flatMap((node) => node.parentId ? [node.parentId] : []))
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
      const assigned = mockDatabase.teamAppointments.some((item) =>
        item.projectId === plan.projectId && item.stageId === plan.stageId &&
        item.disciplineId === node.disciplineId && item.personId === node.ownerId &&
        item.active && item.effectiveFrom <= date && (!item.effectiveTo || item.effectiveTo >= date),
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
    // V1.2 §6.1: an empty time-control node may configure only dates without business details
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

function latestReviewRound(plan: PlanVersion) {
  return Math.max(0, ...plan.reviews.map((item) => item.round))
}

function latestApprovalRound(plan: PlanVersion) {
  return Math.max(0, ...plan.approvalSteps.map((item) => item.round))
}

function makeId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}


/**
 * Browser-only persistence for the demo plan editor. The real system will
 * replace this with the planning API; until then, saving a draft survives a
 * reload without changing the Store/Service boundary used by pages.
 */
const PLANNING_STORAGE_KEY = 'swhi.planning-state-v1'
let planningHydrated = false

function readPlanningStorage(): { versions: PlanVersion[]; nodes: PlanNode[] } | null {
  if (typeof window === 'undefined' || !window.localStorage) return null
  try {
    const raw = window.localStorage.getItem(PLANNING_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { versions?: unknown; nodes?: unknown }
    if (!Array.isArray(parsed.versions) || !Array.isArray(parsed.nodes)) return null
    return parsed as { versions: PlanVersion[]; nodes: PlanNode[] }
  } catch {
    return null
  }
}

function hydratePlanningStorage() {
  if (planningHydrated) return
  planningHydrated = true
  const stored = readPlanningStorage()
  if (!stored) return
  mockDatabase.planVersions = structuredClone(stored.versions)
  mockDatabase.planNodes = structuredClone(stored.nodes)
}

export function persistPlanning() {
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    window.localStorage.setItem(PLANNING_STORAGE_KEY, JSON.stringify({
      versions: mockDatabase.planVersions,
      nodes: mockDatabase.planNodes,
    }))
  } catch {
    // Storage can be unavailable in private or restricted browser contexts.
  }
}

function loadData(): PlanningData {
  hydratePlanningStorage()
  return {
    versions: structuredClone(mockDatabase.planVersions),
    nodes: structuredClone(mockDatabase.planNodes),
  }
}

export const planningService = {
  async bootstrap(scenario: Scenario): Promise<PlanningData> {
    await simulate(scenario)
    return scenario === 'empty' ? { versions: [], nodes: [] } : loadData()
  },

  list(projectId: string, stageId: string): PlanningData {
    hydratePlanningStorage()
    requireProjectStage(projectId, stageId)
    return {
      versions: structuredClone(mockDatabase.planVersions.filter(
        (item) => item.projectId === projectId && item.stageId === stageId,
      )),
      nodes: structuredClone(mockDatabase.planNodes.filter(
        (item) => item.planVersionId && mockDatabase.planVersions.some(
          (version) => version.id === item.planVersionId && version.projectId === projectId && version.stageId === stageId,
        ),
      )),
    }
  },

  createDraft(projectId: string, stageId: string, actorId: string): PlanVersion {
    assertCanManageProject(projectId, stageId, actorId)
    const base = latestPublished(projectId, stageId)
    if (mockDatabase.planVersions.some((item) =>
      item.projectId === projectId && item.stageId === stageId && item.status !== '已发布' &&
      (item.basedOnVersionId ?? null) === (base?.id ?? null),
    )) throw new ServiceError('CONFLICT', '当前阶段已有一份编审中的策划版本，请先完成或处理该版本。')
    const plan: PlanVersion = {
      id: makeId('plan'),
      projectId,
      stageId,
      versionNo: latestVersionNumber(projectId, stageId),
      status: '草稿',
      revision: 1,
      basedOnVersionId: base?.id ?? null,
      designScheme: base?.publishedSnapshot?.designScheme ?? '',
      reviewScope: base?.publishedSnapshot?.reviewScope ?? '',
      riskAssessment: base?.publishedSnapshot?.riskAssessment ?? '',
      distributionIds: [...(base?.publishedSnapshot?.distributionIds ?? [actorId])],
      handoffs: [],
      reviews: [],
      approvalSteps: [],
      signInFiles: [],
    }
    const sourceNodes = base ? nodesFor(base) : []
    const nodes = sourceNodes.length
      ? sourceNodes.map((node) => ({
          ...node,
          planVersionId: plan.id,
          done: false,
          predecessorIds: [...node.predecessorIds],
        }))
      : [{
          id: makeId('node'), planVersionId: plan.id, parentId: null, order: 0,
          name: '阶段策划与计划', disciplineId: null, ownerId: null, scope: '',
          startDate: '', endDate: '', inputRefs: '', outputRequirement: '',
          predecessorIds: [], handoffDate: '', isMilestone: false, note: '', done: false,
        } satisfies PlanNode]
    mockDatabase.planVersions.unshift(plan)
    mockDatabase.planNodes.push(...nodes)
    return structuredClone(plan)
  },

  saveDraft(planId: string, input: PlanDraftInput, actorId: string, expectedRevision: number) {
    const plan = requirePlan(planId)
    if (plan.status !== '草稿' && plan.status !== '退回')
      throw new ServiceError('CONFLICT', '当前版本已进入编审流程，不能直接编辑。')
    if (plan.revision !== expectedRevision)
      throw new ServiceError('CONFLICT', '策划版本已更新，请刷新后再保存。')
    assertCanManageProject(plan.projectId, plan.stageId, actorId)
    assertCurrentBase(plan)
    const currentNodes = mockDatabase.planNodes.filter((item) => item.planVersionId === plan.id)
    const nextNodes = normalizeParentDates(input.nodes.map((node, index) => ({
      ...node,
      planVersionId: plan.id,
      order: Number.isFinite(node.order) ? node.order : index,
      predecessorIds: [...new Set(node.predecessorIds)],
    })))
    const retainedNodeIds = new Set(nextNodes.map((node) => node.id))
    const referencedNode = currentNodes.find((node) =>
      !retainedNodeIds.has(node.id) && mockDatabase.planVersions.some((version) =>
        version.status === '已发布' && version.workPackageSourceIds?.includes(node.id),
      ),
    )
    if (referencedNode)
      throw new ServiceError('CONFLICT', `目录“${referencedNode.name}”已被工作包引用，不能直接删除。`)
    assertNodeEditPermission(currentNodes, nextNodes, plan.projectId, plan.stageId, actorId)
    const errors = validateTree(nextNodes)
    if (errors.length) throw new ServiceError('VALIDATION', errors.slice(0, 5).join('；'))
    const { project } = requireProjectStage(plan.projectId, plan.stageId)
    const canEditPlanScope = project.leadId === actorId ||
      hasProjectScopePermission(plan.projectId, actorId, '策划草稿编辑', plan.stageId)
    if (!canEditPlanScope && (
      input.designScheme !== plan.designScheme || input.reviewScope !== plan.reviewScope ||
      input.riskAssessment !== plan.riskAssessment ||
      JSON.stringify(input.distributionIds) !== JSON.stringify(plan.distributionIds)
    )) throw new ServiceError('FORBIDDEN', '策划说明和分发范围仅限设总调整。')

    mockDatabase.planNodes = mockDatabase.planNodes.filter((item) => item.planVersionId !== plan.id)
    mockDatabase.planNodes.push(...structuredClone(nextNodes))
    Object.assign(plan, {
      designScheme: input.designScheme,
      reviewScope: input.reviewScope,
      riskAssessment: input.riskAssessment,
      distributionIds: [...new Set(input.distributionIds)],
      revision: plan.revision + 1,
    })
    return structuredClone(plan)
  },

  confirmHandoff(planId: string, disciplineId: string, actorId: string, opinion: string) {
    const plan = requirePlan(planId)
    if (plan.status !== '草稿' && plan.status !== '退回')
      throw new ServiceError('CONFLICT', '当前状态不能修改专业交接确认。')
    const appointment = activeLeadAppointments(plan.projectId, plan.stageId).find(
      (item) => item.disciplineId === disciplineId && item.personId === actorId,
    )
    if (!appointment) throw new ServiceError('FORBIDDEN', '仅本专业有效负责人可以确认交接安排。')
    if (!opinion.trim()) throw new ServiceError('VALIDATION', '请填写专业交接确认意见。')
    assertCurrentBase(plan)
    const handoff: PlanHandoff = { disciplineId, personId: actorId, opinion: opinion.trim(), confirmedAt: now() }
    plan.handoffs = [handoff, ...plan.handoffs.filter((item) => item.disciplineId !== disciplineId)]
    return structuredClone(plan)
  },

  submitForReview(planId: string, actorId: string) {
    const plan = requirePlan(planId)
    assertProjectLead(plan.projectId, plan.stageId, actorId)
    if (plan.status !== '草稿' && plan.status !== '退回')
      throw new ServiceError('CONFLICT', '当前状态不能送审。')
    assertCurrentBase(plan)
    const nodes = mockDatabase.planNodes.filter((item) => item.planVersionId === plan.id)
    const errors = validateForSubmission(plan, nodes)
    const disciplines = [...new Set(nodes.flatMap((node) => node.disciplineId ? [node.disciplineId] : []))]
    for (const disciplineId of disciplines) {
      const lead = activeLeadAppointments(plan.projectId, plan.stageId).find((item) => item.disciplineId === disciplineId)
      if (!lead) errors.push(`专业「${mockDatabase.disciplines.find((item) => item.id === disciplineId)?.name ?? disciplineId}」没有有效负责人任命。`)
      if (!plan.handoffs.some((item) => item.disciplineId === disciplineId && item.personId === lead?.personId))
        errors.push(`专业「${mockDatabase.disciplines.find((item) => item.id === disciplineId)?.name ?? disciplineId}」尚未确认资料交接。`)
    }
    if (errors.length) throw new ServiceError('VALIDATION', errors.slice(0, 7).join('；'))
    const round = latestReviewRound(plan) + 1
    plan.reviews.push(...disciplines.map((disciplineId): PlanReview => {
      const reviewer = activeLeadAppointments(plan.projectId, plan.stageId).find((item) => item.disciplineId === disciplineId)!
      return {
        id: makeId('review'), round, reviewerId: reviewer.personId, disciplineId,
        opinion: '', resolution: '', status: '待评审',
      }
    }))
    plan.status = '评审中'
    return structuredClone(plan)
  },

  recordReview(planId: string, reviewId: string, actorId: string, opinion: string, hasIssue: boolean) {
    const plan = requirePlan(planId)
    if (plan.status !== '评审中') throw new ServiceError('CONFLICT', '当前版本没有待办理评审。')
    const review = plan.reviews.find((item) => item.id === reviewId && item.round === latestReviewRound(plan))
    if (!review || review.reviewerId !== actorId)
      throw new ServiceError('FORBIDDEN', '当前身份不是这条评审意见的责任人。')
    if (review.status !== '待评审') throw new ServiceError('CONFLICT', '该评审意见已经提交。')
    if (!opinion.trim()) throw new ServiceError('VALIDATION', '请填写评审意见。')
    assertCurrentBase(plan)
    Object.assign(review, {
      opinion: opinion.trim(),
      resolution: hasIssue ? '' : '无异议',
      status: hasIssue ? '待处理' : '已处理',
      createdAt: now(),
      resolvedAt: hasIssue ? undefined : now(),
    })
    return structuredClone(plan)
  },

  resolveReview(planId: string, reviewId: string, actorId: string, resolution: string) {
    const plan = requirePlan(planId)
    assertProjectLead(plan.projectId, plan.stageId, actorId)
    if (plan.status !== '评审中') throw new ServiceError('CONFLICT', '当前版本不在评审处理中。')
    const review = plan.reviews.find((item) => item.id === reviewId && item.round === latestReviewRound(plan))
    if (!review || review.status !== '待处理') throw new ServiceError('CONFLICT', '该意见没有待处理的评审结论。')
    if (!resolution.trim()) throw new ServiceError('VALIDATION', '请填写意见处理说明。')
    assertCurrentBase(plan)
    review.resolution = resolution.trim()
    review.status = '已处理'
    review.resolvedAt = now()
    return structuredClone(plan)
  },

  finishReview(planId: string, actorId: string) {
    const plan = requirePlan(planId)
    assertProjectLead(plan.projectId, plan.stageId, actorId)
    if (plan.status !== '评审中') throw new ServiceError('CONFLICT', '当前版本不在评审处理中。')
    assertCurrentBase(plan)
    const round = latestReviewRound(plan)
    const reviews = plan.reviews.filter((item) => item.round === round)
    if (!reviews.length || reviews.some((item) => item.status !== '已处理' || !item.resolution.trim()))
      throw new ServiceError('VALIDATION', '所有专业评审及意见处理说明完成后，才能送审批。')
    const approverIds = planApprovalConfig[plan.projectId] ?? []
    if (!approverIds.length || approverIds.some((id) => !mockDatabase.people.some((person) => person.id === id)))
      throw new ServiceError('VALIDATION', '演示审批配置缺少有效审批人；请先补充可配置的 Mock 审批人。')
    const approvalRound = latestApprovalRound(plan) + 1
    const steps: PlanApprovalStep[] = approverIds.map((approverId, index) => ({
      id: makeId('approval'), round: approvalRound, approverId,
      status: index === 0 ? '待审批' : '待审批', opinion: '',
    }))
    plan.approvalSteps.push(...steps)
    plan.status = '待审批'
    return structuredClone(plan)
  },

  decideApproval(planId: string, actorId: string, decision: '同意' | '退回', opinion: string) {
    const plan = requirePlan(planId)
    if (plan.status !== '待审批') throw new ServiceError('CONFLICT', '当前版本没有待处理的审批。')
    const round = latestApprovalRound(plan)
    const step = plan.approvalSteps.find(
      (item) => item.round === round && item.approverId === actorId && item.status === '待审批',
    )
    if (!step) throw new ServiceError('FORBIDDEN', '当前演示身份不是这份计划的待审批人。')
    if (!opinion.trim()) throw new ServiceError('VALIDATION', '请填写审批意见。')
    assertCurrentBase(plan)
    step.status = decision === '同意' ? '已同意' : '已退回'
    step.opinion = opinion.trim()
    step.processedAt = now()
    const roundSteps = plan.approvalSteps.filter((item) => item.round === round)
    if (decision === '退回') plan.status = '退回'
    else if (roundSteps.every((item) => item.status === '已同意')) {
      plan.status = '批准待发布'
      plan.snapshotRevision = plan.revision
    }
    return structuredClone(plan)
  },

  publish(planId: string, actorId: string) {
    const plan = requirePlan(planId)
    assertProjectLead(plan.projectId, plan.stageId, actorId)
    if (plan.status !== '批准待发布') throw new ServiceError('CONFLICT', '只有审批通过且待发布的版本可以发布。')
    assertCurrentBase(plan)
    if (plan.snapshotRevision !== plan.revision)
      throw new ServiceError('CONFLICT', '审批通过后的计划内容发生变化，请重新送审。')
    const round = latestApprovalRound(plan)
    if (!plan.approvalSteps.some((item) => item.round === round && item.status === '已同意'))
      throw new ServiceError('VALIDATION', '没有找到本轮完整的审批同意记录。')
    const nodes = mockDatabase.planNodes.filter((item) => item.planVersionId === plan.id)
    const { project } = requireProjectStage(plan.projectId, plan.stageId)
    const capturedAt = now()
    plan.status = '已发布'
    plan.publishedAt = capturedAt
    plan.publishedBy = actorId
    plan.snapshotRevision = plan.revision
    const ctx = wbsContext(nodes)
    plan.workPackageSourceIds = nodes
      .filter((node) => isWorkPackageLeaf(ctx, node))
      .map((node) => node.id)
    plan.publishedSnapshot = {
      revision: plan.revision,
      nodes: structuredClone(nodes),
      designScheme: plan.designScheme,
      reviewScope: plan.reviewScope,
      riskAssessment: plan.riskAssessment,
      distributionIds: [...plan.distributionIds],
      capturedAt,
    }
    mockDatabase.todos = mockDatabase.todos.filter((item) => item.businessId !== plan.id)
    for (const personId of plan.distributionIds) {
      mockDatabase.todos.push({
        id: makeId('plan-release-todo'), businessId: plan.id, assigneeId: personId,
        assignmentId: '', action: `查看${project.name} ${plan.versionNo}批准计划`,
      })
    }
    // V1.2 §7.2: Idempotently generate per-discipline work-package records into target modules
    dispatchPublishedPlanWorkPackages(plan, nodes, actorId)
    return structuredClone(plan)
  },

  attachSignInFile(planId: string, actorId: string, filename: string, size: number) {
    const plan = requirePlan(planId)
    assertProjectLead(plan.projectId, plan.stageId, actorId)
    if (plan.status !== '已发布') throw new ServiceError('CONFLICT', '交底签到只能补录到已发布计划。')
    if (!filename.trim() || size <= 0) throw new ServiceError('VALIDATION', '请选择有效的签到文件。')
    plan.signInFiles.unshift({ id: makeId('sign-in'), filename, size, uploadedBy: actorId, uploadedAt: now() })
    return structuredClone(plan)
  },

  async listAll(scenario: Scenario) {
    await simulate(scenario)
    return scenario === 'empty' ? { versions: [], nodes: [] } : loadData()
  },
}

export function getCurrentPublishedPlan(projectId: string, stageId: string) {
  return latestPublished(projectId, stageId) ?? null
}

export function getPlanNodes(version: PlanVersion, allNodes: PlanNode[]) {
  return structuredClone(
    version.publishedSnapshot?.nodes ?? allNodes.filter((node) => node.planVersionId === version.id),
  )
}

export function planApprovalPeople() {
  return structuredClone(planApprovalConfig)
}
