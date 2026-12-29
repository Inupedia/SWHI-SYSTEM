import { mockDatabase, ServiceError } from './production'
import { getMaterialRights } from './materials'
import type { ProjectApplication, ProjectApplication as Application, Stage } from '../types/domain'

export interface ApplicationMaterialReference {
  id: string
  materialNo: string
  name: string
  currentFiles: { name: string; version: number }[]
}

export type ApplicationDraftInput = Pick<
  ProjectApplication,
  | 'contractId'
  | 'projectName'
  | 'projectType'
  | 'projectSubTypes'
  | 'engineeringGrade'
  | 'engineeringScale'
  | 'constructionNature'
  | 'stageName'
  | 'leadId'
  | 'planStart'
  | 'planEnd'
  | 'basis'
  | 'workContent'
  | 'resources'
  | 'technicalRequirements'
  | 'timeRequirements'
  | 'safetyPoints'
  | 'otherMatters'
  | 'distributionIds'
  | 'majorDecisionApplicable'
  | 'majorDecisionReference'
  | 'relatedMaterialIds'
> & {
  designStages?: string[]
  customApproverUserId?: string
}

function now() {
  return new Date().toISOString()
}

function requireApplication(id: string) {
  const application = mockDatabase.applications.find((item) => item.id === id)
  if (!application) throw new ServiceError('NOT_FOUND', '没有找到这条立项申请。')
  return application
}

export async function listApplicationMaterialReferences(contractId: string, actorId: string) {
  const contract = mockDatabase.contracts.find((item) => item.id === contractId && item.checked)
  if (!contract) return []
  return mockDatabase.contractMaterialReferences
    .filter((reference) => reference.contractId === contractId)
    .flatMap((reference): ApplicationMaterialReference[] => {
      const material = mockDatabase.materials.find((item) => item.id === reference.materialId)
      if (!material || !getMaterialRights(material, actorId).includes('查看')) return []
      const currentFiles = material.documentIds.flatMap((documentId) => {
        const document = mockDatabase.materialDocuments.find((item) => item.id === documentId)
        const version = document?.versions.find((item) => item.id === document.currentVersionId)
        return document && version ? [{ name: document.name, version: version.number }] : []
      })
      return [{ id: material.id, materialNo: material.materialNo, name: material.name, currentFiles }]
    })
}

function validateDraft(input: ApplicationDraftInput, actorId: string) {
  const contract = mockDatabase.contracts.find((item) => item.id === input.contractId)
  if (!contract?.checked)
    throw new ServiceError('VALIDATION', '请选择已经核对的合同引用。')
  if (!input.projectName.trim()) throw new ServiceError('VALIDATION', '请选择项目名称。')
  if (!input.leadId.trim()) throw new ServiceError('VALIDATION', '请选择有效的设总。')
  if (!input.stageName.trim()) throw new ServiceError('VALIDATION', '请填写建设阶段。')
  if (input.projectType === '多类型组合' && (!input.projectSubTypes || input.projectSubTypes.length < 2))
    throw new ServiceError('VALIDATION', '选择「多类型组合」时，请至少选择两个具体组成工程类型。')
  if (!input.planStart || !input.planEnd || input.planStart > input.planEnd)
    throw new ServiceError('VALIDATION', '计划起止日期不完整或顺序不正确。')
  const permittedReferences = new Set(mockDatabase.contractMaterialReferences
    .filter((reference) => reference.contractId === input.contractId)
    .map((reference) => reference.materialId))
  for (const materialId of new Set(input.relatedMaterialIds)) {
    const material = mockDatabase.materials.find((item) => item.id === materialId)
    if (!permittedReferences.has(materialId) || !material)
      throw new ServiceError('VALIDATION', '关联材料不属于当前合同来源，请重新选择。')
    if (!getMaterialRights(material, actorId).includes('查看'))
      throw new ServiceError('FORBIDDEN', '当前演示身份无权引用所选来源材料。')
  }
  return contract
}

export async function saveApplicationDraft(
  input: ApplicationDraftInput,
  actorId: string,
  applicationId?: string,
  expectedRevision?: number,
) {
  const contract = validateDraft(input, actorId)
  const timestamp = now()
  let application: Application
  if (applicationId) {
    const current = requireApplication(applicationId)
    if (current.applicantId !== actorId)
      throw new ServiceError('FORBIDDEN', '只有申请人可以修改本人申请。')
    if (current.status !== '草稿' && current.status !== '退回')
      throw new ServiceError('CONFLICT', '当前状态不能修改申请。')
    if (expectedRevision !== current.revision)
      throw new ServiceError('CONFLICT', '申请内容已更新，请重新打开后再修改。')
    Object.assign(current, input, {
      contractSnapshot: `${contract.code} · ${contract.owner} · 已核对（演示）`,
      revision: current.revision + 1,
      updatedAt: timestamp,
    })
    application = current
  } else {
    const sequence = mockDatabase.applications.length + 1
    application = {
      ...input,
      id: `application-${Date.now().toString(36)}`,
      applicationNo: `LXSQ-DEMO-${String(sequence).padStart(3, '0')}`,
      contractSnapshot: `${contract.code} · ${contract.owner} · 已核对（演示）`,
      applicantId: actorId,
      status: '草稿',
      revision: 1,
      approvalSteps: [],
      submissionSnapshots: [],
      withdrawalHistory: [],
      createdAt: timestamp,
      updatedAt: timestamp,
    }
    mockDatabase.applications.unshift(application)
  }
  return structuredClone(application)
}

function assertSubmissionReady(application: ProjectApplication) {
  const required: [keyof ProjectApplication, string][] = [
    ['basis', '立项依据'],
    ['workContent', '工作内容'],
    ['resources', '资源分工'],
    ['technicalRequirements', '技术要求'],
    ['timeRequirements', '时间要求'],
    ['safetyPoints', '安全要点'],
    ['otherMatters', '其他事项'],
  ]
  const missing = required
    .filter(([key]) => !String(application[key] ?? '').trim())
    .map(([, label]) => label)
  if (application.majorDecisionApplicable === null)
    missing.push('重大事项适用性')
  if (application.majorDecisionApplicable && !application.majorDecisionReference.trim())
    missing.push('重大事项报批结论引用')
  if (missing.length)
    throw new ServiceError('VALIDATION', `提交前请补齐：${missing.join('、')}。`)
}

export async function submitApplication(applicationId: string, actorId: string) {
  const application = requireApplication(applicationId)
  if (application.applicantId !== actorId)
    throw new ServiceError('FORBIDDEN', '只有申请人可以提交本人申请。')
  if (application.status !== '草稿' && application.status !== '退回')
    throw new ServiceError('CONFLICT', '当前状态不能提交。')
  const contract = validateDraft(application, actorId)
  assertSubmissionReady(application)
  if (!contract.approvalChainPersonIds.length)
    throw new ServiceError('VALIDATION', '该合同没有配置具体审批人，申请仍为草稿。')
  if (contract.approvalChainPersonIds.some((id) => id === actorId))
    throw new ServiceError('VALIDATION', '审批链包含申请人本人，不能提交。')
  if (contract.approvalChainPersonIds.some((id) => !mockDatabase.people.some((p) => p.id === id)))
    throw new ServiceError('VALIDATION', '审批链包含无效人员，请先完成配置。')
  const round = Math.max(0, ...application.submissionSnapshots.map((item) => item.round)) + 1
  const timestamp = now()
  const relatedMaterialReferences = application.relatedMaterialIds.flatMap((materialId) => {
    const material = mockDatabase.materials.find((item) => item.id === materialId)
    if (!material) return []
    const files = material.documentIds.flatMap((documentId) => {
      const document = mockDatabase.materialDocuments.find((item) => item.id === documentId)
      const version = document?.versions.find((item) => item.id === document.currentVersionId)
      return document && version
        ? [{ documentId, documentName: document.name, versionId: version.id, version: version.number }]
        : []
    })
    return [{ materialId, materialNo: material.materialNo, materialName: material.name, files }]
  })
  const snapshot = structuredClone({
    ...application,
    relatedMaterialReferences,
    status: undefined,
    updatedAt: undefined,
    approvalSteps: undefined,
    submissionSnapshots: undefined,
    withdrawalHistory: undefined,
  })
  application.submissionSnapshots.push({
    id: `${application.id}-submission-${round}`,
    round,
    revision: application.revision,
    content: JSON.stringify(snapshot),
    submittedAt: timestamp,
  })
  application.approvalSteps.push(
    ...contract.approvalChainPersonIds.map((approverId, index) => ({
      id: `${application.id}-r${round}-step-${index + 1}`,
      round,
      order: index + 1,
      approverId,
      state: '待处理' as const,
      opinion: '',
    })),
  )
  application.archiveActorId = contract.archiveActorId
  application.status = '待审批'
  application.revision += 1
  application.updatedAt = timestamp
  return structuredClone(application)
}

export async function withdrawApplication(applicationId: string, actorId: string) {
  const application = requireApplication(applicationId)
  if (application.applicantId !== actorId)
    throw new ServiceError('FORBIDDEN', '只有申请人可以撤回本人申请。')
  if (application.status !== '待审批')
    throw new ServiceError('CONFLICT', '当前状态不能撤回。')
  const round = Math.max(0, ...application.submissionSnapshots.map((item) => item.round))
  if (application.approvalSteps.some((step) => step.round === round && step.state !== '待处理'))
    throw new ServiceError('CONFLICT', '审批已经开始，不能撤回。')
  application.approvalSteps = application.approvalSteps.map((step) =>
    step.round === round && step.state === '待处理' ? { ...step, state: '已取消' } : step,
  )
  application.withdrawalHistory.push({ round, actorId, withdrawnAt: now() })
  application.status = '草稿'
  application.revision += 1
  application.updatedAt = now()
  return structuredClone(application)
}

export async function decideApplication(
  applicationId: string,
  actorId: string,
  decision: '同意' | '退回',
  opinion: string,
) {
  const application = requireApplication(applicationId)
  if (application.applicantId === actorId)
    throw new ServiceError('FORBIDDEN', '申请人不能审批本人申请。')
  if (application.status !== '待审批')
    throw new ServiceError('CONFLICT', '当前状态没有可处理的审批。')
  const round = Math.max(0, ...application.submissionSnapshots.map((item) => item.round))
  const roundSteps = application.approvalSteps
    .filter((step) => step.round === round)
    .sort((a, b) => a.order - b.order)
  const current = roundSteps.find((step) => step.state === '待处理')
  if (!current || current.approverId !== actorId)
    throw new ServiceError('FORBIDDEN', '当前演示身份没有此审批节点的办理权。')
  if (decision === '退回' && !opinion.trim())
    throw new ServiceError('VALIDATION', '退回时必须填写处理意见。')
  current.state = decision === '同意' ? '已同意' : '已退回'
  current.opinion = opinion.trim() || '同意。'
  current.processedAt = now()
  if (decision === '退回') {
    roundSteps.forEach((step) => {
      if (step.state === '待处理') step.state = '已取消'
    })
  }
  application.status = decision === '退回'
    ? '退回'
    : roundSteps.every((step) => step.state === '已同意')
      ? '待建档'
      : '待审批'
  application.revision += 1
  application.updatedAt = now()
  return structuredClone(application)
}

export async function confirmApplicationArchive(
  applicationId: string,
  actorId: string,
  projectCode: string,
) {
  const application = requireApplication(applicationId)
  if (application.archiveActorId !== actorId)
    throw new ServiceError('FORBIDDEN', '当前演示身份不是该申请的编码确认人。')
  if (application.status === '已建档' && application.projectId)
    return structuredClone(application)
  if (application.status !== '待建档')
    throw new ServiceError('CONFLICT', '只有审批通过的待建档申请可以建档。')
  const code = projectCode.trim()
  if (!code) throw new ServiceError('VALIDATION', '请填写统一工程编码。')
  if (mockDatabase.projects.some((project) => project.code === code))
    throw new ServiceError('CONFLICT', '工程编码已存在，请核对编码来源。')
  const timestamp = now()
  const projectId = `project-from-${application.id}`
  const stageId = `stage-from-${application.id}`
  const contract = mockDatabase.contracts.find((item) => item.id === application.contractId)
  mockDatabase.projects.push({
    id: projectId,
    code,
    name: application.projectName,
    type: application.projectType,
    ...(application.projectSubTypes?.length ? { subTypes: [...application.projectSubTypes] } : {}),
    ...(application.engineeringGrade ? { engineeringGrade: application.engineeringGrade } : {}),
    ...(application.engineeringScale ? { engineeringScale: application.engineeringScale } : {}),
    ...(application.constructionNature ? { constructionNature: application.constructionNature } : {}),
    region: '待补充',
    basin: '待补充',
    owner: contract?.owner ?? '待核对',
    contract: contract?.code ?? application.contractSnapshot,
    leadId: application.leadId,
    status: '进行中',
    updatedAt: timestamp,
    stageIds: [stageId],
    currentStageId: stageId,
    accessible: true,
    description: application.workContent.trim() || '由立项申请审批建档生成，基础属性与申请保持同步。',
  })
  const stage: Stage = {
    id: stageId,
    projectId,
    name: application.stageName,
    status: '未开始',
    start: application.planStart,
    end: application.planEnd,
    approvedHours: 0,
  }
  mockDatabase.stages.push(stage)
  application.status = '已建档'
  application.projectId = projectId
  application.archiveCode = code
  application.revision += 1
  application.updatedAt = timestamp
  return structuredClone(application)
}
