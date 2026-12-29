import { mockDatabase, ServiceError } from './production'
import type { Material, MaterialAccessRequest, MaterialGrant, MaterialRight } from '../types/domain'
import { getMaterialRights, isActiveStageMember } from './materials-overview'

let accessSequence = 0
const makeAccessId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${(++accessSequence).toString(36)}`
const now = () => new Date().toISOString()

function requireMaterialRecord(id: string): Material {
  const material = mockDatabase.materials.find((item) => item.id === id)
  if (!material) throw new ServiceError('NOT_FOUND', '没有找到这条来源材料。')
  return material
}

function remindProjectLeadOfMissingMaterialOwner(material: Material) {
  const project = mockDatabase.projects.find((item) => item.id === material.projectId)
  if (!project) return
  const assignmentId = `material-owner-configuration:${material.id}`
  if (mockDatabase.todos.some((item) => item.assignmentId === assignmentId)) return
  mockDatabase.todos.unshift({
    id: makeAccessId('material-owner-config'),
    businessId: material.id,
    assigneeId: project.leadId,
    assignmentId,
    action: `配置来源材料“${material.name}”的其他权限审批负责人`,
    routeTo: `/projects/${material.projectId}/stages/${material.stageId}/materials`,
    projectId: material.projectId,
    stageId: material.stageId,
  })
}

export async function requestMaterialAccess(
  materialId: string,
  actorId: string,
  rights: MaterialRight[],
  reason: string,
) {
  const material = requireMaterialRecord(materialId)
  if (!isActiveStageMember(material.projectId, material.stageId, actorId)) {
    throw new ServiceError('FORBIDDEN', '只有本阶段项目成员可以申请材料权限。')
  }
  const normalizedRights = [...new Set(rights)]
  if (normalizedRights.length === 0) throw new ServiceError('VALIDATION', '请选择至少一项所需权限。')
  if (normalizedRights.some((right) => right !== '查看')) normalizedRights.push('查看')
  if (!reason.trim()) throw new ServiceError('VALIDATION', '请填写权限用途。')
  const currentRights = getMaterialRights(material, actorId)
  if (normalizedRights.every((right) => currentRights.includes(right))) {
    throw new ServiceError('CONFLICT', '当前已具备所选权限，无需重复申请。')
  }
  if (material.ownerId === actorId) {
    throw new ServiceError('CONFLICT', '材料负责人不能申请并审批本人材料权限。')
  }
  if (
    mockDatabase.materialAccessRequests.some(
      (item) => item.materialId === materialId && item.applicantId === actorId && item.status === '待审批',
    )
  ) {
    throw new ServiceError('CONFLICT', '此材料已有待处理申请，请等待处理后再申请。')
  }
  const approverId = material.ownerId
  const approver = mockDatabase.people.find((person) => person.id === approverId)
  if (
    !approver ||
    approver.id === actorId ||
    !isActiveStageMember(material.projectId, material.stageId, approver.id)
  ) {
    remindProjectLeadOfMissingMaterialOwner(material)
    throw new ServiceError('CONFLICT', '没有配置可独立处理此申请的材料负责人，已提醒项目设总补充审批配置。')
  }
  const request: MaterialAccessRequest = {
    id: makeAccessId('material-access'),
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
  if (request.approverId !== actorId || request.applicantId === actorId) {
    throw new ServiceError('FORBIDDEN', '当前演示身份不能审批此权限申请。')
  }
  if (decision === '驳回' && !note.trim()) throw new ServiceError('VALIDATION', '驳回时必须填写原因。')
  const material = requireMaterialRecord(request.materialId)
  if (
    decision === '同意' &&
    !isActiveStageMember(material.projectId, material.stageId, request.applicantId)
  ) {
    throw new ServiceError('CONFLICT', '申请人已不属于本阶段，不能授予访问权限。')
  }
  request.status = decision === '同意' ? '已通过' : '已驳回'
  request.decisionNote = note.trim() || '同意。'
  request.processedAt = now()
  if (decision === '同意') {
    const stage = mockDatabase.stages.find((item) => item.id === material.stageId)
    const grant: MaterialGrant = {
      id: makeAccessId('material-grant'),
      materialId: material.id,
      personId: request.applicantId,
      rights: [...request.rights],
      grantStart: request.processedAt,
      grantEnd:
        stage &&
        new Date(`${stage.end}T23:59:59+08:00`).getTime() > new Date(request.processedAt).getTime()
          ? `${stage.end}T23:59:59+08:00`
          : '2099-12-31T23:59:59+08:00',
    }
    mockDatabase.materialGrants.unshift(grant)
  }
  return structuredClone(request)
}

export async function withdrawMaterialAccess(requestId: string, actorId: string) {
  const request = mockDatabase.materialAccessRequests.find((item) => item.id === requestId)
  if (!request) throw new ServiceError('NOT_FOUND', '没有找到这条权限申请。')
  if (request.applicantId !== actorId) {
    throw new ServiceError('FORBIDDEN', '只有申请人可以撤回本人申请。')
  }
  if (request.status !== '待审批') throw new ServiceError('CONFLICT', '此申请已处理，不能撤回。')
  request.status = '已撤回'
  request.processedAt = now()
  return structuredClone(request)
}

export function performRevokeMaterialGrant(
  grantId: string,
  actorId: string,
  reason: string,
  onRevoked?: (materialId: string, personId: string) => void,
) {
  const grant = mockDatabase.materialGrants.find((item) => item.id === grantId)
  if (!grant) throw new ServiceError('NOT_FOUND', '没有找到这项材料授权。')
  const material = requireMaterialRecord(grant.materialId)
  if (material.ownerId !== actorId) throw new ServiceError('FORBIDDEN', '只有材料负责人可以撤销授权。')
  if (grant.revokedAt) throw new ServiceError('CONFLICT', '此授权已经撤销。')
  if (!reason.trim()) throw new ServiceError('VALIDATION', '请填写撤销原因。')
  grant.revokedAt = now()
  grant.revokeReason = reason.trim()
  onRevoked?.(material.id, grant.personId)
  return structuredClone(grant)
}
