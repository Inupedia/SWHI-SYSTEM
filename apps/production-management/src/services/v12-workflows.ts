import { mockDatabase, ServiceError } from './production'
import { isWorkPackageLeaf, wbsContext } from '../features/planning/wbs'
import type {
  Assignment,
  DeliverableWorkPackageItem,
  HandoffBatch,
  PlanNode,
  PlanVersion,
  SurveyAssignment,
  SurveyRecordEntry,
  Task,
  TaskPhaseSchedule,
  TimeAdjustmentSuggestion,
  WorkflowFile,
  WorkPackageExecutionRecord,
} from '../types/domain'

let v12Seq = 0
function makeId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${(++v12Seq).toString(36)}`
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

/**
 * V1.2 §7.1–7.2: Idempotently generate per-discipline execution records and target-module items
 * when a project plan is published. Re-calling for the same published plan never duplicates records.
 */
export function dispatchPublishedPlanWorkPackages(
  plan: PlanVersion,
  nodes: PlanNode[],
  actorId: string,
): WorkPackageExecutionRecord[] {
  const ctx = wbsContext(nodes)
  const project = mockDatabase.projects.find((p) => p.id === plan.projectId)
  const created: WorkPackageExecutionRecord[] = []
  const timestamp = nowIso()

  for (const node of nodes) {
    if (!isWorkPackageLeaf(ctx, node)) continue
    const disciplines = node.disciplineIds?.length
      ? [...new Set(node.disciplineIds)]
      : node.disciplineId
        ? [node.disciplineId]
        : []
    if (!disciplines.length) continue

    const taskType = node.taskType ?? '设计'

    for (const disciplineId of disciplines) {
      const existing = mockDatabase.workPackageExecutions.find(
        (rec) =>
          rec.planVersionId === plan.id &&
          rec.sourceWorkPackageId === node.id &&
          rec.disciplineId === disciplineId,
      )
      if (existing) continue

      const leadId =
        node.disciplineOwners?.[disciplineId] ??
        activeDisciplineLead(plan.projectId, plan.stageId, disciplineId) ??
        node.ownerId ??
        project?.leadId ??
        actorId

      let targetModule: WorkPackageExecutionRecord['targetModule'] = 'execution'
      let targetRecordId = node.id
      let status = '待拆解'

      if (taskType === '踏勘') {
        targetModule = 'survey'
        const existingSurvey = mockDatabase.surveyAssignments.find(
          (item) =>
            item.projectId === plan.projectId &&
            item.stageId === plan.stageId &&
            item.sourceWorkPackageId === node.id &&
            item.disciplineId === disciplineId,
        )
        if (existingSurvey) {
          targetRecordId = existingSurvey.id
          status = existingSurvey.status
        } else {
          const survey: SurveyAssignment = {
            id: makeId('survey-wp'),
            projectId: plan.projectId,
            stageId: plan.stageId,
            sourceWorkPackageId: node.id,
            disciplineId,
            title: node.name,
            plannedStart: node.startDate,
            plannedEnd: node.endDate,
            leadId,
            memberIds: [],
            status: '待安排',
            notifications: [],
            createdAt: timestamp,
            updatedAt: timestamp,
          }
          mockDatabase.surveyAssignments.unshift(survey)
          targetRecordId = survey.id
          status = survey.status
        }
      } else if (taskType === '提资' || taskType === '收资') {
        targetModule = taskType === '提资' ? 'collaboration-send' : 'collaboration-receive'
        const existingBatch = mockDatabase.handoffBatches.find(
          (b) =>
            b.projectId === plan.projectId &&
            b.stageId === plan.stageId &&
            b.sourceWorkPackageId === node.id &&
            b.providerDisciplineId === disciplineId,
        )
        if (existingBatch) {
          targetRecordId = existingBatch.id
          status = existingBatch.status
        } else {
          const otherDisciplines = disciplines.filter((d) => d !== disciplineId)
          const recipientDiscId = otherDisciplines[0] ?? (disciplineId === 'hydro' ? 'geo' : 'hydro')
          const recipientId =
            activeDisciplineLead(plan.projectId, plan.stageId, recipientDiscId) ??
            project?.leadId ??
            actorId
          const batchNo =
            Math.max(
              0,
              ...mockDatabase.handoffBatches
                .filter((b) => b.projectId === plan.projectId && b.stageId === plan.stageId)
                .map((b) => b.batchNo),
            ) + 1
          const batch: HandoffBatch = {
            id: makeId('handoff-wp'),
            projectId: plan.projectId,
            stageId: plan.stageId,
            sourceTaskId: node.id,
            sourceWorkPackageId: node.id,
            providerId: leadId,
            providerDisciplineId: disciplineId,
            batchNo,
            versionNo: 'V1',
            title: `${node.name}（${taskType}）`,
            contentDepth: node.outputRequirement || '按策划工作包要求办理资料交接',
            effectiveObject: node.scope || node.name,
            requiredDate: node.handoffDate || node.endDate || todayIso(),
            impactNote: '由已发布项目策划自动生成，发送前请核对附件版本。',
            file: {
              id: makeId('handoff-placeholder'),
              filename: '',
              versionNo: 'V1',
              size: 0,
              uploadedBy: leadId,
              uploadedAt: timestamp,
              changeNote: '待上传或选择样例附件',
            },
            status: '草稿',
            receipts: [
              {
                id: makeId('receipt-wp'),
                recipientDisciplineId: recipientDiscId,
                recipientId,
                status: '待接收',
                note: '',
              },
            ],
            createdAt: timestamp,
          }
          mockDatabase.handoffBatches.unshift(batch)
          targetRecordId = batch.id
          status = '草稿'
        }
      } else if (taskType === '成果') {
        targetModule = 'delivery'
        const existingDeliverable = mockDatabase.deliverableWorkPackages.find(
          (item) =>
            item.projectId === plan.projectId &&
            item.stageId === plan.stageId &&
            item.sourceWorkPackageId === node.id &&
            item.disciplineId === disciplineId,
        )
        if (existingDeliverable) {
          targetRecordId = existingDeliverable.id
          status = existingDeliverable.status
        } else {
          const item: DeliverableWorkPackageItem = {
            id: makeId('deliverable-wp'),
            projectId: plan.projectId,
            stageId: plan.stageId,
            sourceWorkPackageId: node.id,
            disciplineId,
            title: node.name,
            leadId,
            plannedEnd: node.endDate,
            versionNo: 'V1',
            files: [],
            status: '待提交',
            createdAt: timestamp,
            updatedAt: timestamp,
          }
          mockDatabase.deliverableWorkPackages.unshift(item)
          targetRecordId = item.id
          status = item.status
        }
      }

      const exec: WorkPackageExecutionRecord = {
        id: makeId('wp-exec'),
        projectId: plan.projectId,
        stageId: plan.stageId,
        planVersionId: plan.id,
        sourceWorkPackageId: node.id,
        taskType,
        disciplineId,
        leadId,
        title: node.name,
        plannedStart: node.startDate,
        plannedEnd: node.endDate,
        targetModule,
        targetRecordId,
        status,
        createdAt: timestamp,
      }
      mockDatabase.workPackageExecutions.push(exec)
      created.push(exec)
    }
  }

  return structuredClone(created)
}

export function listWorkPackageExecutions(projectId: string, stageId: string) {
  return structuredClone(
    mockDatabase.workPackageExecutions.filter(
      (item) => item.projectId === projectId && item.stageId === stageId,
    ),
  )
}

/* -------------------------------------------------------------------------- */
/*  V1.2 §8.1: Survey (踏勘) management & dual notifications                   */
/* -------------------------------------------------------------------------- */

export function listSurveyAssignments(projectId: string, stageId: string): SurveyAssignment[] {
  return structuredClone(
    mockDatabase.surveyAssignments.filter(
      (item) => item.projectId === projectId && item.stageId === stageId,
    ),
  )
}

export function createSurveyAssignment(
  projectId: string,
  stageId: string,
  input: { disciplineId: string; title: string; plannedStart?: string; plannedEnd?: string; sourceWorkPackageId?: string },
  actorId: string,
): SurveyAssignment {
  if (!input.title.trim()) throw new ServiceError('VALIDATION', '请填写踏勘事项名称。')
  const leadId = activeDisciplineLead(projectId, stageId, input.disciplineId) ?? actorId
  const timestamp = nowIso()
  const record: SurveyAssignment = {
    id: makeId('survey'),
    projectId,
    stageId,
    sourceWorkPackageId: input.sourceWorkPackageId,
    disciplineId: input.disciplineId,
    title: input.title.trim(),
    plannedStart: input.plannedStart,
    plannedEnd: input.plannedEnd,
    leadId,
    memberIds: [],
    status: '待安排',
    notifications: [],
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  mockDatabase.surveyAssignments.unshift(record)
  return structuredClone(record)
}

/**
 * First notification: Discipline lead selects survey personnel and saves.
 */
export function configureSurveyMembers(
  surveyId: string,
  memberIds: string[],
  note: string,
  actorId: string,
): SurveyAssignment {
  const survey = mockDatabase.surveyAssignments.find((item) => item.id === surveyId)
  if (!survey) throw new ServiceError('NOT_FOUND', '未找到该踏勘事项。')
  const project = mockDatabase.projects.find((p) => p.id === survey.projectId)
  if (survey.leadId !== actorId && project?.leadId !== actorId) {
    throw new ServiceError('FORBIDDEN', '仅对应专业负责人或项目设总可配置踏勘人员。')
  }
  const uniqueMembers = [...new Set(memberIds.filter(Boolean))]
  if (!uniqueMembers.length) {
    throw new ServiceError('VALIDATION', '请至少选择一名踏勘人员。')
  }
  const timestamp = nowIso()
  survey.memberIds = uniqueMembers
  survey.status = survey.status === '已提交记录' ? '已提交记录' : '已配置待踏勘'
  survey.notifications.push({
    id: makeId('survey-notif'),
    round: 1,
    triggerLabel: '专业负责人配置踏勘人员（第一次通知）',
    triggeredBy: actorId,
    recipientIds: uniqueMembers,
    sentAt: timestamp,
    note: note.trim() || '已配置本专业踏勘人员，请提前准备外业踏勘资料与装备。',
  })
  survey.updatedAt = timestamp
  return structuredClone(survey)
}

/**
 * Second notification: Chief Engineer triggers "一键踏勘" on already-configured members.
 */
export function triggerOneClickSurvey(
  surveyId: string,
  note: string,
  actorId: string,
): SurveyAssignment {
  const survey = mockDatabase.surveyAssignments.find((item) => item.id === surveyId)
  if (!survey) throw new ServiceError('NOT_FOUND', '未找到该踏勘事项。')
  const project = mockDatabase.projects.find((p) => p.id === survey.projectId)
  if (project?.leadId !== actorId) {
    throw new ServiceError('FORBIDDEN', '仅项目设总可以发起「一键踏勘」第二次通知。')
  }
  if (!survey.memberIds.length) {
    throw new ServiceError('VALIDATION', '该踏勘事项尚未配置人员，请先由专业负责人配置踏勘人员。')
  }
  const timestamp = nowIso()
  survey.status = survey.status === '已提交记录' ? '已提交记录' : '踏勘中'
  survey.notifications.push({
    id: makeId('survey-notif'),
    round: 2,
    triggerLabel: '设总发起一键踏勘（第二次通知）',
    triggeredBy: actorId,
    recipientIds: [...survey.memberIds],
    sentAt: timestamp,
    note: note.trim() || '项目设总已发起一键踏勘指令，请按计划开展外业踏勘并填报踏勘记录。',
  })
  survey.updatedAt = timestamp
  return structuredClone(survey)
}

export function saveSurveyRecord(
  surveyId: string,
  input: Omit<SurveyRecordEntry, 'updatedBy' | 'updatedAt'>,
  actorId: string,
): SurveyAssignment {
  const survey = mockDatabase.surveyAssignments.find((item) => item.id === surveyId)
  if (!survey) throw new ServiceError('NOT_FOUND', '未找到该踏勘事项。')
  if (!input.surveyDate || !input.location.trim() || !input.findings.trim()) {
    throw new ServiceError('VALIDATION', '请填写踏勘日期、地点及现场踏勘记录。')
  }
  const timestamp = nowIso()
  survey.record = {
    ...input,
    location: input.location.trim(),
    findings: input.findings.trim(),
    conclusions: input.conclusions.trim(),
    updatedBy: actorId,
    updatedAt: timestamp,
  }
  survey.status = '已提交记录'
  survey.updatedAt = timestamp
  return structuredClone(survey)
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
  // V1.2 §7.4: Do NOT auto-split total duration when unconfigured — show explicit '待配置'.
  return roleMap.map(({ phase, role }) => {
    const primary = taskAssigns.find((a) => a.role === role && a.isPrimary) ?? taskAssigns.find((a) => a.role === role)
    const hasConfigured = Boolean(primary?.plannedStart && primary?.plannedEnd && primary.plannedStart !== task.plannedStart)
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
      throw new ServiceError('VALIDATION', `「${item.phase}」环节开始日期早于任务计划开始（${task.plannedStart}），请调整或提出时间调整建议。`)
    }
    if (task.plannedEnd && item.plannedEnd && item.plannedEnd > task.plannedEnd) {
      throw new ServiceError('VALIDATION', `「${item.phase}」环节结束日期晚于任务计划结束（${task.plannedEnd}），请调整或提出时间调整建议。`)
    }
  }
  // V1.2 §7.4: overlapping phases are allowed when justified (soft warning, not a blanket error)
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
    status:
      item.status === '待配置' && item.plannedStart && item.plannedEnd
        ? '未开始'
        : item.status,
  }))
  task.updatedAt = nowIso()
  return { task: structuredClone(task), overlapWarning }
}

export function listTimeAdjustmentSuggestions(projectId: string, stageId: string): TimeAdjustmentSuggestion[] {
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
  const phaseObj = input.phase
    ? task.phaseSchedules?.find((s) => s.phase === input.phase)
    : undefined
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
    // Adopted: apply to task / phase immediately for in-scope adjustment; mark 已生效 if draft or 已采纳 awaiting confirmation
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

export function confirmAffectedTimeAdjustment(suggestionId: string, actorId: string): TimeAdjustmentSuggestion {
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

export function listDeliverableWorkPackages(projectId: string, stageId: string): DeliverableWorkPackageItem[] {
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
    // Submitting a deliverable enters pending list; does NOT auto-mark delivered or archived.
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
