import type { ServiceError } from './production'
import type { Scenario } from '../types/domain'

export type PreviewDomainKey = 'dispatch' | 'workflow' | 'operations' | 's8'

export interface PreviewDomainSliceSnapshot {
  ready: boolean
  loading: boolean
  error: ServiceError | null
}

export const IDLE_DOMAIN_SLICE: PreviewDomainSliceSnapshot = {
  ready: true,
  loading: false,
  error: null,
}

export function readPreviewDomainState(_domain: PreviewDomainKey): PreviewDomainSliceSnapshot {
  return IDLE_DOMAIN_SLICE
}

export async function triggerPreviewDomainLoad(
  _domain: PreviewDomainKey,
  _scenario: Scenario,
  _actorId: string,
): Promise<void> {}

export function usePreviewDomainSnapshots(_needed: {
  dispatch: boolean
  workflow: boolean
  operations: boolean
  s8: boolean
}): Record<PreviewDomainKey, PreviewDomainSliceSnapshot> {
  return {
    dispatch: IDLE_DOMAIN_SLICE,
    workflow: IDLE_DOMAIN_SLICE,
    operations: IDLE_DOMAIN_SLICE,
    s8: IDLE_DOMAIN_SLICE,
  }
}
