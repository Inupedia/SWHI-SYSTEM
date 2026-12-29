import { assertScopeOpen, mockDatabase, ServiceError, simulate } from '@/services/production'
import type {
  CoordinationEntry,
  CoordinationRequest,
  DesignChangeRecord,
  DesignMemo,
  FieldIssue,
  FieldServiceLog,
  HandoffBatch,
  HandoffReceipt,
  Scenario,
  WorkflowFile,
} from '@/types/domain'
import type { NewWorkflowFile } from './task-workflow'

const now = () => new Date().toISOString()
const today = () => now().slice(0, 10)
const makeId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

function accessibleStage(projectId: string, stageId: string) {
  const project = mockDatabase.projects.find((item) => item.id === projectId && item.accessible)
  const stage = mockDatabase.stages.find((item) => item.id === stageId && item.projectId === projectId)
  if (!project || !stage) throw new ServiceError('NOT_FOUND', '项目或阶段不存在，或当前演示身份没有访问范围。')
  assertScopeOpen(projectId, stageId)
  return { project, stage }
}

function taskContext(taskId: string) {
  const task = mockDatabase.tasks.find((item) => item.id === taskId)
  if (!task || !task.projectId) throw new ServiceError('NOT_FOUND', '来源任务不存在或缺少项目关联。')
  const context = accessibleStage(task.projectId, task.stageId)
  return { task, ...context }
}

function activeAppointment(projectId: string, stageId: string, personId: string, disciplineId?: string) {
  const appointment = mockDatabase.teamAppointments.find((item) =>
    item.projectId === projectId && item.stageId === stageId && item.personId === personId && item.active &&
    item.effectiveFrom <= today() && (!item.effectiveTo || item.effectiveTo >= today()) &&
    (!disciplineId || item.disciplineId === disciplineId),
  )
  return appointment
}

function requireStageMember(projectId: string, stageId: string, actorId: string, disciplineId?: string) {
  const { project } = accessibleStage(projectId, stageId)
  if (project.leadId === actorId && !disciplineId) return
  if (!activeAppointment(projectId, stageId, actorId, disciplineId)) throw new ServiceError('FORBIDDEN', '当前演示身份没有本项目阶段的有效任命。')
}

function requireDisciplineLead(projectId: string, stageId: string, disciplineId: string, actorId: string) {
  assertScopeOpen(projectId, stageId)
  const appointment = activeAppointment(projectId, stageId, actorId, disciplineId)
  if (appointment?.role !== '专业负责人') throw new ServiceError('FORBIDDEN', '只有该专业的有效负责人可以分派或组织答复。')
  return appointment
}

function canWorkOnTask(taskId: string, actorId: string) {
  if (!mockDatabase.assignments.some((item) => item.taskId === taskId && item.personId === actorId)) {
    const { task } = taskContext(taskId)
    if (!activeAppointment(task.projectId!, task.stageId, actorId, task.disciplineId)) throw new ServiceError('FORBIDDEN', '当前演示身份不是该任务成员或专业负责人。')
  }
}

function addEvent<T extends CoordinationEntry['kind']>(request: CoordinationRequest, actorId: string, kind: T, content: string): CoordinationEntry {
  const entry: CoordinationEntry = { id: makeId('coord-entry'), actorId, kind, content, createdAt: now(), files: [] }
  request.entries.push(entry)
  request.updatedAt = now()
  return entry
}

function addTodo(recordId: string, assigneeId: string, action: string, routeTo: string, projectId: string, stageId: string, dueDate?: string) {
  mockDatabase.todos.unshift({
    id: makeId('collaboration-todo'), businessId: recordId, assigneeId, assignmentId: `collaboration-${recordId}`,
    action, routeTo, projectId, stageId, dueDate,
  })
}

function clearRecordTodo(recordId: string, assigneeId?: string) {
  mockDatabase.todos = mockDatabase.todos.filter((todo) => todo.businessId !== recordId || (assigneeId && todo.assigneeId !== assigneeId))
}

function formFile(input: NewWorkflowFile, actorId: string): WorkflowFile {
  if (!input.filename.trim() || input.size < 0) throw new ServiceError('VALIDATION', '请提供有效的文件名称和大小。')
  return { id: makeId('workflow-file'), filename: input.filename.trim(), versionNo: 'V1.0', size: input.size, uploadedBy: actorId, uploadedAt: now(), changeNote: input.changeNote.trim() }
}

export interface CoordinationDraftInput {
  sourceTaskId: string
  title: string
  description: string
  neededCondition: string
  dueDate: string
}

export interface HandoffDraftInput {
  sourceTaskId: string
  title: string
  contentDepth: string
  effectiveObject: string
  requiredDate: string
  impactNote: string
  file: NewWorkflowFile
  recipients: Array<{ disciplineId: string; personId: string }>
  basedOnBatchId?: string
}

export interface FieldIssueDraftInput {
  projectId: string
  stageId: string
  sourceTaskId?: string
  title: string
  category: FieldIssue['category']
  disciplineId: string
  representativeId: string
  location: string
  description: string
  dueDate: string
  files: NewWorkflowFile[]
}

export interface FieldServiceLogInput {
  projectId: string
  stageId: string
  date: string
  weather: string
  content: string
  issueIds: string[]
}

export const collaborationService = {
  snapshot() {
    return {
      coordinationRequests: structuredClone(mockDatabase.coordinationRequests),
      handoffBatches: structuredClone(mockDatabase.handoffBatches),
      fieldIssues: structuredClone(mockDatabase.fieldIssues),
      designChanges: structuredClone(mockDatabase.designChanges),
      fieldServiceLogs: structuredClone(mockDatabase.fieldServiceLogs),
      designMemos: structuredClone(mockDatabase.designMemos),
      todos: structuredClone(mockDatabase.todos),
      tasks: structuredClone(mockDatabase.tasks),
      events: structuredClone(mockDatabase.taskWorkflowEvents),
    }
  },

  async listAll(scenario: Scenario) {
    await simulate(scenario)
    if (scenario === 'empty') return {
      coordinationRequests: [], handoffBatches: [], fieldIssues: [], designChanges: [], fieldServiceLogs: [], designMemos: [], todos: [], tasks: [], events: [],
    }
    return this.snapshot()
  },

  createCoordination(actorId: string, input: CoordinationDraftInput) {
    const { task, project, stage } = taskContext(input.sourceTaskId)
    if (!input.title.trim() || !input.description.trim() || !input.neededCondition.trim() || !input.dueDate) throw new ServiceError('VALIDATION', '请填写需求主题、问题描述、所需条件和期限。')
    canWorkOnTask(task.id, actorId)
    const entry: CoordinationEntry = { id: makeId('coord-entry'), actorId, kind: '发起', content: input.description.trim(), createdAt: now(), files: [] }
    const request: CoordinationRequest = {
      id: makeId('coordination'), projectId: project.id, stageId: stage.id, sourceTaskId: task.id,
      title: input.title.trim(), description: input.description.trim(), neededCondition: input.neededCondition.trim(),
      raisedBy: actorId, leadId: project.leadId, dueDate: input.dueDate, status: '待专业明确', revision: 1,
      entries: [entry], createdAt: now(), updatedAt: now(),
    }
    mockDatabase.coordinationRequests.unshift(request)
    addTodo(request.id, project.leadId, `明确协同响应专业：${request.title}`, `/projects/${project.id}/stages/${stage.id}/collaboration?request=${request.id}`, project.id, stage.id, request.dueDate)
    return structuredClone(request)
  },

  assignCoordination(requestId: string, actorId: string, disciplineId: string, responsePersonId: string, note: string) {
    const request = mockDatabase.coordinationRequests.find((item) => item.id === requestId)
    if (!request) throw new ServiceError('NOT_FOUND', '协同需求不存在。')
    const { task } = taskContext(request.sourceTaskId)
    requireDisciplineLead(request.projectId, request.stageId, task.disciplineId, actorId)
    if (request.status !== '待专业明确') throw new ServiceError('CONFLICT', '该需求已完成专业分派。')
    if (disciplineId === task.disciplineId) throw new ServiceError('VALIDATION', '响应专业应与提出任务专业不同；如需本专业内协调，请补充到任务办理记录。')
    const recipient = activeAppointment(request.projectId, request.stageId, responsePersonId, disciplineId)
    if (!recipient) throw new ServiceError('VALIDATION', '所选响应人没有该专业的有效任命。')
    request.responseDisciplineId = disciplineId
    request.responsePersonId = responsePersonId
    request.status = '待答复'
    request.revision += 1
    addEvent(request, actorId, '分派', note.trim() || `已分派至${disciplineId}专业答复。`)
    clearRecordTodo(requestId)
    addTodo(request.id, responsePersonId, `答复协同需求：${request.title}`, `/projects/${request.projectId}/stages/${request.stageId}/collaboration?request=${request.id}`, request.projectId, request.stageId, request.dueDate)
    return structuredClone(request)
  },

  replyCoordination(requestId: string, actorId: string, reply: string, file?: NewWorkflowFile) {
    const request = mockDatabase.coordinationRequests.find((item) => item.id === requestId)
    if (!request) throw new ServiceError('NOT_FOUND', '协同需求不存在。')
    assertScopeOpen(request.projectId, request.stageId)
    if (request.status !== '待答复' || request.responsePersonId !== actorId) throw new ServiceError('FORBIDDEN', '只有当前指定响应人可以答复待办需求。')
    if (!reply.trim()) throw new ServiceError('VALIDATION', '请填写协同答复及其依据。')
    const entry = addEvent(request, actorId, '答复', reply.trim())
    if (file) entry.files.push(formFile(file, actorId))
    request.status = '待确认'
    request.revision += 1
    clearRecordTodo(requestId)
    addTodo(request.id, request.raisedBy, `核验协同答复：${request.title}`, `/projects/${request.projectId}/stages/${request.stageId}/collaboration?request=${request.id}`, request.projectId, request.stageId, request.dueDate)
    return structuredClone(request)
  },

  confirmCoordination(requestId: string, actorId: string, solved: boolean, note: string) {
    const request = mockDatabase.coordinationRequests.find((item) => item.id === requestId)
    if (!request) throw new ServiceError('NOT_FOUND', '协同需求不存在。')
    assertScopeOpen(request.projectId, request.stageId)
    if (request.status !== '待确认' || request.raisedBy !== actorId) throw new ServiceError('FORBIDDEN', '只有提出人可以核验答复。')
    if (!note.trim()) throw new ServiceError('VALIDATION', '请记录确认结果或未解决原因。')
    addEvent(request, actorId, solved ? '确认' : '补充', note.trim())
    request.revision += 1
    clearRecordTodo(requestId)
    if (solved) {
      request.status = '已解决'
      return structuredClone(request)
    }
    request.status = '待答复'
    addTodo(request.id, request.responsePersonId!, `补充协同答复：${request.title}`, `/projects/${request.projectId}/stages/${request.stageId}/collaboration?request=${request.id}`, request.projectId, request.stageId, request.dueDate)
    return structuredClone(request)
  },

  escalateCoordination(requestId: string, actorId: string, note: string) {
    const request = mockDatabase.coordinationRequests.find((item) => item.id === requestId)
    if (!request) throw new ServiceError('NOT_FOUND', '协同需求不存在。')
    const { project } = accessibleStage(request.projectId, request.stageId)
    if (project.leadId !== actorId) throw new ServiceError('FORBIDDEN', '只有项目设总可以登记升级协调。')
    if (!['待答复', '待确认'].includes(request.status) || !note.trim()) throw new ServiceError('VALIDATION', '仅未解决的需求可升级，且需记录协调意见。')
    addEvent(request, actorId, '协调', note.trim())
    request.revision += 1
    if (request.responsePersonId) addTodo(request.id, request.responsePersonId, `设总协调：${request.title}`, `/projects/${request.projectId}/stages/${request.stageId}/collaboration?request=${request.id}`, request.projectId, request.stageId, request.dueDate)
    return structuredClone(request)
  },

  createHandoff(actorId: string, input: HandoffDraftInput) {
    const { task, project, stage } = taskContext(input.sourceTaskId)
    canWorkOnTask(task.id, actorId)
    const providerAppointment = activeAppointment(project.id, stage.id, actorId, task.disciplineId)
    if (!providerAppointment && !mockDatabase.assignments.some((item) => item.taskId === task.id && item.personId === actorId)) throw new ServiceError('FORBIDDEN', '只有来源任务成员或本专业负责人可以编制提资。')
    if (!input.title.trim() || !input.contentDepth.trim() || !input.effectiveObject.trim() || !input.requiredDate) throw new ServiceError('VALIDATION', '提资主题、内容深度、适用对象和要求日期必须齐全。')
    if (!input.recipients.length) throw new ServiceError('VALIDATION', '至少指定一位接收主办。')
    const unique = new Set(input.recipients.map((item) => `${item.disciplineId}:${item.personId}`))
    if (unique.size !== input.recipients.length) throw new ServiceError('VALIDATION', '接收专业和人员不能重复。')
    for (const receiver of input.recipients) {
      if (receiver.disciplineId === task.disciplineId) throw new ServiceError('VALIDATION', '提资接收专业不能与提供专业相同。')
      if (!activeAppointment(project.id, stage.id, receiver.personId, receiver.disciplineId)) throw new ServiceError('VALIDATION', '每位接收人都必须具有所选专业的有效任命。')
    }
    const parent = input.basedOnBatchId ? mockDatabase.handoffBatches.find((item) => item.id === input.basedOnBatchId) : undefined
    if (input.basedOnBatchId && (!parent || parent.projectId !== project.id || parent.stageId !== stage.id)) throw new ServiceError('NOT_FOUND', '原提资批次不存在或不属于当前项目阶段。')
    if (parent && !input.impactNote.trim()) throw new ServiceError('VALIDATION', '换版补发必须说明版本变化及影响。')
    const batchNo = (parent?.batchNo ?? 0) + 1
    const file = formFile(input.file, actorId)
    file.versionNo = `V${batchNo}.0`
    const batch: HandoffBatch = {
      id: makeId('handoff'), projectId: project.id, stageId: stage.id, sourceTaskId: task.id,
      providerId: actorId, providerDisciplineId: task.disciplineId, batchNo, versionNo: file.versionNo,
      basedOnBatchId: parent?.id, title: input.title.trim(), contentDepth: input.contentDepth.trim(),
      effectiveObject: input.effectiveObject.trim(), requiredDate: input.requiredDate, impactNote: input.impactNote.trim(),
      file, status: '草稿', receipts: input.recipients.map((receiver): HandoffReceipt => ({
        id: makeId('handoff-receipt'), recipientDisciplineId: receiver.disciplineId,
        recipientId: receiver.personId, status: '待接收', note: '',
      })), createdAt: now(),
    }
    mockDatabase.handoffBatches.unshift(batch)
    return structuredClone(batch)
  },

  sendHandoff(batchId: string, actorId: string) {
    const batch = mockDatabase.handoffBatches.find((item) => item.id === batchId)
    if (!batch) throw new ServiceError('NOT_FOUND', '提资批次不存在。')
    assertScopeOpen(batch.projectId, batch.stageId)
    if (batch.providerId !== actorId) throw new ServiceError('FORBIDDEN', '只有指定提供主办可以发送提资。')
    if (batch.status !== '草稿' || !batch.receipts.length || !batch.file.filename) throw new ServiceError('CONFLICT', '提资单未齐套或已发送。')
    batch.status = '待接收'
    batch.sentAt = now()
    for (const receipt of batch.receipts) addTodo(batch.id, receipt.recipientId, `签收提资 ${batch.versionNo}：${batch.title}`, `/projects/${batch.projectId}/stages/${batch.stageId}/collaboration?tab=handoffs&batch=${batch.id}`, batch.projectId, batch.stageId, batch.requiredDate)
    return structuredClone(batch)
  },

  decideHandoffReceipt(batchId: string, receiptId: string, actorId: string, decision: '已接收' | '已退回', note: string) {
    const batch = mockDatabase.handoffBatches.find((item) => item.id === batchId)
    const receipt = batch?.receipts.find((item) => item.id === receiptId)
    if (!batch || !receipt) throw new ServiceError('NOT_FOUND', '提资批次或接收记录不存在。')
    assertScopeOpen(batch.projectId, batch.stageId)
    if (receipt.recipientId !== actorId || receipt.status !== '待接收') throw new ServiceError('FORBIDDEN', '只有该接收明细的指定主办可以签收或退回。')
    if (decision === '已退回' && !note.trim()) throw new ServiceError('VALIDATION', '退回时必须说明缺项或矛盾。')
    receipt.status = decision
    receipt.note = note.trim() || '资料齐全并可用。'
    receipt.processedAt = now()
    clearRecordTodo(batchId, actorId)
    const accepted = batch.receipts.filter((item) => item.status === '已接收').length
    const returned = batch.receipts.some((item) => item.status === '已退回')
    batch.status = returned ? '有退回待补充' : accepted === batch.receipts.length ? '已接收' : accepted ? '部分接收' : '待接收'
    return structuredClone(batch)
  },

  createFieldIssue(actorId: string, input: FieldIssueDraftInput) {
    const { project, stage } = accessibleStage(input.projectId, input.stageId)
    requireStageMember(project.id, stage.id, actorId)
    if (input.sourceTaskId) {
      const { task } = taskContext(input.sourceTaskId)
      if (task.projectId !== project.id || task.stageId !== stage.id) throw new ServiceError('VALIDATION', '来源任务必须属于当前项目阶段。')
    }
    if (!input.title.trim() || !input.description.trim() || !input.dueDate) throw new ServiceError('VALIDATION', '问题标题、描述和处理期限不能为空。')
    if (!activeAppointment(project.id, stage.id, input.representativeId) && input.representativeId !== project.leadId) throw new ServiceError('VALIDATION', '设计代表必须是当前阶段有效成员或项目设总。')
    const issue: FieldIssue = {
      id: makeId('field-issue'), projectId: project.id, stageId: stage.id, sourceTaskId: input.sourceTaskId,
      issueNo: `XC-${new Date().getFullYear()}-${String(mockDatabase.fieldIssues.length + 1).padStart(3, '0')}`,
      title: input.title.trim(), category: input.category, disciplineId: input.disciplineId, raisedBy: actorId,
      representativeId: input.representativeId, location: input.location.trim(), description: input.description.trim(),
      dueDate: input.dueDate, status: '待处理', needsDesignChange: false, response: '', fieldFeedback: '',
      files: input.files.map((file) => formFile(file, actorId)), createdAt: now(), updatedAt: now(),
    }
    mockDatabase.fieldIssues.unshift(issue)
    const leads = mockDatabase.teamAppointments.filter((item) => item.projectId === project.id && item.stageId === stage.id && item.disciplineId === issue.disciplineId && item.role === '专业负责人' && item.active)
    leads.forEach((item) => addTodo(issue.id, item.personId, `组织现场问题处理：${issue.title}`, `/projects/${project.id}/stages/${stage.id}/field-service?issue=${issue.id}`, project.id, stage.id, issue.dueDate))
    return structuredClone(issue)
  },

  answerFieldIssue(issueId: string, actorId: string, response: string, needsDesignChange: boolean) {
    const issue = mockDatabase.fieldIssues.find((item) => item.id === issueId)
    if (!issue) throw new ServiceError('NOT_FOUND', '现场问题不存在。')
    requireDisciplineLead(issue.projectId, issue.stageId, issue.disciplineId, actorId)
    if (!['待处理', '专业处理中'].includes(issue.status)) throw new ServiceError('CONFLICT', '当前现场问题已进入后续处理环节。')
    if (!response.trim()) throw new ServiceError('VALIDATION', '请填写专业分析和处理意见。')
    issue.response = response.trim()
    issue.responseBy = actorId
    issue.responseAt = now()
    issue.needsDesignChange = needsDesignChange
    issue.status = '专业处理中'
    issue.updatedAt = now()
    clearRecordTodo(issue.id)
    addTodo(issue.id, issue.representativeId, `确认现场处理意见：${issue.title}`, `/projects/${issue.projectId}/stages/${issue.stageId}/field-service?issue=${issue.id}`, issue.projectId, issue.stageId, issue.dueDate)
    return structuredClone(issue)
  },

  registerApprovedChange(issueId: string, actorId: string, input: { type: DesignChangeRecord['type']; reason: string; scope: string; approvalReference: string; approvedBy: string; approvedAt: string }) {
    const issue = mockDatabase.fieldIssues.find((item) => item.id === issueId)
    if (!issue) throw new ServiceError('NOT_FOUND', '现场问题不存在。')
    const { project } = accessibleStage(issue.projectId, issue.stageId)
    if (project.leadId !== actorId) requireDisciplineLead(project.id, issue.stageId, issue.disciplineId, actorId)
    if (!issue.needsDesignChange || !issue.response.trim()) throw new ServiceError('CONFLICT', '请先由专业负责人答复并判断需要成果变更。')
    if (!input.reason.trim() || !input.scope.trim() || !input.approvalReference.trim() || !input.approvedBy.trim() || !input.approvedAt) throw new ServiceError('VALIDATION', '请登记有效的批准结果编号、批准人、日期、原因和影响范围。')
    const change: DesignChangeRecord = {
      id: makeId('design-change'), issueId, projectId: issue.projectId, stageId: issue.stageId,
      sourceTaskId: issue.sourceTaskId, changeNo: input.approvalReference.trim(), type: input.type, approvalReference: input.approvalReference.trim(),
      reason: input.reason.trim(), scope: input.scope.trim(), status: '已批准', submittedBy: actorId,
      approvedBy: input.approvedBy.trim(), approvalNote: '引用已确认的外部批准结果；本系统不办理重大变更审批。',
      approvedAt: input.approvedAt, createdAt: now(), updatedAt: now(),
    }
    mockDatabase.designChanges.unshift(change)
    issue.changeRecordId = change.id
    issue.status = '待变更校审'
    issue.updatedAt = now()
    clearRecordTodo(issue.id)
    return structuredClone(change)
  },

  linkChangeToTask(changeId: string, actorId: string, taskId: string) {
    const change = mockDatabase.designChanges.find((item) => item.id === changeId)
    const { task } = taskContext(taskId)
    if (!change || change.projectId !== task.projectId || change.stageId !== task.stageId) throw new ServiceError('NOT_FOUND', '批准变更或关联任务不属于当前项目阶段。')
    if (change.status !== '已批准') throw new ServiceError('CONFLICT', '只有已登记批准结果的变更可以发起校审。')
    const { project } = accessibleStage(task.projectId!, task.stageId)
    if (project.leadId !== actorId) requireDisciplineLead(project.id, task.stageId, task.disciplineId, actorId)
    if (task.state !== '已完成') throw new ServiceError('CONFLICT', '批准变更需关联一项已完成质量审查的成果任务；其他在办任务不能并行重开。')
    const issue = mockDatabase.fieldIssues.find((item) => item.id === change.issueId)
    if (!issue) throw new ServiceError('NOT_FOUND', '批准变更关联的现场问题不存在。')
    if (task.disciplineId !== issue.disciplineId) throw new ServiceError('VALIDATION', '关联成果任务必须与现场问题属于同一专业。')
    task.state = '设计中'
    task.activeChangeId = change.id
    task.updatedAt = now()
    task.actualEnd = undefined
    task.actualStart = now()
    change.status = '校审中'
    change.sourceTaskId = task.id
    change.updatedAt = now()
    if (issue) issue.status = '待变更校审'
    mockDatabase.todos = mockDatabase.todos.filter((todo) => todo.businessId !== task.id)
    const designer = mockDatabase.assignments.find((item) => item.taskId === task.id && item.role === '设计主办' && item.isPrimary)
    if (designer) mockDatabase.todos.unshift({
      id: makeId('change-review-todo'), businessId: task.id, assigneeId: designer.personId,
      assignmentId: designer.id, action: `完成批准变更校审：${task.title}`,
    })
    mockDatabase.taskWorkflowEvents.unshift({
      id: makeId('task-event'), taskId: task.id, actorId, action: '关联批准设计变更',
      detail: `${change.changeNo} · ${change.type}；任务重新进入设计校审。`, createdAt: now(),
    })
    return structuredClone({ task, change })
  },

  sendFieldFeedback(issueId: string, actorId: string, feedback: string) {
    const issue = mockDatabase.fieldIssues.find((item) => item.id === issueId)
    if (!issue) throw new ServiceError('NOT_FOUND', '现场问题不存在。')
    assertScopeOpen(issue.projectId, issue.stageId)
    if (issue.representativeId !== actorId) throw new ServiceError('FORBIDDEN', '只有指定设计代表可以向现场反馈。')
    if (!feedback.trim() || !issue.response.trim()) throw new ServiceError('VALIDATION', '请先有专业答复并填写现场反馈。')
    if (issue.needsDesignChange) {
      const change = issue.changeRecordId && mockDatabase.designChanges.find((item) => item.id === issue.changeRecordId)
      if (!change || change.status !== '已通过校审') throw new ServiceError('CONFLICT', '涉及成果变更的问题须关联已批准变更并完成 P13 校审后才能反馈。')
    }
    if (!['专业处理中', '待变更校审', '待现场确认'].includes(issue.status)) throw new ServiceError('CONFLICT', '当前现场问题不在可反馈状态。')
    issue.fieldFeedback = feedback.trim()
    issue.status = '待现场确认'
    issue.updatedAt = now()
    addTodo(issue.id, issue.raisedBy, `确认现场反馈：${issue.title}`, `/projects/${issue.projectId}/stages/${issue.stageId}/field-service?issue=${issue.id}`, issue.projectId, issue.stageId, issue.dueDate)
    return structuredClone(issue)
  },

  confirmFieldIssue(issueId: string, actorId: string, note: string) {
    const issue = mockDatabase.fieldIssues.find((item) => item.id === issueId)
    if (!issue) throw new ServiceError('NOT_FOUND', '现场问题不存在。')
    assertScopeOpen(issue.projectId, issue.stageId)
    if (issue.representativeId !== actorId) throw new ServiceError('FORBIDDEN', '只有指定设计代表可以确认现场问题关闭。')
    if (issue.status !== '待现场确认' || !issue.fieldFeedback || !note.trim()) throw new ServiceError('VALIDATION', '请先反馈并记录现场确认情况。')
    if (issue.needsDesignChange) {
      const change = issue.changeRecordId && mockDatabase.designChanges.find((item) => item.id === issue.changeRecordId)
      if (!change || change.status !== '已通过校审') throw new ServiceError('CONFLICT', '变更批准结果或校审结论未齐全，不能关闭问题。')
    }
    issue.fieldFeedback = `${issue.fieldFeedback}\n现场确认：${note.trim()}`
    issue.status = '已关闭'
    issue.fieldConfirmedBy = actorId
    issue.fieldConfirmedAt = now()
    issue.updatedAt = now()
    clearRecordTodo(issue.id)
    return structuredClone(issue)
  },

  addFieldLog(actorId: string, input: FieldServiceLogInput) {
    requireStageMember(input.projectId, input.stageId, actorId)
    if (!input.date || !input.weather.trim() || !input.content.trim()) throw new ServiceError('VALIDATION', '日志日期、天气和记录内容为必填项。')
    const issues = input.issueIds.map((id) => mockDatabase.fieldIssues.find((item) => item.id === id))
    if (issues.some((issue) => !issue || issue.projectId !== input.projectId || issue.stageId !== input.stageId)) throw new ServiceError('VALIDATION', '日志关联问题必须属于当前项目阶段。')
    const log: FieldServiceLog = { id: makeId('field-log'), projectId: input.projectId, stageId: input.stageId, authorId: actorId, date: input.date, weather: input.weather.trim(), content: input.content.trim(), issueIds: [...new Set(input.issueIds)], createdAt: now() }
    mockDatabase.fieldServiceLogs.unshift(log)
    return structuredClone(log)
  },

  addDesignMemo(actorId: string, input: Omit<DesignMemo, 'id' | 'createdAt' | 'preparedBy'> & { preparedBy?: string }) {
    const issue = mockDatabase.fieldIssues.find((item) => item.id === input.issueId)
    if (!issue || issue.projectId !== input.projectId || issue.stageId !== input.stageId) throw new ServiceError('NOT_FOUND', '备忘录关联问题不存在或项目阶段不匹配。')
    requireStageMember(input.projectId, input.stageId, actorId)
    if (!input.recipient.trim() || !input.content.trim() || !input.checkedBy.trim() || !input.issuedBy.trim()) throw new ServiceError('VALIDATION', '收件单位、正文、校核和签发记录不能为空。')
    const memo: DesignMemo = { id: makeId('design-memo'), projectId: input.projectId, stageId: input.stageId, issueId: input.issueId, recipient: input.recipient.trim(), content: input.content.trim(), preparedBy: actorId, checkedBy: input.checkedBy.trim(), issuedBy: input.issuedBy.trim(), createdAt: now() }
    mockDatabase.designMemos.unshift(memo)
    return structuredClone(memo)
  },
}
