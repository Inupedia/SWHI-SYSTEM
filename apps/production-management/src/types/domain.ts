import type { Discipline, Person, Project, Stage } from './domain-base'
import type {
  ArchiveTransfer,
  BasemapConfig,
  BusinessAuditEvent,
  CloseoutRecord,
  CustomerVisit,
  DeliveryBatch,
  EvaluationReport,
  InterfaceJob,
  MockBackupRestoreRun,
  MockBackupSnapshot,
  SpatialLayer,
  SpatialObject,
  SpatialViewPreference,
  StandardFormDraft,
  StandardFormExportEvent,
  SystemConfigRelease,
} from './domain-closeout-admin'
import type {
  ContractMaterialReference,
  ContractReference,
  Material,
  MaterialAccessRequest,
  MaterialDocument,
  MaterialFolder,
  MaterialGrant,
  MaterialVerification,
  PersonQualification,
  ProjectApplication,
  TeamAppointment,
} from './domain-materials-team'
import type {
  ActualHourBatch,
  ActualHourEntry,
  CostOwnershipReview,
  HourWorkflowEvent,
  ImprovementAction,
  OutsourcingRecord,
  RevenueAllocation,
  RevenueBasis,
  RevenueResult,
} from './domain-operations'
import type {
  PlanChange,
  PlanNode,
  PlanVersion,
  ProgressCorrection,
  ProgressReport,
} from './domain-planning'
import type {
  Assignment,
  CoordinationRequest,
  DeliverableWorkPackageItem,
  DesignChangeRecord,
  DesignMemo,
  FieldIssue,
  FieldServiceLog,
  HandoffBatch,
  SurveyAssignment,
  Task,
  TaskDraftArtifact,
  TaskReviewOpinion,
  TaskSubmission,
  TaskWorkflowEvent,
  TimeAdjustmentSuggestion,
  TodoItem,
  WorkbenchMeeting,
  WorkloadReview,
  WorkPackageExecutionRecord,
} from './domain-workflow'

export type * from './domain-base'
export type * from './domain-planning'
export type * from './domain-workflow'
export type * from './domain-materials-team'
export type * from './domain-operations'
export type * from './domain-closeout-admin'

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
