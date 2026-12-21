import type {
  EngineeringArchiveInput,
  EnterpriseDeptUserNode,
  EnterpriseUserOption,
  ProjectArchiveInput,
} from '@/services/enterprise-archiving'

export function emptyEngineeringForm(): EngineeringArchiveInput {
  return {
    engineeringName: '',
    engineeringType: '水库工程',
    engineeringSubTypes: [],
    engineeringGrade: '待确定',
    engineeringScale: '待确定',
    constructionNature: '新建',
    location: '',
    ownerName: '',
    ossIds: [],
  }
}

export function emptyProjectForm(engineeringId: string): ProjectArchiveInput {
  return {
    engineeringId,
    projectName: '',
    chiefUserId: '',
    constructionStage: '可行性研究',
    engineeringType: '',
    engineeringSubTypes: [],
    engineeringGrade: '',
    engineeringScale: '',
    constructionNature: '',
    contractNo: '',
    contractAmount: '',
    plannedStartDate: '',
    plannedEndDate: '',
    ossIds: [],
  }
}

export function collectDirectoryUsers(
  users: readonly EnterpriseUserOption[],
  deptUserTree: readonly EnterpriseDeptUserNode[],
): EnterpriseUserOption[] {
  const byId = new Map<string, EnterpriseUserOption>()
  for (const user of users) {
    if (user.userId) byId.set(user.userId, user)
  }
  for (const dept of deptUserTree) {
    for (const user of dept.users) {
      const existing = byId.get(user.userId)
      byId.set(user.userId, {
        userId: user.userId,
        userName: user.userName || existing?.userName || '',
        nickName: user.nickName || existing?.nickName || user.userId,
        deptId: user.deptId || existing?.deptId || dept.deptId,
        deptName: user.deptName || existing?.deptName || dept.deptName,
      })
    }
  }
  return [...byId.values()]
}

export function leaderOptionLabel(user: EnterpriseUserOption) {
  return user.deptName ? `${user.nickName}（${user.deptName}）` : user.nickName
}
