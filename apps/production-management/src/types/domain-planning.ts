export type PlanVersionStatus =
  | '草稿'
  | '评审中'
  | '待审批'
  | '退回'
  | '批准待发布'
  | '已发布'

export interface PlanNode {
  id: string
  planVersionId: string
  parentId: string | null
  order: number
  name: string
  disciplineId: string | null
  ownerId: string | null
  scope: string
  startDate: string
  endDate: string
  inputRefs: string
  outputRequirement: string
  predecessorIds: string[]
  handoffDate: string
  isMilestone: boolean
  nodeKind?: 'summary' | 'time-control' | 'milestone' | 'work-package'
  taskType?: '踏勘' | '设计' | '收资' | '提资' | '成果'
  disciplineIds?: string[]
  disciplineOwners?: Record<string, string>
  note: string
  done: boolean
  progress?: number
}

export interface PlanHandoff {
  disciplineId: string
  personId: string
  opinion: string
  confirmedAt: string
}

export interface PlanReview {
  id: string
  round: number
  reviewerId: string
  disciplineId: string | null
  opinion: string
  resolution: string
  status: '待评审' | '待处理' | '已处理'
  createdAt?: string
  resolvedAt?: string
}

export interface PlanApprovalStep {
  id: string
  round: number
  approverId: string
  status: '待审批' | '已同意' | '已退回'
  opinion: string
  processedAt?: string
}

export interface PlanSignInFile {
  id: string
  filename: string
  size: number
  uploadedBy: string
  uploadedAt: string
}

export interface PlanVersion {
  id: string
  projectId: string
  stageId: string
  versionNo: string
  status: PlanVersionStatus
  revision: number
  basedOnVersionId: string | null
  designScheme: string
  reviewScope: string
  riskAssessment: string
  distributionIds: string[]
  handoffs: PlanHandoff[]
  reviews: PlanReview[]
  approvalSteps: PlanApprovalStep[]
  publishedAt?: string
  publishedBy?: string
  signInFiles: PlanSignInFile[]
  snapshotRevision?: number
  workPackageSourceIds?: string[]
  publishedSnapshot?: {
    revision: number
    nodes: PlanNode[]
    designScheme: string
    reviewScope: string
    riskAssessment: string
    distributionIds: string[]
    capturedAt: string
  }
}

export type ProgressReviewStatus = '待专业核对' | '已核对' | '退回'
export type ProgressQualityStatus = '未完成' | '校审中' | '质量通过'

export interface ProgressReport {
  id: string
  projectId: string
  stageId: string
  baselineVersionId: string
  nodeId: string | null
  taskId?: string
  reporterId: string
  reportedProgress: number
  progressEvidence: string
  actualStart?: string
  actualEnd?: string
  forecastStart?: string
  forecastEnd?: string
  qualityStatus: ProgressQualityStatus
  status: ProgressReviewStatus
  reviewerId: string
  reviewNote?: string
  supersedesId?: string
  revision: number
  reportedAt: string
  reviewedAt?: string
}

export type CorrectionStatus = '待办理' | '进行中' | '已完成'

export interface ProgressCorrection {
  id: string
  projectId: string
  stageId: string
  baselineVersionId: string
  nodeId: string
  ownerId: string
  dueDate: string
  action: string
  status: CorrectionStatus
  result: string
  createdBy: string
  createdAt: string
  updatedAt: string
}

export type PlanChangeStatus =
  | '变更核对中'
  | '变更待审批'
  | '变更退回'
  | '批准待发布'
  | '已发布'

export interface PlanChangeItem {
  nodeId: string
  originalStartDate: string
  originalEndDate: string
  proposedStartDate: string
  proposedEndDate: string
  originalHandoffDate: string
  proposedHandoffDate: string
  originalOutputRequirement: string
  proposedOutputRequirement: string
  impactScope: string
  deliverableImpact: string
}

export interface PlanChangeImpactReview {
  id: string
  disciplineId: string
  reviewerId: string
  status: '待核对' | '已核对'
  opinion: string
  reviewedAt?: string
}

export interface PlanChangeApprovalStep {
  id: string
  round: number
  approverId: string
  status: '待审批' | '已同意' | '已退回'
  opinion: string
  processedAt?: string
}

export interface PlanChange {
  id: string
  projectId: string
  stageId: string
  baseVersionId: string
  status: PlanChangeStatus
  reason: string
  items: PlanChangeItem[]
  impactReviews: PlanChangeImpactReview[]
  approvalSteps: PlanChangeApprovalStep[]
  revision: number
  snapshotRevision?: number
  createdBy: string
  createdAt: string
  returnedAt?: string
  publishedAt?: string
  publishedVersionId?: string
}
