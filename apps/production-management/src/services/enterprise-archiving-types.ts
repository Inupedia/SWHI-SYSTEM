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
 */
export function toIdString(value: string | number | null | undefined): string {
  if (value == null) return ''
  return String(value).trim()
}

/** Enterprise RuoYi `ossId` values are decimal strings, including 19-digit Snowflakes. */
export function isEnterpriseOssId(value?: string | number | null): boolean {
  return /^[0-9]+$/.test(toIdString(value))
}

/**
 * Splits a comma-separated RuoYi `ossId` value into lossless decimal string IDs.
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
