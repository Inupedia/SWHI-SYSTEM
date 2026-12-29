import { useCallback, useEffect } from 'react'
import { useShallow } from 'zustand/react/shallow'
import {
  readPreviewDomainState,
  triggerPreviewDomainLoad,
  usePreviewDomainSnapshots,
} from '@pm-preview-stores'
import {
  IDLE_DOMAIN_SLICE,
  type PreviewDomainSliceSnapshot,
} from '../services/empty-preview-stores'
import type { ServiceError } from '../services/production'
import type { Scenario } from '../types/domain'
import { usePlanning } from '../stores/planning'
import { useProduction } from '../stores/production'
import { useProgress } from '../stores/progress'
import { useSpatial } from '../stores/spatial'

export type DomainStoreKey =
  | 'planning'
  | 'progress'
  | 'spatial'
  | 'dispatch'
  | 'workflow'
  | 'operations'
  | 's8'

export const DOMAIN_LABELS: Record<DomainStoreKey, string> = {
  planning: '策划计划数据',
  progress: '进度与变更数据',
  spatial: '空间地图数据',
  dispatch: '任务与负荷数据',
  workflow: '任务办理与协同数据',
  operations: '工时、经营与外协数据',
  s8: '交付、空间与系统配置数据',
}

type DomainSliceSnapshot = PreviewDomainSliceSnapshot

const domainRequestKeys = new Map<DomainStoreKey, string>()

export function resetDomainLoadTracker() {
  domainRequestKeys.clear()
}

function getExpectedKey(domain: DomainStoreKey, scenario: Scenario, actorId: string, snapshotVersion: number) {
  return domain === 's8' || domain === 'spatial'
    ? `${snapshotVersion}:${actorId}:${scenario}`
    : `${snapshotVersion}:${scenario}`
}

function readDomainState(domain: DomainStoreKey): DomainSliceSnapshot {
  switch (domain) {
    case 'planning': {
      const s = usePlanning.getState()
      return { ready: Boolean(s.data), loading: s.loading, error: s.error }
    }
    case 'progress': {
      const s = useProgress.getState()
      return { ready: Boolean(s.data), loading: s.loading, error: s.error }
    }
    case 'spatial': {
      const s = useSpatial.getState()
      return { ready: Boolean(s.data), loading: s.loading, error: s.error }
    }
    case 'dispatch':
    case 'workflow':
    case 'operations':
    case 's8':
      return readPreviewDomainState(domain)
  }
}

function triggerDomainLoad(domain: DomainStoreKey, scenario: Scenario, actorId: string, snapshotVersion: number) {
  const key = getExpectedKey(domain, scenario, actorId, snapshotVersion)
  domainRequestKeys.set(domain, key)
  switch (domain) {
    case 'planning':
      return usePlanning.getState().load(scenario)
    case 'progress':
      return useProgress.getState().load(scenario)
    case 'spatial':
      return useSpatial.getState().load(actorId, scenario)
    case 'dispatch':
    case 'workflow':
    case 'operations':
    case 's8':
      return triggerPreviewDomainLoad(domain, scenario, actorId)
  }
}

export interface DomainStoresStatus {
  loading: boolean
  ready: boolean
  error: ServiceError | null
  failedDomain: DomainStoreKey | null
  retry: () => void
}

export function useDomainStores(domains: readonly DomainStoreKey[]): DomainStoresStatus {
  const { scenario, actorId, snapshotVersion } = useProduction(
    useShallow((state) => ({
      scenario: state.scenario,
      actorId: state.actorId,
      snapshotVersion: state.snapshotVersion,
    })),
  )

  const needPlanning = domains.includes('planning')
  const needProgress = domains.includes('progress')
  const needSpatial = domains.includes('spatial')

  const planning = usePlanning(
    useShallow((state): DomainSliceSnapshot =>
      needPlanning ? { ready: Boolean(state.data), loading: state.loading, error: state.error } : IDLE_DOMAIN_SLICE,
    ),
  )
  const progress = useProgress(
    useShallow((state): DomainSliceSnapshot =>
      needProgress ? { ready: Boolean(state.data), loading: state.loading, error: state.error } : IDLE_DOMAIN_SLICE,
    ),
  )
  const spatial = useSpatial(
    useShallow((state): DomainSliceSnapshot =>
      needSpatial ? { ready: Boolean(state.data), loading: state.loading, error: state.error } : IDLE_DOMAIN_SLICE,
    ),
  )
  const previewSnapshots = usePreviewDomainSnapshots({
    dispatch: domains.includes('dispatch'),
    workflow: domains.includes('workflow'),
    operations: domains.includes('operations'),
    s8: domains.includes('s8'),
  })

  const domainsKey = domains.join(',')

  useEffect(() => {
    const activeDomains = domainsKey ? (domainsKey.split(',') as DomainStoreKey[]) : []
    for (const domain of activeDomains) {
      const state = readDomainState(domain)
      const expectedKey = getExpectedKey(domain, scenario, actorId, snapshotVersion)
      const prevKey = domainRequestKeys.get(domain)

      if (prevKey !== undefined && prevKey !== expectedKey) {
        void triggerDomainLoad(domain, scenario, actorId, snapshotVersion)
        continue
      }
      if (!state.ready && !state.loading && !state.error) {
        void triggerDomainLoad(domain, scenario, actorId, snapshotVersion)
        continue
      }
      if (prevKey === undefined && (state.ready || state.error)) {
        domainRequestKeys.set(domain, expectedKey)
      }
    }
  }, [domainsKey, scenario, actorId, snapshotVersion])

  const snapshots: Record<DomainStoreKey, DomainSliceSnapshot> = {
    planning,
    progress,
    spatial,
    ...previewSnapshots,
  }

  let firstError: ServiceError | null = null
  let failedDomain: DomainStoreKey | null = null
  let anyLoading = false
  let allReady = true

  for (const domain of domains) {
    const snap = snapshots[domain]
    const expectedKey = getExpectedKey(domain, scenario, actorId, snapshotVersion)
    const prevKey = domainRequestKeys.get(domain)
    const isStale = prevKey !== undefined && prevKey !== expectedKey

    if (isStale) {
      anyLoading = true
      allReady = false
      continue
    }
    if (snap.error && !firstError) {
      firstError = snap.error
      failedDomain = domain
    }
    if (snap.loading || (!snap.ready && !snap.error)) {
      anyLoading = true
      allReady = false
    } else if (!snap.ready) {
      allReady = false
    }
  }

  const retry = useCallback(() => {
    const activeDomains = domainsKey ? (domainsKey.split(',') as DomainStoreKey[]) : []
    for (const domain of activeDomains) {
      const state = readDomainState(domain)
      if (state.error || !state.ready) {
        void triggerDomainLoad(domain, scenario, actorId, snapshotVersion)
      }
    }
  }, [domainsKey, scenario, actorId, snapshotVersion])

  return {
    loading: anyLoading,
    ready: allReady && !firstError,
    error: firstError,
    failedDomain,
    retry,
  }
}
