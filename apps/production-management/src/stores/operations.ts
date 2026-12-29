import { create } from 'zustand'
import { commercialService, type CostReviewInput, type RevenueBasisInput, type RevenueResultInput } from '@/mocks/services/commercial'
import { hoursService, type HourEntryInput } from '@/mocks/services/hours'
import { outsourcingService, type OutsourcingDraftInput } from '@/mocks/services/outsourcing'
import { mockDatabase, ServiceError } from '../services/production'
import type { Scenario } from '../types/domain'
import { useProduction } from './production'

type HoursData = ReturnType<typeof hoursService.snapshot>
type CommercialData = ReturnType<typeof commercialService.snapshot>
type OutsourcingData = ReturnType<typeof outsourcingService.snapshot>
export interface OperationsData {
  entries: HoursData['entries']
  batches: HoursData['batches']
  hourEvents: HoursData['events']
  bases: CommercialData['bases']
  results: CommercialData['results']
  allocations: CommercialData['allocations']
  costReviews: CommercialData['costReviews']
  actions: CommercialData['actions']
  outsourcingRecords: OutsourcingData['records']
}

interface State {
  data: OperationsData | null
  loading: boolean
  error: ServiceError | null
  load: (scenario?: Scenario) => Promise<void>
  saveHourDraft: (actorId: string, input: HourEntryInput, entryId?: string) => OperationsData['entries'][number]
  submitHours: (actorId: string, entryIds: string[]) => OperationsData['batches']
  withdrawHours: (batchId: string, actorId: string) => OperationsData['batches'][number]
  editReturnedHour: (batchId: string, entryId: string, actorId: string, input: Omit<HourEntryInput, 'projectId' | 'stageId' | 'taskId'>) => OperationsData['entries'][number]
  resubmitHours: (batchId: string, actorId: string) => OperationsData['batches'][number]
  verifyHours: (batchId: string, actorId: string, conclusion: '通过' | '退回', note: string) => OperationsData['batches'][number]
  approveHours: (batchId: string, actorId: string, conclusion: '通过' | '退回', note: string) => OperationsData['batches'][number]
  requestHourCorrection: (batchId: string, actorId: string, reason: string) => OperationsData['batches'][number]
  submitHourCorrection: (batchId: string, actorId: string) => OperationsData['batches'][number]
  saveBasis: (actorId: string, input: RevenueBasisInput, basisId?: string) => OperationsData['bases'][number]
  submitBasis: (basisId: string, actorId: string) => OperationsData['bases'][number]
  reviewBasis: (basisId: string, actorId: string, conclusion: '通过' | '退回', note: string) => OperationsData['bases'][number]
  confirmRevenue: (basisId: string, actorId: string, input: RevenueResultInput) => OperationsData['results'][number]
  saveAllocation: (actorId: string, resultId: string, rows: OperationsData['allocations'][number]['rows'], note: string, allocationId?: string) => OperationsData['allocations'][number]
  submitAllocation: (allocationId: string, actorId: string) => OperationsData['allocations'][number]
  reviewAllocation: (allocationId: string, actorId: string, conclusion: '通过' | '有争议', note: string) => OperationsData['allocations'][number]
  confirmAllocation: (allocationId: string, actorId: string, note: string) => OperationsData['allocations'][number]
  createCostReview: (actorId: string, input: CostReviewInput) => OperationsData['costReviews'][number]
  reviewCostOwnership: (reviewId: string, actorId: string, conclusion: '通过' | '退回', note: string) => OperationsData['costReviews'][number]
  confirmCost: (reviewId: string, actorId: string, note: string) => OperationsData['costReviews'][number]
  reviseCostReview: (reviewId: string, actorId: string, input: Pick<CostReviewInput, 'costItems' | 'ownershipNote'>) => OperationsData['costReviews'][number]
  addImprovementAction: (actorId: string, input: Omit<OperationsData['actions'][number], 'id' | 'status' | 'createdAt' | 'updatedAt'>) => OperationsData['actions'][number]
  updateImprovementAction: (actionId: string, actorId: string, status: OperationsData['actions'][number]['status'], result: string) => OperationsData['actions'][number]
  createOutsourcingDraft: (actorId: string, input: OutsourcingDraftInput) => OperationsData['outsourcingRecords'][number]
  updateOutsourcingDraft: (recordId: string, actorId: string, input: OutsourcingDraftInput) => OperationsData['outsourcingRecords'][number]
  submitOutsourcingRequest: (recordId: string, actorId: string) => OperationsData['outsourcingRecords'][number]
  reviewOutsourcingProcurement: (recordId: string, actorId: string, decision: '通过' | '退回', refs: { supplierRef: string; contractRef: string; procurementRef: string; source: string; note: string }) => OperationsData['outsourcingRecords'][number]
  startOutsourcing: (recordId: string, actorId: string, input: { technicalBriefing: string; startConditions: string }) => OperationsData['outsourcingRecords'][number]
  updateOutsourcingProgress: (recordId: string, actorId: string, progress: number, note: string) => OperationsData['outsourcingRecords'][number]
  submitOutsourcingAcceptance: (recordId: string, actorId: string, input: { actualQuantity: number; unit: string; note: string; filename: string }) => void
  decideOutsourcingAcceptance: (recordId: string, actorId: string, decision: '通过' | '整改', note: string) => OperationsData['outsourcingRecords'][number]
  addSettlementReference: (recordId: string, actorId: string, settlementRef: string, measuredQuantity: number) => OperationsData['outsourcingRecords'][number]
  evaluateOutsourcing: (recordId: string, actorId: string, performance: '优秀' | '合格' | '需改进', evidence: string) => OperationsData['outsourcingRecords'][number]
}

let loadVersion = 0

function asServiceError(error: unknown) {
  return error instanceof ServiceError ? error : new ServiceError('SERVICE_ERROR', '工时、经营或外协操作失败，请稍后重试。')
}

function combineSnapshot(): OperationsData {
  const hours = hoursService.snapshot()
  const commercial = commercialService.snapshot()
  const outsourcing = outsourcingService.snapshot()
  return {
    entries: hours.entries, batches: hours.batches, hourEvents: hours.events,
    bases: commercial.bases, results: commercial.results, allocations: commercial.allocations,
    costReviews: commercial.costReviews, actions: commercial.actions, outsourcingRecords: outsourcing.records,
  }
}

function syncProduction(data = combineSnapshot(), todos = mockDatabase.todos) {
  useProduction.setState((state) => state.data ? ({ data: {
    ...state.data,
    stages: structuredClone(mockDatabase.stages),
    actualHourEntries: structuredClone(data.entries), actualHourBatches: structuredClone(data.batches),
    hourWorkflowEvents: structuredClone(data.hourEvents), revenueBases: structuredClone(data.bases),
    revenueResults: structuredClone(data.results), revenueAllocations: structuredClone(data.allocations),
    costOwnershipReviews: structuredClone(data.costReviews), improvementActions: structuredClone(data.actions),
    outsourcingRecords: structuredClone(data.outsourcingRecords), todos: structuredClone(todos),
  } }) : {})
}

export const useOperations = create<State>((set) => {
  const run = <T,>(command: () => T): T => {
    try {
      const result = command()
      set({ data: combineSnapshot() })
      syncProduction()
      return result
    } catch (error) {
      const serviceError = asServiceError(error)
      set({ data: combineSnapshot() })
      syncProduction()
      throw serviceError
    }
  }
  return {
    data: null, loading: false, error: null,
    async load(scenario = useProduction.getState().scenario) {
      const version = ++loadVersion
      set({ loading: true, error: null })
      try {
        const [hours, commercial, outsourcing] = await Promise.all([hoursService.listAll(scenario), commercialService.listAll(scenario), outsourcingService.listAll(scenario)])
        if (version !== loadVersion) return
        const data: OperationsData = {
          entries: hours.entries, batches: hours.batches, hourEvents: hours.events,
          bases: commercial.bases, results: commercial.results, allocations: commercial.allocations,
          costReviews: commercial.costReviews, actions: commercial.actions, outsourcingRecords: outsourcing.records,
        }
        set({ data, loading: false })
        syncProduction(data, hours.todos)
      } catch (error) {
        if (version === loadVersion) set({ error: asServiceError(error), loading: false })
      }
    },
    saveHourDraft(actorId, input, entryId) { return run(() => hoursService.saveDraftEntry(actorId, input, entryId)) },
    submitHours(actorId, entryIds) { return run(() => hoursService.submitDraftEntries(actorId, entryIds)) },
    withdrawHours(batchId, actorId) { return run(() => hoursService.withdraw(batchId, actorId)) },
    editReturnedHour(batchId, entryId, actorId, input) { return run(() => hoursService.editReturnedEntry(batchId, entryId, actorId, input)) },
    resubmitHours(batchId, actorId) { return run(() => hoursService.resubmitReturned(batchId, actorId)) },
    verifyHours(batchId, actorId, conclusion, note) { return run(() => hoursService.verify(batchId, actorId, conclusion, note)) },
    approveHours(batchId, actorId, conclusion, note) { return run(() => hoursService.approve(batchId, actorId, conclusion, note)) },
    requestHourCorrection(batchId, actorId, reason) { return run(() => hoursService.requestCorrection(batchId, actorId, reason)) },
    submitHourCorrection(batchId, actorId) { return run(() => hoursService.submitCorrection(batchId, actorId)) },
    saveBasis(actorId, input, basisId) { return run(() => commercialService.saveBasisDraft(actorId, input, basisId)) },
    submitBasis(basisId, actorId) { return run(() => commercialService.submitBasis(basisId, actorId)) },
    reviewBasis(basisId, actorId, conclusion, note) { return run(() => commercialService.reviewBasis(basisId, actorId, conclusion, note)) },
    confirmRevenue(basisId, actorId, input) { return run(() => commercialService.confirmResult(basisId, actorId, input)) },
    saveAllocation(actorId, resultId, rows, note, allocationId) { return run(() => commercialService.saveAllocation(actorId, resultId, rows, note, allocationId)) },
    submitAllocation(allocationId, actorId) { return run(() => commercialService.submitAllocation(allocationId, actorId)) },
    reviewAllocation(allocationId, actorId, conclusion, note) { return run(() => commercialService.reviewAllocation(allocationId, actorId, conclusion, note)) },
    confirmAllocation(allocationId, actorId, note) { return run(() => commercialService.confirmAllocation(allocationId, actorId, note)) },
    createCostReview(actorId, input) { return run(() => commercialService.createCostReview(actorId, input)) },
    reviewCostOwnership(reviewId, actorId, conclusion, note) { return run(() => commercialService.reviewCostOwnership(reviewId, actorId, conclusion, note)) },
    confirmCost(reviewId, actorId, note) { return run(() => commercialService.confirmCost(reviewId, actorId, note)) },
    reviseCostReview(reviewId, actorId, input) { return run(() => commercialService.reviseCostReview(reviewId, actorId, input)) },
    addImprovementAction(actorId, input) { return run(() => commercialService.addImprovementAction(actorId, input)) },
    updateImprovementAction(actionId, actorId, status, result) { return run(() => commercialService.updateImprovementAction(actionId, actorId, status, result)) },
    createOutsourcingDraft(actorId, input) { return run(() => outsourcingService.createDraft(actorId, input)) },
    updateOutsourcingDraft(recordId, actorId, input) { return run(() => outsourcingService.updateDraft(recordId, actorId, input)) },
    submitOutsourcingRequest(recordId, actorId) { return run(() => outsourcingService.submitRequest(recordId, actorId)) },
    reviewOutsourcingProcurement(recordId, actorId, decision, refs) { return run(() => outsourcingService.reviewProcurement(recordId, actorId, decision, refs)) },
    startOutsourcing(recordId, actorId, input) { return run(() => outsourcingService.startExecution(recordId, actorId, input)) },
    updateOutsourcingProgress(recordId, actorId, progress, note) { return run(() => outsourcingService.updateProgress(recordId, actorId, progress, note)) },
    submitOutsourcingAcceptance(recordId, actorId, input) { return run(() => outsourcingService.submitAcceptance(recordId, actorId, input)) },
    decideOutsourcingAcceptance(recordId, actorId, decision, note) { return run(() => outsourcingService.decideAcceptance(recordId, actorId, decision, note)) },
    addSettlementReference(recordId, actorId, settlementRef, quantity) { return run(() => outsourcingService.addSettlementReference(recordId, actorId, settlementRef, quantity)) },
    evaluateOutsourcing(recordId, actorId, performance, evidence) { return run(() => outsourcingService.evaluatePerformance(recordId, actorId, performance, evidence)) },
  }
})
