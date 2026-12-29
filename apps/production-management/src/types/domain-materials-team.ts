export type ApplicationStatus = '草稿' | '待审批' | '退回' | '待建档' | '已建档'
export type ApprovalStepStatus = '待处理' | '已同意' | '已退回' | '已取消'

export interface ContractReference {
  id: string
  code: string
  owner: string
  name: string
  checked: boolean
  approvalChainPersonIds: string[]
  archiveActorId: string
}

export interface ApprovalStep {
  id: string
  round: number
  order: number
  approverId: string
  state: ApprovalStepStatus
  opinion: string
  processedAt?: string
}

export interface ApplicationSubmissionSnapshot {
  id: string
  round: number
  revision: number
  content: string
  submittedAt: string
}

export interface ProjectApplication {
  id: string
  applicationNo: string
  contractId: string
  contractSnapshot: string
  projectName: string
  projectType: string
  projectSubTypes?: string[]
  engineeringGrade?: string
  engineeringScale?: string
  constructionNature?: string
  stageName: string
  leadId: string
  planStart: string
  planEnd: string
  basis: string
  workContent: string
  resources: string
  technicalRequirements: string
  timeRequirements: string
  safetyPoints: string
  otherMatters: string
  distributionIds: string[]
  majorDecisionApplicable: boolean | null
  majorDecisionReference: string
  relatedMaterialIds: string[]
  applicantId: string
  status: ApplicationStatus
  revision: number
  approvalSteps: ApprovalStep[]
  submissionSnapshots: ApplicationSubmissionSnapshot[]
  withdrawalHistory: { round: number; actorId: string; withdrawnAt: string }[]
  submittedSnapshot?: string
  archiveActorId?: string
  projectId?: string
  archiveCode?: string
  createdAt: string
  updatedAt: string
}

export type MaterialType =
  | '中标通知'
  | '合同文件'
  | '委托文件'
  | '批复文件'
  | '基础资料'
  | '其他'
export type MaterialVerificationState = '草稿' | '待核对' | '已核对' | '待补充'
export type MaterialRight = '查看' | '下载' | '上传版本'
export type MaterialAccessMode = '指定人员' | '阶段成员'
export type MaterialRequestStatus = '待审批' | '已通过' | '已驳回' | '已撤回'

export interface DocumentVersion {
  id: string
  number: number
  filename: string
  changeNote: string
  uploadedBy: string
  uploadedAt: string
  size: number
  mediaType: string
  hasContent?: boolean
}

export interface MaterialDocument {
  id: string
  materialId: string
  name: string
  currentVersionId: string
  versions: DocumentVersion[]
}

export interface MaterialGrant {
  id: string
  materialId: string
  personId: string
  rights: MaterialRight[]
  grantStart: string
  grantEnd: string
  revokedAt?: string
  revokeReason?: string
}

export interface MaterialAccessRequest {
  id: string
  materialId: string
  applicantId: string
  approverId: string
  rights: MaterialRight[]
  reason: string
  status: MaterialRequestStatus
  decisionNote?: string
  createdAt: string
  processedAt?: string
}

export interface MaterialVerification {
  id: string
  materialId: string
  verifierId: string
  result: '合格' | '不合格'
  disposition: '退回' | '待补充' | '其他'
  content: string
  documentVersionIds: string[]
  peopleIds: string[]
  createdAt: string
  supersedesId?: string
}

export interface MaterialFolder {
  id: string
  projectId: string
  stageId: string
  rootCategory: '商务' | '设计'
  name: string
  parentId: string | null
  createdAt: string
}

export interface Material {
  id: string
  projectId: string
  stageId: string
  materialNo: string
  name: string
  type: MaterialType
  directoryCategory?: '商务' | '设计'
  folderId?: string
  businessUsage?: string
  fileFormat?: string
  disciplineId: string | null
  receivedDate: string
  direction: '接收' | '发出'
  transferMethod: string
  sender: string
  receiver: string
  providerUnit: string
  providerDate: string
  ownerId: string
  createdBy?: string
  accessMode: MaterialAccessMode
  verificationState: MaterialVerificationState
  verificationContent: string
  verificationConclusion: string
  note: string
  documentIds: string[]
  revision: number
  createdAt: string
  updatedAt: string
}

export interface ContractMaterialReference {
  contractId: string
  materialId: string
}

export type TeamRole = '专业负责人' | '设计' | '校核' | '审查' | '资料'

export interface TeamAppointment {
  id: string
  projectId: string
  stageId: string
  disciplineId: string
  personId: string
  role: TeamRole
  responsibility: string
  effectiveFrom: string
  effectiveTo?: string
  active: boolean
  qualificationId?: string
  qualificationRef?: string
  commitmentNote?: string
}

export interface PersonQualification {
  id: string
  personId: string
  role: '校核' | '审查'
  reference: string
  validFrom: string
  validTo: string
}
