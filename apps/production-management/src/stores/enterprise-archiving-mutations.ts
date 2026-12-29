import { classifyEnterpriseApiError, enterpriseApi } from '@/integration/enterprise-api'
import { syncPmProjectSpaceAndLinks } from '@/integration/pm-files-controller'
import {
  mapEngineeringFormToBo,
  mapEngineeringVoToRecord,
  mapProjectFormToBo,
  mapProjectVoToRecord,
  type EngineeringArchiveInput,
  type EngineeringArchiveRecord,
  type ProjectArchiveInput,
  type ProjectArchiveRecord,
} from '@/services/enterprise-archiving'
import { useProduction } from '@/stores/production'
import type { EnterpriseArchivingState } from './enterprise-archiving'
import { ossIdsForPostSaveSync } from './enterprise-archiving-state'

type StoreSetter = (
  partial:
    | Partial<EnterpriseArchivingState>
    | ((state: EnterpriseArchivingState) => Partial<EnterpriseArchivingState>),
) => void

export async function performCreateEngineering(
  set: StoreSetter,
  input: EngineeringArchiveInput,
): Promise<EngineeringArchiveRecord> {
  const bo = mapEngineeringFormToBo(input)
  try {
    const vo = await enterpriseApi.pm.engineering.add(bo)
    if (!vo) {
      throw new Error('企业后端未返回新建工程数据。')
    }
    const record = mapEngineeringVoToRecord(vo)
    set((state) => ({
      mode: 'enterprise',
      statusKind: 'ready',
      statusMessage: null,
      engineerings: [record, ...state.engineerings.filter((item) => item.id !== record.id)],
      engineeringTotal: state.engineeringTotal + 1,
      selectedEngineeringId: record.id,
      selectedEngineering: record,
    }))
    void syncPmProjectSpaceAndLinks({
      businessType: 'pm.engineering.archive',
      businessId: record.id,
      ossIds: ossIdsForPostSaveSync(record.ossIds, input.ossIds),
      category: 'approval',
    })
    return record
  } catch (error) {
    const classified = classifyEnterpriseApiError(error)
    set({ statusKind: classified.kind, statusMessage: classified.message })
    throw error
  }
}

export async function performUpdateEngineering(
  set: StoreSetter,
  id: string,
  input: EngineeringArchiveInput,
): Promise<EngineeringArchiveRecord> {
  const bo = mapEngineeringFormToBo(input, id)
  try {
    const vo = await enterpriseApi.pm.engineering.update(bo)
    if (!vo) {
      throw new Error('企业后端未返回更新后的工程数据。')
    }
    const record = mapEngineeringVoToRecord(vo)
    set((state) => ({
      mode: 'enterprise',
      statusKind: 'ready',
      statusMessage: null,
      engineerings: state.engineerings.map((item) => (item.id === record.id ? record : item)),
      selectedEngineering:
        state.selectedEngineering?.id === record.id ? record : state.selectedEngineering,
    }))
    void syncPmProjectSpaceAndLinks({
      businessType: 'pm.engineering.archive',
      businessId: record.id,
      ossIds: ossIdsForPostSaveSync(record.ossIds, input.ossIds),
      category: 'approval',
    })
    return record
  } catch (error) {
    const classified = classifyEnterpriseApiError(error)
    set({ statusKind: classified.kind, statusMessage: classified.message })
    throw error
  }
}

export async function performCreateProject(
  set: StoreSetter,
  input: ProjectArchiveInput,
): Promise<ProjectArchiveRecord> {
  const bo = mapProjectFormToBo(input)
  try {
    const vo = await enterpriseApi.pm.project.add(bo)
    if (!vo) {
      throw new Error('企业后端未返回新建项目数据。')
    }
    const record = mapProjectVoToRecord(vo)
    set((state) => ({
      mode: 'enterprise',
      statusKind: 'ready',
      statusMessage: null,
      projects: [record, ...state.projects.filter((item) => item.id !== record.id)],
      projectTotal: state.projectTotal + 1,
      selectedProject: record,
    }))
    void syncPmProjectSpaceAndLinks({
      businessType: 'pm.project.approval',
      businessId: record.id,
      projectId: record.id,
      projectName: record.projectName,
      projectCode: record.projectCode,
      ossIds: ossIdsForPostSaveSync(record.ossIds, input.ossIds),
      category: 'approval',
    })
    await useProduction.getState().refreshDirectory()
    return record
  } catch (error) {
    const classified = classifyEnterpriseApiError(error)
    set({ statusKind: classified.kind, statusMessage: classified.message })
    throw error
  }
}

export async function performUpdateProject(
  set: StoreSetter,
  get: () => EnterpriseArchivingState,
  id: string,
  input: ProjectArchiveInput,
): Promise<ProjectArchiveRecord> {
  const current =
    get().projects.find((item) => item.id === id) ??
    (get().selectedProject?.id === id ? get().selectedProject : null)
  const bo = {
    ...mapProjectFormToBo(input, id),
    ...(current?.approvalBasis ? { approvalBasis: current.approvalBasis } : {}),
    ...(current?.workContent ? { workContent: current.workContent } : {}),
    ...(current?.resourceDivision ? { resourceDivision: current.resourceDivision } : {}),
    ...(current?.technicalRequirement ? { technicalRequirement: current.technicalRequirement } : {}),
    ...(current?.timeRequirement ? { timeRequirement: current.timeRequirement } : {}),
    ...(current?.safetyRequirement ? { safetyRequirement: current.safetyRequirement } : {}),
    ...(current?.otherMatters ? { otherMatters: current.otherMatters } : {}),
  }
  try {
    const vo = await enterpriseApi.pm.project.update(bo)
    if (!vo) {
      throw new Error('企业后端未返回更新后的项目数据。')
    }
    const record = mapProjectVoToRecord(vo)
    set((state) => ({
      mode: 'enterprise',
      statusKind: 'ready',
      statusMessage: null,
      projects: state.projects.map((item) => (item.id === record.id ? record : item)),
      selectedProject: state.selectedProject?.id === record.id ? record : state.selectedProject,
    }))
    void syncPmProjectSpaceAndLinks({
      businessType: 'pm.project.approval',
      businessId: record.id,
      projectId: record.id,
      projectName: record.projectName,
      projectCode: record.projectCode,
      ossIds: ossIdsForPostSaveSync(record.ossIds, input.ossIds),
      category: 'approval',
    })
    await useProduction.getState().refreshDirectory()
    return record
  } catch (error) {
    const classified = classifyEnterpriseApiError(error)
    set({ statusKind: classified.kind, statusMessage: classified.message })
    throw error
  }
}
