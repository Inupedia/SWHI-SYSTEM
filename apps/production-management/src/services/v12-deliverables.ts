import { mockDatabase, ServiceError } from '@/services/production'
import type {
  Assignment,
  DeliverableWorkPackageItem,
  Task,
  TaskPhaseSchedule,
  TimeAdjustmentSuggestion,
  WorkflowFile,
} from '@/types/domain'

let v12DelivSeq = 0
function makeId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${(++v12DelivSeq).toString(36)}`
}

function nowIso() {
  return new Date().toISOString()
}

function todayIso() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())
}

function activeDisciplineLead(projectId: string, stageId: string, disciplineId: string): string | undefined {
  const date = todayIso()
  return mockDatabase.teamAppointments.find(
    (item) =>
      item.projectId === projectId &&
      item.stageId === stageId &&
      item.disciplineId === disciplineId &&
      item.role === '专业负责人' &&
      item.active &&
      item.effectiveFrom <= date &&
      (!item.effectiveTo || item.effectiveTo >= date),
  )?.personId
}

/* -------------------------------------------------------------------------- */
/*  V1.2 §7.4–7.5: Task phase schedules & time adjustment suggestions          */
/* -------------------------------------------------------------------------- */

export function getTaskPhaseSchedules(task: Task, assignments: Assignment[]): TaskPhaseSchedule[] {
  if (task.phaseSchedules?.length) return structuredClone(task.phaseSchedules)
  const taskAssigns = assignments.filter((a) => a.taskId === task.id)
  const roleMap: Array<{ phase: '设计' | '校核' | '审查'; role: Assignment['role'] }> = [
    { phase: '设计', role: '设计主办' },
    { phase: '校核', role: '校核主办' },
    { phase: '审查', role: '审查主办' },
  ]
  return roleMap.map(({ phase, role }) => {
    const primary =
      taskAssigns.find((a) => a.role === role && a.isPrimary) ?? taskAssigns.find((a) => a.role === role)
    const hasConfigured = Boolean(
      primary?.plannedStart && primary?.plannedEnd && primary.plannedStart !== task.plannedStart,
    )
    let status: TaskPhaseSchedule['status'] = hasConfigured ? '未开始' : '待配置'
    if (phase === '设计') {
      if (task.state === '设计中') status = '进行中'
      else if (task.state === '校核修改中' || task.state === '审查修改中') status = '退回修改'
      else if (['待校核', '校核中', '待审查', '审查中', '已完成'].includes(task.state)) status = '已完成'
    } else if (phase === '校核') {
      if (task.state === '校核中') status = '进行中'
      else if (task.state === '校核修改中') status = '退回修改'
      else if (['待审查', '审查中', '审查修改中', '已完成'].includes(task.state)) status = '已完成'
    } else if (phase === '审查') {
      if (task.state === '审查中') status = '进行中'
      else if (task.state === '审查修改中') status = '退回修改'
      else if (task.state === '已完成') status = '已完成'
    }
    return {
      phase,
      ownerId: primary?.personId,
      plannedStart: hasConfigured ? primary?.plannedStart : undefined,
      plannedEnd: hasConfigured ? primary?.plannedEnd : undefined,
      actualStart: phase === '设计' ? task.actualStart : undefined,
      actualEnd: phase === '审查' ? task.actualEnd : undefined,
      status,
    }
  })
}

export function saveTaskPhaseSchedules(
  taskId: string,
  schedules: TaskPhaseSchedule[],
): { task: Task; overlapWarning: string | null } {
  const task = mockDatabase.tasks.find((item) => item.id === taskId)
  if (!task) throw new ServiceError('NOT_FOUND', '未找到对应任务。')
  for (const item of schedules) {
    if (item.plannedStart && item.plannedEnd && item.plannedStart > item.plannedEnd) {
      throw new ServiceError('VALIDATION', `「${item.phase}」环节计划结束日期不能早于开始日期。`)
    }
    if (task.plannedStart && item.plannedStart && item.plannedStart < task.plannedStart) {
      throw new ServiceError(
        'VALIDATION',
        `「${item.phase}」环节开始日期早于任务计划开始（${task.plannedStart}），请调整或提出时间调整建议。`,
      )
    }
    if (task.plannedEnd && item.plannedEnd && item.plannedEnd > task.plannedEnd) {
      throw new ServiceError(
        'VALIDATION',
        `「${item.phase}」环节结束日期晚于任务计划结束（${task.plannedEnd}），请调整或提出时间调整建议。`,
      )
    }
  }
  const design = schedules.find((s) => s.phase === '设计')
  const check = schedules.find((s) => s.phase === '校核')
  const review = schedules.find((s) => s.phase === '审查')
  let overlapWarning: string | null = null
  if (design?.plannedEnd && check?.plannedStart && check.plannedStart < design.plannedEnd) {
    overlapWarning = '提示：校核与设计存在并行重叠，请确保具备分批提审等明确业务依据。'
  } else if (check?.plannedEnd && review?.plannedStart && review.plannedStart < check.plannedEnd) {
    overlapWarning = '提示：审查与校核存在并行重叠，请确保具备并行复核依据。'
  }
  task.phaseSchedules = schedules.map((item) => ({
    ...item,
    status: item.status === '待配置' && item.plannedStart && item.plannedEnd ? '未开始' : item.status,
  }))
  task.updatedAt = nowIso()
  return { task: structuredClone(task), overlapWarning }
}

export function listTimeAdjustmentSuggestions(
  projectId: string,
  stageId: string,
): TimeAdjustmentSuggestion[] {
  return structuredClone(
    mockDatabase.timeAdjustmentSuggestions.filter(
      (item) => item.projectId === projectId && item.stageId === stageId,
    ),
  )
}

export function createTimeAdjustmentSuggestion(
  input: {
    projectId: string
    stageId: string
    taskId: string
    phase?: '设计' | '校核' | '审查'
    suggestedStart: string
    suggestedEnd: string
    reason: string
    affectedSummary: string
  },
  actorId: string,
): TimeAdjustmentSuggestion {
  const task = mockDatabase.tasks.find((item) => item.id === input.taskId)
  if (!task) throw new ServiceError('NOT_FOUND', '未找到关联任务。')
  if (!input.suggestedStart || !input.suggestedEnd || input.suggestedStart > input.suggestedEnd) {
    throw new ServiceError('VALIDATION', '建议起止日期不完整或结束早于开始。')
  }
  if (!input.reason.trim()) {
    throw new ServiceError('VALIDATION', '请填写时间调整原因。')
  }
  const phaseObj = input.phase ? task.phaseSchedules?.find((s) => s.phase === input.phase) : undefined
  const originalStart = phaseObj?.plannedStart || task.plannedStart || todayIso()
  const originalEnd = phaseObj?.plannedEnd || task.plannedEnd || task.deadline
  const disciplineLeadId = activeDisciplineLead(input.projectId, input.stageId, task.disciplineId)
  const timestamp = nowIso()
  const suggestion: TimeAdjustmentSuggestion = {
    id: makeId('time-adj'),
    projectId: input.projectId,
    stageId: input.stageId,
    taskId: task.id,
    workPackageId: task.sourceWorkPackageId,
    phase: input.phase,
    proposerId: actorId,
    disciplineLeadId,
    originalStart,
    originalEnd,
    suggestedStart: input.suggestedStart,
    suggestedEnd: input.suggestedEnd,
    reason: input.reason.trim(),
    affectedSummary: input.affectedSummary.trim() || task.title,
    status: '待处理',
    affectedConfirmedBy: [],
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  mockDatabase.timeAdjustmentSuggestions.unshift(suggestion)
  return structuredClone(suggestion)
}

export function decideTimeAdjustmentSuggestion(
  suggestionId: string,
  decision: '采纳' | '退回' | '转计划变更',
  note: string,
  actorId: string,
): TimeAdjustmentSuggestion {
  const suggestion = mockDatabase.timeAdjustmentSuggestions.find((item) => item.id === suggestionId)
  if (!suggestion) throw new ServiceError('NOT_FOUND', '未找到该时间调整建议。')
  if (suggestion.status !== '待处理') {
    throw new ServiceError('CONFLICT', '该时间调整建议已处理。')
  }
  if (decision === '退回' && !note.trim()) {
    throw new ServiceError('VALIDATION', '退回建议时请填写说明原因。')
  }
  const timestamp = nowIso()
  suggestion.decidedBy = actorId
  suggestion.decidedAt = timestamp
  suggestion.decisionNote = note.trim()
  suggestion.updatedAt = timestamp

  const task = mockDatabase.tasks.find((item) => item.id === suggestion.taskId)
  if (decision === '退回') {
    suggestion.status = '已退回'
  } else if (decision === '转计划变更') {
    suggestion.status = '已转计划变更'
  } else {
    if (task) {
      if (suggestion.phase) {
        const currentSchedules = getTaskPhaseSchedules(task, mockDatabase.assignments)
        task.phaseSchedules = currentSchedules.map((s) =>
          s.phase === suggestion.phase
            ? { ...s, plannedStart: suggestion.suggestedStart, plannedEnd: suggestion.suggestedEnd }
            : s,
        )
      } else {
        task.plannedStart = suggestion.suggestedStart
        task.plannedEnd = suggestion.suggestedEnd
        task.deadline = suggestion.suggestedEnd
      }
      task.updatedAt = timestamp
    }
    suggestion.status = task?.dispatchState === '已派工' ? '已采纳' : '已生效'
  }
  return structuredClone(suggestion)
}

export function confirmAffectedTimeAdjustment(
  suggestionId: string,
  actorId: string,
): TimeAdjustmentSuggestion {
  const suggestion = mockDatabase.timeAdjustmentSuggestions.find((item) => item.id === suggestionId)
  if (!suggestion) throw new ServiceError('NOT_FOUND', '未找到该时间调整建议。')
  const confirmed = new Set(suggestion.affectedConfirmedBy ?? [])
  confirmed.add(actorId)
  suggestion.affectedConfirmedBy = [...confirmed]
  if (suggestion.status === '已采纳') {
    suggestion.status = '已生效'
  }
  suggestion.updatedAt = nowIso()
  return structuredClone(suggestion)
}

/* -------------------------------------------------------------------------- */
/*  V1.2 §10: Deliverable work package submission & separate deliver/archive   */
/* -------------------------------------------------------------------------- */

export function listDeliverableWorkPackages(
  projectId: string,
  stageId: string,
): DeliverableWorkPackageItem[] {
  return structuredClone(
    mockDatabase.deliverableWorkPackages.filter(
      (item) => item.projectId === projectId && item.stageId === stageId,
    ),
  )
}

export function submitDeliverableWorkPackage(
  projectId: string,
  stageId: string,
  input: {
    itemId?: string
    disciplineId: string
    title: string
    sourceWorkPackageId?: string
    files: Array<{ filename: string; size: number; changeNote?: string }>
  },
  actorId: string,
): DeliverableWorkPackageItem {
  if (!input.files.length) {
    throw new ServiceError('VALIDATION', '提交成果前请至少选择一个成果文件或样例文件。')
  }
  const timestamp = nowIso()
  let item = input.itemId
    ? mockDatabase.deliverableWorkPackages.find((entry) => entry.id === input.itemId)
    : undefined

  if (item) {
    const nextNum = Number(item.versionNo.replace(/^V/i, '')) + 1 || 2
    const nextVersion = `V${nextNum}`
    const newFiles: WorkflowFile[] = input.files.map((f) => ({
      id: makeId('deliv-file'),
      filename: f.filename,
      versionNo: nextVersion,
      size: f.size,
      uploadedBy: actorId,
      uploadedAt: timestamp,
      changeNote: f.changeNote || '修订提交',
    }))
    item.versionNo = nextVersion
    item.files = [...newFiles, ...item.files]
    item.status = '已提交待交付'
    item.submittedBy = actorId
    item.submittedAt = timestamp
    item.updatedAt = timestamp
  } else {
    const newFiles: WorkflowFile[] = input.files.map((f) => ({
      id: makeId('deliv-file'),
      filename: f.filename,
      versionNo: 'V1',
      size: f.size,
      uploadedBy: actorId,
      uploadedAt: timestamp,
      changeNote: f.changeNote || '首次提交成果工作包',
    }))
    item = {
      id: makeId('deliverable-wp'),
      projectId,
      stageId,
      sourceWorkPackageId: input.sourceWorkPackageId || `wp-manual-${Date.now().toString(36)}`,
      disciplineId: input.disciplineId,
      title: input.title.trim() || '专业成果工作包',
      leadId: actorId,
      versionNo: 'V1',
      files: newFiles,
      status: '已提交待交付',
      submittedBy: actorId,
      submittedAt: timestamp,
      createdAt: timestamp,
      updatedAt: timestamp,
    }
    mockDatabase.deliverableWorkPackages.unshift(item)
  }
  return structuredClone(item)
}

export function operateDeliverableWorkPackage(
  itemId: string,
  operation: '交付' | '归档',
  actorId: string,
): DeliverableWorkPackageItem {
  const item = mockDatabase.deliverableWorkPackages.find((entry) => entry.id === itemId)
  if (!item) throw new ServiceError('NOT_FOUND', '未找到该成果工作包记录。')
  if (item.status === '待提交') {
    throw new ServiceError('CONFLICT', '成果尚未提交，不能直接办理交付或归档。')
  }
  const timestamp = nowIso()
  if (operation === '交付') {
    const batchNo =
      Math.max(
        0,
        ...mockDatabase.deliveryBatches
          .filter((b) => b.projectId === item.projectId && b.stageId === item.stageId)
          .map((b) => b.batchNo),
      ) + 1
    const batchId = makeId('deliv-batch-wp')
    mockDatabase.deliveryBatches.unshift({
      id: batchId,
      projectId: item.projectId,
      stageId: item.stageId,
      batchNo,
      items: [
        {
          id: makeId('deliv-item'),
          taskId: item.sourceWorkPackageId,
          submissionId: `${item.id}@${item.versionNo}`,
          productName: `${item.title}（${item.versionNo}）`,
          productLevel: 'B',
          productCode: `DEL-${item.versionNo}`,
          qualityResult: '质量通过',
          signatureRequirements: ['专业负责人'],
          signatureEvidence: [],
        },
      ],
      recipientUnit: '业主建设管理单位',
      recipientPerson: '建设单位代表',
      method: '电子',
      status: '已交付',
      returnNote: '',
      events: [
        {
          id: makeId('deliv-evt'),
          actorId,
          action: '成果工作包办理交付',
          detail: `引用不可变成果版本 ${item.versionNo} 完成交付登记。`,
          createdAt: timestamp,
        },
      ],
      createdBy: actorId,
      createdAt: timestamp,
      updatedAt: timestamp,
    })
    item.linkedDeliveryBatchId = batchId
    item.status = '已交付'
  } else {
    item.linkedArchiveId = `ARC-${item.versionNo}-${Date.now().toString(36).toUpperCase()}`
    item.status = '已归档'
  }
  item.updatedAt = timestamp
  return structuredClone(item)
}
