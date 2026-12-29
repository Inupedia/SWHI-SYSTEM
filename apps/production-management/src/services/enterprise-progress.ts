import type { PmTaskGanttRowVo, PmTimeAdjustmentVo } from '@swhi/api-client/legacy/enterprise-pm'
import { enterpriseApi } from '@/integration/enterprise-api'
import { requiredId } from './enterprise-project-operations'
import { asList, projectPageQuery } from './enterprise-page'
import { loadPlanGantt } from './enterprise-planning'

export async function loadProgressGantt(pmProjectId: string): Promise<PmTaskGanttRowVo[]> {
  return loadPlanGantt(pmProjectId)
}

export async function loadTimeAdjustments(pmProjectId: string, pageNum = 1) {
  const page = await enterpriseApi.pm.timeAdjustment.page(projectPageQuery(pmProjectId, pageNum))
  return { rows: asList(page.rows) as PmTimeAdjustmentVo[], total: page.total ?? 0 }
}

export async function submitTimeAdjustment(input: {
  planNodeId: string
  reason: string
  proposedStartDate?: string
  proposedEndDate?: string
  impactDesc?: string
}) {
  const reason = input.reason.trim()
  if (!reason) throw new Error('请填写调整原因。')
  return enterpriseApi.pm.timeAdjustment.submit({
    planNodeId: requiredId(input.planNodeId),
    reason,
    ...(input.proposedStartDate ? { proposedStartDate: input.proposedStartDate } : {}),
    ...(input.proposedEndDate ? { proposedEndDate: input.proposedEndDate } : {}),
    ...(input.impactDesc?.trim() ? { impactDesc: input.impactDesc.trim() } : {}),
  })
}

export async function handleTimeAdjustment(id: string, action: string, handleRemark?: string) {
  return enterpriseApi.pm.timeAdjustment.handle({
    id: requiredId(id),
    action,
    ...(handleRemark?.trim() ? { handleRemark: handleRemark.trim() } : {}),
  })
}

export async function confirmTimeAdjustment(id: string) {
  return enterpriseApi.pm.timeAdjustment.confirm({ id: requiredId(id) })
}
