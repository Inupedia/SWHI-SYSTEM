import type { Role, WorkflowFile } from './domain-base'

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

export type CloseoutStatus =
  | '草稿'
  | '关闭待审批'
  | '已关闭'
  | '退回补充'
  | '重开待审批'
  | '进行中'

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
  interfaceModes: Array<{
    id: string
    name: string
    mode: '接口' | '归口登记'
    endpoint: string
    status: '已连接' | '未接入' | '异常'
  }>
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
