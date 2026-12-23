import type {
  PmProjectRoleCandidateVo,
  PmProjectSpecialtyVo,
  PmProjectTeamVo,
  PmSpecialtyVo,
} from '@swhi/api-client/legacy/enterprise-pm'
import { enterpriseApi } from '@/integration/enterprise-api'
import { mapSysUserVosToOptions, toIdString, type EnterpriseUserOption } from './enterprise-archiving'
import { requiredId } from './enterprise-project-operations'

export const TEAM_ROLE_TYPES = ['设计', '校核', '审查'] as const
export type TeamRoleType = (typeof TEAM_ROLE_TYPES)[number]

export interface SpecialtyOption {
  value: string
  label: string
}

export interface TeamSpecialtyItem {
  specialtyValue: string
  leadUserId: string
}

function asList<T>(value: readonly T[] | null | undefined): T[] {
  return Array.isArray(value) ? [...value] : []
}

export function mapSpecialtyOptions(rows: readonly PmSpecialtyVo[] | null | undefined): SpecialtyOption[] {
  return asList(rows)
    .map((row) => {
      const value = toIdString(row.dictValue)
      if (!value) return null
      return { value, label: row.dictLabel?.trim() || value }
    })
    .filter((item): item is SpecialtyOption => item !== null)
}

export async function loadSpecialtyOptions() {
  return mapSpecialtyOptions(await enterpriseApi.pm.specialty.list())
}

export async function loadCurrentTeam(pmProjectId: string): Promise<PmProjectTeamVo> {
  const data = await enterpriseApi.pm.projectSpecialty.current({ pmProjectId: requiredId(pmProjectId) })
  return data ?? { pmProjectId, specialties: [] }
}

export async function loadTeamHistory(pmProjectId: string): Promise<PmProjectSpecialtyVo[]> {
  return asList(await enterpriseApi.pm.projectSpecialty.history({ pmProjectId: requiredId(pmProjectId) }))
}

export async function saveProjectTeam(pmProjectId: string, items: TeamSpecialtyItem[]) {
  const projectId = requiredId(pmProjectId)
  const normalized = items.map((item) => ({
    specialtyValue: requiredId(item.specialtyValue),
    leadUserId: requiredId(item.leadUserId),
  }))
  if (!normalized.length) throw new Error('请至少选择一个专业并指定负责人。')
  if (new Set(normalized.map((item) => item.specialtyValue)).size !== normalized.length) {
    throw new Error('每个专业只能指定一名负责人。')
  }
  return enterpriseApi.pm.projectSpecialty.save({ pmProjectId: projectId, items: normalized })
}

export async function loadRoleCandidates(pmProjectId: string): Promise<PmProjectRoleCandidateVo[]> {
  return asList(await enterpriseApi.pm.projectRoleCandidate.list({ pmProjectId: requiredId(pmProjectId) }))
}

export async function saveRoleCandidate(input: {
  pmProjectId: string
  specialtyValue: string
  roleType: string
  userId: string
  dutyDesc?: string
  qualificationNo?: string
  validUntil?: string
}) {
  if (!TEAM_ROLE_TYPES.includes(input.roleType as TeamRoleType)) {
    throw new Error('岗位只能是设计、校核或审查。')
  }
  return enterpriseApi.pm.projectRoleCandidate.save({
    pmProjectId: requiredId(input.pmProjectId),
    specialtyValue: requiredId(input.specialtyValue),
    roleType: input.roleType,
    userId: requiredId(input.userId),
    ...(input.dutyDesc?.trim() ? { dutyDesc: input.dutyDesc.trim() } : {}),
    ...(input.qualificationNo?.trim() ? { qualificationNo: input.qualificationNo.trim() } : {}),
    ...(input.validUntil?.trim() ? { validUntil: input.validUntil.trim() } : {}),
  })
}

export async function deleteRoleCandidate(pmProjectId: string, id: string) {
  await enterpriseApi.pm.projectRoleCandidate.delete({
    pmProjectId: requiredId(pmProjectId),
    id: requiredId(id),
  })
}

export async function loadTeamUsers(): Promise<EnterpriseUserOption[]> {
  const page = await enterpriseApi.system.user.list({
    pageQuery: { pageNum: 1, pageSize: 200 },
    user: { nickName: '', phonenumber: '', userName: '' },
  })
  return mapSysUserVosToOptions(page.rows)
}

export function specialtyLabelOf(
  specialtyValue: string,
  options: readonly SpecialtyOption[],
  fallback?: string,
) {
  return options.find((item) => item.value === specialtyValue)?.label || fallback || specialtyValue
}
