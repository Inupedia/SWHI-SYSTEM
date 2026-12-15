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
export interface ProjectScopeGrant {
  id: string
  personId: string
  scope: '项目' | '阶段'
  stageId?: string
  permissions?: ('项目修改' | '团队任命' | '策划草稿编辑')[]
  basis: string
  active: boolean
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
export type PlanVersionStatus = '草稿' | '评审中' | '待审批' | '退回' | '批准待发布' | '已发布'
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
  /** V1.2 §6.2: distinguishes time-control nodes (lead-fixed range) from auto-rolling summary nodes. */
  nodeKind?: 'summary' | 'time-control' | 'milestone' | 'work-package'
  /** V1.2 §7.1: work-package task category driving post-publish routing. */
  taskType?: '踏勘' | '设计' | '收资' | '提资' | '成果'
  /** V1.2 §7.1: multi-discipline participation for a single work package. */
  disciplineIds?: string[]
  /** V1.2 §7.1: per-discipline lead mapping preserved on the work package. */
  disciplineOwners?: Record<string, string>
  note: string
  /** Retained only for seeded legacy progress previews; P10 owns progress editing. */
  done: boolean
  /** Plan-level completion feedback shown on the Gantt; optional for seeded nodes. */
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
  /** Null identifies an explicit stage level report; node IDs remain stable across plan versions. */
  nodeId: string | null
  /** Optional task anchor added by S5; existing plan-node reports keep their original IDs. */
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
export type PlanChangeStatus = '变更核对中' | '变更待审批' | '变更退回' | '批准待发布' | '已发布'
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
  /** V1.2 §7.4: design / check / review phase schedules under a single task. */
  phaseSchedules?: TaskPhaseSchedule[]
}
export interface TaskPhaseSchedule {
  phase: '设计' | '校核' | '审查'
  ownerId?: string
  plannedStart?: string
  plannedEnd?: string
  actualStart?: string
  actualEnd?: string
  status: '待配置' | '未开始' | '进行中' | '退回修改' | '已完成'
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
  assignments: Array<Pick<Assignment, 'id' | 'personId' | 'role' | 'isPrimary' | 'plannedDays' | 'plannedStart' | 'plannedEnd'>>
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
export interface WorkflowFile {
  id: string
  filename: string
  versionNo: string
  size: number
  uploadedBy: string
  uploadedAt: string
  changeNote: string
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
  targetModule: 'survey' | 'execution' | 'collaboration-receive' | 'collaboration-send' | 'delivery'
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
export interface BasemapConfig {
  serviceType: '天地图矢量' | '天地图影像' | '天地图地形' | '自定义WMTS' | '演示底图'
  serviceName: string
  urlTemplate: string
  layerName: string
  crs: 'EPSG:4490' | 'EPSG:3857' | 'EPSG:4326'
  token: string
  isDefault: boolean
  status: '未配置' | '测试中' | '可用' | '授权参数无效' | '服务不可达'
  lastCheckedAt?: string
  statusMessage?: string
}
export type FieldIssueStatus = '待处理' | '专业处理中' | '待变更校审' | '待现场确认' | '已关闭'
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
export type MaterialType = '中标通知' | '合同文件' | '委托文件' | '批复文件' | '基础资料' | '其他'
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
  /** V1.2 §5.1: 3-dimension decoupled taxonomy (directory, business usage, file format). */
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
export type WorkCategory = '设计' | '校核' | '审查' | '外业' | '协调' | '其他'
export type HourBatchStatus = '待专业核对' | '核对退回' | '待正式审批' | '审批退回' | '更正草稿' | '已审批' | '已更正' | '已撤回'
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
export interface HourEntrySnapshot extends Omit<ActualHourEntry, 'batchId'> {}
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
export type RevenueBasisStatus = '草稿' | '待经营核对' | '退回补充' | '待正式确认' | '已确认'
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
export type OutsourcingStatus = '需求草稿' | '归口核对中' | '需求退回' | '需求已批准' | '执行中' | '待验收' | '整改中' | '验收通过' | '待履约评价' | '已评价'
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
export type DeliveryStatus = '草稿' | '待接收' | '已交付' | '退回补充'
export interface DeliveryItem {
  id: string
  taskId: string
  submissionId: string
  productName: string
  productLevel: 'A' | 'B' | 'C'
  productCode: string
  qualityResult: '待核对' | '质量通过' | '不通过'
  qualityEvidence?: WorkflowFile
  signatureRequirements: Role[]
  signatureEvidence: Array<{ requirement: Role; file: WorkflowFile }>
}
export interface DeliveryEvent {
  id: string
  actorId: string
  action: string
  detail: string
  createdAt: string
}
export interface DeliveryBatch {
  id: string
  projectId: string
  stageId: string
  batchNo: number
  items: DeliveryItem[]
  recipientUnit: string
  recipientUserId?: string
  recipientPerson: string
  method: '电子' | '纸质' | '现场交接'
  status: DeliveryStatus
  receipt?: WorkflowFile
  receiptDate?: string
  returnNote: string
  events: DeliveryEvent[]
  createdBy: string
  resubmitsBatchId?: string
  createdAt: string
  updatedAt: string
}
export type ArchiveStatus = '待移交' | '待档案接收' | '已归档' | '补充中'
export interface ArchiveTransfer {
  id: string
  projectId: string
  stageId: string
  deliveryBatchId: string
  itemIds: string[]
  status: ArchiveStatus
  archiveNo: string
  receiverId: string
  receivedAt?: string
  evidence?: WorkflowFile
  note: string
  createdBy: string
  createdAt: string
  updatedAt: string
}
export type CloseoutStatus = '草稿' | '关闭待审批' | '已关闭' | '退回补充' | '重开待审批' | '进行中'
export interface CloseoutCheck {
  id: string
  title: string
  blocking: boolean
  status: '待处理' | '已完成' | '跟踪中'
  ownerId: string
  dueDate: string
  evidence: string
  basis: string
}
export interface CloseoutEvent {
  id: string
  actorId: string
  action: string
  detail: string
  createdAt: string
}
export interface CloseoutRecord {
  id: string
  projectId: string
  scope: '阶段' | '工程'
  stageId?: string
  status: CloseoutStatus
  checks: CloseoutCheck[]
  approverId: string
  requestReason: string
  decisionNote: string
  reopenScope: string
  events: CloseoutEvent[]
  createdAt: string
  updatedAt: string
  closedAt?: string
}
export type VisitStatus = '计划中' | '待处理' | '处理中' | '待反馈确认' | '已销项'
export interface CustomerVisit {
  id: string
  projectId: string
  plannedDate: string
  ownerId: string
  focus: string
  feedback: string
  assignedDisciplineId?: string
  assignedPersonId?: string
  response: string
  confirmation: string
  status: VisitStatus
  createdAt: string
  updatedAt: string
}
export interface EvaluationReport {
  id: string
  projectId: string
  authorId: string
  reviewerId: string
  status: '草稿' | '待审议' | '退回修订' | '已确认'
  reportName: string
  conclusion: string
  knowledgeRef: string
  evidenceName: string
  reviewNote: string
  createdAt: string
  updatedAt: string
}
export type SpatialGeometry =
  | { type: 'Point'; coordinates: [number, number] }
  | { type: 'LineString'; coordinates: Array<[number, number]> }
  | { type: 'Polygon'; coordinates: Array<Array<[number, number]>> }
export interface SpatialObject {
  id: string
  projectId: string
  stageId?: string
  layerId: string
  type: '工程范围' | '建筑物' | '勘探点' | '现场问题' | '成果'
  name: string
  geometry: SpatialGeometry
  taskId?: string
  submissionId?: string
  fieldIssueId?: string
  ownerId: string
  source: string
  updatedAt: string
}
export interface SpatialLayer {
  id: string
  projectId?: string
  stageId?: string
  name: string
  source: string
  version: number
  ownerId: string
  crs: 'WGS84' | '未知'
  filename: string
  status: '已发布' | '待核对' | '拒绝发布'
  errorReason: string
  featureIds: string[]
  visible: boolean
  order: number
  opacity: number
  updatedAt: string
}
export interface SpatialViewPreference {
  actorId: string
  layerId: string
  visible: boolean
  order: number
  opacity: number
}
export interface ApprovalRouteConfig {
  id: string
  process: '项目关闭' | '项目重开' | '后评价审议' | '计划审批' | '产品质量核对'
  approverIds: string[]
}
export interface DictionaryConfig {
  id: string
  name: string
  values: Array<{ value: string; label: string; active: boolean }>
}
export interface SystemConfigRelease {
  id: string
  version: number
  status: '草稿' | '已发布'
  adminIds: string[]
  auditorIds: string[]
  spatialMaintainerIds: string[]
  approvalRoutes: ApprovalRouteConfig[]
  dictionaries: DictionaryConfig[]
  interfaceModes: Array<{ id: string; name: string; mode: '接口' | '归口登记'; endpoint: string; status: '已连接' | '未接入' | '异常' }>
  templateVersion: string
  publishedBy?: string
  publishedAt?: string
  createdAt: string
}
export interface InterfaceJob {
  id: string
  interfaceId: string
  businessId: string
  kind?: '空间服务' | '通知补发'
  status: '待重试' | '重试已提交' | '已确认' | '处理中'
  notificationStatus?: '待补发' | '已补发'
  idempotencyKey?: string
  duplicateSubmissions?: number
  businessRecordCount?: number
  todoCount?: number
  message: string
  attempts: number
  createdAt: string
  updatedAt: string
}
export interface MockBackupManifest {
  businessRecords: number
  approvalRecords: number
  attachmentMetadata: number
  fileVersionHistory: number
  permissionBindings: number
  templateAndConfigVersions: number
}
export type MockBackupManifestKey = keyof MockBackupManifest
export interface MockBackupSnapshot {
  id: string
  createdBy: string
  createdAt: string
  manifest: MockBackupManifest
}
export interface MockBackupCheck {
  key: MockBackupManifestKey
  label: string
  snapshotCount: number
  restoredCount: number
  status: '一致' | '不一致'
}
export interface MockBackupRestoreRun {
  id: string
  snapshotId: string
  startedBy: string
  startedAt: string
  finishedAt: string
  environment: '隔离 Mock 演练区'
  status: 'Mock 演练完成' | 'Mock 核对异常'
  checks: MockBackupCheck[]
}
export interface BusinessAuditEvent {
  id: string
  actorId: string
  module: '交付' | '归档' | '关闭' | '空间' | '配置' | '接口' | '权限'
  objectId: string
  action: string
  detail: string
  createdAt: string
}
export interface StandardFormDraft {
  id: string
  formCode: string
  projectId: string
  stageId: string
  sourceRecordId?: string
  values: Record<string, string>
  notApplicableReasons?: Record<string, string>
  repeatedRows: string[][]
  repeatedRowsSource: 'materials' | 'deliveryBatch' | 'manual'
  updatedBy: string
  updatedAt: string
}
export interface StandardFormExportEvent {
  id: string
  draftId: string
  formCode: string
  projectId: string
  stageId: string
  format: '打印预览'
  filename: string
  actorId: string
  createdAt: string
}
export interface ContractMaterialReference {
  contractId: string
  materialId: string
}
export interface Database {
  projects: Project[]
  stages: Stage[]
  people: Person[]
  disciplines: Discipline[]
  tasks: Task[]
  assignments: Assignment[]
  workloadReviews: WorkloadReview[]
  resourceRevision: number
  todos: TodoItem[]
  taskDraftArtifacts: TaskDraftArtifact[]
  taskSubmissions: TaskSubmission[]
  taskReviewOpinions: TaskReviewOpinion[]
  taskWorkflowEvents: TaskWorkflowEvent[]
  coordinationRequests: CoordinationRequest[]
  handoffBatches: HandoffBatch[]
  fieldIssues: FieldIssue[]
  designChanges: DesignChangeRecord[]
  fieldServiceLogs: FieldServiceLog[]
  designMemos: DesignMemo[]
  actualHourEntries: ActualHourEntry[]
  actualHourBatches: ActualHourBatch[]
  hourWorkflowEvents: HourWorkflowEvent[]
  revenueBases: RevenueBasis[]
  revenueResults: RevenueResult[]
  revenueAllocations: RevenueAllocation[]
  costOwnershipReviews: CostOwnershipReview[]
  improvementActions: ImprovementAction[]
  outsourcingRecords: OutsourcingRecord[]
  deliveryBatches: DeliveryBatch[]
  archiveTransfers: ArchiveTransfer[]
  closeouts: CloseoutRecord[]
  customerVisits: CustomerVisit[]
  evaluationReports: EvaluationReport[]
  spatialObjects: SpatialObject[]
  spatialLayers: SpatialLayer[]
  spatialViewPreferences: SpatialViewPreference[]
  systemConfigReleases: SystemConfigRelease[]
  interfaceJobs: InterfaceJob[]
  mockBackupSnapshots: MockBackupSnapshot[]
  mockBackupRestoreRuns: MockBackupRestoreRun[]
  businessAuditEvents: BusinessAuditEvent[]
  standardFormDrafts: StandardFormDraft[]
  standardFormExports: StandardFormExportEvent[]
  contracts: ContractReference[]
  contractMaterialReferences: ContractMaterialReference[]
  applications: ProjectApplication[]
  materials: Material[]
  materialFolders: MaterialFolder[]
  materialDocuments: MaterialDocument[]
  materialGrants: MaterialGrant[]
  materialAccessRequests: MaterialAccessRequest[]
  materialVerifications: MaterialVerification[]
  teamAppointments: TeamAppointment[]
  qualifications: PersonQualification[]
  planVersions: PlanVersion[]
  planNodes: PlanNode[]
  progressReports: ProgressReport[]
  progressCorrections: ProgressCorrection[]
  planChanges: PlanChange[]
  timeAdjustmentSuggestions: TimeAdjustmentSuggestion[]
  surveyAssignments: SurveyAssignment[]
  deliverableWorkPackages: DeliverableWorkPackageItem[]
  workPackageExecutions: WorkPackageExecutionRecord[]
  workbenchMeetings: WorkbenchMeeting[]
  basemapConfig: BasemapConfig
}
export type Scenario = 'normal' | 'empty' | 'error' | 'forbidden' | 'slow'
export interface ProjectQuery {
  search: string
  status: string
  type: string
  region: string
  basin: string
  leadId: string
  stage: string
  sort?: 'updated' | 'name'
  page: number
  pageSize: number
}
export interface PageResult {
  ids: string[]
  total: number
}
export const CURRENT_PERSON = 'person-chen'
