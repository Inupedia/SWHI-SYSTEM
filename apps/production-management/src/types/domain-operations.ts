import type { WorkflowFile } from './domain-base'

export type WorkCategory = '设计' | '校核' | '审查' | '外业' | '协调' | '其他'
export type HourBatchStatus =
  | '待专业核对'
  | '核对退回'
  | '待正式审批'
  | '审批退回'
  | '更正草稿'
  | '已审批'
  | '已更正'
  | '已撤回'

export interface ActualHourEntry {
  id: string
  personId: string
  projectId: string
  stageId: string
  taskId: string
  disciplineId: string
  workDate: string
  workCategory: WorkCategory
  hours: number
  content: string
  batchId?: string
  createdAt: string
  updatedAt: string
}

export type HourEntrySnapshot = Omit<ActualHourEntry, 'batchId'>

export interface HourBatchRevision {
  revision: number
  reason: string
  savedAt: string
  lines: HourEntrySnapshot[]
}

export interface ActualHourBatch {
  id: string
  submitterId: string
  projectId: string
  stageId: string
  disciplineId: string
  verifierId: string
  approverId: string
  periodStart: string
  periodEnd: string
  lineIds: string[]
  totalHours: number
  status: HourBatchStatus
  revision: number
  revisions: HourBatchRevision[]
  verificationNote: string
  approvalNote: string
  reversalOfBatchId?: string
  correctionReason?: string
  supersededByBatchId?: string
  approvedAt?: string
  createdAt: string
  updatedAt: string
}

export interface HourWorkflowEvent {
  id: string
  batchId: string
  actorId: string
  action: string
  detail: string
  createdAt: string
}

export type RevenueBasisStatus =
  | '草稿'
  | '待经营核对'
  | '退回补充'
  | '待正式确认'
  | '已确认'

export interface RevenueBasis {
  id: string
  projectId: string
  stageId: string
  disciplineId: string
  period: string
  kind: '产值' | '生产工作量'
  taskId?: string
  quantity: number
  unit: string
  basisNote: string
  evidence: WorkflowFile[]
  submittedBy: string
  status: RevenueBasisStatus
  reviewNote: string
  createdAt: string
  updatedAt: string
}

export interface RevenueResult {
  id: string
  basisId: string
  projectId: string
  stageId: string
  period: string
  sourceResultId: string
  sourceMode: '接口引用' | '归口登记'
  amountYuan: number
  currency: 'CNY'
  confirmedBy: string
  confirmedAt: string
  evidence: WorkflowFile[]
  supersedesResultId?: string
  supersededByResultId?: string
  correctionReason?: string
}

export interface RevenueAllocation {
  id: string
  revenueResultId: string
  rows: Array<{ disciplineId: string; personId: string; amountYuan: number; note: string }>
  reviewedDisciplineIds: string[]
  status: '草稿' | '待专业核对' | '有争议' | '待经营确认' | '已确认'
  note: string
  createdBy: string
  updatedAt: string
}

export interface CostOwnershipReview {
  id: string
  projectId: string
  stageId: string
  period: string
  costItems: Array<{ sourceResultId: string; name: string; amountYuan: number; source: string }>
  ownershipNote: string
  status: '待设总核对' | '待财务核实' | '退回核实' | '已确认'
  leadNote: string
  confirmedBy?: string
  confirmedAt?: string
  createdAt: string
  updatedAt: string
}

export interface ImprovementAction {
  id: string
  projectId: string
  stageId: string
  period: string
  deviationYuan: number
  cause: string
  ownerId: string
  dueDate: string
  result: string
  status: '待办理' | '进行中' | '已完成'
  createdAt: string
  updatedAt: string
}

export type OutsourcingStatus =
  | '需求草稿'
  | '归口核对中'
  | '需求退回'
  | '需求已批准'
  | '执行中'
  | '待验收'
  | '整改中'
  | '验收通过'
  | '待履约评价'
  | '已评价'

export interface OutsourcingSubmission {
  id: string
  versionNo: string
  submittedBy: string
  submittedAt: string
  actualQuantity: number
  unit: string
  note: string
  files: WorkflowFile[]
}

export interface OutsourcingEvent {
  id: string
  actorId: string
  action: string
  detail: string
  createdAt: string
}

export interface OutsourcingRecord {
  id: string
  projectId: string
  stageId: string
  disciplineId: string
  qualityTaskId?: string
  ownerId: string
  createdBy: string
  acceptanceOwnerId: string
  name: string
  scope: string
  reason: string
  budgetYuan: number
  contact: string
  method: '招标' | '询价' | '指定'
  customerConsent: '有' | '无' | '不适用'
  customerConsentEvidence: string
  dueDate: string
  supplierRef: string
  contractRef: string
  procurementRef: string
  procurementSource: string
  procurementCheckedAt?: string
  technicalBriefing: string
  startConditions: string
  progress: number
  status: OutsourcingStatus
  submissions: OutsourcingSubmission[]
  acceptanceNote: string
  measuredQuantity?: number
  settlementRef?: string
  performance?: '优秀' | '合格' | '需改进'
  performanceEvidence?: string
  events: OutsourcingEvent[]
  createdAt: string
  updatedAt: string
}
