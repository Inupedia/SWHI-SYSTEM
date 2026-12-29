import { mockDatabase } from '@/services/production'
import {
  CONSTRUCTION_NATURES,
  CONSTRUCTION_STAGES,
  ENGINEERING_GRADES,
  ENGINEERING_SCALES,
  ENGINEERING_TYPES,
} from '@/types/dictionaries'
import {
  ENTERPRISE_DICT_TYPES,
  parseOssIdList,
  type EngineeringArchiveRecord,
  type EnterpriseDeptUserNode,
  type EnterpriseDictOption,
  type EnterpriseUserOption,
  type ProjectArchiveRecord,
} from './enterprise-archiving-types'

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
