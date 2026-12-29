import type { DispatchState, Role, TaskState, WorkflowFile } from './domain-base'

export interface TaskPhaseSchedule {
  phase: '设计' | '校核' | '审查'
  ownerId?: string
  plannedStart?: string
  plannedEnd?: string
  actualStart?: string
  actualEnd?: string
  status: '待配置' | '未开始' | '进行中' | '退回修改' | '已完成'
}

export interface Task {
  id: string
  stageId: string
  title: string
  disciplineId: string
  state: TaskState
  deadline: string
  deliverable: string
  version: string
  plannedDays: number
  updatedAt: string
  projectId?: string
  sourceWorkPackageId?: string
  baselineVersionId?: string
  parentTaskId?: string | null
  description?: string
  objectRef?: string
  priority?: '普通' | '紧急'
  plannedStart?: string
  plannedEnd?: string
  estimatedDays?: number
  dispatchState?: DispatchState
  arrangementRevision?: number
  loadReviewId?: string
  actualStart?: string
  actualEnd?: string
  activeChangeId?: string
  phaseSchedules?: TaskPhaseSchedule[]
}

export interface TimeAdjustmentSuggestion {
  id: string
  projectId: string
  stageId: string
  taskId: string
  workPackageId?: string
  phase?: '设计' | '校核' | '审查'
  proposerId: string
  disciplineLeadId?: string
  originalStart: string
  originalEnd: string
  suggestedStart: string
  suggestedEnd: string
  reason: string
  affectedSummary: string
  status: '待处理' | '已采纳' | '已退回' | '已转计划变更' | '已生效'
  decisionNote?: string
  decidedBy?: string
  decidedAt?: string
  linkedPlanChangeId?: string
  affectedConfirmedBy?: string[]
  createdAt: string
  updatedAt: string
}

export interface Assignment {
  id: string
  taskId: string
  personId: string
  role: Role
  confirmed: boolean
  isPrimary?: boolean
  plannedDays?: number
  plannedStart?: string
  plannedEnd?: string
}

export interface WorkloadPersonEvidence {
  personId: string
  availableDays: number | null
  source: string
  asOfDate: string
  assignmentScopeComplete: boolean
}

export interface TaskArrangementSnapshot {
  taskId: string
  arrangementRevision: number
  assignments: Array<
    Pick<
      Assignment,
      'id' | 'personId' | 'role' | 'isPrimary' | 'plannedDays' | 'plannedStart' | 'plannedEnd'
    >
  >
}

export interface WorkloadReview {
  id: string
  projectId: string
  stageId: string
  workPackageId: string
  baselineVersionId: string
  taskIds: string[]
  arrangementSnapshot: TaskArrangementSnapshot[]
  resourceRevision: number
  status: '待核对' | '需协调' | '可安排' | '已失效' | '已派工'
  evidence: WorkloadPersonEvidence[]
  coordinationNote: string
  createdBy: string
  createdAt: string
  checkedBy?: string
  checkedAt?: string
}

export interface TodoItem {
  id: string
  businessId: string
  assigneeId: string
  assignmentId?: string
  action: string
  routeTo?: string
  projectId?: string
  stageId?: string
  dueDate?: string
}

export interface TaskDraftArtifact {
  id: string
  taskId: string
  ownerId: string
  filename: string
  size: number
  note: string
  createdAt: string
}

export interface TaskSubmission {
  id: string
  taskId: string
  revisionNo: number
  versionNo: string
  purpose: '首次提交' | '校核整改' | '审查整改' | '变更提交'
  submitterId: string
  submittedAt: string
  summary: string
  files: WorkflowFile[]
  sourceChangeId?: string
}

export type ReviewOpinionStatus = '草稿' | '待整改' | '已回复待审查' | '已核验'

export interface TaskReviewOpinion {
  id: string
  taskId: string
  submissionId: string
  round: number
  reviewerId: string
  reviewerRole: '校核主办' | '审查主办'
  severity: '一般' | '重要' | '重大'
  location: string
  content: string
  status: ReviewOpinionStatus
  response: string
  responseSubmissionId?: string
  verifiedBy?: string
  verifiedAt?: string
  createdAt: string
}

export interface TaskWorkflowEvent {
  id: string
  taskId: string
  actorId: string
  action: string
  detail: string
  createdAt: string
}

export interface CoordinationEntry {
  id: string
  actorId: string
  kind: '发起' | '分派' | '答复' | '补充' | '协调' | '确认'
  content: string
  createdAt: string
  files: WorkflowFile[]
}

export type CoordinationStatus = '待专业明确' | '待答复' | '待确认' | '已解决'

export interface CoordinationRequest {
  id: string
  projectId: string
  stageId: string
  sourceTaskId: string
  title: string
  description: string
  neededCondition: string
  raisedBy: string
  leadId: string
  responseDisciplineId?: string
  responsePersonId?: string
  dueDate: string
  status: CoordinationStatus
  revision: number
  entries: CoordinationEntry[]
  createdAt: string
  updatedAt: string
}

export interface HandoffReceipt {
  id: string
  recipientDisciplineId: string
  recipientId: string
  status: '待接收' | '已接收' | '已退回'
  note: string
  processedAt?: string
}

export interface HandoffBatch {
  id: string
  projectId: string
  stageId: string
  sourceTaskId: string
  sourceWorkPackageId?: string
  providerId: string
  providerDisciplineId: string
  batchNo: number
  versionNo: string
  basedOnBatchId?: string
  title: string
  contentDepth: string
  effectiveObject: string
  requiredDate: string
  impactNote: string
  file: WorkflowFile
  sampleAttachmentLabel?: string
  status: '草稿' | '待接收' | '部分接收' | '已接收' | '有退回待补充'
  receipts: HandoffReceipt[]
  createdAt: string
  sentAt?: string
}

export interface SurveyNotificationLog {
  id: string
  round: 1 | 2
  triggerLabel: string
  triggeredBy: string
  recipientIds: string[]
  sentAt: string
  note: string
}

export interface SurveyRecordEntry {
  surveyDate: string
  location: string
  weather: string
  findings: string
  conclusions: string
  attachments: WorkflowFile[]
  updatedBy: string
  updatedAt: string
}

export interface SurveyAssignment {
  id: string
  projectId: string
  stageId: string
  sourceWorkPackageId?: string
  disciplineId: string
  title: string
  plannedStart?: string
  plannedEnd?: string
  leadId: string
  memberIds: string[]
  status: '待安排' | '已配置待踏勘' | '踏勘中' | '已提交记录'
  notifications: SurveyNotificationLog[]
  record?: SurveyRecordEntry
  createdAt: string
  updatedAt: string
}

export interface DeliverableWorkPackageItem {
  id: string
  projectId: string
  stageId: string
  sourceWorkPackageId: string
  disciplineId: string
  title: string
  leadId: string
  plannedEnd?: string
  versionNo: string
  files: WorkflowFile[]
  status: '待提交' | '已提交待交付' | '已交付' | '已归档'
  linkedDeliveryBatchId?: string
  linkedArchiveId?: string
  submittedBy?: string
  submittedAt?: string
  createdAt: string
  updatedAt: string
}

export interface WorkPackageExecutionRecord {
  id: string
  projectId: string
  stageId: string
  planVersionId: string
  sourceWorkPackageId: string
  taskType: '踏勘' | '设计' | '收资' | '提资' | '成果'
  disciplineId: string
  leadId: string
  title: string
  plannedStart: string
  plannedEnd: string
  targetModule:
    | 'survey'
    | 'execution'
    | 'collaboration-receive'
    | 'collaboration-send'
    | 'delivery'
  targetRecordId: string
  status: string
  createdAt: string
}

export interface WorkbenchMeeting {
  id: string
  title: string
  type: '院内审会' | '项目例会' | '技术审查' | '经济评审' | '上级审查'
  projectId?: string
  stageId?: string
  startDate: string
  endDate: string
  startTime?: string
  endTime?: string
  organizerId: string
  participantIds: string[]
  location: string
  onlineLink?: string
  description: string
  relatedMaterials?: string
  status: '已安排' | '进行中' | '已完成' | '已取消'
  priority?: '普通' | '紧急'
  createdAt: string
  updatedAt: string
}

export type FieldIssueStatus =
  | '待处理'
  | '专业处理中'
  | '待变更校审'
  | '待现场确认'
  | '已关闭'

export interface FieldIssue {
  id: string
  projectId: string
  stageId: string
  sourceTaskId?: string
  issueNo: string
  title: string
  category: '现场问题' | '设计服务' | '外业记录'
  disciplineId: string
  raisedBy: string
  representativeId: string
  location: string
  description: string
  dueDate: string
  status: FieldIssueStatus
  needsDesignChange: boolean
  changeRecordId?: string
  response: string
  responseBy?: string
  responseAt?: string
  fieldFeedback: string
  fieldConfirmedBy?: string
  fieldConfirmedAt?: string
  files: WorkflowFile[]
  createdAt: string
  updatedAt: string
}

export interface DesignChangeRecord {
  id: string
  issueId: string
  projectId: string
  stageId: string
  sourceTaskId?: string
  changeNo: string
  type: '一般设计修改' | '重大设计变更'
  approvalReference: string
  reason: string
  scope: string
  status: '待审批' | '已退回' | '已批准' | '校审中' | '已通过校审'
  submittedBy: string
  approvedBy?: string
  approvalNote?: string
  approvedAt?: string
  reviewSubmissionId?: string
  createdAt: string
  updatedAt: string
}

export interface FieldServiceLog {
  id: string
  projectId: string
  stageId: string
  authorId: string
  date: string
  weather: string
  content: string
  issueIds: string[]
  createdAt: string
}

export interface DesignMemo {
  id: string
  projectId: string
  stageId: string
  issueId: string
  recipient: string
  content: string
  preparedBy: string
  checkedBy: string
  issuedBy: string
  createdAt: string
}
