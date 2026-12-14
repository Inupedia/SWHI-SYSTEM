import { create } from 'zustand'
import { progressService, type PlanChangeInput, type ProgressData, type ProgressInput } from '../services/progress'
import { mockDatabase, ServiceError } from '../services/production'
import type { PlanChange, PlanVersion, ProgressCorrection, Scenario } from '../types/domain'
import { usePlanning } from './planning'
import { useProduction } from './production'

type CorrectionInput = Omit<ProgressCorrection, 'id' | 'projectId' | 'stageId' | 'baselineVersionId' | 'status' | 'result' | 'createdBy' | 'createdAt' | 'updatedAt'>

interface State {
  data: ProgressData | null
  loading: boolean
  error: ServiceError | null
  load: (scenario?: Scenario) => Promise<void>
  reportProgress: (projectId: string, stageId: string, nodeId: string | null, actorId: string, baselineId: string, input: ProgressInput) => ProgressData['reports'][number]
  reviewProgress: (reportId: string, actorId: string, result: '已核对' | '退回', note: string) => ProgressData['reports'][number]
  createCorrection: (projectId: string, stageId: string, actorId: string, input: CorrectionInput) => ProgressCorrection
  updateCorrection: (correctionId: string, actorId: string, status: ProgressCorrection['status'], result: string) => ProgressCorrection
  createPlanChange: (projectId: string, stageId: string, actorId: string, input: PlanChangeInput) => PlanChange
  revisePlanChange: (changeId: string, actorId: string, input: PlanChangeInput, revision: number) => PlanChange
  reviewChangeImpact: (changeId: string, disciplineId: string, actorId: string, opinion: string) => PlanChange
  submitChangeForApproval: (changeId: string, actorId: string) => PlanChange
  decideChangeApproval: (changeId: string, actorId: string, decision: '同意' | '退回', opinion: string) => PlanChange
  publishChange: (changeId: string, actorId: string) => PlanVersion
}

function asServiceError(error: unknown) {
  return error instanceof ServiceError
    ? error
    : new ServiceError('SERVICE_ERROR', '进度操作失败，请稍后重试。')
}

function replaceStageData(data: ProgressData | null, projectId: string, stageId: string): ProgressData {
  const slice = progressService.list(projectId, stageId)
  const belongsToStage = (item: { projectId: string; stageId: string }) => item.projectId === projectId && item.stageId === stageId
  return {
    reports: [...slice.reports, ...(data?.reports ?? []).filter((item) => !belongsToStage(item))],
    corrections: [...slice.corrections, ...(data?.corrections ?? []).filter((item) => !belongsToStage(item))],
    changes: [...slice.changes, ...(data?.changes ?? []).filter((item) => !belongsToStage(item))],
  }
}

function syncProductionProgress(data: ProgressData) {
  useProduction.setState((state) =>
    state.data
      ? {
          data: {
            ...state.data,
            progressReports: structuredClone(data.reports),
            progressCorrections: structuredClone(data.corrections),
            planChanges: structuredClone(data.changes),
            todos: structuredClone(mockDatabase.todos),
          },
        }
      : {},
  )
}

let loadVersion = 0

export const useProgress = create<State>((set, get) => {
  const run = <T,>(command: () => T, stage: { projectId: string; stageId: string }): T => {
    try {
      const result = command()
      let nextData: ProgressData | null = null
      set((state) => {
        nextData = replaceStageData(state.data, stage.projectId, stage.stageId)
        return { data: nextData }
      })
      if (nextData) syncProductionProgress(nextData)
      return result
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
        const data = await progressService.listAll(scenario)
        if (version === loadVersion) {
          set({ data, loading: false })
          syncProductionProgress(data)
        }
      } catch (error) {
        if (version === loadVersion) set({ error: asServiceError(error), loading: false })
      }
    },
    reportProgress(projectId, stageId, nodeId, actorId, baselineId, input) {
      return run(() => progressService.reportProgress(projectId, stageId, nodeId, actorId, baselineId, input), { projectId, stageId })
    },
    reviewProgress(reportId, actorId, result, note) {
      const report = get().data?.reports.find((item) => item.id === reportId)
      if (!report) throw new ServiceError('NOT_FOUND', '没有找到该进度报告。')
      return run(() => progressService.reviewProgress(reportId, actorId, result, note), report)
    },
    createCorrection(projectId, stageId, actorId, input) {
      return run(() => progressService.createCorrection(projectId, stageId, actorId, input), { projectId, stageId })
    },
    updateCorrection(correctionId, actorId, status, result) {
      const correction = get().data?.corrections.find((item) => item.id === correctionId)
      if (!correction) throw new ServiceError('NOT_FOUND', '没有找到该纠偏记录。')
      return run(() => progressService.updateCorrection(correctionId, actorId, status, result), correction)
    },
    createPlanChange(projectId, stageId, actorId, input) {
      return run(() => progressService.createPlanChange(projectId, stageId, actorId, input), { projectId, stageId })
    },
    revisePlanChange(changeId, actorId, input, revision) {
      const change = get().data?.changes.find((item) => item.id === changeId)
      if (!change) throw new ServiceError('NOT_FOUND', '没有找到这项计划变更。')
      return run(() => progressService.revisePlanChange(changeId, actorId, input, revision), change)
    },
    reviewChangeImpact(changeId, disciplineId, actorId, opinion) {
      const change = get().data?.changes.find((item) => item.id === changeId)
      if (!change) throw new ServiceError('NOT_FOUND', '没有找到这项计划变更。')
      return run(() => progressService.reviewChangeImpact(changeId, disciplineId, actorId, opinion), change)
    },
    submitChangeForApproval(changeId, actorId) {
      const change = get().data?.changes.find((item) => item.id === changeId)
      if (!change) throw new ServiceError('NOT_FOUND', '没有找到这项计划变更。')
      return run(() => progressService.submitChangeForApproval(changeId, actorId), change)
    },
    decideChangeApproval(changeId, actorId, decision, opinion) {
      const change = get().data?.changes.find((item) => item.id === changeId)
      if (!change) throw new ServiceError('NOT_FOUND', '没有找到这项计划变更。')
      return run(() => progressService.decideChangeApproval(changeId, actorId, decision, opinion), change)
    },
    publishChange(changeId, actorId) {
      const change = get().data?.changes.find((item) => item.id === changeId)
      if (!change) throw new ServiceError('NOT_FOUND', '没有找到这项计划变更。')
      const plan = run(() => progressService.publishChange(changeId, actorId), change)
      void usePlanning.getState().load()
      return plan
    },
  }
})
