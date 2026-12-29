import { hasProjectScopePermission, mockDatabase, ServiceError, simulate } from './production'
import { isWorkPackageLeaf, wbsContext } from '../features/planning/wbs'
import {
  activeLeadAppointments,
  assertCanManageProject,
  assertCurrentBase,
  assertNodeEditPermission,
  assertProjectLead,
  latestApprovalRound,
  latestPublished,
  latestReviewRound,
  latestVersionNumber,
  makeId,
  nodesFor,
  normalizeParentDates,
  now,
  requirePlan,
  requireProjectStage,
  validateForSubmission,
  validateTree,
} from './planning-helpers'
import type {
  PlanApprovalStep,
  PlanHandoff,
  PlanNode,
  PlanReview,
  PlanVersion,
  Scenario,
} from '../types/domain'

type PlanWorkPackageDispatcher = (plan: PlanVersion, nodes: PlanNode[], actorId: string) => void
let workPackageDispatcher: PlanWorkPackageDispatcher | null = null

export function registerPlanWorkPackageDispatcher(fn: PlanWorkPackageDispatcher) {
  workPackageDispatcher = fn
}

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

/** Demo plan drafts persist in the browser until the planning API replaces this path. */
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
  if (Object.isFrozen(mockDatabase)) return
  const stored = readPlanningStorage()
  if (!stored) return
  mockDatabase.planVersions = structuredClone(stored.versions)
  mockDatabase.planNodes = structuredClone(stored.nodes)
}

export function persistPlanning() {
  if (typeof window === 'undefined' || !window.localStorage || Object.isFrozen(mockDatabase)) return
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
    // V1.2 §7.2: Idempotently generate per-discipline work-package records into target modules (dev/preview hook)
    workPackageDispatcher?.(plan, nodes, actorId)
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
