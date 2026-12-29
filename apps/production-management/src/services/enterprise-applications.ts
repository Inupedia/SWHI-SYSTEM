import type {
  InstanceDetailVo,
  PmProjectBo,
  PmProjectVo,
} from '@swhi/api-client/legacy/enterprise-pm'
import { createRuoYiCondition } from '@swhi/api-client/legacy/enterprise-pm'
import { enterpriseApi } from '@/integration/enterprise-api'
import type { ApplicationDraftInput } from './applications'
import { mapProjectVoToRecord, toIdString } from './enterprise-archiving'
import { loadEveryEnterpriseProject } from './enterprise-directory'
import { asList } from './enterprise-page'
import { ServiceError } from './production'
import type { ApplicationStatus, ApprovalStep, ProjectApplication } from '@/types/domain'

const projects = new Map<string, PmProjectVo>()
/** 立项审批流程模板。后端要求先写死，其余流程操作的模板稍后另行对接。 */
const APPLICATION_APPROVAL_TEMPLATE_ID = '2133823718183325696'

function remember(project: PmProjectVo) {
  const id = toIdString(project.id)
  if (id) projects.set(id, project)
  return id
}

function dateOnly(value: string | undefined) {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec((value ?? '').trim().replaceAll('/', '-'))
  return match?.[1] ?? ''
}

export function applicationStatusOf(project: PmProjectVo, detail?: InstanceDetailVo | null): ApplicationStatus {
  const named = project.verifyStatusName?.trim()
  if (named === '草稿' || named === '待审批' || named === '退回' || named === '待建档' || named === '已建档') return named
  const flow = detail?.status?.trim() || project.verifyStatus?.trim()
  if (flow === '1' || flow === '待审批') return '待审批'
  if (flow === '3' || flow === '5' || flow === '退回' || flow === '驳回') return '退回'
  if (flow === '4' || flow === '已结束') return project.projectCode ? '待建档' : '草稿'
  if (flow === '2') return '草稿'
  if (project.processInstanceId?.trim()) return '待审批'
  return '草稿'
}

function stepState(result: string | undefined): ApprovalStep['state'] {
  if (result === '4') return '已同意'
  if (result === '2' || result === '3') return '已退回'
  if (result === '1') return '待处理'
  return '待处理'
}

export function approvalStepsOf(detail: InstanceDetailVo | null | undefined): ApprovalStep[] {
  const steps: ApprovalStep[] = []
  for (const [index, node] of (detail?.progress ?? []).entries()) {
    if (node.nodeType && node.nodeType !== 'APPROVAL' && node.nodeType !== 'ROOT') continue
    const tasks = node.taskItems?.length ? node.taskItems : [undefined]
    for (const [taskIndex, task] of tasks.entries()) {
      const opinion = task?.comments?.map((item) => item.opinion || item.comment || '').filter(Boolean).join('；') ?? ''
      steps.push({
        id: task?.taskId || node.nodeId || `${index}-${taskIndex}`,
        round: 1,
        order: steps.length + 1,
        approverId: toIdString(task?.user?.userId) || task?.assignee || '',
        state: stepState(task?.result || node.result),
        opinion,
        ...(task?.finishTime || node.finishTime ? { processedAt: task?.finishTime || node.finishTime } : {}),
      })
    }
  }
  return steps
}

export function mapProjectToApplication(
  project: PmProjectVo,
  detail?: InstanceDetailVo | null,
): ProjectApplication {
  const record = mapProjectVoToRecord(project)
  const id = record.id
  const status = applicationStatusOf(project, detail)
  const applicantId = toIdString(detail?.staterUser?.userId) || toIdString(project.createBy) || record.chiefUserId
  return {
    id,
    applicationNo: record.projectCode || id,
    contractId: record.contractNo,
    contractSnapshot: record.contractNo,
    projectName: record.projectName,
    projectType: record.engineeringTypeName,
    projectSubTypes: record.engineeringSubTypes,
    engineeringGrade: record.engineeringGrade,
    engineeringScale: record.engineeringScale,
    constructionNature: record.constructionNature,
    stageName: record.constructionStage,
    leadId: record.chiefUserId,
    planStart: dateOnly(record.plannedStartDate),
    planEnd: dateOnly(record.plannedEndDate),
    basis: project.approvalBasis?.trim() ?? '',
    workContent: project.workContent?.trim() ?? '',
    resources: project.resourceDivision?.trim() ?? '',
    technicalRequirements: project.technicalRequirement?.trim() ?? '',
    timeRequirements: project.timeRequirement?.trim() ?? '',
    safetyPoints: project.safetyRequirement?.trim() ?? '',
    otherMatters: project.otherMatters?.trim() ?? '',
    distributionIds: [],
    majorDecisionApplicable: null,
    majorDecisionReference: '',
    relatedMaterialIds: [],
    applicantId,
    status,
    revision: 1,
    approvalSteps: approvalStepsOf(detail),
    submissionSnapshots: detail?.startTime
      ? [{ id: `${id}-submit`, round: 1, revision: 1, content: '{}', submittedAt: detail.startTime }]
      : [],
    withdrawalHistory: [],
    projectId: id,
    createdAt: project.createTime || '',
    updatedAt: project.updateTime || project.createTime || '',
  }
}

function draftToBo(project: PmProjectVo, input: ApplicationDraftInput): PmProjectBo {
  const id = toIdString(project.id)
  const engineeringId = toIdString(project.engineeringId)
  const chiefUserId = input.leadId.trim() || toIdString(project.chiefUserId)
  const stage = input.stageName.trim() || project.constructionStage || project.designStage || ''
  return {
    ...(id ? { id } : {}),
    ...(engineeringId ? { engineeringId } : {}),
    projectName: input.projectName.trim() || project.projectName,
    ...(chiefUserId ? { chiefUserId } : {}),
    ...(stage ? { constructionStage: stage, designStage: stage } : {}),
    ...(project.engineeringType ? { engineeringType: project.engineeringType } : {}),
    ...(project.engineeringSubTypes ? { engineeringSubTypes: project.engineeringSubTypes } : {}),
    ...(input.engineeringGrade?.trim() ? { engineeringGrade: input.engineeringGrade.trim() } : {}),
    ...(input.engineeringScale?.trim() ? { engineeringScale: input.engineeringScale.trim() } : {}),
    ...(input.constructionNature?.trim() ? { constructionNature: input.constructionNature.trim() } : {}),
    ...(project.contractNo ? { contractNo: project.contractNo } : {}),
    ...((input.designStages ?? project.designStages)?.length
      ? { designStages: [...(input.designStages ?? project.designStages ?? [])] }
      : {}),
    ...((input.customApproverUserId?.trim() || toIdString(project.customApproverUserId))
      ? { customApproverUserId: input.customApproverUserId?.trim() || toIdString(project.customApproverUserId) }
      : {}),
    ...(input.planStart ? { plannedStartDate: input.planStart } : {}),
    ...(input.planEnd ? { plannedEndDate: input.planEnd } : {}),
    approvalBasis: input.basis.trim(),
    workContent: input.workContent.trim(),
    resourceDivision: input.resources.trim(),
    technicalRequirement: input.technicalRequirements.trim(),
    timeRequirement: input.timeRequirements.trim(),
    safetyRequirement: input.safetyPoints.trim(),
    otherMatters: input.otherMatters.trim(),
  }
}

function draftFromProject(project: PmProjectVo): ApplicationDraftInput {
  return {
    contractId: project.contractNo ?? '',
    projectName: project.projectName ?? '',
    projectType: project.engineeringTypeName ?? '',
    projectSubTypes: [],
    engineeringGrade: project.engineeringGrade ?? '',
    engineeringScale: project.engineeringScale ?? '',
    constructionNature: project.constructionNature ?? '',
    stageName: project.constructionStage || project.designStage || '',
    leadId: toIdString(project.chiefUserId),
    planStart: dateOnly(project.plannedStartDate),
    planEnd: dateOnly(project.plannedEndDate),
    basis: project.approvalBasis ?? '',
    workContent: project.workContent ?? '',
    resources: project.resourceDivision ?? '',
    technicalRequirements: project.technicalRequirement ?? '',
    timeRequirements: project.timeRequirement ?? '',
    safetyPoints: project.safetyRequirement ?? '',
    otherMatters: project.otherMatters ?? '',
    distributionIds: [],
    majorDecisionApplicable: null,
    majorDecisionReference: '',
    relatedMaterialIds: [],
    designStages: [...(project.designStages ?? [])],
    customApproverUserId: toIdString(project.customApproverUserId),
  }
}

async function loadProject(id: string) {
  const vo = await enterpriseApi.pm.project.details({
    conditions: [createRuoYiCondition('id', 'eq', id)],
  })
  if (!vo || toIdString(vo.id) !== id) throw new ServiceError('NOT_FOUND', '没有找到这条立项申请。')
  remember(vo)
  return vo
}

async function loadWorkflow(project: PmProjectVo) {
  const id = toIdString(project.id)
  const processInstanceId = project.processInstanceId?.trim()
  if (!id || !processInstanceId) return { project, detail: null as InstanceDetailVo | null }
  const synced = await enterpriseApi.pm.project.workflowSync({ id, processInstanceId })
  const current = synced ?? project
  remember(current)
  const detail = await enterpriseApi.pm.project.workflowDetail({
    id,
    processInstanceId: current.processInstanceId?.trim() || processInstanceId,
  })
  return { project: current, detail: detail ?? null }
}

export async function loadDesignStageOptions() {
  return asList(await enterpriseApi.pm.project.designStageOptions()).map((item) => String(item).trim()).filter(Boolean)
}

export async function loadApproverCandidates(projectId?: string) {
  const id = projectId?.trim()
  return asList(await enterpriseApi.pm.project.approverCandidates(id ? { id } : {}))
}

export async function listEnterpriseApplications(active: () => boolean = () => true) {
  const rows = await loadEveryEnterpriseProject(active)
  projects.clear()
  return rows.flatMap((row) => {
    const id = remember(row)
    return id ? [mapProjectToApplication(row)] : []
  })
}

export async function getEnterpriseApplication(id: string) {
  const project = await loadProject(id)
  const workflow = await loadWorkflow(project)
  return mapProjectToApplication(workflow.project, workflow.detail)
}

export async function saveEnterpriseApplicationDraft(
  input: ApplicationDraftInput,
  projectId: string,
) {
  if (!projectId) throw new ServiceError('VALIDATION', '请选择项目名称。')
  const current = projects.get(projectId) ?? (await loadProject(projectId))
  const updated = await enterpriseApi.pm.project.update(draftToBo(current, input))
  if (!updated) throw new ServiceError('SERVICE_ERROR', '企业后端未返回立项草稿。')
  remember(updated)
  return mapProjectToApplication(updated)
}

export async function submitEnterpriseApplication(id: string) {
  const project = projects.get(id) ?? (await loadProject(id))
  const started = await enterpriseApi.pm.project.workflowStart({
    bo: draftToBo(project, draftFromProject(project)),
    formData: {},
    projectId: id,
    templateId: APPLICATION_APPROVAL_TEMPLATE_ID,
  })
  const processInstanceId = started?.processInstanceId?.trim() || project.processInstanceId?.trim()
  if (processInstanceId) {
    await enterpriseApi.pm.project.workflowSync({ id, processInstanceId })
  }
  return getEnterpriseApplication(id)
}

export async function decideEnterpriseApplication(
  id: string,
  decision: '同意' | '退回',
  opinion: string,
) {
  const project = projects.get(id) ?? (await loadProject(id))
  const processInstanceId = project.processInstanceId?.trim()
  if (!processInstanceId) throw new ServiceError('CONFLICT', '当前申请还没有可办理的审批流程。')
  const body = {
    bo: draftToBo(project, draftFromProject(project)),
    processInstanceId,
    formData: {},
    comments: opinion,
  }
  if (decision === '同意') await enterpriseApi.pm.project.workflowAgree(body)
  else await enterpriseApi.pm.project.workflowRefuse(body)
  await enterpriseApi.pm.project.workflowSync({ id, processInstanceId })
  return getEnterpriseApplication(id)
}