import { create } from 'zustand'
import { administrationService } from '../services/administration'
import { closeoutService } from '../services/closeout'
import { deliveryService } from '../services/delivery'
import { spatialService } from '../services/spatial'
import { mockDatabase, ServiceError } from '../services/production'
import type { Scenario } from '../types/domain'
import { useProduction } from './production'

type DeliveryData = ReturnType<typeof deliveryService.snapshot>
type CloseoutData = ReturnType<typeof closeoutService.snapshot>
type SpatialData = ReturnType<typeof spatialService.snapshot>
type AdministrationData = ReturnType<typeof administrationService.snapshot>
export type CloseoutAdminData = {
  batches: DeliveryData['batches']
  archives: DeliveryData['archives']
  closeouts: CloseoutData['closeouts']
  visits: CloseoutData['visits']
  evaluations: CloseoutData['evaluations']
  objects: SpatialData['objects']
  layers: SpatialData['layers']
  preferences: SpatialData['preferences']
  projects: SpatialData['projects']
  releases: AdministrationData['releases']
  jobs: AdministrationData['jobs']
  backups: AdministrationData['backups']
  restoreRuns: AdministrationData['restoreRuns']
  auditEvents: AdministrationData['auditEvents']
}

function collect(actorId: string): CloseoutAdminData {
  const delivery = deliveryService.snapshot()
  const closeout = closeoutService.snapshot()
  const spatial = spatialService.snapshot(actorId)
  const administration = administrationService.snapshot(actorId)
  return {
    batches: delivery.batches,
    archives: delivery.archives,
    closeouts: closeout.closeouts,
    visits: closeout.visits,
    evaluations: closeout.evaluations,
    objects: spatial.objects,
    layers: spatial.layers,
    preferences: spatial.preferences,
    projects: spatial.projects,
    releases: administration.releases,
    jobs: administration.jobs,
    backups: administration.backups,
    restoreRuns: administration.restoreRuns,
    auditEvents: administration.auditEvents,
  }
}

function syncProduction(data: CloseoutAdminData, todos = mockDatabase.todos) {
  useProduction.setState((state) =>
    state.data
      ? {
          data: {
            ...state.data,
            projects: structuredClone(mockDatabase.projects),
            stages: structuredClone(mockDatabase.stages),
            people: structuredClone(mockDatabase.people),
            deliveryBatches: structuredClone(data.batches),
            archiveTransfers: structuredClone(data.archives),
            closeouts: structuredClone(data.closeouts),
            customerVisits: structuredClone(data.visits),
            evaluationReports: structuredClone(data.evaluations),
            spatialObjects: structuredClone(data.objects),
            spatialLayers: structuredClone(data.layers),
            spatialViewPreferences: structuredClone(data.preferences),
            systemConfigReleases: structuredClone(data.releases),
            interfaceJobs: structuredClone(data.jobs),
            mockBackupSnapshots: structuredClone(data.backups),
            mockBackupRestoreRuns: structuredClone(data.restoreRuns),
            businessAuditEvents: structuredClone(data.auditEvents),
            todos: structuredClone(todos),
          },
        }
      : {},
  )
}

interface CloseoutAdminState {
  data: CloseoutAdminData | null
  loading: boolean
  error: ServiceError | null
  load: (actorId: string, scenario?: Scenario) => Promise<void>
  syncSnapshot: () => void
  createDeliveryDraft: typeof deliveryService.createDraft
  setDeliveryRecipient: typeof deliveryService.setRecipient
  recordProductQuality: typeof deliveryService.recordQuality
  addSignatureEvidence: typeof deliveryService.addSignature
  submitDelivery: typeof deliveryService.submitDelivery
  processDeliveryReceipt: typeof deliveryService.processReceipt
  createDeliveryResubmission: typeof deliveryService.createResubmission
  createArchiveTransfer: typeof deliveryService.createArchiveTransfer
  processArchive: typeof deliveryService.processArchive
  getCloseoutReadiness: typeof closeoutService.readiness
  requestClose: typeof closeoutService.requestClose
  decideClose: typeof closeoutService.decideClose
  requestReopen: typeof closeoutService.requestReopen
  decideReopen: typeof closeoutService.decideReopen
  updateFollowup: typeof closeoutService.updateFollowup
  createVisit: typeof closeoutService.createVisit
  registerVisitFeedback: typeof closeoutService.registerVisitFeedback
  respondVisit: typeof closeoutService.respondVisit
  confirmVisit: typeof closeoutService.confirmVisit
  saveEvaluation: typeof closeoutService.saveEvaluation
  submitEvaluation: typeof closeoutService.submitEvaluation
  reviewEvaluation: typeof closeoutService.reviewEvaluation
  importGeoJson: typeof spatialService.importGeoJson
  saveLayerPreference: typeof spatialService.saveViewPreference
  openConfigDraft: typeof administrationService.openDraft
  setApprovalRoute: typeof administrationService.setApprovalRoute
  setDictionary: typeof administrationService.setDictionary
  setInterface: typeof administrationService.setInterface
  setTemplateVersion: typeof administrationService.setTemplateVersion
  setAccessScopes: typeof administrationService.setAccessScopes
  importPeople: typeof administrationService.importPeople
  publishConfig: typeof administrationService.publish
  retryInterfaceJob: typeof administrationService.retryInterfaceJob
  createMockBackup: typeof administrationService.createMockBackup
  restoreMockBackup: typeof administrationService.restoreMockBackup
  simulateDuplicateNotificationSubmission: typeof administrationService.simulateDuplicateNotificationSubmission
  queryAudit: typeof administrationService.queryAudit
}

let loadVersion = 0

function wrapError(error: unknown) {
  return error instanceof ServiceError
    ? error
    : new ServiceError('SERVICE_ERROR', '交付与系统配置操作失败，请稍后重试。')
}

export const useCloseoutAdmin = create<CloseoutAdminState>((set) => {
  const run = <T,>(command: () => T): T => {
    try {
      const result = command()
      const actorId = useProduction.getState().actorId
      const data = collect(actorId)
      set({ data })
      syncProduction(data)
      return result
    } catch (error) {
      const serviceError = wrapError(error)
      const actorId = useProduction.getState().actorId
      const data = collect(actorId)
      set({ data })
      syncProduction(data)
      throw serviceError
    }
  }
  return {
    data: null,
    loading: false,
    error: null,
    syncSnapshot() {
      const actorId = useProduction.getState().actorId
      const data = collect(actorId)
      set({ data, error: null })
      syncProduction(data)
    },
    async load(actorId, scenario = useProduction.getState().scenario) {
      const version = ++loadVersion
      set({ loading: true, error: null })
      try {
        const [delivery, closeout, spatial, administration] = await Promise.all([
          deliveryService.listAll(scenario),
          closeoutService.listAll(scenario),
          spatialService.listAll(actorId, scenario),
          administrationService.listAll(actorId, scenario),
        ])
        if (version !== loadVersion) return
        const data: CloseoutAdminData = {
          batches: delivery.batches,
          archives: delivery.archives,
          closeouts: closeout.closeouts,
          visits: closeout.visits,
          evaluations: closeout.evaluations,
          objects: spatial.objects,
          layers: spatial.layers,
          preferences: spatial.preferences,
          projects: spatial.projects,
          releases: administration.releases,
          jobs: administration.jobs,
          backups: administration.backups,
          restoreRuns: administration.restoreRuns,
          auditEvents: administration.auditEvents,
        }
        set({ data, loading: false })
        syncProduction(data, delivery.todos)
      } catch (error) {
        if (version === loadVersion) set({ error: wrapError(error), loading: false })
      }
    },
    createDeliveryDraft: (...args) => run(() => deliveryService.createDraft(...args)),
    setDeliveryRecipient: (...args) => run(() => deliveryService.setRecipient(...args)),
    recordProductQuality: (...args) => run(() => deliveryService.recordQuality(...args)),
    addSignatureEvidence: (...args) => run(() => deliveryService.addSignature(...args)),
    submitDelivery: (...args) => run(() => deliveryService.submitDelivery(...args)),
    processDeliveryReceipt: (...args) => run(() => deliveryService.processReceipt(...args)),
    createDeliveryResubmission: (...args) => run(() => deliveryService.createResubmission(...args)),
    createArchiveTransfer: (...args) => run(() => deliveryService.createArchiveTransfer(...args)),
    processArchive: (...args) => run(() => deliveryService.processArchive(...args)),
    getCloseoutReadiness: (...args) => closeoutService.readiness(...args),
    requestClose: (...args) => run(() => closeoutService.requestClose(...args)),
    decideClose: (...args) => run(() => closeoutService.decideClose(...args)),
    requestReopen: (...args) => run(() => closeoutService.requestReopen(...args)),
    decideReopen: (...args) => run(() => closeoutService.decideReopen(...args)),
    updateFollowup: (...args) => run(() => closeoutService.updateFollowup(...args)),
    createVisit: (...args) => run(() => closeoutService.createVisit(...args)),
    registerVisitFeedback: (...args) => run(() => closeoutService.registerVisitFeedback(...args)),
    respondVisit: (...args) => run(() => closeoutService.respondVisit(...args)),
    confirmVisit: (...args) => run(() => closeoutService.confirmVisit(...args)),
    saveEvaluation: (...args) => run(() => closeoutService.saveEvaluation(...args)),
    submitEvaluation: (...args) => run(() => closeoutService.submitEvaluation(...args)),
    reviewEvaluation: (...args) => run(() => closeoutService.reviewEvaluation(...args)),
    importGeoJson: (...args) => run(() => spatialService.importGeoJson(...args)),
    saveLayerPreference: (...args) => run(() => spatialService.saveViewPreference(...args)),
    openConfigDraft: (...args) => run(() => administrationService.openDraft(...args)),
    setApprovalRoute: (...args) => run(() => administrationService.setApprovalRoute(...args)),
    setDictionary: (...args) => run(() => administrationService.setDictionary(...args)),
    setInterface: (...args) => run(() => administrationService.setInterface(...args)),
    setTemplateVersion: (...args) => run(() => administrationService.setTemplateVersion(...args)),
    setAccessScopes: (...args) => run(() => administrationService.setAccessScopes(...args)),
    importPeople: (...args) => run(() => administrationService.importPeople(...args)),
    publishConfig: (...args) => run(() => administrationService.publish(...args)),
    retryInterfaceJob: (...args) => run(() => administrationService.retryInterfaceJob(...args)),
    createMockBackup: (...args) => run(() => administrationService.createMockBackup(...args)),
    restoreMockBackup: (...args) => run(() => administrationService.restoreMockBackup(...args)),
    simulateDuplicateNotificationSubmission: (...args) =>
      run(() => administrationService.simulateDuplicateNotificationSubmission(...args)),
    queryAudit: (...args) => administrationService.queryAudit(...args),
  }
})
