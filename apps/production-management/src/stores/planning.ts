import { create } from 'zustand'
import { mockDatabase, ServiceError } from '../services/production'
import {
  persistPlanning,
  planningService,
  type PlanDraftInput,
  type PlanningData,
} from '../services/planning'
import type { PlanVersion, Scenario } from '../types/domain'
import { useProduction } from './production'

interface State {
  data: PlanningData | null
  loading: boolean
  error: ServiceError | null
  load: (scenario?: Scenario) => Promise<void>
  createDraft: (projectId: string, stageId: string, actorId: string) => Promise<PlanVersion>
  saveDraft: (planId: string, input: PlanDraftInput, actorId: string, revision: number) => Promise<PlanVersion>
  confirmHandoff: (planId: string, disciplineId: string, actorId: string, opinion: string) => Promise<PlanVersion>
  submitForReview: (planId: string, actorId: string) => Promise<PlanVersion>
  recordReview: (planId: string, reviewId: string, actorId: string, opinion: string, hasIssue: boolean) => Promise<PlanVersion>
  resolveReview: (planId: string, reviewId: string, actorId: string, resolution: string) => Promise<PlanVersion>
  finishReview: (planId: string, actorId: string) => Promise<PlanVersion>
  decideApproval: (planId: string, actorId: string, decision: '同意' | '退回', opinion: string) => Promise<PlanVersion>
  publish: (planId: string, actorId: string) => Promise<PlanVersion>
  attachSignInFile: (planId: string, actorId: string, filename: string, size: number) => Promise<PlanVersion>
}

function asServiceError(error: unknown) {
  return error instanceof ServiceError
    ? error
    : new ServiceError('SERVICE_ERROR', '策划计划操作失败，请稍后重试。')
}

function replaceStageData(data: PlanningData | null, plan: PlanVersion): PlanningData {
  const slice = planningService.list(plan.projectId, plan.stageId)
  const stageVersionIds = new Set(slice.versions.map((item) => item.id))
  return {
    versions: [
      ...slice.versions,
      ...(data?.versions ?? []).filter((item) => item.projectId !== plan.projectId || item.stageId !== plan.stageId),
    ],
    nodes: [
      ...slice.nodes,
      ...(data?.nodes ?? []).filter((item) => !stageVersionIds.has(item.planVersionId)),
    ],
  }
}

function syncProductionPlanning(data: PlanningData) {
  useProduction.setState((state) =>
    state.data
      ? {
          data: {
            ...state.data,
            planVersions: structuredClone(data.versions),
            planNodes: structuredClone(data.nodes),
            todos: structuredClone(mockDatabase.todos),
          },
        }
      : {},
  )
}

export const usePlanning = create<State>((set) => {
  let loadVersion = 0
  const run = async (command: () => PlanVersion) => {
    try {
      const plan = command()
      persistPlanning()
      let nextData: PlanningData | null = null
      set((state) => {
        nextData = replaceStageData(state.data, plan)
        return { data: nextData }
      })
      if (nextData) syncProductionPlanning(nextData)
      return plan
    } catch (error) {
      const serviceError = asServiceError(error)
      throw serviceError
    }
  }

  return {
    data: null,
    loading: false,
    error: null,
    async load(scenario = useProduction.getState().scenario) {
      const version = ++loadVersion
      set({ loading: true, error: null })
      try {
        const data = await planningService.listAll(scenario)
        if (version === loadVersion) {
          set({ data, loading: false })
          syncProductionPlanning(data)
        }
      } catch (error) {
        if (version === loadVersion) set({ error: asServiceError(error), loading: false })
      }
    },
    createDraft(projectId, stageId, actorId) {
      try {
        const plan = planningService.createDraft(projectId, stageId, actorId)
        persistPlanning()
        let nextData: PlanningData | null = null
        set((state) => {
          nextData = replaceStageData(state.data, plan)
          return { data: nextData }
        })
        if (nextData) syncProductionPlanning(nextData)
        return Promise.resolve(plan)
      } catch (error) {
        const serviceError = asServiceError(error)
        return Promise.reject(serviceError)
      }
    },
    saveDraft(planId, input, actorId, revision) {
      return run(() => planningService.saveDraft(planId, input, actorId, revision))
    },
    confirmHandoff(planId, disciplineId, actorId, opinion) {
      return run(() => planningService.confirmHandoff(planId, disciplineId, actorId, opinion))
    },
    submitForReview(planId, actorId) {
      return run(() => planningService.submitForReview(planId, actorId))
    },
    recordReview(planId, reviewId, actorId, opinion, hasIssue) {
      return run(() => planningService.recordReview(planId, reviewId, actorId, opinion, hasIssue))
    },
    resolveReview(planId, reviewId, actorId, resolution) {
      return run(() => planningService.resolveReview(planId, reviewId, actorId, resolution))
    },
    finishReview(planId, actorId) {
      return run(() => planningService.finishReview(planId, actorId))
    },
    decideApproval(planId, actorId, decision, opinion) {
      return run(() => planningService.decideApproval(planId, actorId, decision, opinion))
    },
    publish(planId, actorId) {
      return run(() => planningService.publish(planId, actorId))
    },
    attachSignInFile(planId, actorId, filename, size) {
      return run(() => planningService.attachSignInFile(planId, actorId, filename, size))
    },
  }
})
