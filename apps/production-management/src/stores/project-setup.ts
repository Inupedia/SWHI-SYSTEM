import { create } from 'zustand'
import {
  confirmApplicationArchive,
  decideApplication,
  listApplicationMaterialReferences,
  saveApplicationDraft,
  submitApplication,
  withdrawApplication,
  type ApplicationDraftInput,
  type ApplicationMaterialReference,
} from '../services/applications'
import {
  completeMaterialRegistration,
  decideMaterialAccess,
  getPreviewUrl,
  getDownloadUrl,
  getStageMaterialDetail,
  listStageMaterials,
  requestMaterialAccess,
  revokeMaterialGrant,
  saveMaterialDraft,
  uploadMaterialFile,
  verifyMaterial,
  withdrawMaterialAccess,
  type MaterialDetailResult,
  type MaterialDraftInput,
} from '../services/materials'
import { addTeamAppointment, addTeamAppointments, endTeamAppointment, updateParticipatingDisciplines, type TeamAppointmentInput } from '../services/team'
import { mockDatabase, productionService, ServiceError } from '../services/production'
import { useProduction } from './production'
import { classifyEnterpriseApiError } from '../integration/enterprise-api'
import { useSystemHostStatus } from '../integration/host-status'
import {
  decideEnterpriseApplication,
  getEnterpriseApplication,
  listEnterpriseApplications,
  saveEnterpriseApplicationDraft,
  submitEnterpriseApplication,
} from '../services/enterprise-applications'
import type {
  ApplicationStatus,
  ContractReference,
  Material,
  ProjectApplication,
  TeamAppointment,
} from '../types/domain'
import type { MaterialRight } from '../types/domain'
import type { MaterialDirectoryEntry } from '../services/materials'

interface ProjectSetupData {
  contracts: ContractReference[]
  applications: ProjectApplication[]
  teamAppointments: TeamAppointment[]
}
interface State {
  data: ProjectSetupData | null
  loading: boolean
  error: ServiceError | null
  load: () => Promise<void>
  openApplication: (id: string) => Promise<ProjectApplication>
  rememberApplicationProject: (projectId: string) => void
  selectedProjectId: string
  saveApplication: (
    input: ApplicationDraftInput,
    id?: string,
    expectedRevision?: number,
  ) => Promise<ProjectApplication>
  submitApplication: (id: string) => Promise<ProjectApplication>
  withdrawApplication: (id: string) => Promise<ProjectApplication>
  decideApplication: (
    id: string,
    decision: '同意' | '退回',
    opinion: string,
  ) => Promise<ProjectApplication>
  archiveApplication: (id: string, code: string) => Promise<ProjectApplication>
  listApplicationMaterialReferences: (contractId: string) => Promise<ApplicationMaterialReference[]>
  listMaterials: (projectId: string, stageId: string) => Promise<MaterialDirectoryEntry[]>
  getMaterialDetail: (id: string) => Promise<MaterialDetailResult>
  saveMaterialDraft: (input: MaterialDraftInput) => Promise<Material>
  uploadMaterialFile: (id: string, file: File, note: string, documentId?: string, expectedVersionId?: string) => Promise<void>
  completeMaterialRegistration: (id: string) => Promise<void>
  verifyMaterial: (id: string, input: { result: '合格' | '不合格'; disposition: '退回' | '待补充' | '其他'; content: string; peopleIds: string[] }) => Promise<void>
  requestMaterialAccess: (id: string, rights: MaterialRight[], reason: string) => Promise<void>
  decideMaterialAccess: (requestId: string, decision: '同意' | '驳回', note: string) => Promise<void>
  withdrawMaterialAccess: (requestId: string) => Promise<void>
  revokeMaterialGrant: (grantId: string, reason: string) => Promise<void>
  previewMaterialFile: (materialId: string, documentId: string, versionId: string) => string
  downloadMaterialFile: (materialId: string, documentId: string, versionId: string) => string
  addTeamAppointment: (input: TeamAppointmentInput) => Promise<void>
  addTeamAppointments: (inputs: TeamAppointmentInput[]) => Promise<void>
  endTeamAppointment: (appointmentId: string) => Promise<void>
  updateParticipatingDisciplines: (projectId: string, stageId: string, disciplineIds: string[]) => Promise<void>
  setApplicationStatusFilter: (status: ApplicationStatus | '') => void
  applicationStatusFilter: ApplicationStatus | ''
}

function syncProductionFromSetup() {
  useProduction.setState((state) =>
    state.data
      ? {
          data: {
            ...state.data,
            projects: structuredClone(mockDatabase.projects),
            applications: structuredClone(mockDatabase.applications),
            teamAppointments: structuredClone(mockDatabase.teamAppointments),
            materials: structuredClone(mockDatabase.materials),
            materialFolders: structuredClone(mockDatabase.materialFolders),
            materialDocuments: structuredClone(mockDatabase.materialDocuments),
            materialGrants: structuredClone(mockDatabase.materialGrants),
            materialAccessRequests: structuredClone(mockDatabase.materialAccessRequests),
            materialVerifications: structuredClone(mockDatabase.materialVerifications),
            todos: structuredClone(mockDatabase.todos),
          },
        }
      : {},
  )
}

function hostedApplicationsReady() {
  const host = useSystemHostStatus.getState()
  return host.hosted && host.businessAuth === 'authenticated'
}

function updateApplication(
  set: (partial: Partial<State> | ((state: State) => Partial<State>)) => void,
  application: ProjectApplication,
) {
  set((state) => ({
    data: state.data
      ? {
          ...state.data,
          applications: [
            application,
            ...state.data.applications.filter((item) => item.id !== application.id),
          ],
        }
      : state.data,
  }))
  if (!hostedApplicationsReady()) syncProductionFromSetup()
}

function asServiceError(error: unknown) {
  if (error instanceof ServiceError) return error
  const classified = classifyEnterpriseApiError(error)
  return new ServiceError(
    classified.kind === 'forbidden' ? 'FORBIDDEN' : 'SERVICE_ERROR',
    classified.message,
  )
}

export const useProjectSetup = create<State>((set, get) => ({
  data: null,
  loading: false,
  error: null,
  applicationStatusFilter: '',
  selectedProjectId: '',
  rememberApplicationProject(projectId) {
    set({ selectedProjectId: projectId })
  },
  async load() {
    set({ loading: true, error: null })
    if (hostedApplicationsReady()) {
      try {
        const applications = await listEnterpriseApplications()
        set({
          data: { contracts: [], applications, teamAppointments: [] },
          loading: false,
        })
      } catch (error) {
        set({ error: asServiceError(error), loading: false })
      }
      return
    }
    try {
      const data = await productionService.bootstrap(useProduction.getState().scenario)
      set({
        data: {
          contracts: data.contracts,
          applications: data.applications,
          teamAppointments: data.teamAppointments,
        },
        loading: false,
      })
      syncProductionFromSetup()
    } catch (error) {
      set({ error: asServiceError(error), loading: false })
    }
  },
  async openApplication(id) {
    try {
      if (!hostedApplicationsReady()) {
        const application = get().data?.applications.find((item) => item.id === id)
        if (!application) throw new ServiceError('NOT_FOUND', '没有找到这条立项申请。')
        return application
      }
      const application = await getEnterpriseApplication(id)
      updateApplication(set, application)
      return application
    } catch (error) {
      throw asServiceError(error)
    }
  },
  async saveApplication(input, id, expectedRevision) {
    try {
      if (hostedApplicationsReady()) {
        const projectId = id || get().selectedProjectId
        const application = await saveEnterpriseApplicationDraft(input, projectId)
        updateApplication(set, application)
        return application
      }
      const actorId = useProduction.getState().actorId
      const application = await saveApplicationDraft(input, actorId, id, expectedRevision)
      updateApplication(set, application)
      return application
    } catch (error) {
      const serviceError = asServiceError(error)
      throw serviceError
    }
  },
  async submitApplication(id) {
    try {
      if (hostedApplicationsReady()) {
        const application = await submitEnterpriseApplication(id)
        updateApplication(set, application)
        return application
      }
      const application = await submitApplication(id, useProduction.getState().actorId)
      updateApplication(set, application)
      return application
    } catch (error) {
      const serviceError = asServiceError(error)
      throw serviceError
    }
  },
  async withdrawApplication(id) {
    try {
      if (hostedApplicationsReady()) {
        throw new ServiceError('CONFLICT', '当前立项流程没有提供撤回接口。')
      }
      const application = await withdrawApplication(id, useProduction.getState().actorId)
      updateApplication(set, application)
      return application
    } catch (error) {
      const serviceError = asServiceError(error)
      throw serviceError
    }
  },
  async decideApplication(id, decision, opinion) {
    try {
      if (hostedApplicationsReady()) {
        const application = await decideEnterpriseApplication(id, decision, opinion)
        updateApplication(set, application)
        return application
      }
      const application = await decideApplication(
        id,
        useProduction.getState().actorId,
        decision,
        opinion,
      )
      updateApplication(set, application)
      return application
    } catch (error) {
      const serviceError = asServiceError(error)
      throw serviceError
    }
  },
  async archiveApplication(id, code) {
    try {
      if (hostedApplicationsReady()) {
        throw new ServiceError('CONFLICT', '当前立项流程没有提供建档确认接口。')
      }
      const application = await confirmApplicationArchive(
        id,
        useProduction.getState().actorId,
        code,
      )
      updateApplication(set, application)
      await useProduction.getState().load()
      return application
    } catch (error) {
      const serviceError = asServiceError(error)
      throw serviceError
    }
  },
  async listApplicationMaterialReferences(contractId) {
    try {
      if (hostedApplicationsReady()) return []
      return await listApplicationMaterialReferences(contractId, useProduction.getState().actorId)
    } catch (error) {
      const serviceError = asServiceError(error)
      throw serviceError
    }
  },
  async listMaterials(projectId, stageId) {
    try {
      return await listStageMaterials(projectId, stageId, useProduction.getState().actorId)
    } catch (error) {
      const serviceError = asServiceError(error)
      throw serviceError
    }
  },
  async getMaterialDetail(id) {
    try {
      return await getStageMaterialDetail(id, useProduction.getState().actorId)
    } catch (error) {
      const serviceError = asServiceError(error)
      throw serviceError
    }
  },
  async saveMaterialDraft(input) {
    try {
      const material = await saveMaterialDraft(input, useProduction.getState().actorId)
      await get().load()
      return material
    } catch (error) {
      const serviceError = asServiceError(error)
      throw serviceError
    }
  },
  async uploadMaterialFile(id, file, note, documentId, expectedVersionId) {
    try {
      await uploadMaterialFile(id, useProduction.getState().actorId, file, note, documentId, expectedVersionId)
      await get().load()
    } catch (error) {
      const serviceError = asServiceError(error)
      throw serviceError
    }
  },
  async completeMaterialRegistration(id) {
    try {
      await completeMaterialRegistration(id, useProduction.getState().actorId)
      await get().load()
    } catch (error) {
      const serviceError = asServiceError(error)
      throw serviceError
    }
  },
  async verifyMaterial(id, input) {
    try {
      await verifyMaterial(id, useProduction.getState().actorId, input)
      await get().load()
    } catch (error) {
      const serviceError = asServiceError(error)
      throw serviceError
    }
  },
  async requestMaterialAccess(id, rights, reason) {
    try {
      await requestMaterialAccess(id, useProduction.getState().actorId, rights, reason)
      await get().load()
    } catch (error) {
      const serviceError = asServiceError(error)
      useProduction.setState((state) => state.data
        ? { data: { ...state.data, todos: structuredClone(mockDatabase.todos) } }
        : {})
      throw serviceError
    }
  },
  async decideMaterialAccess(requestId, decision, note) {
    try {
      await decideMaterialAccess(requestId, useProduction.getState().actorId, decision, note)
      await get().load()
    } catch (error) {
      const serviceError = asServiceError(error)
      throw serviceError
    }
  },
  async withdrawMaterialAccess(requestId) {
    try {
      await withdrawMaterialAccess(requestId, useProduction.getState().actorId)
      await get().load()
    } catch (error) {
      const serviceError = asServiceError(error)
      throw serviceError
    }
  },
  async revokeMaterialGrant(grantId, reason) {
    try {
      await revokeMaterialGrant(grantId, useProduction.getState().actorId, reason)
      await get().load()
    } catch (error) {
      const serviceError = asServiceError(error)
      throw serviceError
    }
  },
  previewMaterialFile(materialId, documentId, versionId) {
    return getPreviewUrl(materialId, documentId, versionId, useProduction.getState().actorId)
  },
  downloadMaterialFile(materialId, documentId, versionId) {
    return getDownloadUrl(materialId, documentId, versionId, useProduction.getState().actorId)
  },
  async addTeamAppointment(input) {
    try {
      await addTeamAppointment(input, useProduction.getState().actorId)
      await get().load()
    } catch (error) {
      const serviceError = asServiceError(error)
      throw serviceError
    }
  },
  async addTeamAppointments(inputs) {
    try {
      await addTeamAppointments(inputs, useProduction.getState().actorId)
      await get().load()
    } catch (error) {
      const serviceError = asServiceError(error)
      throw serviceError
    }
  },
  async endTeamAppointment(appointmentId) {
    try {
      await endTeamAppointment(appointmentId, useProduction.getState().actorId)
      await get().load()
    } catch (error) {
      const serviceError = asServiceError(error)
      throw serviceError
    }
  },
  async updateParticipatingDisciplines(projectId, stageId, disciplineIds) {
    try {
      await updateParticipatingDisciplines(projectId, stageId, disciplineIds, useProduction.getState().actorId)
      await get().load()
    } catch (error) {
      const serviceError = asServiceError(error)
      throw serviceError
    }
  },
  setApplicationStatusFilter(status) {
    set({ applicationStatusFilter: status })
  },
}))
