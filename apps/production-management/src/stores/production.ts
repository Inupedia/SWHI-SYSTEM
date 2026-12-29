import { create } from 'zustand'
import { enterpriseApi, classifyEnterpriseApiError } from '../integration/enterprise-api'
import { loadEveryEnterpriseProject, loadProjectDirectory } from '../services/enterprise-directory'
import { buildEnterpriseSnapshot } from '../services/enterprise-snapshot'
import { clearEnterpriseSnapshot, installEnterpriseSnapshot, mockDatabase, productionService, ServiceError } from '../services/production'
import { addProjectStage, renameProjectStage, updateProjectBasics, type NewStageInput, type ProjectBasicsInput } from '../services/projects'
import {
  addEnterpriseProjectStage,
  applyHostedProjectStages,
  loadEnterpriseProjectStages,
  mapEnterpriseProjectStages,
} from '../services/enterprise-project-stage'
import { useSystemHostStatus } from '../integration/host-status'
import { useStandardForms } from './standard-forms'
import {
  ProductionApiError,
  type ServerProjectItem,
} from '../integration/production-api'
import { CURRENT_PERSON, type Database, type PageResult, type Project, type ProjectQuery, type Scenario, type Stage } from '../types/domain'
export interface ExportedProjectRecord extends Project {
  stageName?: string
  stageStart?: string
  stageEnd?: string
  leadName?: string
}
interface State {
  data: Database | null
  loading: boolean
  error: ServiceError | null
  scenario: Scenario
  actorId: string
  list: PageResult
  serverProjects: ServerProjectItem[] | null
  listSource: 'api' | 'mock'
  listLoading: boolean
  ensureDirectory: () => Promise<void>
  refreshDirectory: () => Promise<void>
  directoryReady: boolean
  directoryError: ServiceError | null
  listError: ServiceError | null
  snapshotVersion: number
  projectQuery: ProjectQuery
  recentIds: string[]
  load: () => Promise<void>
  queryProjects: (query: ProjectQuery) => Promise<void>
  setScenario: (scenario: Scenario) => void
  setActor: (personId: string) => void
  visit: (id: string) => void
  exportProjects: (query: ProjectQuery) => Promise<ExportedProjectRecord[]>
  updateProjectBasics: (projectId: string, input: ProjectBasicsInput) => Promise<Project>
  addProjectStage: (projectId: string, input: NewStageInput) => Promise<Stage>
  renameProjectStage: (projectId: string, stageId: string, name: string) => Promise<Stage>
}
let bootstrapVersion = 0
let queryVersion = 0
const hostedStageLoads = new Set<string>()

function hostedEnterpriseReady() {
  const host = useSystemHostStatus.getState()
  return host.hosted && host.businessAuth === 'authenticated'
}

async function refreshHostedProjectStages(projectId: string, currentStageName?: string) {
  const state = useProduction.getState()
  const data = state.data
  const project = data?.projects.find((item) => item.id === projectId)
  const fallback = data?.stages.find((item) => item.projectId === projectId && item.id === project?.currentStageId)
    ?? data?.stages.find((item) => item.projectId === projectId)
  if (!data || !project || !fallback) return null
  const rows = await loadEnterpriseProjectStages(projectId)
  const mapped = mapEnterpriseProjectStages(projectId, rows, fallback, currentStageName || fallback.name)
  const next = applyHostedProjectStages(data, projectId, mapped.stages, mapped.currentStageId)
  installEnterpriseSnapshot(next, state.actorId)
  useProduction.setState((current) => ({
    data: structuredClone(next),
    snapshotVersion: current.snapshotVersion + 1,
  }))
  return mapped
}
export const defaultQuery: ProjectQuery = {
  search: '',
  status: '',
  type: '',
  region: '',
  basin: '',
  leadId: '',
  stage: '',
  sort: 'updated',
  page: 1,
  pageSize: 20,
}
const SCENARIO_KEY = 'swhi:scenario'
const ACTOR_KEY = 'swhi:actor'
const scenarioValues: Scenario[] = ['normal', 'empty', 'error', 'forbidden', 'slow']

function readSession(key: string): string | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem(key)
  } catch {
    return null
  }
}

function writeSession(key: string, value: string) {
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(key, value)
  } catch {
    // Storage can be unavailable in private or restricted contexts.
  }
}

const initialScenario = (): Scenario => {
  const stored = readSession(SCENARIO_KEY)
  return scenarioValues.includes(stored as Scenario) ? stored as Scenario : 'normal'
}

const initialActor = () => readSession(ACTOR_KEY) ?? CURRENT_PERSON

export const useProduction = create<State>((set, get) => ({
  data: null,
  loading: false,
  error: null,
  scenario: initialScenario(),
  actorId: initialActor(),
  list: { ids: [], total: 0 },
  serverProjects: null,
  ensureDirectory: async () => {},
  refreshDirectory: async () => {},
  directoryReady: false,
  directoryError: null,
  listSource: 'mock',
  listLoading: false,
  listError: null,
  snapshotVersion: 0,
  projectQuery: defaultQuery,
  recentIds: ['project-1', 'project-2', 'project-3'],
  async load() {
    const version = ++bootstrapVersion
    const host = useSystemHostStatus.getState()
    const user = host.userSummary
    if (host.hosted) {
      ++queryVersion
      set({ loading: true, data: null, error: null, directoryReady: false, directoryError: null,
        ensureDirectory: async () => {}, refreshDirectory: async () => {}, list: { ids: [], total: 0 }, serverProjects: null,
        listSource: 'api', listError: null, listLoading: false, recentIds: [] })
      hostedStageLoads.clear()
      if (host.businessAuth !== 'authenticated' || !user) {
        clearEnterpriseSnapshot()
        if (host.businessAuth === 'sdk_only') set({ loading: false, error: new ServiceError('FORBIDDEN', '正在验证生产管理会话，请稍候或重新打开应用。') })
        return
      }
      const active = () => version === bootstrapVersion && useSystemHostStatus.getState().userSummary?.id === user.id &&
        useSystemHostStatus.getState().businessAuth === 'authenticated'
      const profile = await enterpriseApi.system.user.getInfo().catch(() => undefined)
      if (!active()) return
      const { data, actorId } = buildEnterpriseSnapshot([], user, profile?.user)
      installEnterpriseSnapshot(data, actorId)
      useStandardForms.getState().syncSnapshot()
      // The directory belongs to this session. Share one load across list queries and deep links.
      let pending: Promise<void> | undefined
      const ensureDirectory = async () => {
        if (!active() || get().directoryReady) return
        if (!pending) {
          set({ directoryError: null })
          pending = loadProjectDirectory(active).then(rows => {
            if (!active()) return
            const snapshot = buildEnterpriseSnapshot(rows, user, profile?.user)
            hostedStageLoads.clear()
            installEnterpriseSnapshot(snapshot.data, actorId)
            useStandardForms.getState().syncSnapshot()
            set((state) => ({
              data: structuredClone(snapshot.data),
              directoryReady: true,
              snapshotVersion: state.snapshotVersion + 1,
            }))
          }).catch(error => {
            if (!active()) return
            const failure = classifyEnterpriseApiError(error)
            set({ directoryError: new ServiceError(
              failure.kind === 'forbidden' ? 'FORBIDDEN' : 'SERVICE_ERROR', failure.message,
            ) })
          }).finally(() => { pending = undefined })
        }
        await pending
      }
      const refreshDirectory = async () => {
        if (!active()) return
        if (pending) await pending
        pending = undefined
        set({ directoryReady: false, directoryError: null })
        await ensureDirectory()
      }
      set((state) => ({
        data: structuredClone(data),
        loading: false,
        actorId,
        scenario: 'normal',
        snapshotVersion: state.snapshotVersion + 1,
        recentIds: [],
        ensureDirectory,
        refreshDirectory,
      }))
      return
    }
    clearEnterpriseSnapshot()
    useStandardForms.getState().syncSnapshot()
    set({ loading: true, error: null, directoryError: null })
    try {
      const data = await productionService.bootstrap(get().scenario)
      if (version === bootstrapVersion) {
        const currentActor = get().actorId
        const actorId = data.people.some((person) => person.id === currentActor) ? currentActor : CURRENT_PERSON
        if (actorId !== currentActor) writeSession(ACTOR_KEY, actorId)
        set((state) => ({ data, loading: false, actorId, snapshotVersion: state.snapshotVersion + 1 }))
      }
    } catch (error) {
      if (version === bootstrapVersion)
        set({
          error:
            error instanceof ServiceError
              ? error
              : new ServiceError('SERVICE_ERROR', '加载失败，请重试。'),
          loading: false,
        })
    }
  },
  async queryProjects(query) {
    const version = ++queryVersion
    set({ projectQuery: query, listLoading: true, listError: null })
    const useRealApi =
      get().scenario === 'normal' && useSystemHostStatus.getState().businessAuth === 'authenticated'
    try {
      const host = useSystemHostStatus.getState()
      if (useRealApi && host.hosted && host.userSummary) {
        const rows = await loadEveryEnterpriseProject(() => version === queryVersion)
        if (version !== queryVersion) return
        const { data, actorId } = buildEnterpriseSnapshot(rows, host.userSummary)
        hostedStageLoads.clear()
        installEnterpriseSnapshot(data, actorId)
        const list = await productionService.queryProjects(query, 'normal', actorId)
        if (version !== queryVersion) return
        set({
          data: structuredClone(data),
          actorId,
          list,
          serverProjects: null,
          listSource: 'api',
          listLoading: false,
          directoryError: null,
        })
        return
      }
      if (useRealApi) throw new ServiceError('SERVICE_ERROR', '请从主应用进入生产项目管理。')
      const list = await productionService.queryProjects(query, get().scenario, get().actorId)
      if (version === queryVersion) {
        set({
          list,
          serverProjects: null,
          listSource: 'mock',
          listLoading: false,
        })
      }
    } catch (error) {
      if (version === queryVersion) {
        const mapped =
          error instanceof ServiceError
            ? error
            : error instanceof ProductionApiError
              ? new ServiceError(
                  error.status === 403 ? 'FORBIDDEN' : 'SERVICE_ERROR',
                  error.message,
                )
              : new ServiceError('SERVICE_ERROR', '查询失败，请重试。')
        set({
          listError: mapped,
          ...(useRealApi ? { serverProjects: null, list: { ids: [], total: 0 }, listSource: 'api' as const } : {}),
          listLoading: false,
        })
      }
    }
  },
  setScenario(scenario) {
    queryVersion++
    writeSession(SCENARIO_KEY, scenario)
    set({ scenario })
    void get().load()
    void get().queryProjects(get().projectQuery)
  },
  setActor(actorId) {
    if (actorId === get().actorId || !get().data?.people.some((person) => person.id === actorId)) return
    writeSession(ACTOR_KEY, actorId)
    set({ actorId, list: { ids: [], total: 0 }, listError: null })
    void get().queryProjects(get().projectQuery)
  },
  async exportProjects(query) {
    const useRealApi =
      get().scenario === 'normal' && useSystemHostStatus.getState().businessAuth === 'authenticated'
    const host = useSystemHostStatus.getState()
    if (useRealApi && host.hosted && host.userSummary) {
      const version = bootstrapVersion
      const rows = await loadEveryEnterpriseProject(() => version === bootstrapVersion)
      if (version !== bootstrapVersion) throw new ServiceError('FORBIDDEN', '会话已经切换')
      const snapshot = buildEnterpriseSnapshot(rows, host.userSummary)
      installEnterpriseSnapshot(snapshot.data, snapshot.actorId)
      const filtered = await productionService.exportProjects(query, 'normal', snapshot.actorId)
      const stages = new Map(snapshot.data.stages.map((stage) => [stage.id, stage]))
      const leads = new Map(rows.flatMap((row) => {
        const id = row.id == null ? '' : String(row.id)
        return id ? [[id, row.chiefUserName ?? ''] as const] : []
      }))
      return filtered.map((project) => {
        const stage = stages.get(project.currentStageId)
        return {
          ...project,
          stageName: stage?.name,
          stageStart: stage?.start,
          stageEnd: stage?.end,
          leadName: leads.get(project.id) ?? '',
        }
      })
    }
    if (useRealApi) throw new ServiceError('SERVICE_ERROR', '请从主应用进入生产项目管理。')
    return productionService.exportProjects(query, get().scenario, get().actorId)
  },
  async updateProjectBasics(projectId, input) {
    const project = await updateProjectBasics(projectId, get().actorId, input)
    set((state) => state.data
      ? { data: { ...state.data, projects: state.data.projects.map((item) => item.id === project.id ? project : item) } }
      : {})
    return project
  },
  async addProjectStage(projectId, input) {
    if (hostedEnterpriseReady()) {
      await addEnterpriseProjectStage({ pmProjectId: projectId, stageName: input.name })
      const mapped = await refreshHostedProjectStages(projectId, input.name.trim())
      const stage = mapped?.stages.find((item) => item.name === input.name.trim()) ?? mapped?.stages.at(-1)
      if (!stage) throw new ServiceError('SERVICE_ERROR', '企业后端未返回新建的建设阶段。')
      hostedStageLoads.add(projectId)
      return stage
    }
    const stage = await addProjectStage(projectId, get().actorId, input)
    const project = mockDatabase.projects.find((item) => item.id === projectId)
    set((state) => state.data && project
      ? {
          data: {
            ...state.data,
            projects: state.data.projects.map((item) => item.id === project.id ? structuredClone(project) : item),
            stages: [...state.data.stages, stage],
          },
        }
      : {})
    return stage
  },
  async renameProjectStage(projectId, stageId, name) {
    if (hostedEnterpriseReady()) {
      throw new ServiceError('VALIDATION', '编号文档未提供修改建设阶段名称的接口。')
    }
    const stage = await renameProjectStage(projectId, stageId, get().actorId, name)
    set((state) => state.data
      ? { data: { ...state.data, stages: state.data.stages.map((item) => item.id === stage.id ? stage : item) } }
      : {})
    return stage
  },
  visit(id) {
    set((s) => ({
      recentIds: [id, ...s.recentIds.filter((x) => x !== id)].slice(0, 4),
    }))
    if (!hostedEnterpriseReady() || hostedStageLoads.has(id) || !get().data?.projects.some((project) => project.id === id)) return
    hostedStageLoads.add(id)
    void refreshHostedProjectStages(id).catch(() => {
      hostedStageLoads.delete(id)
    })
  },
}))
