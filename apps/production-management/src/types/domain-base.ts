export type TaskState =
  | '待开始'
  | '设计中'
  | '待校核'
  | '校核中'
  | '校核修改中'
  | '待审查'
  | '审查中'
  | '审查修改中'
  | '已完成'
  | '已终止'

export type DispatchState = '编制中' | '待负荷核对' | '需协调' | '可安排' | '待重核' | '已派工'

export type Role = '设总' | '专业负责人' | '设计主办' | '校核主办' | '审查主办'

export interface Person {
  id: string
  name: string
  department: string
}

export interface Discipline {
  id: string
  name: string
}

export interface ProjectScopeGrant {
  id: string
  personId: string
  scope: '项目' | '阶段'
  stageId?: string
  permissions?: ('项目修改' | '团队任命' | '策划草稿编辑')[]
  basis: string
  active: boolean
}

export interface Project {
  id: string
  code: string
  name: string
  type: string
  subTypes?: string[]
  engineeringGrade?: string
  engineeringScale?: string
  constructionNature?: string
  participatingDisciplineIds?: string[]
  region: string
  basin: string
  owner: string
  contract: string
  leadId: string
  status: '进行中' | '已关闭'
  updatedAt: string
  location?: string
  customerContactName?: string
  customerContactPhone?: string
  projectScope?: string
  managementGoals?: string
  engineeringTraits?: string
  sourceSystem?: string
  sourceRecordId?: string
  engineeringId?: string
  ossId?: string
  stageIds: string[]
  currentStageId: string
  accessible: boolean
  scopeGrants?: ProjectScopeGrant[]
  description: string
}

export interface Milestone {
  id: string
  title: string
  date: string
  done: boolean
}

export interface Stage {
  id: string
  projectId: string
  name: string
  status: '进行中' | '未开始' | '已关闭'
  start: string
  end: string
  approvedHours: number
}

export interface WorkflowFile {
  id: string
  filename: string
  versionNo: string
  size: number
  uploadedBy: string
  uploadedAt: string
  changeNote: string
}
