import { create } from 'zustand'
import { projectPage } from '@/services/enterprise-directory'
import { createRuoYiCondition } from '@swhi/api-client/legacy'
import {
  classifyEnterpriseApiError,
  enterpriseApi,
  type EnterpriseErrorKind,
} from '@/integration/enterprise-api'
import { ProductionApiError } from '@/integration/production-api'
import { useSystemHostStatus } from '@/integration/host-status'
import { syncPmProjectSpaceAndLinks } from '@/integration/pm-files-controller'
import {
  buildFallbackArchivingRecords,
  buildFallbackDictionaries,
  buildFallbackUsersAndDeptTree,
  ENTERPRISE_DICT_TYPES,
  isEnterpriseOssId,
  mapDeptAndUserTreeVos,
  mapDictDataVosToOptions,
  mapEngineeringFormToBo,
  mapEngineeringVoToRecord,
  mapProjectFormToBo,
  mapProjectVoToRecord,
  mapSysOssUploadVoToAttachment,
  mapSysOssVoToAttachment,
  mapSysUserVosToOptions,
  toIdString,
  type EngineeringArchiveInput,
  type EngineeringArchiveRecord,
  type EnterpriseAttachment,
  type EnterpriseDeptUserNode,
  type EnterpriseDictOption,
  type EnterpriseUserOption,
  type ProjectArchiveInput,
  type ProjectArchiveRecord,
} from '@/services/enterprise-archiving'

export type ArchivingDataMode = 'enterprise' | 'fallback'
export type ArchivingStatusKind = 'idle' | 'ready' | EnterpriseErrorKind

interface LoadEngineeringsOptions {
  selectSoleEngineering?: boolean
  page?: number
  pageSize?: number
  search?: string
}

interface LoadProjectsOptions {
  engineeringId?: string | null
  page?: number
  pageSize?: number
  search?: string
}

export interface EnterpriseArchivingState {
  mode: ArchivingDataMode
  statusKind: ArchivingStatusKind
  statusMessage: string | null

  engineerings: EngineeringArchiveRecord[]
  engineeringTotal: number
  engineeringPage: number
  engineeringPageSize: number
  engineeringSearch: string
  engineeringLoading: boolean
  selectedEngineeringId: string | null
  selectedEngineering: EngineeringArchiveRecord | null

  projects: ProjectArchiveRecord[]
  projectTotal: number
  projectPage: number
  projectPageSize: number
  projectSearch: string
  projectLoading: boolean
  selectedProject: ProjectArchiveRecord | null

  referenceSource: ArchivingDataMode
  referenceLoaded: boolean
  referenceLoading: boolean
  dictionaries: Record<string, EnterpriseDictOption[]>
  users: EnterpriseUserOption[]
  deptUserTree: EnterpriseDeptUserNode[]

  attachmentsByOssId: Record<string, EnterpriseAttachment>
  uploadingAttachment: boolean

  loadEngineerings: (options?: LoadEngineeringsOptions) => Promise<void>
  loadEngineeringDetail: (id: string) => Promise<EngineeringArchiveRecord | null>
  createEngineering: (input: EngineeringArchiveInput) => Promise<EngineeringArchiveRecord>
  updateEngineering: (id: string, input: EngineeringArchiveInput) => Promise<EngineeringArchiveRecord>

  selectEngineering: (engineeringId: string | null) => Promise<void>
  loadProjects: (options?: LoadProjectsOptions) => Promise<void>
  loadProjectDetail: (id: string) => Promise<ProjectArchiveRecord | null>
  createProject: (input: ProjectArchiveInput) => Promise<ProjectArchiveRecord>
  updateProject: (id: string, input: ProjectArchiveInput) => Promise<ProjectArchiveRecord>

  loadSystemReferenceData: (force?: boolean) => Promise<void>
  uploadAttachment: (file: Blob, fileName?: string) => Promise<EnterpriseAttachment>
  resolveAttachments: (ossIds: readonly string[]) => Promise<EnterpriseAttachment[]>
  reset: () => void
}

function initialReferenceState() {
  const { users, deptUserTree } = buildFallbackUsersAndDeptTree()
  return {
    referenceSource: 'fallback' as ArchivingDataMode,
    referenceLoaded: false,
    referenceLoading: false,
    dictionaries: buildFallbackDictionaries(),
    users,
    deptUserTree,
  }
}

function buildInitialState() {
  return {
    mode: 'fallback' as ArchivingDataMode,
    statusKind: 'idle' as ArchivingStatusKind,
    statusMessage: null as string | null,

    engineerings: [] as EngineeringArchiveRecord[],
    engineeringTotal: 0,
    engineeringPage: 1,
    engineeringPageSize: 10,
    engineeringSearch: '',
    engineeringLoading: false,
    selectedEngineeringId: null as string | null,
    selectedEngineering: null as EngineeringArchiveRecord | null,

    projects: [] as ProjectArchiveRecord[],
    projectTotal: 0,
    projectPage: 1,
    projectPageSize: 10,
    projectSearch: '',
    projectLoading: false,
    selectedProject: null as ProjectArchiveRecord | null,

    ...initialReferenceState(),

    attachmentsByOssId: {} as Record<string, EnterpriseAttachment>,
    uploadingAttachment: false,
  }
}

let engineeringRequestSeq = 0
let projectRequestSeq = 0
let projectDetailSeq = 0
let referenceRequestSeq = 0

function isStandaloneOfflineMode(): boolean {
  const host = useSystemHostStatus.getState()
  return !host.hosted && host.businessAuth === 'idle'
}

function ossIdsForPostSaveSync(
  recordOssIds: readonly string[],
  submittedOssIds?: readonly string[],
): string[] {
  const fromRecord = recordOssIds.map((id) => id.trim()).filter(isEnterpriseOssId)
  if (fromRecord.length > 0) return fromRecord
  return (submittedOssIds ?? []).map((id) => id.trim()).filter(isEnterpriseOssId)
}

function filterFallbackEngineerings(
  records: EngineeringArchiveRecord[],
  search: string,
  page: number,
  pageSize: number,
) {
  const needle = search.trim().toLowerCase()
  const filtered = needle
    ? records.filter(
        (item) =>
          item.engineeringName.toLowerCase().includes(needle) ||
          item.engineeringCode.toLowerCase().includes(needle) ||
          item.ownerName.toLowerCase().includes(needle),
      )
    : records
  const start = (page - 1) * pageSize
  return {
    rows: filtered.slice(start, start + pageSize),
    total: filtered.length,
  }
}

function filterFallbackProjects(
  records: ProjectArchiveRecord[],
  engineeringId: string | null,
  search: string,
  page: number,
  pageSize: number,
) {
  const needle = search.trim().toLowerCase()
  const filtered = records.filter((item) => {
    if (engineeringId && item.engineeringId !== engineeringId) return false
    if (!needle) return true
    return (
      item.projectName.toLowerCase().includes(needle) ||
      item.projectCode.toLowerCase().includes(needle) ||
      item.engineeringName.toLowerCase().includes(needle)
    )
  })
  const start = (page - 1) * pageSize
  return {
    rows: filtered.slice(start, start + pageSize),
    total: filtered.length,
  }
}

export const useEnterpriseArchiving = create<EnterpriseArchivingState>((set, get) => ({
  ...buildInitialState(),

  async loadEngineerings(options = {}) {
    const seq = ++engineeringRequestSeq
    const page = options.page ?? get().engineeringPage
    const pageSize = options.pageSize ?? get().engineeringPageSize
    const search = options.search ?? get().engineeringSearch

    set({
      engineeringPage: page,
      engineeringPageSize: pageSize,
      engineeringSearch: search,
      engineeringLoading: true,
    })

    if (isStandaloneOfflineMode()) {
      const fallback = buildFallbackArchivingRecords()
      const paged = filterFallbackEngineerings(fallback.engineerings, search, page, pageSize)
      set({
        mode: 'fallback',
        statusKind: 'unavailable',
        statusMessage: '当前处于独立预览模式，展示本地演示建档数据；接入企业后端后将自动切换为实时数据。',
        engineerings: paged.rows,
        engineeringTotal: paged.total,
        engineeringLoading: false,
      })
      return
    }

    try {
      const conditions = search.trim()
        ? [createRuoYiCondition('engineeringName', 'like', search.trim())]
        : undefined
      const pageData = await enterpriseApi.pm.engineering.page({
        pageNum: page,
        pageSize,
        sortField: 'createTime',
        sortType: 'desc',
        conditions,
      })
      if (seq !== engineeringRequestSeq) {
        return
      }
      const rows = pageData.rows.map(mapEngineeringVoToRecord)
      set({
        mode: 'enterprise',
        statusKind: 'ready',
        statusMessage: null,
        engineerings: rows,
        engineeringTotal: pageData.total,
        engineeringPage: pageData.current,
        engineeringPageSize: pageData.size || pageSize,
        engineeringLoading: false,
      })
      if (options.selectSoleEngineering && pageData.total === 1 && rows.length === 1 && rows[0]?.id && !get().selectedEngineeringId) {
        await get().selectEngineering(rows[0].id)
      }
    } catch (error) {
      if (seq !== engineeringRequestSeq) {
        return
      }
      const classified = classifyEnterpriseApiError(error)
      if (classified.kind === 'unavailable') {
        const fallback = buildFallbackArchivingRecords()
        const paged = filterFallbackEngineerings(fallback.engineerings, search, page, pageSize)
        set({
          mode: 'fallback',
          statusKind: 'unavailable',
          statusMessage: classified.message,
          engineerings: paged.rows,
          engineeringTotal: paged.total,
          engineeringLoading: false,
        })
        return
      }
      // 423 locked / 401 unauthorized / 403 forbidden / 5xx: surface explicit error, never silently swap to mock!
      set({
        statusKind: classified.kind,
        statusMessage: classified.message,
        engineeringLoading: false,
      })
    }
  },

  async loadEngineeringDetail(id) {
    const normalizedId = toIdString(id)
    if (get().mode === 'fallback') {
      const fallback =
        get().engineerings.find((item) => item.id === normalizedId) ??
        buildFallbackArchivingRecords().engineerings.find((item) => item.id === normalizedId) ??
        null
      set({ selectedEngineering: fallback })
      return fallback
    }
    try {
      const vo = await enterpriseApi.pm.engineering.details({
        conditions: [createRuoYiCondition('id', 'eq', normalizedId)],
      })
      const record = vo ? mapEngineeringVoToRecord(vo) : null
      set({ selectedEngineering: record, mode: 'enterprise', statusKind: 'ready', statusMessage: null })
      if (record && record.ossIds.length > 0) {
        void get().resolveAttachments(record.ossIds)
      }
      return record
    } catch (error) {
      const classified = classifyEnterpriseApiError(error)
      set({ statusKind: classified.kind, statusMessage: classified.message })
      throw error
    }
  },

  async createEngineering(input) {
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
  },

  async updateEngineering(id, input) {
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
  },

  async selectEngineering(engineeringId) {
    set({ selectedEngineeringId: engineeringId, projectPage: 1, selectedProject: null, projects: [], projectTotal: 0 })
    await get().loadProjects({ engineeringId, page: 1 })
  },

  async loadProjects(options = {}) {
    const seq = ++projectRequestSeq
    const engineeringId =
      options.engineeringId !== undefined ? options.engineeringId : get().selectedEngineeringId
    const page = options.page ?? get().projectPage
    const pageSize = options.pageSize ?? get().projectPageSize
    const search = options.search ?? get().projectSearch

    set({
      selectedEngineeringId: engineeringId,
      projectPage: page,
      projectPageSize: pageSize,
      projectSearch: search,
      projectLoading: true,
    })

    if (isStandaloneOfflineMode()) {
      const fallback = buildFallbackArchivingRecords()
      const paged = filterFallbackProjects(fallback.projects, engineeringId, search, page, pageSize)
      set({
        mode: 'fallback',
        statusKind: 'unavailable',
        statusMessage: '当前处于独立预览模式，展示本地演示建档数据；接入企业后端后将自动切换为实时数据。',
        projects: paged.rows,
        projectTotal: paged.total,
        projectLoading: false,
      })
      return
    }

    try {
      if (!engineeringId?.trim()) {
        set({ projects: [], selectedProject: null, projectTotal: 0, projectLoading: false })
        return
      }
      const pageData = await projectPage(engineeringId.trim(), page, pageSize, search)
      if (seq !== projectRequestSeq) {
        return
      }
      const rows = pageData.rows.map(mapProjectVoToRecord)
      set({
        mode: 'enterprise',
        statusKind: 'ready',
        statusMessage: null,
        projects: rows,
        projectTotal: pageData.total,
        projectPage: pageData.current,
        projectPageSize: pageData.size || pageSize,
        projectLoading: false,
      })
    } catch (error) {
      if (seq !== projectRequestSeq) {
        return
      }
      const classified = classifyEnterpriseApiError(error)
      if (classified.kind === 'unavailable') {
        const fallback = buildFallbackArchivingRecords()
        const paged = filterFallbackProjects(fallback.projects, engineeringId, search, page, pageSize)
        set({
          mode: 'fallback',
          statusKind: 'unavailable',
          statusMessage: classified.message,
          projects: paged.rows,
          projectTotal: paged.total,
          projectLoading: false,
        })
        return
      }
      set({
        statusKind: classified.kind,
        statusMessage: classified.message,
        projectLoading: false,
      })
    }
  },

  async loadProjectDetail(id) {
    const seq = ++projectDetailSeq
    const normalizedId = toIdString(id)
    if (get().mode === 'fallback') {
      const fallback =
        get().projects.find((item) => item.id === normalizedId) ??
        buildFallbackArchivingRecords().projects.find((item) => item.id === normalizedId) ??
        null
      set({ selectedProject: fallback })
      return fallback
    }
    try {
      const vo = await enterpriseApi.pm.project.details({
        conditions: [createRuoYiCondition('id', 'eq', normalizedId)],
      })
      if (seq !== projectDetailSeq) return null
      const record = vo ? mapProjectVoToRecord(vo) : null
      if (!record || record.id !== normalizedId) {
        set({ selectedProject: null })
        throw new Error('项目详情与所选项目不一致，请刷新后重试。')
      }
      set({ selectedProject: record, mode: 'enterprise', statusKind: 'ready', statusMessage: null })
      if (record && record.ossIds.length > 0) {
        void get().resolveAttachments(record.ossIds)
      }
      return record
    } catch (error) {
      const classified = classifyEnterpriseApiError(error)
      set({ statusKind: classified.kind, statusMessage: classified.message })
      throw error
    }
  },

  async createProject(input) {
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
      return record
    } catch (error) {
      const classified = classifyEnterpriseApiError(error)
      set({ statusKind: classified.kind, statusMessage: classified.message })
      throw error
    }
  },

  async updateProject(id, input) {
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
      return record
    } catch (error) {
      const classified = classifyEnterpriseApiError(error)
      set({ statusKind: classified.kind, statusMessage: classified.message })
      throw error
    }
  },

  async loadSystemReferenceData(force = false) {
    if (!force && (get().referenceLoaded || get().referenceLoading)) {
      return
    }
    const seq = ++referenceRequestSeq
    if (isStandaloneOfflineMode()) {
      const fallbackUsers = buildFallbackUsersAndDeptTree()
      set({
        referenceSource: 'fallback',
        referenceLoaded: true,
        referenceLoading: false,
        dictionaries: buildFallbackDictionaries(),
        users: fallbackUsers.users,
        deptUserTree: fallbackUsers.deptUserTree,
      })
      return
    }

    set((state) => ({
      referenceLoading: true,
      ...(force
        ? {
            referenceLoaded: false,
            ...(state.statusKind === 'unavailable' ||
            state.statusKind === 'unauthorized' ||
            state.statusKind === 'forbidden'
              ? { statusKind: 'idle' as ArchivingStatusKind, statusMessage: null }
              : {}),
          }
        : {}),
    }))
    const dictTypes = Object.values(ENTERPRISE_DICT_TYPES)
    const fallbackDicts = buildFallbackDictionaries()

    try {
      const [deptTreeResult, userListResult, ...dictResults] = await Promise.allSettled([
        enterpriseApi.system.dept.getDeptAndUserTree(),
        enterpriseApi.system.user.list({
          pageQuery: { pageNum: 1, pageSize: 200 },
          user: { nickName: '', phonenumber: '', userName: '' },
        }),
        ...dictTypes.map((dictType) => enterpriseApi.system.dict.dataTypeByDictType({ dictType })),
      ])

      if (seq !== referenceRequestSeq) {
        return
      }

      const allRejected = [deptTreeResult, userListResult, ...dictResults].every(
        (res) => res.status === 'rejected',
      )

      if (allRejected) {
        const firstReason = deptTreeResult.status === 'rejected' ? deptTreeResult.reason : null
        const classified = classifyEnterpriseApiError(firstReason)
        const fallbackUsers = buildFallbackUsersAndDeptTree()
        set({
          referenceSource: 'fallback',
          referenceLoaded: true,
          referenceLoading: false,
          dictionaries: fallbackDicts,
          users: fallbackUsers.users,
          deptUserTree: fallbackUsers.deptUserTree,
          ...(classified.kind === 'locked' || classified.kind === 'unauthorized'
            ? { statusKind: classified.kind, statusMessage: classified.message }
            : {}),
        })
        return
      }

      const nextDicts: Record<string, EnterpriseDictOption[]> = { ...fallbackDicts }
      dictTypes.forEach((dictType, idx) => {
        const res = dictResults[idx]
        if (res && res.status === 'fulfilled') {
          const mapped = mapDictDataVosToOptions(dictType, res.value)
          if (mapped.length > 0) {
            nextDicts[dictType] = mapped
          }
        }
      })

      const deptUserTree =
        deptTreeResult.status === 'fulfilled'
          ? mapDeptAndUserTreeVos(deptTreeResult.value)
          : buildFallbackUsersAndDeptTree().deptUserTree

      let users: EnterpriseUserOption[] =
        userListResult.status === 'fulfilled'
          ? mapSysUserVosToOptions(userListResult.value.rows)
          : []

      if (users.length === 0) {
        const deduped = new Map<string, EnterpriseUserOption>()
        for (const dept of deptUserTree) {
          for (const user of dept.users) {
            if (!deduped.has(user.userId)) {
              deduped.set(user.userId, user)
            }
          }
        }
        users = deduped.size > 0 ? [...deduped.values()] : buildFallbackUsersAndDeptTree().users
      }

      set((state) => ({
        referenceSource: 'enterprise',
        referenceLoaded: true,
        referenceLoading: false,
        dictionaries: nextDicts,
        users,
        deptUserTree,
        ...(state.statusKind === 'idle' ||
        state.statusKind === 'unavailable' ||
        state.statusKind === 'unauthorized' ||
        state.statusKind === 'forbidden'
          ? { statusKind: 'ready' as ArchivingStatusKind, statusMessage: null }
          : {}),
      }))
    } catch {
      if (seq !== referenceRequestSeq) {
        return
      }
      const fallbackUsers = buildFallbackUsersAndDeptTree()
      set({
        referenceSource: 'fallback',
        referenceLoaded: true,
        referenceLoading: false,
        dictionaries: fallbackDicts,
        users: fallbackUsers.users,
        deptUserTree: fallbackUsers.deptUserTree,
      })
    }
  },

  async uploadAttachment(file, fileName) {
    set({ uploadingAttachment: true })
    try {
      const resolvedName =
        fileName?.trim() || (typeof File !== 'undefined' && file instanceof File ? file.name : undefined)
      const uploaded = await enterpriseApi.resource.uploadFile(file, resolvedName)
      if (!uploaded?.ossId) {
        throw new ProductionApiError(502, 'INVALID_PAYLOAD', '服务端未返回有效的附件 ossId。')
      }
      const attachment = mapSysOssUploadVoToAttachment(uploaded, resolvedName)
      set((state) => ({
        uploadingAttachment: false,
        attachmentsByOssId: {
          ...state.attachmentsByOssId,
          [attachment.ossId]: attachment,
        },
      }))
      return attachment
    } catch (error) {
      const classified = classifyEnterpriseApiError(error)
      set({
        uploadingAttachment: false,
        ...(classified.kind === 'locked' || classified.kind === 'unauthorized'
          ? { statusKind: classified.kind, statusMessage: classified.message }
          : {}),
      })
      throw error
    }
  },

  async resolveAttachments(ossIds) {
    const normalized = [...new Set(ossIds.map((id) => toIdString(id)).filter(Boolean))]
    if (normalized.length === 0) return []

    const cached = get().attachmentsByOssId
    const missing = normalized.filter((id) => !cached[id])
    if (missing.length === 0) {
      return normalized.map((id) => cached[id]!)
    }

    if (isStandaloneOfflineMode()) {
      return normalized.map(
        (id) =>
          cached[id] ?? {
            ossId: id,
            originalName: `附件 ${id}`,
            fileName: `附件 ${id}`,
            fileSuffix: '',
            fileSize: '',
            url: '',
            downloadUrl: '',
          },
      )
    }

    try {
      const vos = await enterpriseApi.resource.oss.listByIds({ ossIds: missing })
      const mappedEntries: Record<string, EnterpriseAttachment> = {}
      for (const vo of vos) {
        const mapped = mapSysOssVoToAttachment(vo)
        if (mapped.ossId) {
          mappedEntries[mapped.ossId] = mapped
        }
      }
      set((state) => ({
        attachmentsByOssId: {
          ...state.attachmentsByOssId,
          ...mappedEntries,
        },
      }))
      const merged = { ...get().attachmentsByOssId, ...mappedEntries }
      return normalized.map(
        (id) =>
          merged[id] ?? {
            ossId: id,
            originalName: `附件 ${id}`,
            fileName: `附件 ${id}`,
            fileSuffix: '',
            fileSize: '',
            url: '',
            downloadUrl: enterpriseApi.resource.getDownloadUrl(id),
          },
      )
    } catch {
      return normalized.map(
        (id) =>
          cached[id] ?? {
            ossId: id,
            originalName: `附件 ${id}`,
            fileName: `附件 ${id}`,
            fileSuffix: '',
            fileSize: '',
            url: '',
            downloadUrl: enterpriseApi.resource.getDownloadUrl(id),
          },
      )
    }
  },

  reset() {
    engineeringRequestSeq += 1
    projectRequestSeq += 1
    projectDetailSeq += 1
    referenceRequestSeq += 1
    set(buildInitialState())
  },
}))
