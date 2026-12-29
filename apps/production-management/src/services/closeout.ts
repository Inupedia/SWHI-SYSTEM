import { mockDatabase, ServiceError } from '@/services/production'
import type { CloseoutCheck, CloseoutRecord, CustomerVisit, EvaluationReport, Scenario } from '@/types/domain'

const now = () => new Date().toISOString()
const makeId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

function accessibleProject(projectId: string) {
  const project = mockDatabase.projects.find((item) => item.id === projectId && item.accessible)
  if (!project) throw new ServiceError('NOT_FOUND', '项目不存在或当前演示身份无访问范围。')
  return project
}

function requireLead(actorId: string, projectId: string) {
  const project = accessibleProject(projectId)
  if (project.leadId !== actorId) throw new ServiceError('FORBIDDEN', '仅项目设总可办理本项目收尾、回访与后评价。')
  return project
}

function routeApprover(process: '项目关闭' | '项目重开' | '后评价审议', initiatorId: string) {
  const config = mockDatabase.systemConfigReleases.filter((item) => item.status === '已发布').sort((a, b) => b.version - a.version)[0]
  const route = config?.approvalRoutes.find((item) => item.process === process)
  const approverId = route?.approverIds.find((id) => id !== initiatorId && mockDatabase.people.some((person) => person.id === id))
  if (!approverId) throw new ServiceError('CONFLICT', `“${process}”审批链未配置有效且非本人的审批人。`)
  return approverId
}

function addAudit(actorId: string, module: '关闭', objectId: string, action: string, detail: string) {
  mockDatabase.businessAuditEvents.unshift({ id: makeId('audit'), actorId, module, objectId, action, detail, createdAt: now() })
}

function addCloseoutEvent(record: CloseoutRecord, actorId: string, action: string, detail: string) {
  record.events.unshift({ id: makeId('closeout-event'), actorId, action, detail, createdAt: now() })
  record.updatedAt = now()
}

function currentBlockers(projectId: string, scope: '阶段' | '工程', stageId?: string): CloseoutCheck[] {
  const stages = mockDatabase.stages.filter((stage) => stage.projectId === projectId && (scope === '工程' || stage.id === stageId))
  const stageIds = new Set(stages.map((stage) => stage.id))
  const checks: CloseoutCheck[] = []
  mockDatabase.tasks.filter((task) => stageIds.has(task.stageId) && task.state !== '已完成' && task.state !== '已终止').forEach((task) => {
    checks.push({ id: `task:${task.id}`, title: `任务未完成：${task.title}`, blocking: true, status: '待处理', ownerId: '', dueDate: '', evidence: '', basis: `生产任务状态为“${task.state}”` })
  })
  mockDatabase.coordinationRequests.filter((item) => stageIds.has(item.stageId) && item.status !== '已解决').forEach((item) => {
    checks.push({ id: `coordination:${item.id}`, title: `跨专业需求未解决：${item.title}`, blocking: true, status: '待处理', ownerId: item.leadId, dueDate: item.dueDate, evidence: '', basis: `当前状态：${item.status}` })
  })
  mockDatabase.fieldIssues.filter((item) => stageIds.has(item.stageId) && item.status !== '已关闭').forEach((item) => {
    checks.push({ id: `field:${item.id}`, title: `现场问题未关闭：${item.title}`, blocking: true, status: '待处理', ownerId: item.representativeId, dueDate: item.dueDate, evidence: '', basis: `当前状态：${item.status}` })
  })
  mockDatabase.deliveryBatches.filter((item) => stageIds.has(item.stageId) && item.status !== '已交付').forEach((item) => {
    checks.push({ id: `delivery:${item.id}`, title: `交付批次未接收：第 ${item.batchNo} 批`, blocking: true, status: '待处理', ownerId: item.createdBy, dueDate: '', evidence: '', basis: `当前状态：${item.status}` })
  })
  mockDatabase.archiveTransfers.filter((item) => stageIds.has(item.stageId) && item.status !== '已归档').forEach((item) => {
    checks.push({ id: `archive:${item.id}`, title: `档案尚未正式接收：${item.deliveryBatchId}`, blocking: true, status: '待处理', ownerId: item.receiverId, dueDate: '', evidence: '', basis: `当前状态：${item.status}` })
  })
  mockDatabase.outsourcingRecords.filter((item) => stageIds.has(item.stageId) && !['已评价'].includes(item.status)).forEach((item) => {
    checks.push({ id: `outsourcing:${item.id}`, title: `外协记录未完成：${item.name}`, blocking: true, status: '待处理', ownerId: item.ownerId, dueDate: item.dueDate, evidence: '', basis: `当前状态：${item.status}` })
  })
  if (scope === '工程') {
    stages.filter((stage) => stage.status !== '已关闭').forEach((stage) => checks.push({ id: `stage:${stage.id}`, title: `阶段尚未关闭：${stage.name}`, blocking: true, status: '待处理', ownerId: '', dueDate: '', evidence: '', basis: `阶段状态为“${stage.status}”` }))
  }
  return checks
}

function upsertTodo(
  recordId: string,
  assigneeId: string,
  action: string,
  projectId: string,
  stageId?: string,
  tab: 'closing' | 'evaluation' = 'closing',
) {
  const resolvedStageId = stageId ?? mockDatabase.projects.find((item) => item.id === projectId)?.currentStageId
  const paramKey = tab === 'evaluation' ? 'evaluation' : 'record'
  mockDatabase.todos = mockDatabase.todos.filter((item) => item.businessId !== recordId)
  mockDatabase.todos.unshift({
    id: makeId('closeout-todo'),
    businessId: recordId,
    assigneeId,
    assignmentId: `closeout-${recordId}-${assigneeId}`,
    action,
    routeTo: `/projects/${projectId}/stages/${resolvedStageId}/closeout?tab=${tab}&${paramKey}=${recordId}`,
    projectId,
    stageId,
  })
}

export const closeoutService = {
  snapshot() {
    return {
      closeouts: structuredClone(mockDatabase.closeouts), visits: structuredClone(mockDatabase.customerVisits),
      evaluations: structuredClone(mockDatabase.evaluationReports), todos: structuredClone(mockDatabase.todos),
    }
  },

  async listAll(scenario: Scenario) {
    if (scenario === 'error') throw new ServiceError('SERVICE_ERROR', '项目收尾与回访数据加载失败，请重试。')
    if (scenario === 'slow') await new Promise((resolve) => setTimeout(resolve, 700))
    if (scenario === 'empty') return { closeouts: [], visits: [], evaluations: [], todos: [] }
    return this.snapshot()
  },

  readiness(projectId: string, scope: '阶段' | '工程', stageId?: string) {
    accessibleProject(projectId)
    if (scope === '阶段' && (!stageId || !mockDatabase.stages.some((item) => item.id === stageId && item.projectId === projectId))) throw new ServiceError('NOT_FOUND', '请指定当前项目有效阶段。')
    return currentBlockers(projectId, scope, stageId)
  },

  requestClose(actorId: string, input: { projectId: string; scope: '阶段' | '工程'; stageId?: string; checks: CloseoutCheck[]; reason: string }) {
    const project = requireLead(actorId, input.projectId)
    if (input.scope === '阶段' && (!input.stageId || !mockDatabase.stages.some((item) => item.id === input.stageId && item.projectId === input.projectId))) throw new ServiceError('NOT_FOUND', '请指定当前项目有效阶段。')
    if (project.status === '已关闭' || (input.stageId && mockDatabase.stages.find((item) => item.id === input.stageId)?.status === '已关闭')) throw new ServiceError('CONFLICT', '此范围已经关闭；需要更改时请申请重开。')
    if (!input.reason.trim()) throw new ServiceError('VALIDATION', '请填写收尾申请说明。')
    if (mockDatabase.closeouts.some((item) => item.projectId === input.projectId && item.scope === input.scope && item.stageId === (input.scope === '阶段' ? input.stageId : undefined) && item.status === '关闭待审批')) throw new ServiceError('CONFLICT', '此范围已有待审批的关闭申请。')
    const blockers = currentBlockers(input.projectId, input.scope, input.stageId)
    if (blockers.length) throw new ServiceError('CONFLICT', `关闭条件未通过：${blockers.map((item) => item.title).join('；')}`)
    if (input.checks.some((item) => item.blocking && item.status !== '已完成')) throw new ServiceError('CONFLICT', '仍有未完成阻断项，不能提交关闭审批。')
    if (input.checks.some((item) => !item.blocking && item.status !== '已完成' && (!item.ownerId || !item.dueDate))) throw new ServiceError('VALIDATION', '未完成的非阻断遗留项必须指定责任人和期限。')
    if (input.checks.some((item) => !item.blocking && (!item.title.trim() || !mockDatabase.people.some((person) => person.id === item.ownerId) || !/^\d{4}-\d{2}-\d{2}$/.test(item.dueDate)))) throw new ServiceError('VALIDATION', '非阻断遗留项需要有效事项、责任人和日期。')
    const approverId = routeApprover('项目关闭', actorId)
    const timestamp = now()
    const record: CloseoutRecord = {
      id: makeId('closeout'), projectId: input.projectId, scope: input.scope, stageId: input.scope === '阶段' ? input.stageId : undefined,
      status: '关闭待审批', checks: structuredClone(input.checks), approverId, requestReason: input.reason.trim(), decisionNote: '', reopenScope: '',
      events: [], createdAt: timestamp, updatedAt: timestamp,
    }
    mockDatabase.closeouts.unshift(record)
    addCloseoutEvent(record, actorId, '提交关闭申请', input.scope === '阶段' ? `阶段 ${input.stageId}` : '整个工程')
    upsertTodo(record.id, approverId, '审批项目关闭申请', input.projectId, input.stageId)
    addAudit(actorId, '关闭', record.id, '提交关闭申请', `${input.scope}范围；非阻断遗留 ${input.checks.filter((item) => !item.blocking && item.status !== '已完成').length} 项`)
    return structuredClone(record)
  },

  decideClose(recordId: string, actorId: string, decision: '同意' | '退回', note: string) {
    const record = mockDatabase.closeouts.find((item) => item.id === recordId)
    if (!record || record.status !== '关闭待审批') throw new ServiceError('CONFLICT', '此记录不在关闭审批环节。')
    accessibleProject(record.projectId)
    if (record.approverId !== actorId || actorId === mockDatabase.projects.find((item) => item.id === record.projectId)?.leadId) throw new ServiceError('FORBIDDEN', '仅配置的非本人关闭审批人可处理此申请。')
    if (!note.trim()) throw new ServiceError('VALIDATION', '请填写关闭审批意见。')
    if (decision === '同意') {
      const blockers = currentBlockers(record.projectId, record.scope, record.stageId)
      if (blockers.length) throw new ServiceError('CONFLICT', `审批时重新核验到阻断项：${blockers.map((item) => item.title).join('；')}`)
      if (record.scope === '阶段') {
        const stage = mockDatabase.stages.find((item) => item.id === record.stageId && item.projectId === record.projectId)
        if (!stage) throw new ServiceError('NOT_FOUND', '阶段已不存在。')
        stage.status = '已关闭'
      } else {
        const openStage = mockDatabase.stages.filter((item) => item.projectId === record.projectId && item.status !== '已关闭')
        if (openStage.length) throw new ServiceError('CONFLICT', `仍有未关闭阶段：${openStage.map((item) => item.name).join('、')}`)
        const project = mockDatabase.projects.find((item) => item.id === record.projectId)!
        project.status = '已关闭'
      }
      record.status = '已关闭'; record.closedAt = now(); record.decisionNote = note.trim()
      addCloseoutEvent(record, actorId, '批准并冻结关闭范围', note.trim())
    } else {
      record.status = '退回补充'; record.decisionNote = note.trim()
      addCloseoutEvent(record, actorId, '退回关闭申请', note.trim())
    }
    mockDatabase.todos = mockDatabase.todos.filter((item) => item.businessId !== record.id)
    addAudit(actorId, '关闭', record.id, decision === '同意' ? '批准关闭' : '退回关闭', note.trim())
    return structuredClone(record)
  },

  requestReopen(recordId: string, actorId: string, reason: string, scope: string) {
    const record = mockDatabase.closeouts.find((item) => item.id === recordId)
    if (!record || record.status !== '已关闭') throw new ServiceError('CONFLICT', '只有已关闭范围可申请重开。')
    requireLead(actorId, record.projectId)
    if (!reason.trim() || !scope.trim()) throw new ServiceError('VALIDATION', '重开申请必须写明原因和恢复范围。')
    const approverId = routeApprover('项目重开', actorId)
    record.status = '重开待审批'; record.reopenScope = scope.trim(); record.decisionNote = reason.trim(); record.updatedAt = now()
    addCloseoutEvent(record, actorId, '申请重开', `${scope.trim()}；${reason.trim()}`)
    upsertTodo(record.id, approverId, '审批项目重开申请', record.projectId, record.stageId)
    addAudit(actorId, '关闭', record.id, '申请重开', `${scope.trim()}；${reason.trim()}`)
    return structuredClone(record)
  },

  decideReopen(recordId: string, actorId: string, decision: '同意' | '退回', note: string) {
    const record = mockDatabase.closeouts.find((item) => item.id === recordId)
    if (!record || record.status !== '重开待审批') throw new ServiceError('CONFLICT', '此记录不在重开审批环节。')
    if (actorId !== routeApprover('项目重开', mockDatabase.projects.find((item) => item.id === record.projectId)!.leadId)) throw new ServiceError('FORBIDDEN', '仅配置的非本人重开审批人可办理。')
    if (!note.trim()) throw new ServiceError('VALIDATION', '请填写重开审批意见。')
    if (decision === '同意') {
      if (record.scope === '阶段') {
        const stage = mockDatabase.stages.find((item) => item.id === record.stageId && item.projectId === record.projectId)
        if (!stage) throw new ServiceError('NOT_FOUND', '重开阶段不存在。')
        stage.status = '进行中'
        mockDatabase.projects.find((item) => item.id === record.projectId)!.status = '进行中'
      } else {
        const project = mockDatabase.projects.find((item) => item.id === record.projectId)!
        project.status = '进行中'
        mockDatabase.stages.filter((item) => item.projectId === record.projectId).forEach((item) => { item.status = '进行中' })
      }
      record.status = '进行中'
      if (record.scope === '阶段') {
        mockDatabase.closeouts.filter((item) => item.projectId === record.projectId && item.scope === '工程' && item.status === '已关闭').forEach((item) => {
          item.status = '进行中'
          addCloseoutEvent(item, actorId, '因阶段重开恢复工程状态', record.reopenScope)
        })
      }
    } else record.status = '已关闭'
    record.decisionNote = note.trim(); record.updatedAt = now()
    addCloseoutEvent(record, actorId, decision === '同意' ? '批准重开范围' : '驳回重开申请', note.trim())
    mockDatabase.todos = mockDatabase.todos.filter((item) => item.businessId !== record.id)
    addAudit(actorId, '关闭', record.id, decision === '同意' ? '批准重开' : '驳回重开', note.trim())
    return structuredClone(record)
  },

  updateFollowup(recordId: string, checkId: string, actorId: string, input: Pick<CloseoutCheck, 'status' | 'evidence'>) {
    const record = mockDatabase.closeouts.find((item) => item.id === recordId)
    const check = record?.checks.find((item) => item.id === checkId)
    if (!record || !check || check.blocking || !['已关闭', '进行中'].includes(record.status)) throw new ServiceError('CONFLICT', '只能更新已关闭范围内的非阻断跟踪项。')
    if (actorId !== check.ownerId && actorId !== mockDatabase.projects.find((item) => item.id === record.projectId)?.leadId) throw new ServiceError('FORBIDDEN', '仅遗留责任人或设总可更新跟踪结果。')
    if (input.status === '已完成' && !input.evidence.trim()) throw new ServiceError('VALIDATION', '完成非阻断遗留时需记录处理凭据。')
    check.status = input.status; check.evidence = input.evidence.trim(); record.updatedAt = now()
    addCloseoutEvent(record, actorId, '更新遗留跟踪', `${check.title} · ${input.status}`)
    addAudit(actorId, '关闭', record.id, '更新非阻断遗留', `${check.title} · ${input.status}`)
    return structuredClone(record)
  },

  createVisit(actorId: string, input: Pick<CustomerVisit, 'projectId' | 'plannedDate' | 'focus' | 'ownerId'>) {
    requireLead(actorId, input.projectId)
    if (!input.plannedDate || !input.focus.trim() || !mockDatabase.people.some((item) => item.id === input.ownerId)) throw new ServiceError('VALIDATION', '请填写回访计划、重点和责任人。')
    const timestamp = now()
    const visit: CustomerVisit = { ...input, id: makeId('visit'), feedback: '', response: '', confirmation: '', status: '计划中', createdAt: timestamp, updatedAt: timestamp }
    mockDatabase.customerVisits.unshift(visit)
    addAudit(actorId, '关闭', visit.id, '创建回访计划', input.focus.trim())
    return structuredClone(visit)
  },

  registerVisitFeedback(visitId: string, actorId: string, input: { feedback: string; disciplineId: string; assigneeId: string }) {
    const visit = mockDatabase.customerVisits.find((item) => item.id === visitId)
    if (!visit) throw new ServiceError('NOT_FOUND', '回访记录不存在。')
    requireLead(actorId, visit.projectId)
    const appointed = mockDatabase.teamAppointments.some((item) => item.projectId === visit.projectId && item.disciplineId === input.disciplineId && item.personId === input.assigneeId && item.active)
    if (!input.feedback.trim() || !appointed) throw new ServiceError('VALIDATION', '顾客意见必须填写，且需分派给本项目有效专业任命人员。')
    visit.feedback = input.feedback.trim(); visit.assignedDisciplineId = input.disciplineId; visit.assignedPersonId = input.assigneeId; visit.status = '处理中'; visit.updatedAt = now()
    mockDatabase.todos = mockDatabase.todos.filter((item) => item.businessId !== visit.id)
    mockDatabase.todos.unshift({ id: makeId('visit-todo'), businessId: visit.id, assigneeId: input.assigneeId, assignmentId: `visit-${visit.id}`, action: '处理回访顾客意见', routeTo: `/projects/${visit.projectId}/stages/${mockDatabase.projects.find((item) => item.id === visit.projectId)?.currentStageId}/closeout?tab=visits&visit=${visit.id}`, projectId: visit.projectId, stageId: mockDatabase.projects.find((item) => item.id === visit.projectId)?.currentStageId })
    addAudit(actorId, '关闭', visit.id, '分派顾客意见', `${input.disciplineId} · ${input.assigneeId}`)
    return structuredClone(visit)
  },

  respondVisit(visitId: string, actorId: string, response: string) {
    const visit = mockDatabase.customerVisits.find((item) => item.id === visitId)
    if (!visit || visit.status !== '处理中' || visit.assignedPersonId !== actorId || !response.trim()) throw new ServiceError('FORBIDDEN', '仅指定专业责任人可填写处理方案。')
    visit.response = response.trim(); visit.status = '待反馈确认'; visit.updatedAt = now()
    const leadId = mockDatabase.projects.find((item) => item.id === visit.projectId)?.leadId
    if (leadId) {
      mockDatabase.todos = mockDatabase.todos.filter((item) => item.businessId !== visit.id)
      mockDatabase.todos.unshift({ id: makeId('visit-todo'), businessId: visit.id, assigneeId: leadId, assignmentId: `visit-confirm-${visit.id}`, action: '确认回访意见处理与反馈', routeTo: `/projects/${visit.projectId}/stages/${mockDatabase.projects.find((item) => item.id === visit.projectId)?.currentStageId}/closeout?tab=visits&visit=${visit.id}`, projectId: visit.projectId })
    }
    addAudit(actorId, '关闭', visit.id, '提交回访处理方案', visit.response)
    return structuredClone(visit)
  },

  confirmVisit(visitId: string, actorId: string, decision: '已销项' | '退回处理中', note: string) {
    const visit = mockDatabase.customerVisits.find((item) => item.id === visitId)
    if (!visit || visit.status !== '待反馈确认' || actorId !== mockDatabase.projects.find((item) => item.id === visit.projectId)?.leadId) throw new ServiceError('FORBIDDEN', '仅设总可确认回访反馈；当前记录还未提交处理方案。')
    if (!note.trim()) throw new ServiceError('VALIDATION', '请填写反馈确认意见。')
    visit.confirmation = note.trim(); visit.status = decision === '已销项' ? '已销项' : '处理中'; visit.updatedAt = now()
    mockDatabase.todos = mockDatabase.todos.filter((item) => item.businessId !== visit.id)
    addAudit(actorId, '关闭', visit.id, decision === '已销项' ? '确认回访销项' : '退回回访处理', note.trim())
    return structuredClone(visit)
  },

  saveEvaluation(actorId: string, input: Pick<EvaluationReport, 'projectId' | 'reportName' | 'conclusion' | 'knowledgeRef' | 'evidenceName' | 'reviewerId'>, reportId?: string) {
    requireLead(actorId, input.projectId)
    if (!input.reportName.trim() || !input.conclusion.trim() || !input.evidenceName.trim()) throw new ServiceError('VALIDATION', '后评价报告需要名称、结论和报告文件引用。')
    const route = routeApprover('后评价审议', actorId)
    if (input.reviewerId !== route) throw new ServiceError('VALIDATION', '审议人须来自当前已发布的后评价审批链。')
    const existing = reportId ? mockDatabase.evaluationReports.find((item) => item.id === reportId && item.projectId === input.projectId) : undefined
    if (reportId && (!existing || !['草稿', '退回修订'].includes(existing.status) || existing.authorId !== actorId)) throw new ServiceError('CONFLICT', '仅报告编制人可修改草稿或退回报告。')
    const timestamp = now()
    const report: EvaluationReport = existing ?? { ...input, id: makeId('evaluation'), authorId: actorId, status: '草稿', reviewNote: '', createdAt: timestamp, updatedAt: timestamp }
    Object.assign(report, { ...input, reportName: input.reportName.trim(), conclusion: input.conclusion.trim(), knowledgeRef: input.knowledgeRef.trim(), evidenceName: input.evidenceName.trim(), updatedAt: timestamp })
    if (!existing) mockDatabase.evaluationReports.unshift(report)
    addAudit(actorId, '关闭', report.id, '保存后评价报告', report.reportName)
    return structuredClone(report)
  },

  submitEvaluation(reportId: string, actorId: string) {
    const report = mockDatabase.evaluationReports.find((item) => item.id === reportId)
    if (!report || report.authorId !== actorId || !['草稿', '退回修订'].includes(report.status)) throw new ServiceError('CONFLICT', '当前身份不能提交此后评价报告。')
    if (!report.evidenceName.trim() || !report.conclusion.trim()) throw new ServiceError('VALIDATION', '提交前需填写评价结论及报告引用。')
    report.status = '待审议'; report.updatedAt = now()
    upsertTodo(report.id, report.reviewerId, '审议项目后评价报告', report.projectId, undefined, 'evaluation')
    addAudit(actorId, '关闭', report.id, '提交后评价审议', report.reportName)
    return structuredClone(report)
  },

  reviewEvaluation(reportId: string, actorId: string, decision: '通过' | '退回', note: string) {
    const report = mockDatabase.evaluationReports.find((item) => item.id === reportId)
    if (!report || report.status !== '待审议' || report.reviewerId !== actorId || report.authorId === actorId) throw new ServiceError('FORBIDDEN', '仅配置的非本人审议人可以处理该报告。')
    if (!note.trim()) throw new ServiceError('VALIDATION', '请填写审议意见。')
    report.status = decision === '通过' ? '已确认' : '退回修订'; report.reviewNote = note.trim(); report.updatedAt = now()
    mockDatabase.todos = mockDatabase.todos.filter((item) => item.businessId !== report.id)
    if (decision === '退回') upsertTodo(report.id, report.authorId, '修订后评价报告', report.projectId, undefined, 'evaluation')
    addAudit(actorId, '关闭', report.id, decision === '通过' ? '确认后评价' : '退回后评价报告', note.trim())
    return structuredClone(report)
  },
}
