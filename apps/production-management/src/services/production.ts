import { createDatabase } from '@pm-preview-db'
import { CURRENT_PERSON, type Database, type PageResult, type ProjectQuery, type Scenario } from '../types/domain'
export type ServiceErrorCode =
  'FORBIDDEN' | 'NOT_FOUND' | 'SERVICE_ERROR' | 'VALIDATION' | 'CONFLICT'
export class ServiceError extends Error {
  code: ServiceErrorCode
  constructor(code: ServiceErrorCode, message: string) {
    super(message)
    this.code = code
  }
}
export interface ProductionService {
  bootstrap(scenario: Scenario): Promise<Database>
  queryProjects(query: ProjectQuery, scenario: Scenario, actorId?: string): Promise<PageResult>
  exportProjects(query: ProjectQuery, scenario: Scenario, actorId?: string): Promise<Database['projects']>
}
// Production builds resolve `@pm-preview-db` to `createEmptyDatabase()` (zero demo fixtures).
// Only local dev/test previews populate standalone fixture records.
export let mockDatabase = createDatabase()
let enterpriseActor: string | undefined

/** Read-only accessor for the active read-model snapshot (UI hint only; backend enforces authz). */
export function getProductionSnapshot(): Readonly<Database> {
  return mockDatabase
}

export function installEnterpriseSnapshot(data: Database, actorId: string) {
  enterpriseActor = actorId
  // A local-only operation must not silently save to the enterprise read model.
  for (const collection of Object.values(data)) {
    if (Array.isArray(collection)) collection.forEach(item => Object.freeze(item))
    if (typeof collection === 'object') Object.freeze(collection)
  }
  mockDatabase = Object.freeze(data)
}

export function clearEnterpriseSnapshot() {
  if (enterpriseActor === undefined) return
  enterpriseActor = undefined
  mockDatabase = createDatabase()
}
type ProjectScopePermission = NonNullable<Database['projects'][number]['scopeGrants']>[number]['permissions'] extends (infer Permission)[] | undefined ? Permission : never

export function hasProjectScopePermission(projectId: string, actorId: string, permission: ProjectScopePermission, stageId?: string) {
  const project = mockDatabase.projects.find((item) => item.id === projectId && item.accessible)
  return !!project?.scopeGrants?.some((grant) =>
    grant.active && grant.personId === actorId && grant.permissions?.includes(permission) &&
    (grant.scope === '项目' || (!!stageId && grant.scope === '阶段' && grant.stageId === stageId)),
  )
}

export function canManageProject(projectId: string, actorId: string) {
  const project = mockDatabase.projects.find((item) => item.id === projectId && item.accessible)
  return !!project && (project.leadId === actorId || hasProjectScopePermission(projectId, actorId, '项目修改'))
}

export function canManageStageTeam(projectId: string, stageId: string, disciplineId: string, actorId: string) {
  const project = mockDatabase.projects.find((item) => item.id === projectId && item.accessible)
  if (!project || !mockDatabase.stages.some((item) => item.id === stageId && item.projectId === projectId)) return false
  return project.leadId === actorId ||
    hasProjectScopePermission(projectId, actorId, '团队任命', stageId) ||
    mockDatabase.teamAppointments.some((item) =>
      item.projectId === projectId && item.stageId === stageId && item.disciplineId === disciplineId &&
      item.personId === actorId && item.role === '专业负责人' && item.active,
    )
}

export function canAccessProjectStage(projectId: string, stageId: string, actorId: string) {
  const project = mockDatabase.projects.find((item) => item.id === projectId && item.accessible)
  const stage = mockDatabase.stages.find((item) => item.id === stageId && item.projectId === projectId)
  if (!project || !stage) return false
  if (enterpriseActor !== undefined) return actorId === enterpriseActor && project.sourceSystem === 'enterprise-pm' && project.currentStageId === stageId
  if (project.leadId === actorId) return true
  if (project.scopeGrants?.some((grant) =>
    grant.active && grant.personId === actorId &&
    (grant.scope === '项目' || (grant.scope === '阶段' && grant.stageId === stageId)),
  )) return true
  if (mockDatabase.teamAppointments.some((item) =>
    item.projectId === projectId && item.stageId === stageId && item.personId === actorId && item.active,
  )) return true
  const stageTaskIds = new Set(mockDatabase.tasks.filter((item) => item.stageId === stageId).map((item) => item.id))
  if (mockDatabase.assignments.some((item) => stageTaskIds.has(item.taskId) && item.personId === actorId)) return true
  return mockDatabase.todos.some((todo) => todo.assigneeId === actorId &&
    (todo.stageId === stageId || (!todo.stageId && todo.projectId === projectId)))
}
export function canAccessProject(projectId: string, actorId: string) {
  const project = mockDatabase.projects.find((item) => item.id === projectId && item.accessible)
  if (!project) return false
  if (enterpriseActor !== undefined) return canAccessProjectStage(projectId, project.currentStageId, actorId)
  if (project.leadId === actorId || project.scopeGrants?.some((grant) => grant.active && grant.personId === actorId && grant.scope === '项目')) return true
  return project.stageIds.some((stageId) => canAccessProjectStage(project.id, stageId, actorId))
}
export function assertScopeOpen(projectId: string, stageId: string) {
  const project = mockDatabase.projects.find((item) => item.id === projectId && item.accessible)
  const stage = mockDatabase.stages.find((item) => item.id === stageId && item.projectId === projectId)
  if (!project || !stage) throw new ServiceError('NOT_FOUND', '项目或阶段不存在，或当前身份无权访问。')
  if (project.status === '已关闭' || stage.status === '已关闭') {
    throw new ServiceError('CONFLICT', '该项目阶段已经关闭；普通生产业务已冻结，请先申请并获批重开。')
  }
  return { project, stage }
}
export async function simulate(scenario: Scenario) {
  await new Promise((resolve) => setTimeout(resolve, scenario === 'slow' ? 2400 : 220))
  if (scenario === 'error')
    throw new ServiceError('SERVICE_ERROR', '暂时无法读取项目数据，请保留当前条件并重试。')
  if (scenario === 'forbidden')
    throw new ServiceError('FORBIDDEN', '当前演示场景无访问权限，请切换到正常场景。')
}

function matchingProjects(query: ProjectQuery, actorId: string) {
  return mockDatabase.projects
    .filter(
      (project) =>
        canAccessProject(project.id, actorId) &&
        (!query.search || `${project.name} ${project.code}`.toLocaleLowerCase().includes(query.search.trim().toLocaleLowerCase())) &&
        (!query.status || project.status === query.status) &&
        (!query.type || project.type === query.type) &&
        (!query.region || project.region === query.region) &&
        (!query.basin || project.basin === query.basin) &&
        (!query.leadId || project.leadId === query.leadId) &&
        (!query.stage || project.stageIds.some((id) =>
          canAccessProjectStage(project.id, id, actorId) && mockDatabase.stages.find((stage) => stage.id === id)?.name === query.stage,
        )),
    )
    .sort((a, b) => query.sort === 'name'
      ? a.name.localeCompare(b.name, 'zh-CN') || a.id.localeCompare(b.id)
      : b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id))
}

export const productionService: ProductionService = {
  async bootstrap(scenario) {
    if (enterpriseActor !== undefined) return structuredClone(mockDatabase)
    await simulate(scenario)
    const data = structuredClone(mockDatabase)
    if (scenario === 'empty') {
      data.projects = []
      data.stages = []
      data.tasks = []
      data.assignments = []
      data.workloadReviews = []
      data.resourceRevision = 1
      data.todos = []
      data.taskDraftArtifacts = []
      data.taskSubmissions = []
      data.taskReviewOpinions = []
      data.taskWorkflowEvents = []
      data.coordinationRequests = []
      data.handoffBatches = []
      data.fieldIssues = []
      data.designChanges = []
      data.fieldServiceLogs = []
      data.designMemos = []
      data.actualHourEntries = []
      data.actualHourBatches = []
      data.hourWorkflowEvents = []
      data.revenueBases = []
      data.revenueResults = []
      data.revenueAllocations = []
      data.costOwnershipReviews = []
      data.improvementActions = []
      data.outsourcingRecords = []
      data.deliveryBatches = []
      data.archiveTransfers = []
      data.closeouts = []
      data.customerVisits = []
      data.evaluationReports = []
      data.spatialObjects = []
      data.spatialLayers = []
      data.spatialViewPreferences = []
      data.systemConfigReleases = []
      data.interfaceJobs = []
      data.mockBackupSnapshots = []
      data.mockBackupRestoreRuns = []
      data.businessAuditEvents = []
      data.standardFormDrafts = []
      data.standardFormExports = []
      data.contracts = []
      data.contractMaterialReferences = []
      data.applications = []
      data.materials = []
      data.materialDocuments = []
      data.materialGrants = []
      data.materialAccessRequests = []
      data.materialVerifications = []
      data.teamAppointments = []
      data.qualifications = []
      data.planVersions = []
      data.planNodes = []
      data.progressReports = []
      data.progressCorrections = []
      data.planChanges = []
    }
    // Material records and file metadata are fetched through guarded feature services.
    data.materials = []
    data.materialDocuments = []
    data.materialGrants = []
    data.materialAccessRequests = []
    data.materialVerifications = []
    // Contract-to-material IDs remain behind the application Service boundary.
    data.contractMaterialReferences = []
    // Plan records are read through the planning Service boundary.
    data.planVersions = []
    data.planNodes = []
    // Progress and plan changes are loaded through the P10 service boundary.
    data.progressReports = []
    data.progressCorrections = []
    data.planChanges = []
    return data
  },
  async queryProjects(query, scenario, actorId = CURRENT_PERSON) {
    if (!enterpriseActor) await simulate(scenario)
    if (scenario === 'empty') return { ids: [], total: 0 }
    const filtered = matchingProjects(query, actorId)
    return {
      ids: filtered
        .slice((query.page - 1) * query.pageSize, query.page * query.pageSize)
        .map((p) => p.id),
      total: filtered.length,
    }
  },
  async exportProjects(query, scenario, actorId = CURRENT_PERSON) {
    if (!enterpriseActor) await simulate(scenario)
    if (scenario === 'empty') return []
    return structuredClone(matchingProjects(query, actorId))
  },
}
