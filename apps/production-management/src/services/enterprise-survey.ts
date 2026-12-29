import type { PmSurveyNotifyLogVo, PmSurveyRecordVo } from '@swhi/api-client/legacy/enterprise-pm'
import { enterpriseApi } from '@/integration/enterprise-api'
import { requiredId } from './enterprise-project-operations'
import { asList, projectPageQuery } from './enterprise-page'
import { loadPlanTree, type PlanTreeRow } from './enterprise-planning'

export function isSurveyPackage(row: PlanTreeRow) {
  return String(row.nodeType ?? '') === '踏勘工作包' || String(row.taskType ?? '') === '踏勘'
}

export async function loadSurveyPackages(pmProjectId: string) {
  return (await loadPlanTree(pmProjectId)).filter(isSurveyPackage)
}

export async function saveSurveyAssignees(input: {
  planNodeId: string
  specialtyValue: string
  userIds: string[]
}) {
  if (!input.userIds.length) throw new Error('请选择踏勘人员。')
  return enterpriseApi.pm.surveyAssignee.save({
    planNodeId: requiredId(input.planNodeId),
    specialtyValue: input.specialtyValue.trim(),
    userIds: input.userIds.map((id) => requiredId(id)) as unknown as number[],
  })
}

export async function notifySurveyAgain(planNodeId: string, specialtyValue?: string) {
  await enterpriseApi.pm.surveyAssignee.notify({
    planNodeId: requiredId(planNodeId),
    ...(specialtyValue?.trim() ? { specialtyValue: specialtyValue.trim() } : {}),
  })
}

export async function loadSurveyNotifyLogs(planNodeId: string): Promise<PmSurveyNotifyLogVo[]> {
  return asList(await enterpriseApi.pm.surveyAssignee.notifyLogs({ planNodeId: requiredId(planNodeId) }))
}

export async function loadSurveyRecords(planNodeId: string, pageNum = 1) {
  const page = await enterpriseApi.pm.surveyRecord.page(projectPageQuery(planNodeId, pageNum, 'planNodeId'))
  return { rows: asList(page.rows) as PmSurveyRecordVo[], total: page.total ?? 0 }
}

export async function addSurveyRecord(input: {
  planNodeId: string
  specialtyValue?: string
  surveyTime?: string
  location?: string
  content?: string
  ossId?: string
}) {
  return enterpriseApi.pm.surveyRecord.add({
    planNodeId: requiredId(input.planNodeId),
    ...(input.specialtyValue?.trim() ? { specialtyValue: input.specialtyValue.trim() } : {}),
    ...(input.surveyTime ? { surveyTime: input.surveyTime } : {}),
    ...(input.location?.trim() ? { location: input.location.trim() } : {}),
    ...(input.content?.trim() ? { content: input.content.trim() } : {}),
    ...(input.ossId ? { ossId: requiredId(input.ossId) } : {}),
  })
}
