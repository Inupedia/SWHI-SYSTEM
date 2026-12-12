import { useEffect, type ReactNode } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Failure, Loading } from '@swhi/system-ui/patterns/patterns'
import { Button } from '@swhi/system-ui/ui/button'
import { useProduction } from '../stores/production'
import { usePlanning } from '../stores/planning'
import { useProgress } from '../stores/progress'
import { useDispatch } from '../stores/dispatch'
import { useWorkflow } from '../stores/workflow'
import { useOperations } from '../stores/operations'
import { useS8 } from '../stores/s8'

export function DataGate({ children }: { children: ReactNode }) {
  const { data, error, loading, load, scenario, actorId, setScenario } = useProduction(useShallow((state) => ({
    data: state.data,
    error: state.error,
    loading: state.loading,
    load: state.load,
    scenario: state.scenario,
    actorId: state.actorId,
    setScenario: state.setScenario,
  })))
  const planData = usePlanning((state) => state.data)
  const planError = usePlanning((state) => state.error)
  const planLoading = usePlanning((state) => state.loading)
  const loadPlans = usePlanning((state) => state.load)
  const progressData = useProgress((state) => state.data)
  const progressError = useProgress((state) => state.error)
  const progressLoading = useProgress((state) => state.loading)
  const loadProgress = useProgress((state) => state.load)
  const dispatchData = useDispatch((state) => state.data)
  const dispatchError = useDispatch((state) => state.error)
  const dispatchLoading = useDispatch((state) => state.loading)
  const loadDispatch = useDispatch((state) => state.load)
  const workflowData = useWorkflow((state) => state.data)
  const workflowError = useWorkflow((state) => state.error)
  const workflowLoading = useWorkflow((state) => state.loading)
  const loadWorkflow = useWorkflow((state) => state.load)
  const operationsData = useOperations((state) => state.data)
  const operationsError = useOperations((state) => state.error)
  const operationsLoading = useOperations((state) => state.loading)
  const loadOperations = useOperations((state) => state.load)
  const s8Data = useS8((state) => state.data)
  const s8Error = useS8((state) => state.error)
  const s8Loading = useS8((state) => state.loading)
  const loadS8 = useS8((state) => state.load)

  useEffect(() => {
    void loadPlans(scenario)
    void loadProgress(scenario)
    void loadDispatch(scenario)
    void loadWorkflow(scenario)
    void loadOperations(scenario)
  }, [loadPlans, loadProgress, loadDispatch, loadWorkflow, loadOperations, scenario])

  useEffect(() => {
    void loadS8(actorId, scenario)
  }, [loadS8, actorId, scenario])

  const surface = (content: ReactNode) => (
    <div className="p-4 sm:p-5 lg:p-6">{content}</div>
  )

  const failure = (failureError: typeof error, retry: () => void) => surface(
    <Failure
      error={failureError!}
      retry={retry}
      action={failureError?.code === 'FORBIDDEN' ? (
        <Button type="button" size="sm" variant="outline" onClick={() => setScenario('normal')}>
          切换到正常场景
        </Button>
      ) : undefined}
    />
  )

  const retryAll = () => {
    if (error) void load()
    if (planError) void loadPlans(scenario)
    if (progressError) void loadProgress(scenario)
    if (dispatchError) void loadDispatch(scenario)
    if (workflowError) void loadWorkflow(scenario)
    if (operationsError) void loadOperations(scenario)
    if (s8Error) void loadS8(actorId, scenario)
  }

  const firstError = error ?? planError ?? progressError ?? dispatchError ?? workflowError ?? operationsError ?? s8Error
  if (firstError) return failure(firstError, retryAll)
  if (
    loading || !data || planLoading || !planData || progressLoading || !progressData ||
    dispatchLoading || !dispatchData || workflowLoading || !workflowData ||
    operationsLoading || !operationsData || s8Loading || !s8Data
  ) return surface(<Loading />)

  return children
}
