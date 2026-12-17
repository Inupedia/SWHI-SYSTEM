import type { PmProjectVo } from '@swhi/api-client/legacy/enterprise-pm'
import type { SysUserVo } from '@swhi/api-client/legacy/enterprise-system'
import type { Database } from '../types/domain'
import { mapEnterpriseProjectToDomainView, toIdString } from './enterprise-archiving'

// Keep the original pages' data model. Empty domains must never inherit preview records.
export function buildEnterpriseSnapshot(
  rows: PmProjectVo[], user: { id: string; displayName: string }, profile?: SysUserVo,
) {
  const data: Database = {
    projects: [],
    stages: [],
    people: [],
    disciplines: [],
    tasks: [],
    assignments: [],
    workloadReviews: [],
    todos: [],
    taskDraftArtifacts: [],
    taskSubmissions: [],
    taskReviewOpinions: [],
    taskWorkflowEvents: [],
    coordinationRequests: [],
    handoffBatches: [],
    fieldIssues: [],
    designChanges: [],
    fieldServiceLogs: [],
    designMemos: [],
    actualHourEntries: [],
    actualHourBatches: [],
    hourWorkflowEvents: [],
    revenueBases: [],
    revenueResults: [],
    revenueAllocations: [],
    costOwnershipReviews: [],
    improvementActions: [],
    outsourcingRecords: [],
    deliveryBatches: [],
    archiveTransfers: [],
    closeouts: [],
    customerVisits: [],
    evaluationReports: [],
    spatialObjects: [],
    spatialLayers: [],
    spatialViewPreferences: [],
    systemConfigReleases: [],
    interfaceJobs: [],
    mockBackupSnapshots: [],
    mockBackupRestoreRuns: [],
    businessAuditEvents: [],
    standardFormDrafts: [],
    standardFormExports: [],
    contracts: [],
    contractMaterialReferences: [],
    applications: [],
    materials: [],
    materialFolders: [],
    materialDocuments: [],
    materialGrants: [],
    materialAccessRequests: [],
    materialVerifications: [],
    teamAppointments: [],
    qualifications: [],
    planVersions: [],
    planNodes: [],
    progressReports: [],
    progressCorrections: [],
    planChanges: [],
    timeAdjustmentSuggestions: [],
    surveyAssignments: [],
    deliverableWorkPackages: [],
    workPackageExecutions: [],
    workbenchMeetings: [],
    resourceRevision: 0,
    basemapConfig: {
      serviceType: '演示底图', serviceName: '', urlTemplate: '', layerName: '',
      crs: 'EPSG:4326', token: '', isDefault: false, status: '未配置',
    },
  }
  const actorId = toIdString(profile?.userId) || user.id
  data.people.push({ id: actorId, name: profile?.nickName || user.displayName, department: profile?.deptName || '' })
  const people = new Set([actorId])
  const projects = new Set<string>()
  for (const row of rows) {
    const { project, stage } = mapEnterpriseProjectToDomainView(row)
    if (!project.id || !project.engineeringId || projects.has(project.id)) continue
    projects.add(project.id)
    data.projects.push(project)
    data.stages.push(stage)
    if (project.leadId && row.chiefUserName && !people.has(project.leadId)) {
      people.add(project.leadId)
      data.people.push({ id: project.leadId, name: row.chiefUserName, department: '' })
    }
  }
  return { data, actorId }
}
