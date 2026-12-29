import { mockDatabase, ServiceError } from './production'
import type {
  PlanApprovalStep,
  PlanChange,
  PlanChangeApprovalStep,
  PlanVersion,
} from '../types/domain'
import {
  activeAppointment,
  assertProjectLead,
  buildImpactReviews,
  changeApprovalConfig,
  latestPublished,
  makeId,
  nextVersionNumber,
  nodesFor,
  normalizeChangeItems,
  normalizeParentDates,
  now,
  requireChange,
  requireProjectStage,
  validateNewSnapshot,
  type PlanChangeInput,
} from './progress-change-helpers'

export const planChangeMethods = {
  createPlanChange(projectId: string, stageId: string, actorId: string, input: PlanChangeInput) {
    assertProjectLead(projectId, stageId, actorId)
    const base = latestPublished(projectId, stageId)
    if (!base) throw new ServiceError('CONFLICT', '当前阶段没有已发布基线，不能提出计划变更。')
    if (
      mockDatabase.planChanges.some(
        (item) =>
          item.projectId === projectId &&
          item.stageId === stageId &&
          item.baseVersionId === base.id &&
          item.status !== '已发布',
      )
    ) {
      throw new ServiceError('CONFLICT', '当前批准基线已有未完成的变更申请，请先处理该申请。')
    }
    if (!input.reason.trim() || input.reason.length > 5000) {
      throw new ServiceError('VALIDATION', '变更原因必填且不能超过 5000 字。')
    }
    const items = normalizeChangeItems(base, input)
    const impactReviews = buildImpactReviews(projectId, stageId, nodesFor(base), items)
    const change: PlanChange = {
      id: makeId('plan-change'),
      projectId,
      stageId,
      baseVersionId: base.id,
      status: '变更核对中',
      reason: input.reason.trim(),
      items,
      impactReviews,
      approvalSteps: [],
      revision: 1,
      createdBy: actorId,
      createdAt: now(),
    }
    mockDatabase.planChanges.unshift(change)
    for (const review of impactReviews) {
      mockDatabase.todos.unshift({
        id: makeId('todo'),
        businessId: change.id,
        assigneeId: review.reviewerId,
        assignmentId: '',
        action: '核对计划变更的专业影响',
      })
    }
    return structuredClone(change)
  },

  revisePlanChange(
    changeId: string,
    actorId: string,
    input: PlanChangeInput,
    expectedRevision: number,
  ) {
    const change = requireChange(changeId)
    assertProjectLead(change.projectId, change.stageId, actorId)
    if (!['变更核对中', '变更退回'].includes(change.status)) {
      throw new ServiceError('CONFLICT', '当前变更状态不能修订。')
    }
    if (change.revision !== expectedRevision) {
      throw new ServiceError('CONFLICT', '计划变更已被其他操作更新，请刷新后重试。')
    }
    const base = mockDatabase.planVersions.find((item) => item.id === change.baseVersionId)
    if (!base) throw new ServiceError('NOT_FOUND', '原批准计划不存在，不能修订变更。')
    if (latestPublished(change.projectId, change.stageId)?.id !== base.id) {
      throw new ServiceError('CONFLICT', '原批准基线已变化，请基于当前版新建变更。')
    }
    if (!input.reason.trim() || input.reason.length > 5000) {
      throw new ServiceError('VALIDATION', '变更原因必填且不能超过 5000 字。')
    }
    const items = normalizeChangeItems(base, input)
    const impactReviews = buildImpactReviews(
      change.projectId,
      change.stageId,
      nodesFor(base),
      items,
    )
    Object.assign(change, {
      reason: input.reason.trim(),
      items,
      impactReviews,
      status: '变更核对中',
      revision: change.revision + 1,
      snapshotRevision: undefined,
    })
    mockDatabase.todos = mockDatabase.todos.filter((item) => item.businessId !== change.id)
    for (const review of impactReviews) {
      mockDatabase.todos.unshift({
        id: makeId('todo'),
        businessId: change.id,
        assigneeId: review.reviewerId,
        assignmentId: '',
        action: '重新核对修订后的计划变更影响',
      })
    }
    return structuredClone(change)
  },

  reviewChangeImpact(
    changeId: string,
    disciplineId: string,
    actorId: string,
    opinion: string,
  ) {
    const change = requireChange(changeId)
    if (change.status !== '变更核对中') {
      throw new ServiceError('CONFLICT', '当前变更不在专业影响核对中。')
    }
    const review = change.impactReviews.find((item) => item.disciplineId === disciplineId)
    if (
      !review ||
      review.reviewerId !== actorId ||
      !activeAppointment(change.projectId, change.stageId, actorId, disciplineId)
    ) {
      throw new ServiceError('FORBIDDEN', '当前身份不是该受影响专业的有效负责人。')
    }
    if (review.status !== '待核对') {
      throw new ServiceError('CONFLICT', '该专业的影响核对已完成。')
    }
    if (!opinion.trim()) {
      throw new ServiceError('VALIDATION', '请记录该专业对任务、成果与交接的影响意见。')
    }
    review.status = '已核对'
    review.opinion = opinion.trim()
    review.reviewedAt = now()
    mockDatabase.todos = mockDatabase.todos.filter(
      (item) => item.businessId !== change.id || item.assigneeId !== actorId,
    )
    return structuredClone(change)
  },

  submitChangeForApproval(changeId: string, actorId: string) {
    const change = requireChange(changeId)
    assertProjectLead(change.projectId, change.stageId, actorId)
    if (change.status !== '变更核对中') {
      throw new ServiceError('CONFLICT', '当前变更状态不能送审批。')
    }
    if (
      !change.impactReviews.length ||
      change.impactReviews.some((item) => item.status !== '已核对' || !item.opinion.trim())
    ) {
      throw new ServiceError('VALIDATION', '所有受影响专业都完成影响核对后才能送审批。')
    }
    const approverIds = changeApprovalConfig[change.projectId] ?? []
    if (
      !approverIds.length ||
      approverIds.some((id) => !mockDatabase.people.some((person) => person.id === id))
    ) {
      throw new ServiceError('VALIDATION', '变更审批演示配置缺少有效审批人。')
    }
    const round = Math.max(0, ...change.approvalSteps.map((step) => step.round)) + 1
    const steps: PlanChangeApprovalStep[] = approverIds.map((approverId) => ({
      id: makeId('change-approval'),
      round,
      approverId,
      status: '待审批',
      opinion: '',
    }))
    change.approvalSteps.push(...steps)
    change.status = '变更待审批'
    return structuredClone(change)
  },

  decideChangeApproval(
    changeId: string,
    actorId: string,
    decision: '同意' | '退回',
    opinion: string,
  ) {
    const change = requireChange(changeId)
    if (change.status !== '变更待审批') {
      throw new ServiceError('CONFLICT', '当前变更没有待处理审批。')
    }
    const round = Math.max(0, ...change.approvalSteps.map((step) => step.round))
    const step = change.approvalSteps.find(
      (item) => item.round === round && item.approverId === actorId && item.status === '待审批',
    )
    if (!step) {
      throw new ServiceError('FORBIDDEN', '当前演示身份不是这项变更的待审批人。')
    }
    if (!opinion.trim()) {
      throw new ServiceError('VALIDATION', '同意或退回计划变更时必须填写意见。')
    }
    step.status = decision === '同意' ? '已同意' : '已退回'
    step.opinion = opinion.trim()
    step.processedAt = now()
    if (decision === '退回') {
      change.status = '变更退回'
      change.returnedAt = now()
    } else if (
      change.approvalSteps
        .filter((item) => item.round === round)
        .every((item) => item.status === '已同意')
    ) {
      change.status = '批准待发布'
      change.snapshotRevision = change.revision
    }
    return structuredClone(change)
  },

  publishChange(changeId: string, actorId: string) {
    const change = requireChange(changeId)
    assertProjectLead(change.projectId, change.stageId, actorId)
    if (change.status !== '批准待发布') {
      throw new ServiceError('CONFLICT', '只有审批通过的计划变更可以发布。')
    }
    if (change.snapshotRevision !== change.revision) {
      throw new ServiceError('CONFLICT', '审批后的变更内容已变化，必须重新核对审批。')
    }
    const base = mockDatabase.planVersions.find((item) => item.id === change.baseVersionId)
    const current = latestPublished(change.projectId, change.stageId)
    if (!base || current?.id !== change.baseVersionId) {
      throw new ServiceError('CONFLICT', '批准基线已被其他变更替代，请重新基于当前版申请。')
    }
    const { stage } = requireProjectStage(change.projectId, change.stageId)
    const changedById = new Map(change.items.map((item) => [item.nodeId, item]))
    const baseNodes = nodesFor(base)
    let nodes = baseNodes.map((node) => {
      const item = changedById.get(node.id)
      if (!item) return { ...node }
      return {
        ...node,
        startDate: item.proposedStartDate,
        endDate: item.proposedEndDate,
        handoffDate: item.proposedHandoffDate,
        outputRequirement: item.proposedOutputRequirement,
      }
    })
    nodes = normalizeParentDates(nodes)
    validateNewSnapshot(nodes)
    const capturedAt = now()
    const id = makeId('plan')
    nodes = nodes.map((node) => ({ ...node, planVersionId: id }))
    const latestApprovalRound = Math.max(0, ...change.approvalSteps.map((item) => item.round))
    const approvalSteps: PlanApprovalStep[] = change.approvalSteps
      .filter((item) => item.round === latestApprovalRound)
      .map((item) => ({ ...item, status: item.status as PlanApprovalStep['status'] }))
    const plan: PlanVersion = {
      id,
      projectId: change.projectId,
      stageId: change.stageId,
      versionNo: nextVersionNumber(change.projectId, change.stageId, base),
      status: '已发布',
      revision: 1,
      basedOnVersionId: base.id,
      designScheme: base.publishedSnapshot?.designScheme ?? base.designScheme,
      reviewScope: base.publishedSnapshot?.reviewScope ?? base.reviewScope,
      riskAssessment: base.publishedSnapshot?.riskAssessment ?? base.riskAssessment,
      distributionIds: [...(base.publishedSnapshot?.distributionIds ?? base.distributionIds)],
      handoffs: structuredClone(base.handoffs),
      reviews: [],
      approvalSteps,
      publishedAt: capturedAt,
      publishedBy: actorId,
      signInFiles: [],
      snapshotRevision: 1,
      workPackageSourceIds: [...(base.workPackageSourceIds ?? [])],
      publishedSnapshot: {
        revision: 1,
        nodes: structuredClone(nodes),
        designScheme: base.publishedSnapshot?.designScheme ?? base.designScheme,
        reviewScope: base.publishedSnapshot?.reviewScope ?? base.reviewScope,
        riskAssessment: base.publishedSnapshot?.riskAssessment ?? base.riskAssessment,
        distributionIds: [...(base.publishedSnapshot?.distributionIds ?? base.distributionIds)],
        capturedAt,
      },
    }
    mockDatabase.planVersions.push(plan)
    mockDatabase.planNodes.push(...structuredClone(nodes))
    const publishedRoot = nodes.find((node) => node.parentId === null)
    if (publishedRoot) {
      stage.start = publishedRoot.startDate
      stage.end = publishedRoot.endDate
    }
    change.status = '已发布'
    change.publishedAt = capturedAt
    change.publishedVersionId = plan.id
    change.revision += 1
    mockDatabase.todos = mockDatabase.todos.filter((item) => item.businessId !== change.id)
    for (const item of change.items) {
      const node = nodes.find((candidate) => candidate.id === item.nodeId)
      if (node?.ownerId) {
        mockDatabase.todos.unshift({
          id: makeId('change-recheck'),
          businessId: change.id,
          assigneeId: node.ownerId,
          assignmentId: '',
          action: `重新核对计划变更后的工作安排：${node.name}`,
        })
      }
    }
    return structuredClone(plan)
  },
}
