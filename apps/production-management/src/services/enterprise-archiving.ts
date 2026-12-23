import type {
  PmEngineeringBo,
  PmEngineeringVo,
  PmProjectBo,
  PmProjectVo,
} from '@swhi/api-client/legacy/enterprise-pm'
import type {
  SysDeptAndUserVo,
  SysDictDataVo,
  SysUserVo,
} from '@swhi/api-client/legacy/enterprise-system'
import type { SysOssUploadVo, SysOssVo } from '@swhi/api-client/legacy/enterprise-resource'
import { enterpriseApi } from '@/integration/enterprise-api'
import { mockDatabase } from '@/services/production'
import {
  CONSTRUCTION_NATURES,
  CONSTRUCTION_STAGES,
  ENGINEERING_GRADES,
  ENGINEERING_SCALES,
  ENGINEERING_TYPES, keepEnterpriseScaleDictOption,
} from '@/types/dictionaries'
import type { Project, Stage } from '@/types/domain'

export const ENTERPRISE_DICT_TYPES = {
  specialty: 'pm_specialty',
  designStage: 'pm_design_stage',
  engineeringType: 'pm_engineering_type',
  engineeringGrade: 'pm_engineering_grade',
  engineeringScale: 'pm_engineering_scale',
  constructionNature: 'pm_construction_nature',
} as const

export type EnterpriseDictKey = keyof typeof ENTERPRISE_DICT_TYPES

export interface EngineeringArchiveRecord {
  id: string
  engineeringCode: string
  engineeringName: string
  engineeringType: string
  engineeringTypeName: string
  engineeringSubTypes: string[]
  engineeringGrade: string
  engineeringScale: string
  constructionNature: string
  location: string
  ownerName: string
  longitude?: number
  latitude?: number
  ossIds: string[]
  projectCount: string
  createTime: string
  updateTime: string
}

export interface EngineeringArchiveInput {
  engineeringName: string
  engineeringType: string
  engineeringSubTypes?: string[]
  engineeringGrade?: string
  engineeringScale?: string
  constructionNature?: string
  location?: string
  ownerName?: string
  longitude?: number
  latitude?: number
  ossIds?: string[]
}

export interface ProjectArchiveRecord {
  id: string
  engineeringId: string
  engineeringCode: string
  engineeringName: string
  projectCode: string
  projectName: string
  chiefUserId: string
  chiefUserName: string
  constructionStage: string
  engineeringType: string
  engineeringTypeName: string
  engineeringSubTypes: string[]
  engineeringGrade: string
  engineeringScale: string
  constructionNature: string
  contractNo: string
  contractAmount: string
  plannedStartDate: string
  plannedEndDate: string
  approvalBasis: string
  workContent: string
  resourceDivision: string
  technicalRequirement: string
  timeRequirement: string
  safetyRequirement: string
  otherMatters: string
  location: string
  ownerName: string
  longitude?: number
  latitude?: number
  ossIds: string[]
  createTime: string
  updateTime: string
}

export interface ProjectArchiveInput {
  engineeringId: string
  projectName: string
  chiefUserId?: string
  constructionStage: string
  engineeringType?: string
  engineeringSubTypes?: string[]
  engineeringGrade?: string
  engineeringScale?: string
  constructionNature?: string
  contractNo?: string
  contractAmount?: string
  plannedStartDate?: string
  plannedEndDate?: string
  longitude?: number
  latitude?: number
  ossIds?: string[]
}

export interface EnterpriseDictOption {
  dictCode: string
  dictType: string
  value: string
  label: string
  sort: number
  isDefault: boolean
  remark?: string
}

export interface EnterpriseUserOption {
  userId: string
  userName: string
  nickName: string
  deptId: string
  deptName: string
}

export interface EnterpriseDeptUserNode {
  deptId: string
  parentId: string
  deptName: string
  deptCode: string
  users: EnterpriseUserOption[]
}

export interface EnterpriseAttachment {
  ossId: string
  originalName: string
  fileName: string
  fileSuffix: string
  fileSize: string
  url: string
  downloadUrl: string
  createByName?: string
  createTime?: string
}

/**
 * Losslessly normalizes a RuoYi `int64` / Snowflake ID value to a trimmed decimal string.
 * Preserves 19-digit Snowflake strings untouched while safely converting safe-range JSON
 * integers (e.g. built-in `userId: 1`, `deptId: 100`) that backend `json-int64` leaves as numbers.
 */
export function toIdString(value: string | number | null | undefined): string {
  if (value == null) return ''
  return String(value).trim()
}

/** Enterprise RuoYi `ossId` values are decimal strings, including 19-digit Snowflakes. */
export function isEnterpriseOssId(value?: string | number | null): boolean {
  return /^[0-9]+$/.test(toIdString(value))
}

export function collectEnterpriseOssIds(
  items: readonly { ossId?: string | null }[],
): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of items) {
    const ossId = toIdString(item.ossId)
    if (isEnterpriseOssId(ossId) && !seen.has(ossId)) {
      seen.add(ossId)
      result.push(ossId)
    }
  }
  return result
}

/**
 * Splits a comma-separated RuoYi `ossId` value into lossless decimal string IDs.
 * Never coerces Snowflake 64-bit IDs to JS numbers.
 */
export function parseOssIdList(raw?: string | number | null): string[] {
  const normalized = toIdString(raw)
  if (!normalized) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const part of normalized.split(',')) {
    const trimmed = part.trim()
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed)
      result.push(trimmed)
    }
  }
  return result
}

export function joinOssIdList(ossIds?: readonly (string | number)[]): string | undefined {
  if (!ossIds || ossIds.length === 0) return undefined
  const normalized = [...new Set(ossIds.map((id) => toIdString(id)).filter(isEnterpriseOssId))]
  return normalized.length > 0 ? normalized.join(',') : undefined
}

export function parseCommaList(raw?: string | null): string[] {
  if (!raw) return []
  return [...new Set(raw.split(',').map((item) => item.trim()).filter(Boolean))]
}

export function joinCommaList(values?: readonly string[]): string | undefined {
  if (!values || values.length === 0) return undefined
  const normalized = [...new Set(values.map((item) => item.trim()).filter(Boolean))]
  return normalized.length > 0 ? normalized.join(',') : undefined
}

export function resolveEngineeringTypeLabel(typeCodeOrLabel?: string): string {
  const raw = typeCodeOrLabel?.trim() ?? ''
  if (!raw) return ''
  const matched = ENGINEERING_TYPES.find((item) => item.code === raw || item.label === raw)
  return matched ? matched.label : raw
}

export function mapEngineeringVoToRecord(vo: PmEngineeringVo): EngineeringArchiveRecord {
  const engineeringType = vo.engineeringType?.trim() ?? ''
  const engineeringTypeName =
    vo.engineeringTypeName?.trim() || resolveEngineeringTypeLabel(engineeringType)
  return {
    id: toIdString(vo.id),
    engineeringCode: vo.engineeringCode ?? '',
    engineeringName: vo.engineeringName ?? '',
    engineeringType,
    engineeringTypeName,
    engineeringSubTypes: parseCommaList(vo.engineeringSubTypes),
    engineeringGrade: vo.engineeringGrade ?? '',
    engineeringScale: vo.engineeringScale ?? '',
    constructionNature: vo.constructionNature ?? '',
    location: vo.location ?? '',
    ownerName: vo.ownerName ?? '',
    ...(typeof vo.longitude === 'number' ? { longitude: vo.longitude } : {}),
    ...(typeof vo.latitude === 'number' ? { latitude: vo.latitude } : {}),
    ossIds: parseOssIdList(vo.ossId),
    projectCount: toIdString(vo.projectCount) || '0',
    createTime: vo.createTime ?? '',
    updateTime: vo.updateTime ?? vo.createTime ?? '',
  }
}

export function mapEngineeringFormToBo(
  input: EngineeringArchiveInput,
  existingId?: string | number,
): PmEngineeringBo {
  const normalizedId = toIdString(existingId)
  const normalizedType = input.engineeringType.trim()
  const isMultiType = normalizedType === '90' || normalizedType === '多类型组合'
  const ossId = joinOssIdList(input.ossIds)
  return {
    ...(normalizedId ? { id: normalizedId } : {}),
    engineeringName: input.engineeringName.trim(),
    engineeringType: normalizedType,
    ...(isMultiType ? { engineeringSubTypes: joinCommaList(input.engineeringSubTypes) } : {}),
    ...(input.engineeringGrade?.trim() ? { engineeringGrade: input.engineeringGrade.trim() } : {}),
    ...(input.engineeringScale?.trim() ? { engineeringScale: input.engineeringScale.trim() } : {}),
    ...(input.constructionNature?.trim()
      ? { constructionNature: input.constructionNature.trim() }
      : {}),
    ...(input.location?.trim() ? { location: input.location.trim() } : {}),
    ...(input.ownerName?.trim() ? { ownerName: input.ownerName.trim() } : {}),
    ...(typeof input.longitude === 'number' && Number.isFinite(input.longitude)
      ? { longitude: input.longitude }
      : {}),
    ...(typeof input.latitude === 'number' && Number.isFinite(input.latitude)
      ? { latitude: input.latitude }
      : {}),
    ...(ossId ? { ossId } : {}),
  }
}

export function mapProjectVoToRecord(vo: PmProjectVo): ProjectArchiveRecord {
  const engineeringType = vo.engineeringType?.trim() ?? ''
  const engineeringTypeName =
    vo.engineeringTypeName?.trim() || resolveEngineeringTypeLabel(engineeringType)
  const stage = vo.constructionStage?.trim() || vo.designStage?.trim() || ''

  return {
    id: toIdString(vo.id),
    engineeringId: toIdString(vo.engineeringId),
    engineeringCode: vo.engineeringCode ?? '',
    engineeringName: vo.engineeringName ?? '',
    projectCode: vo.projectCode ?? '',
    projectName: vo.projectName ?? '',
    chiefUserId: toIdString(vo.chiefUserId),
    chiefUserName: vo.chiefUserName ?? '',
    constructionStage: stage,
    engineeringType,
    engineeringTypeName,
    engineeringSubTypes: parseCommaList(vo.engineeringSubTypes),
    engineeringGrade: vo.engineeringGrade ?? '',
    engineeringScale: vo.engineeringScale ?? '',
    constructionNature: vo.constructionNature ?? '',
    contractNo: vo.contractNo ?? '',
    contractAmount: toIdString(vo.contractAmount),
    plannedStartDate: vo.plannedStartDate ?? '',
    plannedEndDate: vo.plannedEndDate ?? '',
    approvalBasis: vo.approvalBasis ?? '',
    workContent: vo.workContent ?? '',
    resourceDivision: vo.resourceDivision ?? '',
    technicalRequirement: vo.technicalRequirement ?? '',
    timeRequirement: vo.timeRequirement ?? '',
    safetyRequirement: vo.safetyRequirement ?? '',
    otherMatters: vo.otherMatters ?? '',
    location: vo.location ?? '',
    ownerName: vo.ownerName ?? '',
    ...(typeof vo.longitude === 'number' ? { longitude: vo.longitude } : {}),
    ...(typeof vo.latitude === 'number' ? { latitude: vo.latitude } : {}),
    ossIds: parseOssIdList(vo.ossId),
    createTime: vo.createTime ?? '',
    updateTime: vo.updateTime ?? vo.createTime ?? '',
  }
}

export function mapProjectFormToBo(
  input: ProjectArchiveInput,
  existingId?: string | number,
): PmProjectBo {
  const normalizedId = toIdString(existingId)
  const engineeringId = toIdString(input.engineeringId)
  const chiefUserId = toIdString(input.chiefUserId)
  const normalizedType = input.engineeringType?.trim()
  const isMultiType = normalizedType === '90' || normalizedType === '多类型组合'
  const stage = input.constructionStage.trim()
  const ossId = joinOssIdList(input.ossIds)
  const contractAmountText = toIdString(input.contractAmount)
  const parsedAmount = contractAmountText !== '' ? Number(contractAmountText) : undefined

  return {
    ...(normalizedId ? { id: normalizedId } : {}),
    engineeringId,
    projectName: input.projectName.trim(),
    ...(chiefUserId ? { chiefUserId } : {}),
    ...(stage ? { constructionStage: stage, designStage: stage } : {}),
    ...(normalizedType ? { engineeringType: normalizedType } : {}),
    ...(isMultiType ? { engineeringSubTypes: joinCommaList(input.engineeringSubTypes) } : {}),
    ...(input.engineeringGrade?.trim() ? { engineeringGrade: input.engineeringGrade.trim() } : {}),
    ...(input.engineeringScale?.trim() ? { engineeringScale: input.engineeringScale.trim() } : {}),
    ...(input.constructionNature?.trim()
      ? { constructionNature: input.constructionNature.trim() }
      : {}),
    ...(input.contractNo?.trim() ? { contractNo: input.contractNo.trim() } : {}),
    ...(typeof parsedAmount === 'number' && Number.isFinite(parsedAmount)
      ? { contractAmount: parsedAmount }
      : {}),
    ...(input.plannedStartDate?.trim() ? { plannedStartDate: input.plannedStartDate.trim() } : {}),
    ...(input.plannedEndDate?.trim() ? { plannedEndDate: input.plannedEndDate.trim() } : {}),
    ...(typeof input.longitude === 'number' && Number.isFinite(input.longitude)
      ? { longitude: input.longitude }
      : {}),
    ...(typeof input.latitude === 'number' && Number.isFinite(input.latitude)
      ? { latitude: input.latitude }
      : {}),
    ...(ossId ? { ossId } : {}),
  }
}

/**
 * Maps a real enterprise `PmProjectVo` to Production Management's existing `Project` & `Stage` view models
 * while preserving exact 19-digit Snowflake string IDs.
 */
export function mapEnterpriseProjectToDomainView(vo: PmProjectVo): {
  project: Project
  stage: Stage
} {
  const record = mapProjectVoToRecord(vo)
  const stageId = `${record.id}-stage-current`
  const stage: Stage = {
    id: stageId,
    projectId: record.id,
    name: record.constructionStage || '可行性研究',
    status: '进行中',
    start: record.plannedStartDate,
    end: record.plannedEndDate,
    approvedHours: 0,
  }
  const project: Project = {
    id: record.id,
    code: record.projectCode || record.engineeringCode,
    name: record.projectName,
    type: record.engineeringTypeName || record.engineeringType || '其他涉水工程',
    ...(record.engineeringSubTypes.length > 0 ? { subTypes: record.engineeringSubTypes } : {}),
    ...(record.engineeringGrade ? { engineeringGrade: record.engineeringGrade } : {}),
    ...(record.engineeringScale ? { engineeringScale: record.engineeringScale } : {}),
    ...(record.constructionNature ? { constructionNature: record.constructionNature } : {}),
    region: record.location,
    basin: '',
    owner: record.ownerName,
    contract: record.contractNo,
    leadId: record.chiefUserId,
    status: '进行中',
    updatedAt: record.updateTime || new Date().toISOString(),
    location: record.location,
    sourceSystem: 'enterprise-pm',
    sourceRecordId: record.id,
    engineeringId: record.engineeringId,
    ossId: joinOssIdList(record.ossIds),
    stageIds: [stageId],
    currentStageId: stageId,
    accessible: true,
    description: record.engineeringName
      ? `所属工程：${record.engineeringName}${record.engineeringCode ? `（${record.engineeringCode}）` : ''}`
      : record.projectName,
  }
  return { project, stage }
}

export function mapDictDataVosToOptions(
  dictType: string,
  items?: readonly SysDictDataVo[],
): EnterpriseDictOption[] {
  if (!items || items.length === 0) return []
  return items
    .filter((item) => Boolean(toIdString(item.dictValue) || toIdString(item.dictLabel)) && (dictType !== ENTERPRISE_DICT_TYPES.engineeringScale || keepEnterpriseScaleDictOption(toIdString(item.dictValue ?? item.dictLabel), toIdString(item.dictLabel ?? item.dictValue))))
    .map((item, index) => ({
      dictCode: toIdString(item.dictCode) || `${dictType}-${index}`,
      dictType: item.dictType ?? dictType,
      value: toIdString(item.dictValue ?? item.dictLabel),
      label: toIdString(item.dictLabel ?? item.dictValue),
      sort: typeof item.dictSort === 'number' ? item.dictSort : index,
      isDefault: item.isDefault === 'Y',
      ...(item.remark ? { remark: item.remark } : {}),
    }))
    .sort((a, b) => a.sort - b.sort)
}

export function mapSysUserVosToOptions(rows?: readonly SysUserVo[]): EnterpriseUserOption[] {
  if (!rows || rows.length === 0) return []
  return rows
    .map((row) => {
      const userId = toIdString(row.userId)
      if (!userId) return null
      return {
        userId,
        userName: row.userName ?? '',
        nickName: row.nickName ?? row.userName ?? userId,
        deptId: toIdString(row.deptId ?? row.dept?.deptId),
        deptName: row.deptName ?? row.dept?.deptName ?? '',
      }
    })
    .filter((item): item is EnterpriseUserOption => item !== null)
}

export function mapDeptAndUserTreeVos(
  items?: readonly SysDeptAndUserVo[],
): EnterpriseDeptUserNode[] {
  if (!items || items.length === 0) return []
  return items
    .map((dept) => {
      const deptId = toIdString(dept.deptId)
      if (!deptId) return null
      const users: EnterpriseUserOption[] = (dept.userVos ?? [])
        .map((u) => {
          const userId = toIdString(u.userId)
          if (!userId) return null
          return {
            userId,
            userName: u.userName ?? '',
            nickName: u.nickName ?? u.userName ?? userId,
            deptId,
            deptName: dept.deptName ?? '',
          }
        })
        .filter((item): item is EnterpriseUserOption => item !== null)
      return {
        deptId,
        parentId: toIdString(dept.parentId) || '0',
        deptName: dept.deptName ?? dept.abbreviate ?? deptId,
        deptCode: dept.deptCode ?? '',
        users,
      }
    })
    .filter((item): item is EnterpriseDeptUserNode => item !== null)
}

export function mapSysOssVoToAttachment(vo: SysOssVo): EnterpriseAttachment {
  const ossId = toIdString(vo.ossId)
  const originalName = vo.originalName || vo.fileName || ossId
  return {
    ossId,
    originalName,
    fileName: vo.fileName ?? originalName,
    fileSuffix: vo.fileSuffix ?? '',
    fileSize: toIdString(vo.fileSize),
    url: vo.url ?? '',
    downloadUrl: ossId ? enterpriseApi.resource.getDownloadUrl(ossId) : '',
    ...(vo.createByName ? { createByName: vo.createByName } : {}),
    ...(vo.createTime ? { createTime: vo.createTime } : {}),
  }
}

export function mapSysOssUploadVoToAttachment(
  vo: SysOssUploadVo,
  fallbackOriginalName?: string,
): EnterpriseAttachment {
  const ossId = toIdString(vo.ossId)
  const name = fallbackOriginalName?.trim() || vo.fileName || ossId
  const dotIdx = name.lastIndexOf('.')
  const suffix = dotIdx >= 0 ? name.slice(dotIdx) : ''
  return {
    ossId,
    originalName: name,
    fileName: vo.fileName ?? name,
    fileSuffix: suffix,
    fileSize: toIdString(vo.fileSize),
    url: vo.url ?? '',
    downloadUrl: ossId ? enterpriseApi.resource.getDownloadUrl(ossId) : '',
  }
}

export function buildFallbackDictionaries(): Record<string, EnterpriseDictOption[]> {
  return {
    [ENTERPRISE_DICT_TYPES.engineeringType]: ENGINEERING_TYPES.map((item, idx) => ({
      dictCode: `fallback-type-${item.code}`,
      dictType: ENTERPRISE_DICT_TYPES.engineeringType,
      value: item.label,
      label: `${item.code} ${item.label}`,
      sort: idx + 1,
      isDefault: idx === 0,
    })),
    [ENTERPRISE_DICT_TYPES.engineeringGrade]: ENGINEERING_GRADES.map((label, idx) => ({
      dictCode: `fallback-grade-${idx}`,
      dictType: ENTERPRISE_DICT_TYPES.engineeringGrade,
      value: label,
      label,
      sort: idx + 1,
      isDefault: label === '待确定',
    })),
    [ENTERPRISE_DICT_TYPES.engineeringScale]: ENGINEERING_SCALES.map((label, idx) => ({
      dictCode: `fallback-scale-${idx}`,
      dictType: ENTERPRISE_DICT_TYPES.engineeringScale,
      value: label,
      label,
      sort: idx + 1,
      isDefault: false,
    })),
    [ENTERPRISE_DICT_TYPES.constructionNature]: CONSTRUCTION_NATURES.map((label, idx) => ({
      dictCode: `fallback-nature-${idx}`,
      dictType: ENTERPRISE_DICT_TYPES.constructionNature,
      value: label,
      label,
      sort: idx + 1,
      isDefault: idx === 0,
    })),
    [ENTERPRISE_DICT_TYPES.designStage]: CONSTRUCTION_STAGES.map((label, idx) => ({
      dictCode: `fallback-stage-${idx}`,
      dictType: ENTERPRISE_DICT_TYPES.designStage,
      value: label,
      label,
      sort: idx + 1,
      isDefault: label === '可行性研究',
    })),
    [ENTERPRISE_DICT_TYPES.specialty]: mockDatabase.disciplines.map((item, idx) => ({
      dictCode: `fallback-spec-${item.id}`,
      dictType: ENTERPRISE_DICT_TYPES.specialty,
      value: item.id,
      label: item.name,
      sort: idx + 1,
      isDefault: false,
    })),
  }
}

export function buildFallbackUsersAndDeptTree(): {
  users: EnterpriseUserOption[]
  deptUserTree: EnterpriseDeptUserNode[]
} {
  const deptMap = new Map<string, EnterpriseDeptUserNode>()
  const users: EnterpriseUserOption[] = mockDatabase.people.map((person, index) => {
    const deptName = person.department || '设计院'
    const deptId = `fallback-dept-${deptName}`
    const user: EnterpriseUserOption = {
      userId: person.id,
      userName: person.id,
      nickName: person.name,
      deptId,
      deptName,
    }
    const existing = deptMap.get(deptId)
    if (existing) {
      existing.users.push(user)
    } else {
      deptMap.set(deptId, {
        deptId,
        parentId: '0',
        deptName,
        deptCode: `D${String(index + 1).padStart(2, '0')}`,
        users: [user],
      })
    }
    return user
  })
  return {
    users,
    deptUserTree: [...deptMap.values()],
  }
}

export function buildFallbackArchivingRecords(): {
  engineerings: EngineeringArchiveRecord[]
  projects: ProjectArchiveRecord[]
} {
  const engineerings: EngineeringArchiveRecord[] = mockDatabase.projects
    .filter((p) => p.accessible)
    .map((p) => ({
      id: `mock-eng-${p.id}`,
      engineeringCode: p.code,
      engineeringName: p.name,
      engineeringType: p.type,
      engineeringTypeName: p.type,
      engineeringSubTypes: p.subTypes ?? [],
      engineeringGrade: p.engineeringGrade ?? '待确定',
      engineeringScale: p.engineeringScale ?? '待确定',
      constructionNature: p.constructionNature ?? '新建',
      location: p.location ?? p.region,
      ownerName: p.owner,
      ossIds: parseOssIdList(p.ossId),
      projectCount: '1',
      createTime: p.updatedAt,
      updateTime: p.updatedAt,
    }))

  const projects: ProjectArchiveRecord[] = mockDatabase.projects
    .filter((p) => p.accessible)
    .map((p) => {
      const stage = mockDatabase.stages.find((s) => s.id === p.currentStageId)
      const lead = mockDatabase.people.find((person) => person.id === p.leadId)
      return {
        id: p.id,
        engineeringId: `mock-eng-${p.id}`,
        engineeringCode: p.code,
        engineeringName: p.name,
        projectCode: p.code,
        projectName: p.name,
        chiefUserId: p.leadId,
        chiefUserName: lead?.name ?? '',
        constructionStage: stage?.name ?? '初步设计',
        engineeringType: p.type,
        engineeringTypeName: p.type,
        engineeringSubTypes: p.subTypes ?? [],
        engineeringGrade: p.engineeringGrade ?? '待确定',
        engineeringScale: p.engineeringScale ?? '待确定',
        constructionNature: p.constructionNature ?? '新建',
        contractNo: p.contract,
        contractAmount: '',
        plannedStartDate: stage?.start ?? '',
        plannedEndDate: stage?.end ?? '',
        approvalBasis: '',
        workContent: '',
        resourceDivision: '',
        technicalRequirement: '',
        timeRequirement: '',
        safetyRequirement: '',
        otherMatters: '',
        location: p.location ?? p.region,
        ownerName: p.owner,
        ossIds: parseOssIdList(p.ossId),
        createTime: p.updatedAt,
        updateTime: p.updatedAt,
      }
    })

  return { engineerings, projects }
}
