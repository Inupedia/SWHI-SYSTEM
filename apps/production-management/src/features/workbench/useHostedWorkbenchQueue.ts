import { useCallback, useEffect, useState } from 'react'
import { classifyEnterpriseApiError } from '@/integration/enterprise-api'
import {
  loadEveryWorkbenchDone,
  loadEveryWorkbenchTodo,
  loadWorkbenchItems,
  loadWorkbenchSummary,
  mapWorkbenchRows,
  type HostedWorkbenchRow,
  type PmWorkbenchSummaryVo,
} from '@/services/enterprise-workbench'
import { ServiceError } from '@/services/production'
import type { Stage } from '@/types/domain'

const emptyRows: HostedWorkbenchRow[] = []

export function useHostedWorkbenchQueue(enabled: boolean, stages: readonly Stage[]) {
  const [pending, setPending] = useState<HostedWorkbenchRow[]>(emptyRows)
  const [handled, setHandled] = useState<HostedWorkbenchRow[]>(emptyRows)
  const [summary, setSummary] = useState<PmWorkbenchSummaryVo | null>(null)
  const [error, setError] = useState<ServiceError | null>(null)
  const [revision, setRevision] = useState(0)

  const reload = useCallback(() => setRevision((value) => value + 1), [])
  const stageKey = stages.map((stage) => `${stage.projectId}:${stage.id}:${stage.name}`).join('|')

  useEffect(() => {
    if (!enabled) {
      setPending(emptyRows)
      setHandled(emptyRows)
      setSummary(null)
      setError(null)
      return
    }
    let active = true
    const current = () => active
    setError(null)
    void Promise.all([
      loadWorkbenchSummary(),
      loadWorkbenchItems('ALL'),
      loadEveryWorkbenchTodo(current),
      loadEveryWorkbenchDone(current),
    ])
      .then(([nextSummary, items, todos, dones]) => {
        if (!active) return
        const pendingFromPage = mapWorkbenchRows(todos, stages)
        const handledFromPage = mapWorkbenchRows(dones, stages)
        const pendingFromItems = mapWorkbenchRows(
          items.filter((item) => item.category !== 'DONE'),
          stages,
        )
        const handledFromItems = mapWorkbenchRows(
          items.filter((item) => item.category === 'DONE'),
          stages,
        )
        setSummary(nextSummary ?? null)
        setPending(pendingFromPage.length || !pendingFromItems.length ? pendingFromPage : pendingFromItems)
        setHandled(handledFromPage.length || !handledFromItems.length ? handledFromPage : handledFromItems)
      })
      .catch((caught) => {
        if (!active) return
        const classified = classifyEnterpriseApiError(caught)
        setPending(emptyRows)
        setHandled(emptyRows)
        setSummary(null)
        setError(new ServiceError(classified.kind === 'forbidden' ? 'FORBIDDEN' : 'SERVICE_ERROR', classified.message))
      })
    return () => {
      active = false
    }
  }, [enabled, revision, stageKey, stages])

  return { enabled, pending, handled, summary, error, reload }
}
