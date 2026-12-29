import { assertScopeOpen, mockDatabase, ServiceError } from './production'
import {
  inferMaterialBusinessUsage,
  inferMaterialFileFormat,
  inferMaterialRootCategory,
  type MaterialRootCategory,
} from '../types/dictionaries'
import type {
  Material,
  MaterialFolder,
  MaterialRight,
  MaterialType,
} from '../types/domain'

let folderSequence = 0
const makeFolderId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${(++folderSequence).toString(36)}`
const now = () => new Date().toISOString()

export interface RestrictedMaterialDirectoryEntry {
  id: string
  materialNo: string
  name: string
  type: MaterialType
  directoryCategory: MaterialRootCategory
  folderId?: string
  businessUsage: string
  fileFormat: string
  ownerName: string
  restricted: true
  rights: []
}

export interface ReadableMaterialDirectoryEntry {
  id: string
  materialNo: string
  name: string
  type: MaterialType
  directoryCategory: MaterialRootCategory
  folderId?: string
  businessUsage: string
  fileFormat: string
  ownerName: string
  restricted: false
  rights: MaterialRight[]
  disciplineId: string | null
  receivedDate: string
  direction: Material['direction']
  verificationState: Material['verificationState']
  currentVersions: { documentId: string; name: string; number: number }[]
}

export type MaterialDirectoryEntry =
  | RestrictedMaterialDirectoryEntry
  | ReadableMaterialDirectoryEntry

export function isActiveStageMember(projectId: string, stageId: string, personId: string) {
  const project = mockDatabase.projects.find((item) => item.id === projectId)
  if (project?.leadId === personId) return true
  if (
    mockDatabase.teamAppointments.some(
      (item) =>
        item.projectId === projectId &&
        item.stageId === stageId &&
        item.personId === personId &&
        item.active,
    )
  ) {
    return true
  }
  const stageTaskIds = new Set(
    mockDatabase.tasks.filter((item) => item.stageId === stageId).map((item) => item.id),
  )
  return mockDatabase.assignments.some(
    (item) => stageTaskIds.has(item.taskId) && item.personId === personId,
  )
}

function activeGrant(materialId: string, personId: string) {
  const timestamp = Date.now()
  return mockDatabase.materialGrants.find(
    (grant) =>
      grant.materialId === materialId &&
      grant.personId === personId &&
      !grant.revokedAt &&
      new Date(grant.grantStart).getTime() <= timestamp &&
      new Date(grant.grantEnd).getTime() >= timestamp,
  )
}

export function getMaterialRights(material: Material, personId: string): MaterialRight[] {
  if (
    material.ownerId === personId ||
    (material.verificationState === '草稿' && material.createdBy === personId)
  ) {
    return ['查看', '下载', '上传版本']
  }
  const grant = activeGrant(material.id, personId)
  const rights = new Set<MaterialRight>(grant?.rights ?? [])
  if (
    material.accessMode === '阶段成员' &&
    isActiveStageMember(material.projectId, material.stageId, personId)
  ) {
    rights.add('查看')
    rights.add('下载')
  }
  if (rights.has('下载')) rights.add('查看')
  if (rights.has('上传版本')) rights.add('查看')
  return [...rights]
}

export function getMaterialDirectoryEntry(
  material: Material,
  personId: string,
): MaterialDirectoryEntry {
  const canView = getMaterialRights(material, personId).includes('查看')
  const owner = mockDatabase.people.find((person) => person.id === material.ownerId)
  const firstDoc = material.documentIds
    .map((id) => mockDatabase.materialDocuments.find((doc) => doc.id === id))
    .find(Boolean)
  const firstFilename = firstDoc?.versions.find((v) => v.id === firstDoc.currentVersionId)?.filename
  const directoryCategory = material.directoryCategory ?? inferMaterialRootCategory(material.type)
  const businessUsage = material.businessUsage ?? inferMaterialBusinessUsage(material.type)
  const fileFormat = material.fileFormat ?? inferMaterialFileFormat(firstFilename)
  if (!canView) {
    return {
      id: material.id,
      materialNo: material.materialNo,
      name: material.name,
      type: material.type,
      directoryCategory,
      folderId: material.folderId,
      businessUsage,
      fileFormat,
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
    directoryCategory,
    folderId: material.folderId,
    businessUsage,
    fileFormat,
    ownerName: owner?.name ?? '未知人员',
    restricted: false,
    rights: getMaterialRights(material, personId),
    disciplineId: material.disciplineId,
    receivedDate: material.receivedDate,
    direction: material.direction,
    verificationState: material.verificationState,
    currentVersions: material.documentIds
      .map((documentId) => {
        const document = mockDatabase.materialDocuments.find((item) => item.id === documentId)
        const current = document?.versions.find((version) => version.id === document.currentVersionId)
        return current
          ? { documentId, name: document?.name ?? current.filename, number: current.number }
          : undefined
      })
      .filter((item): item is { documentId: string; name: string; number: number } => item !== undefined),
  }
}

export function listMaterialFolders(projectId: string, stageId: string): MaterialFolder[] {
  const existing = mockDatabase.materialFolders.filter(
    (item) => item.projectId === projectId && item.stageId === stageId,
  )
  if (existing.length) return structuredClone(existing)
  const timestamp = now()
  const defaults: MaterialFolder[] = [
    {
      id: makeFolderId('folder-biz-c'),
      projectId,
      stageId,
      rootCategory: '商务',
      name: '合同与委托文件',
      parentId: null,
      createdAt: timestamp,
    },
    {
      id: makeFolderId('folder-design-b'),
      projectId,
      stageId,
      rootCategory: '设计',
      name: '基础资料',
      parentId: null,
      createdAt: timestamp,
    },
    {
      id: makeFolderId('folder-design-o'),
      projectId,
      stageId,
      rootCategory: '设计',
      name: '业主提供资料',
      parentId: null,
      createdAt: timestamp,
    },
  ]
  mockDatabase.materialFolders.push(...defaults)
  return structuredClone(defaults)
}

export function createMaterialFolder(
  projectId: string,
  stageId: string,
  rootCategory: MaterialRootCategory,
  name: string,
  parentId: string | null,
  actorId: string,
): MaterialFolder {
  assertScopeOpen(projectId, stageId)
  if (!isActiveStageMember(projectId, stageId, actorId)) {
    throw new ServiceError('FORBIDDEN', '仅本阶段成员可以维护来源材料子目录。')
  }
  const trimmed = name.trim()
  if (!trimmed || trimmed.length > 60) {
    throw new ServiceError('VALIDATION', '子目录名称必填，且不超过 60 字。')
  }
  const duplicate = mockDatabase.materialFolders.some(
    (item) =>
      item.projectId === projectId &&
      item.stageId === stageId &&
      item.rootCategory === rootCategory &&
      item.parentId === parentId &&
      item.name === trimmed,
  )
  if (duplicate) throw new ServiceError('CONFLICT', '同级目录下已存在相同名称的子目录。')
  const folder: MaterialFolder = {
    id: makeFolderId('folder'),
    projectId,
    stageId,
    rootCategory,
    name: trimmed,
    parentId,
    createdAt: now(),
  }
  mockDatabase.materialFolders.push(folder)
  return structuredClone(folder)
}

export interface AggregatedMaterialItem {
  id: string
  sourceModule: '来源材料' | '跨专业协同' | '任务成果' | '成果交付归档' | '标准表单'
  name: string
  versionNo: string
  disciplineId: string | null
  businessUsage: string
  fileFormat: string
  status: string
  updatedAt: string
  routeTo: string
  summary: string
}

export function listAggregatedMaterials(
  projectId: string,
  stageId: string,
  actorId: string,
): AggregatedMaterialItem[] {
  const items: AggregatedMaterialItem[] = []
  for (const material of mockDatabase.materials.filter(
    (m) => m.projectId === projectId && m.stageId === stageId,
  )) {
    const canView = getMaterialRights(material, actorId).includes('查看')
    const firstDoc = material.documentIds
      .map((docId) => mockDatabase.materialDocuments.find((doc) => doc.id === docId))
      .find(Boolean)
    const curVer = firstDoc?.versions.find((v) => v.id === firstDoc.currentVersionId)
    items.push({
      id: `ref-material-${material.id}`,
      sourceModule: '来源材料',
      name: `${material.materialNo} · ${material.name}`,
      versionNo: curVer ? `V${curVer.number}` : '未上传',
      disciplineId: material.disciplineId,
      businessUsage: material.businessUsage ?? inferMaterialBusinessUsage(material.type),
      fileFormat: material.fileFormat ?? inferMaterialFileFormat(curVer?.filename),
      status: canView ? material.verificationState : '受限',
      updatedAt: material.updatedAt,
      routeTo: `/projects/${projectId}/stages/${stageId}/materials?material=${material.id}`,
      summary: `${material.directoryCategory ?? inferMaterialRootCategory(material.type)}类 · ${material.type}`,
    })
  }
  for (const batch of mockDatabase.handoffBatches.filter(
    (b) => b.projectId === projectId && b.stageId === stageId,
  )) {
    items.push({
      id: `ref-handoff-${batch.id}`,
      sourceModule: '跨专业协同',
      name: batch.title,
      versionNo: batch.versionNo,
      disciplineId: batch.providerDisciplineId,
      businessUsage: '图纸',
      fileFormat: inferMaterialFileFormat(batch.file.filename),
      status: batch.status,
      updatedAt: batch.sentAt ?? batch.createdAt,
      routeTo: `/projects/${projectId}/stages/${stageId}/collaboration?tab=handoffs`,
      summary: `提资批次 #${batch.batchNo} · ${batch.file.filename}`,
    })
  }
  const stageTaskMap = new Map(
    mockDatabase.tasks.filter((t) => t.stageId === stageId).map((t) => [t.id, t]),
  )
  for (const sub of mockDatabase.taskSubmissions) {
    const task = stageTaskMap.get(sub.taskId)
    if (!task) continue
    items.push({
      id: `ref-submission-${sub.id}`,
      sourceModule: '任务成果',
      name: `${task.title}（${sub.purpose}）`,
      versionNo: sub.versionNo,
      disciplineId: task.disciplineId,
      businessUsage: '计算书',
      fileFormat: inferMaterialFileFormat(sub.files[0]?.filename),
      status: task.state,
      updatedAt: sub.submittedAt,
      routeTo: `/projects/${projectId}/stages/${stageId}/tasks/${task.id}?tab=files`,
      summary: `${sub.files.length} 个成果文件 · ${sub.summary}`,
    })
  }
  for (const batch of mockDatabase.deliveryBatches.filter(
    (b) => b.projectId === projectId && b.stageId === stageId,
  )) {
    items.push({
      id: `ref-delivery-${batch.id}`,
      sourceModule: '成果交付归档',
      name: `交付批次 #${batch.batchNo} · ${batch.recipientUnit}`,
      versionNo: `批次#${batch.batchNo}`,
      disciplineId: null,
      businessUsage: '会议审查材料',
      fileFormat: '文档',
      status: batch.status,
      updatedAt: batch.updatedAt,
      routeTo: `/projects/${projectId}/stages/${stageId}/closeout?tab=delivery`,
      summary: `${batch.items.length} 项正式交付成果 · 接收人：${batch.recipientPerson}`,
    })
  }
  for (const draft of mockDatabase.standardFormDrafts.filter(
    (d) => d.projectId === projectId && d.stageId === stageId,
  )) {
    items.push({
      id: `ref-form-${draft.id}`,
      sourceModule: '标准表单',
      name: `标准表单 · 表${draft.formCode}`,
      versionNo: '当前草稿',
      disciplineId: null,
      businessUsage: '会议审查材料',
      fileFormat: '文档',
      status: '可打印',
      updatedAt: draft.updatedAt,
      routeTo: `/projects/${projectId}/stages/${stageId}/forms/${draft.formCode}`,
      summary: '由原业务数据生成的标准表单记录',
    })
  }
  return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}
