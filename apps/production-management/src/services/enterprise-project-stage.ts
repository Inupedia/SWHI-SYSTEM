import type { PmProjectStageVo } from '@swhi/api-client/legacy/enterprise-pm'
import { enterpriseApi } from '@/integration/enterprise-api'
import type { Database, Stage } from '@/types/domain'
import { toIdString } from './enterprise-archiving'
import { requiredId } from './enterprise-project-operations'
import { asList } from './enterprise-page'

export function hostedCurrentStageId(projectId: string) {
  return `${projectId}-stage-current`
}

export async function loadEnterpriseProjectStages(pmProjectId: string) {
  return asList(await enterpriseApi.pm.projectStage.list({ pmProjectId: requiredId(pmProjectId) }))
}

export async function addEnterpriseProjectStage(input: { pmProjectId: string; stageName: string }) {
  const stageName = input.stageName.trim()
  if (!stageName) throw new Error('请填写阶段名称。')
  return enterpriseApi.pm.projectStage.add({
    pmProjectId: requiredId(input.pmProjectId),
    stageName,
  })
}

export function mapEnterpriseProjectStages(
  projectId: string,
  rows: readonly PmProjectStageVo[],
  fallback: Stage,
  currentStageName: string,
): { stages: Stage[]; currentStageId: string } {
  const mapped = [...rows]
    .sort((left, right) => (left.sortNo ?? 0) - (right.sortNo ?? 0) || toIdString(left.id).localeCompare(toIdString(right.id)))
    .flatMap((row) => {
      const id = toIdString(row.id)
      const name = row.stageName?.trim() ?? ''
      if (!id || !name) return []
      return [{
        id,
        projectId,
        name,
        status: '未开始' as const,
        start: fallback.start,
        end: fallback.end,
        approvedHours: 0,
      }]
    })
  if (!mapped.length) return { stages: [fallback], currentStageId: fallback.id }
  const matched = mapped.find((stage) => stage.name === currentStageName) ?? mapped[mapped.length - 1]!
  const currentId = hostedCurrentStageId(projectId)
  return {
    currentStageId: currentId,
    stages: mapped.map((stage) => ({
      ...stage,
      id: stage.id === matched.id ? currentId : stage.id,
      status: stage.id === matched.id ? '进行中' : '未开始',
    })),
  }
}

export function applyHostedProjectStages(
  data: Database,
  projectId: string,
  stages: Stage[],
  currentStageId: string,
): Database {
  const next = structuredClone(data)
  next.stages = [...next.stages.filter((stage) => stage.projectId !== projectId), ...stages]
  next.projects = next.projects.map((project) => project.id === projectId
    ? { ...project, stageIds: stages.map((stage) => stage.id), currentStageId }
    : project)
  return next
}
