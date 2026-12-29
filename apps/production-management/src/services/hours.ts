import { assertScopeOpen, mockDatabase, ServiceError, simulate } from '@/services/production'
import { recordPermissionDenial } from '@/services/audit'
import { isLeafTask } from '@/app/utils'
import type { ActualHourBatch, ActualHourEntry, HourBatchRevision, Scenario, WorkCategory } from '@/types/domain'

const APPROVER_ID = 'person-lin'
const now = () => new Date().toISOString()
const localToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())
const makeId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

export interface HourEntryInput {
  projectId: string
  stageId: string
  taskId: string
  workDate: string
  workCategory: WorkCategory
  hours: number
  content: string
}

function requireProjectStage(projectId: string, stageId: string) {
  const project = mockDatabase.projects.find((item) => item.id === projectId && item.accessible)
  const stage = mockDatabase.stages.find((item) => item.id === stageId && item.projectId === projectId)
  if (!project || !stage) throw new ServiceError('NOT_FOUND', '项目或阶段不存在，或当前演示身份没有访问范围。')
  return { project, stage }
}

function requireBatch(batchId: string) {
  const batch = mockDatabase.actualHourBatches.find((item) => item.id === batchId)
  if (!batch) throw new ServiceError('NOT_FOUND', '工时批次不存在。')
  requireProjectStage(batch.projectId, batch.stageId)
  assertScopeOpen(batch.projectId, batch.stageId)
  return batch
}

function requireEntryTask(actorId: string, input: HourEntryInput) {
  assertScopeOpen(input.projectId, input.stageId)
  const { project, stage } = requireProjectStage(input.projectId, input.stageId)
  const task = mockDatabase.tasks.find((item) => item.id === input.taskId && item.projectId === project.id && item.stageId === stage.id && isLeafTask(item, mockDatabase.tasks))
  if (!task || task.state === '已终止') throw new ServiceError('VALIDATION', '请选择当前项目阶段内可报工的叶任务。')
  if (!mockDatabase.assignments.some((item) => item.taskId === task.id && item.personId === actorId && item.confirmed)) throw new ServiceError('FORBIDDEN', '只能填报本人已确认有效任务任命下的实际投入。')
  const professional = mockDatabase.teamAppointments.find((item) => item.projectId === project.id && item.stageId === stage.id && item.disciplineId === task.disciplineId && item.role === '专业负责人' && item.active)
  if (!professional || professional.personId === actorId) throw new ServiceError('CONFLICT', '未配置非本人专业核对人；请由管理员完善专业负责人或委派关系。')
  const approver = mockDatabase.people.find((item) => item.id === APPROVER_ID && item.department === '生产管理部')
  if (!approver || approver.id === actorId || approver.id === professional.personId) throw new ServiceError('CONFLICT', '未配置有效的非本人生产管理审批人。')
  return { task, professionalVerifierId: professional.personId, approverId: approver.id }
}

function linesForBatch(batch: ActualHourBatch) {
  return batch.lineIds.map((id) => mockDatabase.actualHourEntries.find((item) => item.id === id)).filter((item): item is ActualHourEntry => Boolean(item))
}

function snapshotLines(lines: ActualHourEntry[]): HourBatchRevision['lines'] {
  return lines.map(({ batchId: _batchId, ...entry }) => structuredClone(entry))
}

function addEvent(batchId: string, actorId: string, action: string, detail: string) {
  mockDatabase.hourWorkflowEvents.unshift({ id: makeId('hour-event'), batchId, actorId, action, detail, createdAt: now() })
}

function clearTodos(batchId: string) {
  mockDatabase.todos = mockDatabase.todos.filter((item) => item.businessId !== batchId)
}

function addTodo(batch: ActualHourBatch, assigneeId: string, tab: 'verification' | 'approval' | 'personal', action: string) {
  mockDatabase.todos.unshift({
    id: makeId('hour-todo'), businessId: batch.id, assigneeId, assignmentId: `hour-${tab}-${batch.id}`,
    action, routeTo: tab === 'personal' ? `/hours?batch=${batch.id}` : `/hours-review?tab=${tab}&batch=${batch.id}`,
    projectId: batch.projectId, stageId: batch.stageId, dueDate: batch.periodEnd,
  })
}

function totalForDate(personId: string, workDate: string, excludeEntryId?: string, replacementSourceId?: string) {
  return mockDatabase.actualHourEntries.reduce((total, entry) => {
    if (entry.personId !== personId || entry.workDate !== workDate || entry.id === excludeEntryId) return total
    const batch = entry.batchId && mockDatabase.actualHourBatches.find((item) => item.id === entry.batchId)
    if (batch && (batch.status === '已撤回' || batch.status === '已更正' || batch.id === replacementSourceId)) return total
    return total + entry.hours
  }, 0)
}

function validateDailyLimit(personId: string, workDate: string, hours: number, excludeEntryId?: string, replacementSourceId?: string) {
  const dailyTotal = totalForDate(personId, workDate, excludeEntryId, replacementSourceId) + hours
  if (dailyTotal > 24) throw new ServiceError('VALIDATION', `本人 ${workDate} 的跨项目有效工时将达到 ${dailyTotal} 小时，不能超过 24 小时。`)
}

function validateInput(input: HourEntryInput, personId: string, excludeEntryId?: string, replacementSourceId?: string) {
  if (!input.workDate || input.workDate > localToday()) throw new ServiceError('VALIDATION', '工作日期不能为空或晚于今天。')
  if (!Number.isFinite(input.hours) || input.hours <= 0 || input.hours > 24 || Math.round(input.hours * 100) !== input.hours * 100) throw new ServiceError('VALIDATION', '实际小时必须大于 0、且不超过 24 小时，最多填写两位小数。')
  if (!input.content.trim()) throw new ServiceError('VALIDATION', '请填写本次实际工作内容。')
  validateDailyLimit(personId, input.workDate, input.hours, excludeEntryId, replacementSourceId)
}

function makeRevision(batch: ActualHourBatch, reason: string): HourBatchRevision {
  const revision = batch.revision + 1
  const value = { revision, reason, savedAt: now(), lines: snapshotLines(linesForBatch(batch)) }
  batch.revision = revision
  batch.revisions.push(value)
  batch.totalHours = linesForBatch(batch).reduce((total, line) => total + line.hours, 0)
  batch.periodStart = linesForBatch(batch).map((line) => line.workDate).sort()[0] ?? batch.periodStart
  batch.periodEnd = linesForBatch(batch).map((line) => line.workDate).sort().at(-1) ?? batch.periodEnd
  batch.updatedAt = now()
  return value
}

function groupKey(entry: ActualHourEntry, verifierId: string, approverId: string) {
  return `${entry.projectId}|${entry.stageId}|${entry.disciplineId}|${verifierId}|${approverId}`
}

function makeBatch(actorId: string, lines: ActualHourEntry[], verifierId: string, approverId: string, correction?: { source: ActualHourBatch; reason: string }) {
  const dates = lines.map((line) => line.workDate).sort()
  const timestamp = now()
  const batch: ActualHourBatch = {
    id: makeId('hour-batch'), submitterId: actorId, projectId: lines[0].projectId, stageId: lines[0].stageId,
    disciplineId: lines[0].disciplineId, verifierId, approverId, periodStart: dates[0], periodEnd: dates.at(-1)!,
    lineIds: lines.map((line) => line.id), totalHours: lines.reduce((total, line) => total + line.hours, 0),
    status: '待专业核对', revision: 1, revisions: [], verificationNote: '', approvalNote: '',
    reversalOfBatchId: correction?.source.id, correctionReason: correction?.reason,
    createdAt: timestamp, updatedAt: timestamp,
  }
  batch.revisions.push({ revision: 1, reason: correction ? `更正申请：${correction.reason}` : '初次提交', savedAt: timestamp, lines: snapshotLines(lines) })
  lines.forEach((line) => { line.batchId = batch.id; line.updatedAt = timestamp })
  mockDatabase.actualHourBatches.unshift(batch)
  addEvent(batch.id, actorId, correction ? '申请更正' : '提交工时批次', `${batch.totalHours} 小时；按 ${batch.disciplineId} 专业单独核对。`)
  addTodo(batch, verifierId, 'verification', `专业核对工时：${batch.totalHours} 小时`)
  return batch
}

export const hoursService = {
  snapshot() {
    return {
      entries: structuredClone(mockDatabase.actualHourEntries),
      batches: structuredClone(mockDatabase.actualHourBatches),
      events: structuredClone(mockDatabase.hourWorkflowEvents),
      todos: structuredClone(mockDatabase.todos),
    }
  },

  async listAll(scenario: Scenario) {
    await simulate(scenario)
    if (scenario === 'empty') return { entries: [], batches: [], events: [], todos: [] }
    return this.snapshot()
  },

  saveDraftEntry(actorId: string, input: HourEntryInput, entryId?: string) {
    const { task } = requireEntryTask(actorId, input)
    validateInput(input, actorId, entryId)
    const existing = entryId ? mockDatabase.actualHourEntries.find((item) => item.id === entryId) : undefined
    if (entryId && (!existing || existing.personId !== actorId || existing.batchId)) throw new ServiceError('FORBIDDEN', '只能修改本人尚未提交的工时草稿。')
    const timestamp = now()
    const entry: ActualHourEntry = existing ?? {
      id: makeId('hour-entry'), personId: actorId, projectId: input.projectId, stageId: input.stageId,
      taskId: task.id, disciplineId: task.disciplineId, workDate: input.workDate,
      workCategory: input.workCategory, hours: input.hours, content: input.content.trim(), createdAt: timestamp, updatedAt: timestamp,
    }
    Object.assign(entry, {
      projectId: input.projectId, stageId: input.stageId, taskId: task.id, disciplineId: task.disciplineId,
      workDate: input.workDate, workCategory: input.workCategory, hours: input.hours, content: input.content.trim(), updatedAt: timestamp,
    })
    if (!existing) mockDatabase.actualHourEntries.unshift(entry)
    return structuredClone(entry)
  },

  submitDraftEntries(actorId: string, entryIds: string[]) {
    const uniqueIds = [...new Set(entryIds)]
    if (!uniqueIds.length) throw new ServiceError('VALIDATION', '请至少选择一条未提交的工时明细。')
    const entries = uniqueIds.map((id) => mockDatabase.actualHourEntries.find((item) => item.id === id))
    if (entries.some((entry) => !entry || entry.personId !== actorId || entry.batchId)) throw new ServiceError('FORBIDDEN', '只能提交本人尚未提交的工时明细。')
    const groups = new Map<string, { lines: ActualHourEntry[]; verifierId: string; approverId: string }>()
    for (const entry of entries as ActualHourEntry[]) {
      const { task, professionalVerifierId, approverId } = requireEntryTask(actorId, entry)
      validateInput(entry, actorId, entry.id)
      if (task.disciplineId !== entry.disciplineId) throw new ServiceError('CONFLICT', '任务专业已变化，请刷新后重新选择。')
      const key = groupKey(entry, professionalVerifierId, approverId)
      const group = groups.get(key) ?? { lines: [], verifierId: professionalVerifierId, approverId }
      group.lines.push(entry)
      groups.set(key, group)
    }
    return [...groups.values()].map((group) => makeBatch(actorId, group.lines, group.verifierId, group.approverId))
  },

  withdraw(batchId: string, actorId: string) {
    const batch = requireBatch(batchId)
    if (batch.submitterId !== actorId || batch.status !== '待专业核对') throw new ServiceError('CONFLICT', '仅填报人可撤回尚未处理的专业核对批次。')
    batch.status = '已撤回'
    batch.updatedAt = now()
    linesForBatch(batch).forEach((line) => { line.batchId = undefined })
    clearTodos(batch.id)
    addEvent(batch.id, actorId, '撤回工时批次', '处理人尚未核对；明细返回草稿，原提交快照保留。')
    return structuredClone(batch)
  },

  editReturnedEntry(batchId: string, entryId: string, actorId: string, input: Omit<HourEntryInput, 'projectId' | 'stageId' | 'taskId'> & { content: string }) {
    const batch = requireBatch(batchId)
    const entry = mockDatabase.actualHourEntries.find((item) => item.id === entryId && item.batchId === batch.id)
    if (batch.submitterId !== actorId || !entry || !['核对退回', '审批退回', '更正草稿'].includes(batch.status)) throw new ServiceError('FORBIDDEN', '仅填报人可修改退回批次或尚未提交的更正明细。')
    const { task } = requireEntryTask(actorId, { ...input, projectId: batch.projectId, stageId: batch.stageId, taskId: entry.taskId })
    const replacementId = batch.reversalOfBatchId
    validateInput({ ...input, projectId: batch.projectId, stageId: batch.stageId, taskId: task.id }, actorId, entry.id, replacementId)
    Object.assign(entry, { workDate: input.workDate, workCategory: input.workCategory, hours: input.hours, content: input.content.trim(), updatedAt: now() })
    clearTodos(batch.id)
    makeRevision(batch, '按退回意见修改，保留此前快照')
    addTodo(batch, batch.submitterId, 'personal', `重提工时批次：${batch.totalHours} 小时`)
    addEvent(batch.id, actorId, '修改退回明细', `明细 ${entry.id} 已修订；批次总计 ${batch.totalHours} 小时。`)
    return structuredClone(entry)
  },

  resubmitReturned(batchId: string, actorId: string) {
    const batch = requireBatch(batchId)
    if (batch.submitterId !== actorId || !['核对退回', '审批退回'].includes(batch.status)) throw new ServiceError('CONFLICT', '当前批次不在本人可重提的退回状态。')
    const lines = linesForBatch(batch)
    if (!lines.length) throw new ServiceError('VALIDATION', '批次没有有效工时明细。')
    lines.forEach((line) => {
      requireEntryTask(actorId, line)
      validateInput(line, actorId, line.id, batch.reversalOfBatchId)
    })
    batch.verificationNote = ''
    batch.approvalNote = ''
    batch.status = '待专业核对'
    makeRevision(batch, '退回修改后重新提交，进入专业核对')
    clearTodos(batch.id)
    addTodo(batch, batch.verifierId, 'verification', `重新核对工时：${batch.totalHours} 小时`)
    addEvent(batch.id, actorId, '重提工时批次', '重新进入专业核对，不跳过复核。')
    return structuredClone(batch)
  },

  submitCorrection(batchId: string, actorId: string) {
    const batch = requireBatch(batchId)
    if (batch.submitterId !== actorId || batch.status !== '更正草稿' || !batch.reversalOfBatchId) throw new ServiceError('CONFLICT', '当前批次不是本人可提交的更正草稿。')
    const source = mockDatabase.actualHourBatches.find((item) => item.id === batch.reversalOfBatchId)
    if (!source || source.status !== '已审批' || source.supersededByBatchId) throw new ServiceError('CONFLICT', '原批次已变化；更正草稿不能继续提交。')
    const lines = linesForBatch(batch)
    if (!lines.length) throw new ServiceError('VALIDATION', '更正批次没有有效明细。')
    lines.forEach((line) => {
      const { task, professionalVerifierId } = requireEntryTask(actorId, line)
      if (task.disciplineId !== batch.disciplineId || professionalVerifierId !== batch.verifierId) throw new ServiceError('CONFLICT', '更正明细的专业核对关系已变化，请联系管理员。')
      validateInput(line, actorId, line.id, source.id)
    })
    batch.status = '待专业核对'; batch.updatedAt = now()
    makeRevision(batch, '更正草稿提交，进入原专业核对与正式审批链')
    addTodo(batch, batch.verifierId, 'verification', `核对工时更正：${batch.totalHours} 小时`)
    addEvent(batch.id, actorId, '提交工时更正', `原批次 ${source.id} 在新更正审批完成前仍保持有效。`)
    return structuredClone(batch)
  },

  verify(batchId: string, actorId: string, conclusion: '通过' | '退回', note: string) {
    const batch = requireBatch(batchId)
    if (batch.verifierId !== actorId || batch.submitterId === actorId) throw new ServiceError('FORBIDDEN', '仅指定的非本人专业核对人可以处理此批次。')
    if (batch.status !== '待专业核对') throw new ServiceError('CONFLICT', '当前批次不在待专业核对状态。')
    if (!note.trim()) throw new ServiceError('VALIDATION', '请记录核对依据或退回原因。')
    batch.verificationNote = note.trim()
    batch.status = conclusion === '通过' ? '待正式审批' : '核对退回'
    batch.updatedAt = now()
    clearTodos(batch.id)
    if (conclusion === '通过') addTodo(batch, batch.approverId, 'approval', `审批工时批次：${batch.totalHours} 小时`)
    else addTodo(batch, batch.submitterId, 'personal', `修改工时批次：${batch.totalHours} 小时`)
    addEvent(batch.id, actorId, conclusion === '通过' ? '专业核对通过' : '专业核对退回', note.trim())
    return structuredClone(batch)
  },

  approve(batchId: string, actorId: string, conclusion: '通过' | '退回', note: string) {
    const batch = requireBatch(batchId)
    if (batch.approverId !== actorId || batch.submitterId === actorId) {
      recordPermissionDenial(actorId, batch.id, '拒绝越权处理工时审批')
      throw new ServiceError('FORBIDDEN', '仅指定的非本人生产管理审批人可以处理此批次。')
    }
    if (batch.status !== '待正式审批') throw new ServiceError('CONFLICT', '批次必须先完成专业核对。')
    if (!note.trim()) throw new ServiceError('VALIDATION', '请填写审批依据或退回原因。')
    const correctionSource = conclusion === '通过' && batch.reversalOfBatchId
      ? mockDatabase.actualHourBatches.find((item) => item.id === batch.reversalOfBatchId)
      : undefined
    if (conclusion === '通过' && batch.reversalOfBatchId && (!correctionSource || correctionSource.status !== '已审批' || correctionSource.supersededByBatchId)) {
      throw new ServiceError('CONFLICT', '更正来源批次已变化，请刷新后重试。')
    }
    batch.approvalNote = note.trim()
    batch.updatedAt = now()
    clearTodos(batch.id)
    if (conclusion === '退回') {
      batch.status = '审批退回'
      addTodo(batch, batch.submitterId, 'personal', `修改并重核工时批次：${batch.totalHours} 小时`)
      addEvent(batch.id, actorId, '审批退回', note.trim())
      return structuredClone(batch)
    }
    batch.status = '已审批'
    batch.approvedAt = now()
    const stage = mockDatabase.stages.find((item) => item.id === batch.stageId && item.projectId === batch.projectId)
    if (stage) {
      stage.approvedHours = Math.max(0, stage.approvedHours + batch.totalHours - (correctionSource?.totalHours ?? 0))
    }
    if (correctionSource) {
      correctionSource.status = '已更正'
      correctionSource.supersededByBatchId = batch.id
      correctionSource.updatedAt = now()
    }
    addEvent(batch.id, actorId, '审批通过', `${note.trim()}；本批次可计入正式工时。`)
    return structuredClone(batch)
  },

  requestCorrection(batchId: string, actorId: string, reason: string) {
    const source = requireBatch(batchId)
    if (source.submitterId !== actorId || source.status !== '已审批' || source.supersededByBatchId) throw new ServiceError('CONFLICT', '仅填报人可对当前有效的已审批批次申请更正。')
    if (!reason.trim()) throw new ServiceError('VALIDATION', '更正申请必须说明原因。')
    const oldLines = linesForBatch(source)
    const newLines: ActualHourEntry[] = oldLines.map((line) => {
      const { task } = requireEntryTask(actorId, line)
      if (task.disciplineId !== source.disciplineId) throw new ServiceError('CONFLICT', '原任务专业已变化，不能按旧批次直接更正。')
      return {
        ...line, id: makeId('hour-entry'), batchId: undefined, createdAt: now(), updatedAt: now(),
      }
    })
    newLines.forEach((line) => validateInput(line, actorId, undefined, source.id))
    const { professionalVerifierId, approverId } = requireEntryTask(actorId, oldLines[0])
    mockDatabase.actualHourEntries.unshift(...newLines)
    const dates = newLines.map((line) => line.workDate).sort()
    const timestamp = now()
    const replacement: ActualHourBatch = {
      id: makeId('hour-batch'), submitterId: actorId, projectId: source.projectId, stageId: source.stageId,
      disciplineId: source.disciplineId, verifierId: professionalVerifierId, approverId, periodStart: dates[0], periodEnd: dates.at(-1)!,
      lineIds: newLines.map((line) => line.id), totalHours: newLines.reduce((total, line) => total + line.hours, 0),
      status: '更正草稿', revision: 1, revisions: [], verificationNote: '', approvalNote: '',
      reversalOfBatchId: source.id, correctionReason: reason.trim(), createdAt: timestamp, updatedAt: timestamp,
    }
    replacement.revisions.push({ revision: 1, reason: `更正草稿：${reason.trim()}`, savedAt: timestamp, lines: snapshotLines(newLines) })
    newLines.forEach((line) => { line.batchId = replacement.id; line.updatedAt = timestamp })
    mockDatabase.actualHourBatches.unshift(replacement)
    addEvent(replacement.id, actorId, '创建工时更正草稿', `原批次 ${source.id} 仍有效；请修订明细后再提交。`)
    addTodo(replacement, actorId, 'personal', `修订工时更正草稿：${replacement.totalHours} 小时`)
    addEvent(source.id, actorId, '发起已审批工时更正', `更正批次 ${replacement.id} 正在重新核对；原批次仍有效。${reason.trim()}`)
    return structuredClone(replacement)
  },

  approvedHours(projectId?: string, stageId?: string) {
    return mockDatabase.actualHourBatches.filter((batch) => batch.status === '已审批' && !batch.supersededByBatchId && (!projectId || batch.projectId === projectId) && (!stageId || batch.stageId === stageId)).reduce((total, batch) => total + batch.totalHours, 0)
  },
}
