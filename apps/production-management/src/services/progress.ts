import { assertScopeOpen, mockDatabase, ServiceError, simulate } from './production'
import type {
  PlanApprovalStep,
  PlanChange,
  PlanChangeApprovalStep,
  PlanChangeImpactReview,
  PlanChangeItem,
  PlanNode,
  PlanVersion,
  ProgressCorrection,
  ProgressReport,
  Scenario,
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

const changeApprovalConfig: Record<string, string[]> = {
  'project-1': ['person-li'],
}

const now = () => new Date().toISOString()
const makeId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

function requireProjectStage(projectId: string, stageId: string) {
  const project = mockDatabase.projects.find((item) => item.id === projectId && item.accessible)
  const stage = mockDatabase.stages.find((item) => item.id === stageId && item.projectId === projectId)
  if (!project || !stage) throw new ServiceError('NOT_FOUND', '项目或阶段不存在，或当前演示身份没有访问范围。')
  return { project, stage }
}

function latestPublished(projectId: string, stageId: string) {
  return mockDatabase.planVersions
    .filter((item) => item.projectId === projectId && item.stageId === stageId && item.status === '已发布')
    .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '') || b.versionNo.localeCompare(a.versionNo, 'zh-CN', { numeric: true }))[0]
}

function nodesFor(plan: PlanVersion): PlanNode[] {
  return structuredClone(
    plan.publishedSnapshot?.nodes ?? mockDatabase.planNodes.filter((item) => item.planVersionId === plan.id),
  )
}

function currentBusinessDate() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())
}

function activeLeadAppointments(projectId: string, stageId: string) {
  const date = currentBusinessDate()
  return mockDatabase.teamAppointments.filter((item) =>
    item.projectId === projectId && item.stageId === stageId && item.role === '专业负责人' && item.active &&
    item.effectiveFrom <= date && (!item.effectiveTo || item.effectiveTo >= date),
  )
}

function activeAppointment(projectId: string, stageId: string, personId: string, disciplineId: string) {
  const currentDate = currentBusinessDate()
  return mockDatabase.teamAppointments.find((item) =>
    item.projectId === projectId && item.stageId === stageId && item.personId === personId &&
    item.disciplineId === disciplineId && item.active &&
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

function latestReport(projectId: string, stageId: string, nodeId: string | null) {
  return mockDatabase.progressReports
    .filter((item) => item.projectId === projectId && item.stageId === stageId && item.nodeId === nodeId)
    .sort((a, b) => b.reportedAt.localeCompare(a.reportedAt))[0]
}

function requireChange(changeId: string) {
  const change = mockDatabase.planChanges.find((item) => item.id === changeId)
  if (!change) throw new ServiceError('NOT_FOUND', '没有找到这项计划变更。')
  assertScopeOpen(change.projectId, change.stageId)
  return change
}

function assertProjectLead(projectId: string, stageId: string, actorId: string) {
  assertScopeOpen(projectId, stageId)
  const { project } = requireProjectStage(projectId, stageId)
  if (project.leadId !== actorId) throw new ServiceError('FORBIDDEN', '此操作仅限当前项目设总办理。')
  return project
}

function normalizeParentDates(nodes: PlanNode[]) {
  const next = nodes.map((node) => ({ ...node }))
  for (const parent of [...next].reverse()) {
    const children = next.filter((node) => node.parentId === parent.id && node.startDate && node.endDate)
    if (!children.length) continue
    const earliestChild = children.map((node) => node.startDate).sort()[0]
    const latestChild = children.map((node) => node.endDate).sort().at(-1) ?? ''
    parent.startDate = parent.startDate ? (parent.startDate < earliestChild ? parent.startDate : earliestChild) : earliestChild
    parent.endDate = parent.endDate > latestChild ? parent.endDate : latestChild
  }
  return next
}

function buildImpactReviews(projectId: string, stageId: string, nodes: PlanNode[], items: PlanChangeItem[]): PlanChangeImpactReview[] {
  const impacted = new Set<string>()
  for (const item of items) {
    const disciplineId = disciplineForNode(item.nodeId, nodes)
    if (disciplineId) impacted.add(disciplineId)
  }
  if (!impacted.size) for (const item of activeLeadAppointments(projectId, stageId)) impacted.add(item.disciplineId)
  const appointments = activeLeadAppointments(projectId, stageId).filter((item) => impacted.has(item.disciplineId))
  for (const disciplineId of impacted) {
    if (!appointments.some((item) => item.disciplineId === disciplineId)) {
      const name = mockDatabase.disciplines.find((item) => item.id === disciplineId)?.name ?? disciplineId
      throw new ServiceError('VALIDATION', `受影响专业“${name}”没有有效负责人任命。`)
    }
  }
  return appointments.map((item) => ({
    id: makeId('change-review'), disciplineId: item.disciplineId, reviewerId: item.personId,
    status: '待核对', opinion: '',
  }))
}

function normalizeChangeItems(base: PlanVersion, input: PlanChangeInput): PlanChangeItem[] {
  const nodes = nodesFor(base)
  const seen = new Set<string>()
  const items = input.items.map((entry) => {
    if (seen.has(entry.nodeId)) throw new ServiceError('VALIDATION', '同一计划节点不能在一次变更中重复。')
    seen.add(entry.nodeId)
    const node = nodes.find((item) => item.id === entry.nodeId)
    if (!node) throw new ServiceError('VALIDATION', '受影响节点不属于当前批准计划，请刷新后重新选择。')
    if (nodes.some((item) => item.parentId === node.id))
      throw new ServiceError('VALIDATION', `“${node.name}”由子节点日期汇总，请在末级计划节点上提出变更。`)
    const proposedStartDate = entry.proposedStartDate || node.startDate
    const proposedEndDate = entry.proposedEndDate || node.endDate
    const proposedHandoffDate = entry.proposedHandoffDate || node.handoffDate
    const proposedOutputRequirement = entry.proposedOutputRequirement || node.outputRequirement
    const changed = proposedStartDate !== node.startDate || proposedEndDate !== node.endDate ||
      proposedHandoffDate !== node.handoffDate || proposedOutputRequirement !== node.outputRequirement
    if (!changed) throw new ServiceError('VALIDATION', `“${node.name}”没有填写不同于批准版的拟改值。`)
    if (!entry.impactScope.trim()) throw new ServiceError('VALIDATION', `请填写“${node.name}”的任务影响范围。`)
    if (!entry.deliverableImpact.trim()) throw new ServiceError('VALIDATION', `请填写“${node.name}”的成果及交接影响；无影响时请明确填写“无”。`)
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

function isIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

function validateNewSnapshot(nodes: PlanNode[]) {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const errors: string[] = []
  const root = nodes.find((node) => node.parentId === null)
  if (!root) throw new ServiceError('VALIDATION', '新版本缺少阶段根节点，不能发布。')
  nodes.forEach((node) => {
    if (!isIsoDate(node.startDate) || !isIsoDate(node.endDate) || node.startDate > node.endDate)
      errors.push(`“${node.name}”的计划起止日期无效。`)
    if (node.startDate < root.startDate || node.endDate > root.endDate)
      errors.push(`“${node.name}”超出拟发布的阶段工期。`)
    if (node.isMilestone && node.startDate !== node.endDate)
      errors.push(`里程碑“${node.name}”起止日期必须相同。`)
    if (node.handoffDate && (!isIsoDate(node.handoffDate) || node.handoffDate > node.startDate || node.handoffDate < root.startDate || node.handoffDate > root.endDate))
      errors.push(`“${node.name}”的交接日期不在拟发布阶段范围内。`)
    if (node.parentId) {
      const parent = byId.get(node.parentId)
      if (parent && (node.startDate < parent.startDate || node.endDate > parent.endDate))
        errors.push(`“${node.name}”的日期超出上级目录范围。`)
    }
  })
  if (errors.length) throw new ServiceError('VALIDATION', [...new Set(errors)].slice(0, 6).join('；'))
}

function nextVersionNumber(projectId: string, stageId: string, current: PlanVersion) {
  const match = current.versionNo.match(/^V(\d+)\.(\d+)$/)
  const major = Number(match?.[1] ?? 1)
  const minor = Math.max(
    Number(match?.[2] ?? 0),
    ...mockDatabase.planVersions.filter((item) => item.projectId === projectId && item.stageId === stageId)
      .map((item) => Number(item.versionNo.match(new RegExp(`^V${major}\\.(\\d+)$`))?.[1] ?? 0)),
  )
  return `V${major}.${minor + 1}`
}

function updateStageData(projectId: string, stageId: string): ProgressData {
  return {
    reports: structuredClone(mockDatabase.progressReports.filter((item) => item.projectId === projectId && item.stageId === stageId)),
    corrections: structuredClone(mockDatabase.progressCorrections.filter((item) => item.projectId === projectId && item.stageId === stageId)),
    changes: structuredClone(mockDatabase.planChanges.filter((item) => item.projectId === projectId && item.stageId === stageId)),
  }
}

export const progressService = {
  async listAll(scenario: Scenario): Promise<ProgressData> {
    await simulate(scenario)
    if (scenario === 'empty') return { reports: [], corrections: [], changes: [] }
    return {
      reports: structuredClone(mockDatabase.progressReports),
      corrections: structuredClone(mockDatabase.progressCorrections),
      changes: structuredClone(mockDatabase.planChanges),
    }
  },

  list(projectId: string, stageId: string): ProgressData {
    requireProjectStage(projectId, stageId)
    return updateStageData(projectId, stageId)
  },

  reportProgress(projectId: string, stageId: string, nodeId: string | null, actorId: string, expectedBaselineId: string, input: ProgressInput) {
    assertScopeOpen(projectId, stageId)
    const { project } = requireProjectStage(projectId, stageId)
    const base = latestPublished(projectId, stageId)
    if (!base) throw new ServiceError('CONFLICT', '当前阶段尚无批准计划，不能报告计划进度。')
    if (base.id !== expectedBaselineId) throw new ServiceError('CONFLICT', '批准基线已更新，请刷新进度后再提交。')
    const nodes = nodesFor(base)
    let reviewerId = project.leadId
    let qualityStatus: ProgressReport['qualityStatus'] = '未完成'
    if (nodeId) {
      const node = nodes.find((item) => item.id === nodeId)
      if (!node || node.isMilestone || !node.disciplineId)
        throw new ServiceError('VALIDATION', '进度报告必须关联当前批准计划中的专业工作包节点。')
      if (!activeAppointment(projectId, stageId, actorId, node.disciplineId))
        throw new ServiceError('FORBIDDEN', '仅当前阶段该专业的有效任命人员可报告工作进度。')
      const professionalLead = activeLeadAppointments(projectId, stageId).find((item) => item.disciplineId === node.disciplineId)
      if (!professionalLead) throw new ServiceError('VALIDATION', '该专业尚无有效负责人，不能提交进度核对。')
      reviewerId = professionalLead.personId === actorId ? project.leadId : professionalLead.personId
      if (reviewerId === actorId)
        throw new ServiceError('FORBIDDEN', '当前演示任命下报告人和核对人相同，请由该专业其他有效任命人员反馈。')
      qualityStatus = latestReport(projectId, stageId, nodeId)?.qualityStatus ?? '未完成'
    } else if (actorId !== project.leadId) {
      throw new ServiceError('FORBIDDEN', '阶段实际进度由设总提交，专业进度应关联具体专业工作包。')
    }
    const current = latestReport(projectId, stageId, nodeId)
    if (current?.status === '待专业核对') throw new ServiceError('CONFLICT', '上一份进度报告仍待核对，不能重复提交。')
    if (!Number.isInteger(input.reportedProgress) || input.reportedProgress < 0 || input.reportedProgress > 100)
      throw new ServiceError('VALIDATION', '实际进度必须为 0 至 100 的整数。')
    if (!input.progressEvidence.trim()) throw new ServiceError('VALIDATION', '请填写成果或办理事实依据，不能只提交百分比。')
    if (input.progressEvidence.length > 5000) throw new ServiceError('VALIDATION', '进度依据不能超过 5000 字。')
    if (input.reportedProgress === 100 && qualityStatus !== '质量通过')
      throw new ServiceError('VALIDATION', '未取得质量通过结论时，实际进度最高为 99%。')
    const actualStart = input.actualStart || current?.actualStart || ''
    const actualEnd = input.actualEnd || ''
    const forecastStart = input.forecastStart || current?.forecastStart || ''
    const forecastEnd = input.forecastEnd || ''
    if ([actualStart, actualEnd, forecastStart, forecastEnd].some((date) => date && !isIsoDate(date)))
      throw new ServiceError('VALIDATION', '实际和预计日期必须是有效日期。')
    if (input.reportedProgress > 0 && !actualStart) throw new ServiceError('VALIDATION', '已有实际进展时请填写实际开始日期。')
    if (input.reportedProgress < 100 && actualEnd) throw new ServiceError('VALIDATION', '未完成且未通过质量校审的工作不能填写实际完成日期。')
    if (input.reportedProgress === 100 && !actualEnd) throw new ServiceError('VALIDATION', '质量通过后请填写实际完成日期。')
    if (actualStart && actualEnd && actualStart > actualEnd) throw new ServiceError('VALIDATION', '实际完成日期不能早于实际开始日期。')
    if (forecastStart && forecastEnd && forecastStart > forecastEnd) throw new ServiceError('VALIDATION', '预计结束日期不能早于预计开始日期。')
    const timestamp = now()
    const report: ProgressReport = {
      id: makeId('progress'), projectId, stageId, baselineVersionId: base.id, nodeId,
      reporterId: actorId, reportedProgress: input.reportedProgress,
      progressEvidence: input.progressEvidence.trim(),
      ...(actualStart ? { actualStart } : {}), ...(actualEnd ? { actualEnd } : {}),
      ...(forecastStart ? { forecastStart } : {}), ...(forecastEnd ? { forecastEnd } : {}),
      qualityStatus, status: nodeId ? '待专业核对' : '已核对', reviewerId,
      ...(nodeId ? {} : { reviewNote: '设总阶段进度报告；成果依据由设总核对。', reviewedAt: timestamp }),
      ...(current?.status === '退回' ? { supersedesId: current.id } : {}),
      revision: (current?.revision ?? 0) + 1, reportedAt: timestamp,
    }
    mockDatabase.progressReports.unshift(report)
    if (nodeId) mockDatabase.todos.unshift({
      id: makeId('todo'), businessId: report.id, assigneeId: reviewerId, assignmentId: '',
      action: `核对${nodes.find((node) => node.id === nodeId)?.name ?? '专业工作包'}进度报告`,
    })
    return structuredClone(report)
  },

  reviewProgress(reportId: string, actorId: string, result: '已核对' | '退回', note: string) {
    const report = mockDatabase.progressReports.find((item) => item.id === reportId)
    if (!report) throw new ServiceError('NOT_FOUND', '没有找到该进度报告。')
    assertScopeOpen(report.projectId, report.stageId)
    if (report.status !== '待专业核对' || report.reviewerId !== actorId)
      throw new ServiceError('FORBIDDEN', '当前身份不是这份进度报告的待核对人。')
    if (!note.trim()) throw new ServiceError('VALIDATION', '核对通过或退回时都需要记录意见。')
    report.status = result
    report.reviewNote = note.trim()
    report.reviewedAt = now()
    mockDatabase.todos = mockDatabase.todos.filter((item) => item.businessId !== report.id)
    return structuredClone(report)
  },

  createCorrection(projectId: string, stageId: string, actorId: string, input: Omit<ProgressCorrection, 'id' | 'projectId' | 'stageId' | 'baselineVersionId' | 'status' | 'result' | 'createdBy' | 'createdAt' | 'updatedAt'>) {
    assertScopeOpen(projectId, stageId)
    const { project } = requireProjectStage(projectId, stageId)
    const base = latestPublished(projectId, stageId)
    if (!base) throw new ServiceError('CONFLICT', '当前阶段尚无批准计划。')
    if (actorId !== project.leadId && !activeLeadAppointments(projectId, stageId).some((item) => item.personId === actorId))
      throw new ServiceError('FORBIDDEN', '仅设总或有效专业负责人可以安排纠偏措施。')
    const node = nodesFor(base).find((item) => item.id === input.nodeId)
    if (!node || !node.disciplineId || node.isMilestone) throw new ServiceError('VALIDATION', '纠偏须关联当前批准计划中的专业工作包。')
    const owner = activeAppointment(projectId, stageId, input.ownerId, node.disciplineId)
    if (!owner) throw new ServiceError('VALIDATION', '纠偏责任人必须是该专业的有效任命人员。')
    if (!input.action.trim() || !input.dueDate) throw new ServiceError('VALIDATION', '纠偏措施和完成期限必填。')
    if (!isIsoDate(input.dueDate)) throw new ServiceError('VALIDATION', '纠偏完成期限必须是有效日期。')
    const timestamp = now()
    const correction: ProgressCorrection = {
      ...input, id: makeId('correction'), projectId, stageId, baselineVersionId: base.id,
      action: input.action.trim(), status: '待办理', result: '', createdBy: actorId,
      createdAt: timestamp, updatedAt: timestamp,
    }
    mockDatabase.progressCorrections.unshift(correction)
    mockDatabase.todos.unshift({
      id: makeId('todo'), businessId: correction.id, assigneeId: correction.ownerId,
      assignmentId: '', action: `落实纠偏措施：${node.name}`,
    })
    return structuredClone(correction)
  },

  updateCorrection(correctionId: string, actorId: string, status: ProgressCorrection['status'], result: string) {
    const correction = mockDatabase.progressCorrections.find((item) => item.id === correctionId)
    if (!correction) throw new ServiceError('NOT_FOUND', '没有找到该纠偏记录。')
    assertScopeOpen(correction.projectId, correction.stageId)
    const { project } = requireProjectStage(correction.projectId, correction.stageId)
    const baseline = mockDatabase.planVersions.find((item) => item.id === correction.baselineVersionId)
    const node = baseline ? nodesFor(baseline).find((item) => item.id === correction.nodeId) : undefined
    const sameDisciplineLead = node?.disciplineId
      ? activeLeadAppointments(correction.projectId, correction.stageId).some((item) => item.personId === actorId && item.disciplineId === node.disciplineId)
      : false
    if (actorId !== project.leadId && actorId !== correction.ownerId && !sameDisciplineLead)
      throw new ServiceError('FORBIDDEN', '当前身份不能更新这项纠偏记录。')
    if (status === '已完成' && !result.trim()) throw new ServiceError('VALIDATION', '完成纠偏时请记录实施结果。')
    correction.status = status
    correction.result = result.trim()
    correction.updatedAt = now()
    if (status === '已完成') mockDatabase.todos = mockDatabase.todos.filter((item) => item.businessId !== correction.id)
    return structuredClone(correction)
  },

  createPlanChange(projectId: string, stageId: string, actorId: string, input: PlanChangeInput) {
    assertProjectLead(projectId, stageId, actorId)
    const base = latestPublished(projectId, stageId)
    if (!base) throw new ServiceError('CONFLICT', '当前阶段没有已发布基线，不能提出计划变更。')
    if (mockDatabase.planChanges.some((item) => item.projectId === projectId && item.stageId === stageId && item.baseVersionId === base.id && item.status !== '已发布'))
      throw new ServiceError('CONFLICT', '当前批准基线已有未完成的变更申请，请先处理该申请。')
    if (!input.reason.trim() || input.reason.length > 5000) throw new ServiceError('VALIDATION', '变更原因必填且不能超过 5000 字。')
    const items = normalizeChangeItems(base, input)
    const impactReviews = buildImpactReviews(projectId, stageId, nodesFor(base), items)
    const change: PlanChange = {
      id: makeId('plan-change'), projectId, stageId, baseVersionId: base.id,
      status: '变更核对中', reason: input.reason.trim(), items, impactReviews,
      approvalSteps: [], revision: 1, createdBy: actorId, createdAt: now(),
    }
    mockDatabase.planChanges.unshift(change)
    for (const review of impactReviews) mockDatabase.todos.unshift({
      id: makeId('todo'), businessId: change.id, assigneeId: review.reviewerId,
      assignmentId: '', action: '核对计划变更的专业影响',
    })
    return structuredClone(change)
  },

  revisePlanChange(changeId: string, actorId: string, input: PlanChangeInput, expectedRevision: number) {
    const change = requireChange(changeId)
    assertProjectLead(change.projectId, change.stageId, actorId)
    if (!['变更核对中', '变更退回'].includes(change.status)) throw new ServiceError('CONFLICT', '当前变更状态不能修订。')
    if (change.revision !== expectedRevision) throw new ServiceError('CONFLICT', '计划变更已被其他操作更新，请刷新后重试。')
    const base = mockDatabase.planVersions.find((item) => item.id === change.baseVersionId)
    if (!base) throw new ServiceError('NOT_FOUND', '原批准计划不存在，不能修订变更。')
    if (latestPublished(change.projectId, change.stageId)?.id !== base.id) throw new ServiceError('CONFLICT', '原批准基线已变化，请基于当前版新建变更。')
    if (!input.reason.trim() || input.reason.length > 5000) throw new ServiceError('VALIDATION', '变更原因必填且不能超过 5000 字。')
    const items = normalizeChangeItems(base, input)
    const impactReviews = buildImpactReviews(change.projectId, change.stageId, nodesFor(base), items)
    Object.assign(change, {
      reason: input.reason.trim(), items, impactReviews, status: '变更核对中',
      revision: change.revision + 1, snapshotRevision: undefined,
    })
    mockDatabase.todos = mockDatabase.todos.filter((item) => item.businessId !== change.id)
    for (const review of impactReviews) mockDatabase.todos.unshift({
      id: makeId('todo'), businessId: change.id, assigneeId: review.reviewerId,
      assignmentId: '', action: '重新核对修订后的计划变更影响',
    })
    return structuredClone(change)
  },

  reviewChangeImpact(changeId: string, disciplineId: string, actorId: string, opinion: string) {
    const change = requireChange(changeId)
    if (change.status !== '变更核对中') throw new ServiceError('CONFLICT', '当前变更不在专业影响核对中。')
    const review = change.impactReviews.find((item) => item.disciplineId === disciplineId)
    if (!review || review.reviewerId !== actorId || !activeAppointment(change.projectId, change.stageId, actorId, disciplineId))
      throw new ServiceError('FORBIDDEN', '当前身份不是该受影响专业的有效负责人。')
    if (review.status !== '待核对') throw new ServiceError('CONFLICT', '该专业的影响核对已完成。')
    if (!opinion.trim()) throw new ServiceError('VALIDATION', '请记录该专业对任务、成果与交接的影响意见。')
    review.status = '已核对'
    review.opinion = opinion.trim()
    review.reviewedAt = now()
    mockDatabase.todos = mockDatabase.todos.filter((item) => item.businessId !== change.id || item.assigneeId !== actorId)
    return structuredClone(change)
  },

  submitChangeForApproval(changeId: string, actorId: string) {
    const change = requireChange(changeId)
    assertProjectLead(change.projectId, change.stageId, actorId)
    if (change.status !== '变更核对中') throw new ServiceError('CONFLICT', '当前变更状态不能送审批。')
    if (!change.impactReviews.length || change.impactReviews.some((item) => item.status !== '已核对' || !item.opinion.trim()))
      throw new ServiceError('VALIDATION', '所有受影响专业都完成影响核对后才能送审批。')
    const approverIds = changeApprovalConfig[change.projectId] ?? []
    if (!approverIds.length || approverIds.some((id) => !mockDatabase.people.some((person) => person.id === id)))
      throw new ServiceError('VALIDATION', '变更审批演示配置缺少有效审批人。')
    const round = Math.max(0, ...change.approvalSteps.map((step) => step.round)) + 1
    const steps: PlanChangeApprovalStep[] = approverIds.map((approverId) => ({
      id: makeId('change-approval'), round, approverId, status: '待审批', opinion: '',
    }))
    change.approvalSteps.push(...steps)
    change.status = '变更待审批'
    return structuredClone(change)
  },

  decideChangeApproval(changeId: string, actorId: string, decision: '同意' | '退回', opinion: string) {
    const change = requireChange(changeId)
    if (change.status !== '变更待审批') throw new ServiceError('CONFLICT', '当前变更没有待处理审批。')
    const round = Math.max(0, ...change.approvalSteps.map((step) => step.round))
    const step = change.approvalSteps.find((item) => item.round === round && item.approverId === actorId && item.status === '待审批')
    if (!step) throw new ServiceError('FORBIDDEN', '当前演示身份不是这项变更的待审批人。')
    if (!opinion.trim()) throw new ServiceError('VALIDATION', '同意或退回计划变更时必须填写意见。')
    step.status = decision === '同意' ? '已同意' : '已退回'
    step.opinion = opinion.trim()
    step.processedAt = now()
    if (decision === '退回') {
      change.status = '变更退回'
      change.returnedAt = now()
    } else if (change.approvalSteps.filter((item) => item.round === round).every((item) => item.status === '已同意')) {
      change.status = '批准待发布'
      change.snapshotRevision = change.revision
    }
    return structuredClone(change)
  },

  publishChange(changeId: string, actorId: string) {
    const change = requireChange(changeId)
    assertProjectLead(change.projectId, change.stageId, actorId)
    if (change.status !== '批准待发布') throw new ServiceError('CONFLICT', '只有审批通过的计划变更可以发布。')
    if (change.snapshotRevision !== change.revision) throw new ServiceError('CONFLICT', '审批后的变更内容已变化，必须重新核对审批。')
    const base = mockDatabase.planVersions.find((item) => item.id === change.baseVersionId)
    const current = latestPublished(change.projectId, change.stageId)
    if (!base || current?.id !== change.baseVersionId) throw new ServiceError('CONFLICT', '批准基线已被其他变更替代，请重新基于当前版申请。')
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
      id, projectId: change.projectId, stageId: change.stageId,
      versionNo: nextVersionNumber(change.projectId, change.stageId, base),
      status: '已发布', revision: 1, basedOnVersionId: base.id,
      designScheme: base.publishedSnapshot?.designScheme ?? base.designScheme,
      reviewScope: base.publishedSnapshot?.reviewScope ?? base.reviewScope,
      riskAssessment: base.publishedSnapshot?.riskAssessment ?? base.riskAssessment,
      distributionIds: [...(base.publishedSnapshot?.distributionIds ?? base.distributionIds)],
      handoffs: structuredClone(base.handoffs), reviews: [], approvalSteps,
      publishedAt: capturedAt, publishedBy: actorId, signInFiles: [], snapshotRevision: 1,
      workPackageSourceIds: [...(base.workPackageSourceIds ?? [])],
      publishedSnapshot: {
        revision: 1, nodes: structuredClone(nodes),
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
      if (node?.ownerId) mockDatabase.todos.unshift({
        id: makeId('change-recheck'), businessId: change.id,
        assigneeId: node.ownerId, assignmentId: '', action: `重新核对计划变更后的工作安排：${node.name}`,
      })
    }
    return structuredClone(plan)
  },
}

export function getLatestStageProgress(projectId: string, stageId: string, reports = mockDatabase.progressReports) {
  return structuredClone(
    reports.filter((item) => item.projectId === projectId && item.stageId === stageId && item.nodeId === null && item.status === '已核对')
      .sort((a, b) => b.reportedAt.localeCompare(a.reportedAt))[0] ?? null,
  )
}
