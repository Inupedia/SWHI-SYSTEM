import { create } from 'zustand'
import { mockDatabase, productionService, ServiceError } from '../services/production'
import { addProjectStage, renameProjectStage, updateProjectBasics, type NewStageInput, type ProjectBasicsInput } from '../services/projects'
import { useSystemHostStatus } from '../integration/host-status'
import { queryServerProjects } from '../integration/production-api'
import { CURRENT_PERSON, type Database, type PageResult, type Project, type ProjectQuery, type Scenario, type Stage } from '../types/domain'
interface State {
  data: Database | null
  loading: boolean
  error: ServiceError | null
  scenario: Scenario
  actorId: string
  list: PageResult
  listLoading: boolean
  listError: ServiceError | null
  projectQuery: ProjectQuery
  recentIds: string[]
  load: () => Promise<void>
  queryProjects: (query: ProjectQuery) => Promise<void>
  setScenario: (scenario: Scenario) => void
  setActor: (personId: string) => void
  visit: (id: string) => void
  exportProjects: (query: ProjectQuery) => Promise<Project[]>
  updateProjectBasics: (projectId: string, input: ProjectBasicsInput) => Promise<Project>
  addProjectStage: (projectId: string, input: NewStageInput) => Promise<Stage>
  renameProjectStage: (projectId: string, stageId: string, name: string) => Promise<Stage>
}
let bootstrapVersion = 0
let queryVersion = 0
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
  listLoading: false,
  listError: null,
  projectQuery: defaultQuery,
  recentIds: ['project-1', 'project-2', 'project-3'],
  async load() {
    const version = ++bootstrapVersion
    set({ loading: true, error: null })
    try {
      const data = await productionService.bootstrap(get().scenario)
      if (version === bootstrapVersion) {
        const currentActor = get().actorId
        const actorId = data.people.some((person) => person.id === currentActor) ? currentActor : CURRENT_PERSON
        if (actorId !== currentActor) writeSession(ACTOR_KEY, actorId)
        set({ data, loading: false, actorId })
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
    try {
      let list: PageResult | null = null
      if (get().scenario === 'normal' && useSystemHostStatus.getState().businessAuth === 'authenticated') {
        list = await queryServerProjects(query)
      }
      if (!list) {
        list = await productionService.queryProjects(query, get().scenario, get().actorId)
      }
      if (version === queryVersion) set({ list, listLoading: false })
    } catch (error) {
      if (version === queryVersion)
        set({
          listError:
            error instanceof ServiceError
              ? error
              : new ServiceError('SERVICE_ERROR', '查询失败，请重试。'),
          listLoading: false,
        })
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
  },
}))
