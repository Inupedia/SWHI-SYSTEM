import { mockDatabase, ServiceError } from '@/services/production'
import type {
  Assignment,
  Task,
  TaskPhaseSchedule,
  TimeAdjustmentSuggestion,
} from '@/types/domain'

let phaseSeq = 0
function makeId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${(++phaseSeq).toString(36)}`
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
