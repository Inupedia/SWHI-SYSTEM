import { mockDatabase, ServiceError } from '@/services/production'
import { registerPlanWorkPackageDispatcher } from '@/services/planning'
import { isWorkPackageLeaf, wbsContext } from '@/features/planning/wbs'
import type {
  DeliverableWorkPackageItem,
  HandoffBatch,
  PlanNode,
  PlanVersion,
  SurveyAssignment,
  SurveyRecordEntry,
  WorkPackageExecutionRecord,
} from '@/types/domain'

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

registerPlanWorkPackageDispatcher(dispatchPublishedPlanWorkPackages)
