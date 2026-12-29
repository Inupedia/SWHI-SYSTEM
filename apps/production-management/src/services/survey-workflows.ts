import { mockDatabase, ServiceError } from '@/services/production'
import type { SurveyAssignment, SurveyRecordEntry } from '@/types/domain'

let surveySeq = 0
function makeId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${(++surveySeq).toString(36)}`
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
