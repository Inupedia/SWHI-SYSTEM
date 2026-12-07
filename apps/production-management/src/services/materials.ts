import { assertScopeOpen, mockDatabase, ServiceError } from './production'
import { recordPermissionDenial } from './audit'
import type {
  DocumentVersion,
  Material,
  MaterialAccessMode,
  MaterialAccessRequest,
  MaterialDocument,
  MaterialGrant,
  MaterialRight,
  MaterialType,
  MaterialVerification,
} from '../types/domain'

const mockFilesByVersion = new Map<string, File>()
const issuedMockUrls = new Map<string, { materialId: string; personId: string }>()
let materialSequence = 0
const makeId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(++materialSequence).toString(36)}`

export type MaterialDraftInput = Pick<
  Material,
  | 'projectId'
  | 'stageId'
  | 'materialNo'
  | 'name'
  | 'type'
  | 'disciplineId'
  | 'receivedDate'
  | 'direction'
  | 'transferMethod'
  | 'sender'
  | 'receiver'
  | 'providerUnit'
  | 'providerDate'
  | 'ownerId'
  | 'accessMode'
  | 'note'
>

export interface RestrictedMaterialDirectoryEntry {
  id: string
  materialNo: string
  name: string
  type: MaterialType
  ownerName: string
  restricted: true
  rights: []
}

export interface ReadableMaterialDirectoryEntry {
  id: string
  materialNo: string
  name: string
  type: MaterialType
  ownerName: string
  restricted: false
  rights: MaterialRight[]
  disciplineId: string | null
  receivedDate: string
  direction: Material['direction']
  verificationState: Material['verificationState']
  currentVersions: { documentId: string; name: string; number: number }[]
}

export type MaterialDirectoryEntry = RestrictedMaterialDirectoryEntry | ReadableMaterialDirectoryEntry

function now() {
  return new Date().toISOString()
}

function requireMaterial(id: string) {
  const material = mockDatabase.materials.find((item) => item.id === id)
  if (!material) throw new ServiceError('NOT_FOUND', '没有找到这条来源材料。')
  return material
}

function assertMaterialScopeOpen(material: Material) {
  assertScopeOpen(material.projectId, material.stageId)
}

function isActiveStageMember(projectId: string, stageId: string, personId: string) {
  const project = mockDatabase.projects.find((item) => item.id === projectId)
  if (project?.leadId === personId) return true
  if (mockDatabase.teamAppointments.some((item) =>
    item.projectId === projectId && item.stageId === stageId && item.personId === personId && item.active,
  )) return true
  const stageTaskIds = new Set(mockDatabase.tasks.filter((item) => item.stageId === stageId).map((item) => item.id))
  return mockDatabase.assignments.some((item) => stageTaskIds.has(item.taskId) && item.personId === personId)
}

function activeGrant(materialId: string, personId: string) {
  const timestamp = Date.now()
  return mockDatabase.materialGrants.find((grant) =>
    grant.materialId === materialId && grant.personId === personId && !grant.revokedAt &&
    new Date(grant.grantStart).getTime() <= timestamp && new Date(grant.grantEnd).getTime() >= timestamp,
  )
}

function remindProjectLeadOfMissingMaterialOwner(material: Material) {
  const project = mockDatabase.projects.find((item) => item.id === material.projectId)
  if (!project) return
  const assignmentId = `material-owner-configuration:${material.id}`
  if (mockDatabase.todos.some((item) => item.assignmentId === assignmentId)) return
  mockDatabase.todos.unshift({
    id: makeId('material-owner-config'),
    businessId: material.id,
    assigneeId: project.leadId,
    assignmentId,
    action: `配置来源材料“${material.name}”的其他权限审批负责人`,
    routeTo: `/projects/${material.projectId}/stages/${material.stageId}/materials`,
    projectId: material.projectId,
    stageId: material.stageId,
  })
}

export function getMaterialRights(material: Material, personId: string): MaterialRight[] {
  if (material.ownerId === personId || (material.verificationState === '草稿' && material.createdBy === personId))
    return ['查看', '下载', '上传版本']
  const grant = activeGrant(material.id, personId)
  const rights = new Set<MaterialRight>(grant?.rights ?? [])
  if (material.accessMode === '阶段成员' && isActiveStageMember(material.projectId, material.stageId, personId)) {
    rights.add('查看')
    rights.add('下载')
  }
  if (rights.has('下载')) rights.add('查看')
  if (rights.has('上传版本')) rights.add('查看')
  return [...rights]
}

export function getMaterialDirectoryEntry(material: Material, personId: string): MaterialDirectoryEntry {
  const canView = getMaterialRights(material, personId).includes('查看')
  const owner = mockDatabase.people.find((person) => person.id === material.ownerId)
  if (!canView) {
    return {
      id: material.id,
      materialNo: material.materialNo,
      name: material.name,
      type: material.type,
      ownerName: owner?.name ?? '未知人员',
      restricted: true,
      rights: [],
    }
  }
  return {
    id: material.id,
    materialNo: material.materialNo,
    name: material.name,
    type: material.type,
    ownerName: owner?.name ?? '未知人员',
    restricted: false,
    rights: getMaterialRights(material, personId),
    disciplineId: material.disciplineId,
    receivedDate: material.receivedDate,
    direction: material.direction,
    verificationState: material.verificationState,
    currentVersions: material.documentIds.map((documentId) => {
      const document = mockDatabase.materialDocuments.find((item) => item.id === documentId)
      const current = document?.versions.find((version) => version.id === document.currentVersionId)
        return current ? { documentId, name: document?.name ?? current.filename, number: current.number } : undefined
      }).filter((item): item is { documentId: string; name: string; number: number } => item !== undefined),
  }
}

export interface MaterialDetailResult {
  directory: MaterialDirectoryEntry
  material: Material | null
  documents: MaterialDocument[]
  verifications: MaterialVerification[]
  requests: MaterialAccessRequest[]
  grants: MaterialGrant[]
}

export async function listStageMaterials(projectId: string, stageId: string, personId: string) {
  const project = mockDatabase.projects.find((item) => item.id === projectId && item.accessible)
  const stage = mockDatabase.stages.find((item) => item.id === stageId && item.projectId === projectId)
  if (!project || !stage) throw new ServiceError('NOT_FOUND', '项目或阶段不存在，或当前演示身份没有访问范围。')
  if (!isActiveStageMember(projectId, stageId, personId))
    throw new ServiceError('FORBIDDEN', '当前演示身份不是本阶段成员，不能查询来源材料。')
  return mockDatabase.materials
    .filter((material) => material.projectId === projectId && material.stageId === stageId)
    .map((material) => getMaterialDirectoryEntry(material, personId))
}

export async function getStageMaterialDetail(materialId: string, personId: string): Promise<MaterialDetailResult> {
  const material = requireMaterial(materialId)
  if (!mockDatabase.projects.some((item) => item.id === material.projectId && item.accessible) ||
      !isActiveStageMember(material.projectId, material.stageId, personId))
    throw new ServiceError('FORBIDDEN', '当前演示身份不是本阶段成员，不能查询这条材料。')
  const directory = getMaterialDirectoryEntry(material, personId)
  if (directory.restricted) {
    return {
      directory,
      material: null,
      documents: [],
      verifications: [],
      requests: mockDatabase.materialAccessRequests.filter((request) => request.materialId === materialId && request.applicantId === personId).map((request) => structuredClone(request)),
      grants: [],
    }
  }
  const isOwner = material.ownerId === personId
  return {
    directory,
    material: structuredClone(material),
    documents: mockDatabase.materialDocuments.filter((document) => material.documentIds.includes(document.id)).map((document) => structuredClone(document)),
    verifications: mockDatabase.materialVerifications.filter((verification) => verification.materialId === materialId).map((verification) => structuredClone(verification)),
    requests: mockDatabase.materialAccessRequests.filter((request) => request.materialId === materialId && (isOwner || request.applicantId === personId)).map((request) => structuredClone(request)),
    grants: isOwner
      ? mockDatabase.materialGrants.filter((grant) => grant.materialId === materialId).map((grant) => structuredClone(grant))
      : mockDatabase.materialGrants.filter((grant) => grant.materialId === materialId && grant.personId === personId).map((grant) => structuredClone(grant)),
  }
}

function assertProjectStage(input: MaterialDraftInput, actorId: string) {
  const project = mockDatabase.projects.find((item) => item.id === input.projectId && item.accessible)
  const stage = mockDatabase.stages.find((item) => item.id === input.stageId && item.projectId === input.projectId)
  if (!project || !stage) throw new ServiceError('NOT_FOUND', '项目或阶段不存在，或当前演示身份没有访问范围。')
  assertScopeOpen(input.projectId, input.stageId)
  if (!isActiveStageMember(input.projectId, input.stageId, actorId))
    throw new ServiceError('FORBIDDEN', '当前演示身份不是本阶段成员，不能登记材料。')
  if (project.leadId !== actorId && input.ownerId !== actorId)
    throw new ServiceError('FORBIDDEN', '非设总登记材料时，负责人必须为当前登记人。')
}

function validateMaterialInput(input: MaterialDraftInput) {
  if (!input.materialNo.trim() || input.materialNo.trim().length > 50)
    throw new ServiceError('VALIDATION', '材料编号必填，且不能超过 50 个字符。')
  if (!input.name.trim() || input.name.trim().length > 200)
    throw new ServiceError('VALIDATION', '材料名称必填，且不能超过 200 个字符。')
  if (!input.receivedDate || !input.direction || !input.transferMethod.trim() || !input.sender.trim() || !input.receiver.trim())
    throw new ServiceError('VALIDATION', '请补齐收发日期、方向、传递方式、发件人和收件人。')
  if (!mockDatabase.people.some((person) => person.id === input.ownerId))
    throw new ServiceError('VALIDATION', '请选择有效的材料负责人。')
  if (mockDatabase.materials.some((item) => item.stageId === input.stageId && item.materialNo === input.materialNo.trim()))
    throw new ServiceError('CONFLICT', '本阶段已有相同材料编号，请检查后修改。')
}

export async function saveMaterialDraft(input: MaterialDraftInput, actorId: string) {
  assertProjectStage(input, actorId)
  validateMaterialInput(input)
  const timestamp = now()
  const material: Material = {
    ...input,
    id: makeId('material'),
    createdBy: actorId,
    materialNo: input.materialNo.trim(),
    name: input.name.trim(),
    verificationState: '草稿',
    verificationContent: '',
    verificationConclusion: '',
    documentIds: [],
    revision: 1,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  mockDatabase.materials.unshift(material)
  return structuredClone(material)
}

function assertFile(file: File) {
  if (!(file instanceof File) || !file.size)
    throw new ServiceError('VALIDATION', '请选择非空文件；仅填写文件名不算上传。')
  if (file.size > 20 * 1024 * 1024)
    throw new ServiceError('VALIDATION', '演示环境单文件上限为 20 MB。')
}

function canUpload(material: Material, actorId: string) {
  return material.ownerId === actorId ||
    (material.verificationState === '草稿' && material.createdBy === actorId) ||
    getMaterialRights(material, actorId).includes('上传版本')
}

export async function uploadMaterialFile(
  materialId: string,
  actorId: string,
  file: File,
  changeNote: string,
  documentId?: string,
  expectedCurrentVersionId?: string,
) {
  const material = requireMaterial(materialId)
  assertMaterialScopeOpen(material)
  if (!canUpload(material, actorId)) throw new ServiceError('FORBIDDEN', '当前演示身份没有此材料的上传版本权限。')
  assertFile(file)
  if (!changeNote.trim()) throw new ServiceError('VALIDATION', '请填写本次上传或换版说明。')
  const timestamp = now()
  let document: MaterialDocument | undefined
  if (documentId) {
    document = mockDatabase.materialDocuments.find((item) => item.id === documentId && item.materialId === materialId)
    if (!document) throw new ServiceError('NOT_FOUND', '没有找到目标文件组。')
    if (document.currentVersionId !== expectedCurrentVersionId)
      throw new ServiceError('CONFLICT', '文件版本已更新，请刷新后基于最新版本重新提交。')
  }
  const versionNumber = document ? Math.max(0, ...document.versions.map((version) => version.number)) + 1 : 1
  const version: DocumentVersion = {
    id: makeId(`${materialId}-file`),
    number: versionNumber,
    filename: file.name,
    changeNote: changeNote.trim(),
    uploadedBy: actorId,
    uploadedAt: timestamp,
    size: file.size,
    mediaType: file.type || 'application/octet-stream',
    hasContent: true,
  }
  mockFilesByVersion.set(version.id, file)
  if (document) {
    document.versions.push(version)
    document.currentVersionId = version.id
  } else {
    document = {
      id: makeId('document'),
      materialId,
      name: file.name,
      currentVersionId: version.id,
      versions: [version],
    }
    mockDatabase.materialDocuments.unshift(document)
    material.documentIds.push(document.id)
  }
  if (material.verificationState !== '草稿') {
    material.verificationState = '待核对'
    material.verificationContent = ''
    material.verificationConclusion = ''
  }
  material.revision += 1
  material.updatedAt = timestamp
  return structuredClone({ material, document, version })
}

export async function completeMaterialRegistration(materialId: string, actorId: string) {
  const material = requireMaterial(materialId)
  assertMaterialScopeOpen(material)
  if (material.ownerId !== actorId && !(material.verificationState === '草稿' && material.createdBy === actorId))
    throw new ServiceError('FORBIDDEN', '只有材料负责人或当前登记人可以完成登记。')
  const hasSelectedFile = material.documentIds.some((id) => {
    const document = mockDatabase.materialDocuments.find((item) => item.id === id)
    return document?.versions.some((version) => version.hasContent === true && mockFilesByVersion.has(version.id))
  })
  if (!hasSelectedFile) throw new ServiceError('VALIDATION', '登记前请先选择并上传至少一个实际文件。')
  if (!material.providerUnit.trim() || !material.providerDate)
    throw new ServiceError('VALIDATION', '请补齐提供单位和提供日期后完成登记。')
  material.verificationState = '待核对'
  material.revision += 1
  material.updatedAt = now()
  return structuredClone(material)
}

export async function verifyMaterial(
  materialId: string,
  actorId: string,
  input: { result: '合格' | '不合格'; disposition: '退回' | '待补充' | '其他'; content: string; peopleIds: string[] },
) {
  const material = requireMaterial(materialId)
  assertMaterialScopeOpen(material)
  if (material.ownerId !== actorId) throw new ServiceError('FORBIDDEN', '当前演示身份不是该材料负责人，不能提交验证。')
  if (material.verificationState === '草稿') throw new ServiceError('CONFLICT', '请先完成材料登记，再提交验证。')
  if (!input.content.trim()) throw new ServiceError('VALIDATION', '请填写验证内容或问题。')
  if (!material.providerUnit.trim() || !material.providerDate)
    throw new ServiceError('VALIDATION', '验证前请补齐提供单位和提供日期。')
  if (!input.peopleIds.length || input.peopleIds.some((id) => !mockDatabase.people.some((person) => person.id === id)))
    throw new ServiceError('VALIDATION', '请选择至少一名有效的参加验证人员。')
  const documentVersionIds = material.documentIds.flatMap((documentId) => {
    const document = mockDatabase.materialDocuments.find((item) => item.id === documentId)
    const current = document?.versions.find((version) => version.id === document.currentVersionId)
    return current ? [current.id] : []
  })
  if (!documentVersionIds.length) throw new ServiceError('VALIDATION', '当前没有可核对的文件版本。')
  const previous = mockDatabase.materialVerifications
    .filter((item) => item.materialId === materialId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
  const timestamp = now()
  const verification: MaterialVerification = {
    id: makeId(`${materialId}-verification`),
    materialId,
    verifierId: actorId,
    result: input.result,
    disposition: input.disposition,
    content: input.content.trim(),
    documentVersionIds,
    peopleIds: [...new Set(input.peopleIds)],
    createdAt: timestamp,
    ...(previous ? { supersedesId: previous.id } : {}),
  }
  mockDatabase.materialVerifications.unshift(verification)
  material.verificationState = input.result === '合格' ? '已核对' : '待补充'
  material.verificationContent = verification.content
  material.verificationConclusion = input.result === '合格' ? '核对合格。' : `不合格，处理方式：${input.disposition}。`
  material.revision += 1
  material.updatedAt = timestamp
  return structuredClone(verification)
}

export async function requestMaterialAccess(
  materialId: string,
  actorId: string,
  rights: MaterialRight[],
  reason: string,
) {
  const material = requireMaterial(materialId)
  if (!isActiveStageMember(material.projectId, material.stageId, actorId))
    throw new ServiceError('FORBIDDEN', '只有本阶段项目成员可以申请材料权限。')
  const normalizedRights = [...new Set(rights)]
  if (normalizedRights.length === 0) throw new ServiceError('VALIDATION', '请选择至少一项所需权限。')
  if (normalizedRights.some((right) => right !== '查看')) normalizedRights.push('查看')
  if (!reason.trim()) throw new ServiceError('VALIDATION', '请填写权限用途。')
  const currentRights = getMaterialRights(material, actorId)
  if (normalizedRights.every((right) => currentRights.includes(right)))
    throw new ServiceError('CONFLICT', '当前已具备所选权限，无需重复申请。')
  if (material.ownerId === actorId)
    throw new ServiceError('CONFLICT', '材料负责人不能申请并审批本人材料权限。')
  if (mockDatabase.materialAccessRequests.some((item) =>
    item.materialId === materialId && item.applicantId === actorId && item.status === '待审批',
  )) throw new ServiceError('CONFLICT', '此材料已有待处理申请，请等待处理后再申请。')
  const approverId = material.ownerId
  const approver = mockDatabase.people.find((person) => person.id === approverId)
  if (!approver || approver.id === actorId || !isActiveStageMember(material.projectId, material.stageId, approver.id)) {
    remindProjectLeadOfMissingMaterialOwner(material)
    throw new ServiceError('CONFLICT', '没有配置可独立处理此申请的材料负责人，已提醒项目设总补充审批配置。')
  }
  const request: MaterialAccessRequest = {
    id: makeId('material-access'),
    materialId,
    applicantId: actorId,
    approverId,
    rights: [...new Set(normalizedRights)],
    reason: reason.trim(),
    status: '待审批',
    createdAt: now(),
  }
  mockDatabase.materialAccessRequests.unshift(request)
  return structuredClone(request)
}

export async function decideMaterialAccess(
  requestId: string,
  actorId: string,
  decision: '同意' | '驳回',
  note: string,
) {
  const request = mockDatabase.materialAccessRequests.find((item) => item.id === requestId)
  if (!request) throw new ServiceError('NOT_FOUND', '没有找到这条权限申请。')
  if (request.status !== '待审批') throw new ServiceError('CONFLICT', '此申请已经处理，不能重复审批。')
  if (request.approverId !== actorId || request.applicantId === actorId)
    throw new ServiceError('FORBIDDEN', '当前演示身份不能审批此权限申请。')
  if (decision === '驳回' && !note.trim()) throw new ServiceError('VALIDATION', '驳回时必须填写原因。')
  const material = requireMaterial(request.materialId)
  if (decision === '同意' && !isActiveStageMember(material.projectId, material.stageId, request.applicantId))
    throw new ServiceError('CONFLICT', '申请人已不属于本阶段，不能授予访问权限。')
  request.status = decision === '同意' ? '已通过' : '已驳回'
  request.decisionNote = note.trim() || '同意。'
  request.processedAt = now()
  if (decision === '同意') {
    const stage = mockDatabase.stages.find((item) => item.id === material.stageId)
    const grant: MaterialGrant = {
      id: makeId('material-grant'),
      materialId: material.id,
      personId: request.applicantId,
      rights: [...request.rights],
      grantStart: request.processedAt,
      grantEnd: stage ? `${stage.end}T23:59:59+08:00` : '2099-12-31T23:59:59+08:00',
    }
    mockDatabase.materialGrants.unshift(grant)
  }
  return structuredClone(request)
}

export async function withdrawMaterialAccess(requestId: string, actorId: string) {
  const request = mockDatabase.materialAccessRequests.find((item) => item.id === requestId)
  if (!request) throw new ServiceError('NOT_FOUND', '没有找到这条权限申请。')
  if (request.applicantId !== actorId) throw new ServiceError('FORBIDDEN', '只有申请人可以撤回本人申请。')
  if (request.status !== '待审批') throw new ServiceError('CONFLICT', '此申请已处理，不能撤回。')
  request.status = '已撤回'
  request.processedAt = now()
  return structuredClone(request)
}

export async function revokeMaterialGrant(grantId: string, actorId: string, reason: string) {
  const grant = mockDatabase.materialGrants.find((item) => item.id === grantId)
  if (!grant) throw new ServiceError('NOT_FOUND', '没有找到这项材料授权。')
  const material = requireMaterial(grant.materialId)
  if (material.ownerId !== actorId) throw new ServiceError('FORBIDDEN', '只有材料负责人可以撤销授权。')
  if (grant.revokedAt) throw new ServiceError('CONFLICT', '此授权已经撤销。')
  if (!reason.trim()) throw new ServiceError('VALIDATION', '请填写撤销原因。')
  grant.revokedAt = now()
  grant.revokeReason = reason.trim()
  for (const [url, issued] of issuedMockUrls) {
    if (issued.materialId === material.id && issued.personId === grant.personId) {
      URL.revokeObjectURL(url)
      issuedMockUrls.delete(url)
    }
  }
  return structuredClone(grant)
}

function authorizedMockUrl(materialId: string, documentId: string, versionId: string, personId: string, right: MaterialRight) {
  const material = requireMaterial(materialId)
  const project = mockDatabase.projects.find((item) => item.id === material.projectId && item.accessible)
  if (!project) {
    recordPermissionDenial(personId, material.id, `拒绝无权${right}来源材料`)
    throw new ServiceError('FORBIDDEN', '当前演示身份无法访问此项目的来源材料。')
  }
  if (!getMaterialRights(material, personId).includes(right)) {
    recordPermissionDenial(personId, material.id, `拒绝无权${right}来源材料`)
    throw new ServiceError('FORBIDDEN', `当前身份没有此材料的${right}权限。`)
  }
  const document = mockDatabase.materialDocuments.find((item) => item.id === documentId && item.materialId === materialId)
  const version = document?.versions.find((item) => item.id === versionId)
  const file = version?.hasContent ? mockFilesByVersion.get(version.id) : undefined
  if (!version || !file) throw new ServiceError('NOT_FOUND', '演示数据没有实际文件内容，请上传文件后再访问。')
  const url = URL.createObjectURL(file)
  issuedMockUrls.set(url, { materialId, personId })
  return url
}

export function getPreviewUrl(materialId: string, documentId: string, versionId: string, actorId: string) {
  return authorizedMockUrl(materialId, documentId, versionId, actorId, '查看')
}

export function getDownloadUrl(materialId: string, documentId: string, versionId: string, actorId: string) {
  return authorizedMockUrl(materialId, documentId, versionId, actorId, '下载')
}

export type { MaterialAccessMode, MaterialType }
