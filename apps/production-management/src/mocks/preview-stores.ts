import { useShallow } from 'zustand/react/shallow'
import {
  IDLE_DOMAIN_SLICE,
  type PreviewDomainKey,
  type PreviewDomainSliceSnapshot,
} from '../services/empty-preview-stores'
import type { Scenario } from '../types/domain'
import { useDispatch } from '../stores/dispatch'
import { useOperations } from '../stores/operations'
import { useS8 } from '../stores/s8'
import { useWorkflow } from '../stores/workflow'
import './services/v12-workflows'

export function readPreviewDomainState(domain: PreviewDomainKey): PreviewDomainSliceSnapshot {
  switch (domain) {
    case 'dispatch': {
      const s = useDispatch.getState()
      return { ready: Boolean(s.data), loading: s.loading, error: s.error }
    }
    case 'workflow': {
      const s = useWorkflow.getState()
      return { ready: Boolean(s.data), loading: s.loading, error: s.error }
    }
    case 'operations': {
      const s = useOperations.getState()
      return { ready: Boolean(s.data), loading: s.loading, error: s.error }
    }
    case 's8': {
      const s = useS8.getState()
      return { ready: Boolean(s.data), loading: s.loading, error: s.error }
    }
  }
}

export function triggerPreviewDomainLoad(
  domain: PreviewDomainKey,
  scenario: Scenario,
  actorId: string,
): Promise<void> {
  switch (domain) {
    case 'dispatch':
      return useDispatch.getState().load(scenario)
    case 'workflow':
      return useWorkflow.getState().load(scenario)
    case 'operations':
      return useOperations.getState().load(scenario)
    case 's8':
      return useS8.getState().load(actorId, scenario)
  }
}

export function usePreviewDomainSnapshots(needed: {
  dispatch: boolean
  workflow: boolean
  operations: boolean
  s8: boolean
}): Record<PreviewDomainKey, PreviewDomainSliceSnapshot> {
  const dispatch = useDispatch(
    useShallow((state): PreviewDomainSliceSnapshot =>
      needed.dispatch ? { ready: Boolean(state.data), loading: state.loading, error: state.error } : IDLE_DOMAIN_SLICE,
    ),
  )
  const workflow = useWorkflow(
    useShallow((state): PreviewDomainSliceSnapshot =>
      needed.workflow ? { ready: Boolean(state.data), loading: state.loading, error: state.error } : IDLE_DOMAIN_SLICE,
    ),
  )
  const operations = useOperations(
    useShallow((state): PreviewDomainSliceSnapshot =>
      needed.operations ? { ready: Boolean(state.data), loading: state.loading, error: state.error } : IDLE_DOMAIN_SLICE,
    ),
  )
  const s8 = useS8(
    useShallow((state): PreviewDomainSliceSnapshot =>
      needed.s8 ? { ready: Boolean(state.data), loading: state.loading, error: state.error } : IDLE_DOMAIN_SLICE,
    ),
  )
  return { dispatch, workflow, operations, s8 }
}
