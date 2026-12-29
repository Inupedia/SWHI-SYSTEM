import { enterpriseApi } from '@/integration/enterprise-api'
import { requiredId } from './enterprise-project-operations'
import { isPlanTask, loadPlanTree, type PlanTreeRow } from './enterprise-planning'

export async function loadDispatchTasks(pmProjectId: string): Promise<PlanTreeRow[]> {
  return (await loadPlanTree(pmProjectId)).filter(isPlanTask)
}

export async function assignTaskRoles(input: {
  taskNodeId: string
  designUserId: string
  checkUserId: string
  reviewUserId: string
}) {
  const designUserId = requiredId(input.designUserId)
  const checkUserId = requiredId(input.checkUserId)
  const reviewUserId = requiredId(input.reviewUserId)
  if (new Set([designUserId, checkUserId, reviewUserId]).size < 3) {
    throw new Error('设计人、校核人、审查人不能由同一人兼任。')
  }
  return enterpriseApi.pm.planNode.taskAssignees({
    taskNodeId: requiredId(input.taskNodeId),
    designUserId,
    checkUserId,
    reviewUserId,
  })
}
