import { create } from 'zustand'
import { collaborationService, type CoordinationDraftInput, type FieldIssueDraftInput, type FieldServiceLogInput, type HandoffDraftInput } from '../services/collaboration'
import { taskWorkflowService, type NewWorkflowFile, type TaskOpinionInput, type TaskSubmissionInput } from '../services/task-workflow'
import { ServiceError } from '../services/production'
import type {
  Assignment,
  CoordinationRequest,
  DesignChangeRecord,
  DesignMemo,
  FieldIssue,
  FieldServiceLog,
  HandoffBatch,
  Role,
  Scenario,
  Task,
  TaskDraftArtifact,
  TaskReviewOpinion,
  TaskSubmission,
  TaskWorkflowEvent,
  TodoItem,
} from '../types/domain'
import { useDispatch } from './dispatch'
import { useProduction } from './production'

export interface WorkflowData {
  tasks: Task[]
  assignments: Assignment[]
  todos: TodoItem[]
  drafts: TaskDraftArtifact[]
  submissions: TaskSubmission[]
  opinions: TaskReviewOpinion[]
  events: TaskWorkflowEvent[]
  coordinationRequests: CoordinationRequest[]
  handoffBatches: HandoffBatch[]
  fieldIssues: FieldIssue[]
  designChanges: DesignChangeRecord[]
  fieldServiceLogs: FieldServiceLog[]
  designMemos: DesignMemo[]
}

interface State {
  data: WorkflowData | null
  loading: boolean
  error: ServiceError | null
  load: (scenario?: Scenario) => Promise<void>
  syncSnapshot: () => void
  confirmAssignment: (taskId: string, actorId: string) => Assignment
  startDesign: (taskId: string, actorId: string) => Task
  addDraft: (taskId: string, actorId: string, file: NewWorkflowFile) => TaskDraftArtifact
  submitDesign: (taskId: string, actorId: string, input: TaskSubmissionInput) => TaskSubmission
  startReview: (taskId: string, actorId: string, role: '校核主办' | '审查主办') => Task
  saveOpinionDraft: (taskId: string, actorId: string, role: '校核主办' | '审查主办', input: TaskOpinionInput) => TaskReviewOpinion
  finishCheck: (taskId: string, actorId: string, conclusion: '无意见' | '有意见') => Task
  respondToOpinion: (opinionId: string, actorId: string, response: string) => TaskReviewOpinion
  finishReview: (taskId: string, actorId: string, conclusion: '通过' | '退回') => Task
  createCoordination: (actorId: string, input: CoordinationDraftInput) => CoordinationRequest
  assignCoordination: (requestId: string, actorId: string, disciplineId: string, responsePersonId: string, note: string) => CoordinationRequest
  replyCoordination: (requestId: string, actorId: string, reply: string, file?: NewWorkflowFile) => CoordinationRequest
  confirmCoordination: (requestId: string, actorId: string, solved: boolean, note: string) => CoordinationRequest
  escalateCoordination: (requestId: string, actorId: string, note: string) => CoordinationRequest
  createHandoff: (actorId: string, input: HandoffDraftInput) => HandoffBatch
  sendHandoff: (batchId: string, actorId: string) => HandoffBatch
  decideHandoffReceipt: (batchId: string, receiptId: string, actorId: string, decision: '已接收' | '已退回', note: string) => HandoffBatch
  createFieldIssue: (actorId: string, input: FieldIssueDraftInput) => FieldIssue
  answerFieldIssue: (issueId: string, actorId: string, response: string, needsDesignChange: boolean) => FieldIssue
  registerApprovedChange: (issueId: string, actorId: string, input: { type: DesignChangeRecord['type']; reason: string; scope: string; approvalReference: string; approvedBy: string; approvedAt: string }) => DesignChangeRecord
  linkChangeToTask: (changeId: string, actorId: string, taskId: string) => { task: Task; change: DesignChangeRecord }
  sendFieldFeedback: (issueId: string, actorId: string, feedback: string) => FieldIssue
  confirmFieldIssue: (issueId: string, actorId: string, note: string) => FieldIssue
  addFieldLog: (actorId: string, input: FieldServiceLogInput) => FieldServiceLog
  addDesignMemo: (actorId: string, input: Omit<DesignMemo, 'id' | 'createdAt' | 'preparedBy'> & { preparedBy?: string }) => DesignMemo
  isActorAssigned: (taskId: string, actorId: string, role?: Role) => boolean
}

let loadVersion = 0

function asServiceError(error: unknown) {
  return error instanceof ServiceError ? error : new ServiceError('SERVICE_ERROR', '设计校审与协同操作失败，请稍后重试。')
}

function syncProduction(data: WorkflowData) {
  useProduction.setState((state) => state.data ? ({
    data: {
      ...state.data,
      tasks: structuredClone(data.tasks), assignments: structuredClone(data.assignments), todos: structuredClone(data.todos),
      taskDraftArtifacts: structuredClone(data.drafts), taskSubmissions: structuredClone(data.submissions),
      taskReviewOpinions: structuredClone(data.opinions), taskWorkflowEvents: structuredClone(data.events),
      coordinationRequests: structuredClone(data.coordinationRequests), handoffBatches: structuredClone(data.handoffBatches),
      fieldIssues: structuredClone(data.fieldIssues), designChanges: structuredClone(data.designChanges),
      fieldServiceLogs: structuredClone(data.fieldServiceLogs), designMemos: structuredClone(data.designMemos),
    },
  }) : {})
  useDispatch.setState((state) => state.data ? ({
    data: { ...state.data, tasks: structuredClone(data.tasks), assignments: structuredClone(data.assignments) },
  }) : {})
}

function snapshot(): WorkflowData {
  const tasks = taskWorkflowService.snapshot()
  const collaboration = collaborationService.snapshot()
  return {
    ...tasks,
    coordinationRequests: collaboration.coordinationRequests,
    handoffBatches: collaboration.handoffBatches,
    fieldIssues: collaboration.fieldIssues,
    designChanges: collaboration.designChanges,
    fieldServiceLogs: collaboration.fieldServiceLogs,
    designMemos: collaboration.designMemos,
  }
}

export const useWorkflow = create<State>((set, get) => {
  const run = <T,>(command: () => T): T => {
    try {
      const result = command()
      const data = snapshot()
      set({ data })
      syncProduction(data)
      return result
    } catch (error) {
      const serviceError = asServiceError(error)
      const data = snapshot()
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
      const data = snapshot()
      set({ data, error: null })
      syncProduction(data)
    },
    async load(scenario = useProduction.getState().scenario) {
      const version = ++loadVersion
      set({ loading: true, error: null })
      try {
        const [taskData, collaborationData] = await Promise.all([
          taskWorkflowService.listAll(scenario),
          collaborationService.listAll(scenario),
        ])
        if (version !== loadVersion) return
        const data: WorkflowData = {
          ...taskData,
          coordinationRequests: collaborationData.coordinationRequests,
          handoffBatches: collaborationData.handoffBatches,
          fieldIssues: collaborationData.fieldIssues,
          designChanges: collaborationData.designChanges,
          fieldServiceLogs: collaborationData.fieldServiceLogs,
          designMemos: collaborationData.designMemos,
        }
        set({ data, loading: false })
        syncProduction(data)
      } catch (error) {
        if (version === loadVersion) set({ error: asServiceError(error), loading: false })
      }
    },
    confirmAssignment(taskId, actorId) { return run(() => taskWorkflowService.confirmAssignment(taskId, actorId)) },
    startDesign(taskId, actorId) { return run(() => taskWorkflowService.startDesign(taskId, actorId)) },
    addDraft(taskId, actorId, file) { return run(() => taskWorkflowService.addDraft(taskId, actorId, file)) },
    submitDesign(taskId, actorId, input) { return run(() => taskWorkflowService.submitDesign(taskId, actorId, input)) },
    startReview(taskId, actorId, role) { return run(() => taskWorkflowService.startReview(taskId, actorId, role)) },
    saveOpinionDraft(taskId, actorId, role, input) { return run(() => taskWorkflowService.saveOpinionDraft(taskId, actorId, role, input)) },
    finishCheck(taskId, actorId, conclusion) { return run(() => taskWorkflowService.finishCheck(taskId, actorId, conclusion)) },
    respondToOpinion(opinionId, actorId, response) { return run(() => taskWorkflowService.respondToOpinion(opinionId, actorId, response)) },
    finishReview(taskId, actorId, conclusion) { return run(() => taskWorkflowService.finishReview(taskId, actorId, conclusion)) },
    createCoordination(actorId, input) { return run(() => collaborationService.createCoordination(actorId, input)) },
    assignCoordination(requestId, actorId, disciplineId, responsePersonId, note) { return run(() => collaborationService.assignCoordination(requestId, actorId, disciplineId, responsePersonId, note)) },
    replyCoordination(requestId, actorId, reply, file) { return run(() => collaborationService.replyCoordination(requestId, actorId, reply, file)) },
    confirmCoordination(requestId, actorId, solved, note) { return run(() => collaborationService.confirmCoordination(requestId, actorId, solved, note)) },
    escalateCoordination(requestId, actorId, note) { return run(() => collaborationService.escalateCoordination(requestId, actorId, note)) },
    createHandoff(actorId, input) { return run(() => collaborationService.createHandoff(actorId, input)) },
    sendHandoff(batchId, actorId) { return run(() => collaborationService.sendHandoff(batchId, actorId)) },
    decideHandoffReceipt(batchId, receiptId, actorId, decision, note) { return run(() => collaborationService.decideHandoffReceipt(batchId, receiptId, actorId, decision, note)) },
    createFieldIssue(actorId, input) { return run(() => collaborationService.createFieldIssue(actorId, input)) },
    answerFieldIssue(issueId, actorId, response, needsDesignChange) { return run(() => collaborationService.answerFieldIssue(issueId, actorId, response, needsDesignChange)) },
    registerApprovedChange(issueId, actorId, input) { return run(() => collaborationService.registerApprovedChange(issueId, actorId, input)) },
    linkChangeToTask(changeId, actorId, taskId) { return run(() => collaborationService.linkChangeToTask(changeId, actorId, taskId)) },
    sendFieldFeedback(issueId, actorId, feedback) { return run(() => collaborationService.sendFieldFeedback(issueId, actorId, feedback)) },
    confirmFieldIssue(issueId, actorId, note) { return run(() => collaborationService.confirmFieldIssue(issueId, actorId, note)) },
    addFieldLog(actorId, input) { return run(() => collaborationService.addFieldLog(actorId, input)) },
    addDesignMemo(actorId, input) { return run(() => collaborationService.addDesignMemo(actorId, input)) },
    isActorAssigned(taskId, actorId, role) {
      return Boolean(get().data?.assignments.find((item) => item.taskId === taskId && item.personId === actorId && (!role || item.role === role)))
    },
  }
})
