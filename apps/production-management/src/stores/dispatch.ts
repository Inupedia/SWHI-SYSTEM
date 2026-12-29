import { create } from 'zustand'
import { dispatchService, type TaskDraftInput } from '@/mocks/services/dispatch'
import type { WorkloadReviewDetail } from '@/mocks/services/dispatch-workload'
import { mockDatabase, ServiceError } from '../services/production'
import type { Assignment, Scenario, Task, WorkloadPersonEvidence, WorkloadReview } from '../types/domain'
import { useProduction } from './production'
import { useWorkflow } from './workflow'

export interface DispatchData {
  tasks: Task[]
  assignments: Assignment[]
  reviews: WorkloadReview[]
  resourceRevision: number
}

interface State {
  data: DispatchData | null
  loading: boolean
  error: ServiceError | null
  load: (scenario?: Scenario) => Promise<void>
  saveTask: (projectId: string, stageId: string, packageId: string, actorId: string, taskId: string | null, parentTaskId: string | null, input: TaskDraftInput, expectedRevision?: number) => Task
  deleteDraftTask: (projectId: string, stageId: string, packageId: string, taskId: string, actorId: string) => void
  submitForReview: (projectId: string, stageId: string, packageId: string, actorId: string) => WorkloadReview
  reviewLoad: (reviewId: string, actorId: string, conclusion: '需协调' | '可安排', evidence: WorkloadPersonEvidence[], coordinationNote: string) => WorkloadReview
  dispatch: (reviewId: string, actorId: string, resourceRevision: number) => Task[]
  getReviewDetail: (reviewId: string) => WorkloadReviewDetail
}

let loadVersion = 0

function asServiceError(error: unknown) {
  return error instanceof ServiceError ? error : new ServiceError('SERVICE_ERROR', '任务与负荷操作失败，请稍后重试。')
}

function syncProduction(data: DispatchData) {
  useProduction.setState((state) => state.data ? ({
    data: {
      ...state.data,
      tasks: structuredClone(data.tasks),
      assignments: structuredClone(data.assignments),
      workloadReviews: structuredClone(data.reviews),
      resourceRevision: data.resourceRevision,
      todos: structuredClone(mockDatabase.todos),
    },
  }) : {})
  useWorkflow.setState((state) => state.data ? ({
    data: {
      ...state.data,
      tasks: structuredClone(data.tasks),
      assignments: structuredClone(data.assignments),
      todos: structuredClone(mockDatabase.todos),
    },
  }) : {})
}

export const useDispatch = create<State>((set) => {
  const run = <T,>(command: () => T): T => {
    try {
      const result = command()
      const data = dispatchService.snapshot()
      set({ data })
      syncProduction(data)
      return result
    } catch (error) {
      const serviceError = asServiceError(error)
      const data = dispatchService.snapshot()
      set({ data })
      syncProduction(data)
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
        const snapshot = await dispatchService.listAll(scenario)
        if (version !== loadVersion) return
        const data = { tasks: snapshot.tasks, assignments: snapshot.assignments, reviews: snapshot.reviews, resourceRevision: snapshot.resourceRevision }
        set({ data, loading: false })
        syncProduction(data)
      } catch (error) {
        if (version === loadVersion) set({ error: asServiceError(error), loading: false })
      }
    },
    saveTask(projectId, stageId, packageId, actorId, taskId, parentTaskId, input, expectedRevision) {
      return run(() => dispatchService.saveTask(projectId, stageId, packageId, actorId, taskId, parentTaskId, input, expectedRevision))
    },
    deleteDraftTask(projectId, stageId, packageId, taskId, actorId) {
      run(() => dispatchService.deleteDraftTask(projectId, stageId, packageId, taskId, actorId))
    },
    submitForReview(projectId, stageId, packageId, actorId) {
      return run(() => dispatchService.submitForReview(projectId, stageId, packageId, actorId))
    },
    reviewLoad(reviewId, actorId, conclusion, evidence, coordinationNote) {
      return run(() => dispatchService.reviewLoad(reviewId, actorId, conclusion, evidence, coordinationNote))
    },
    dispatch(reviewId, actorId, resourceRevision) {
      return run(() => dispatchService.dispatch(reviewId, actorId, resourceRevision))
    },
    getReviewDetail(reviewId) { return dispatchService.getReviewDetail(reviewId) },
  }
})
