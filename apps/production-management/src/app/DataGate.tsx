import { useEffect, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { useShallow } from 'zustand/react/shallow'
import { AppPage, Button, Skeleton } from '@swhi/system-ui'
import { Empty, Failure } from '@swhi/system-ui/patterns'
import { ServiceError } from '../services/production'
import { useSystemHostStatus } from '../integration/host-status'
import { useProduction } from '../stores/production'
import { DOMAIN_LABELS, useDomainStores, type DomainStoreKey } from './domain-stores'

export function WorkspaceSkeleton({
  label = '正在加载工作空间数据',
  testId = 'workspace-loading-skeleton',
}: {
  label?: string
  testId?: string
}) {
  return (
    <div
      className="flex h-full flex-col gap-4 px-5 py-4 lg:px-6 lg:py-5"
      role="status"
      aria-label={label}
      data-testid={testId}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Skeleton className="h-7 w-44 rounded-md bg-muted/70" />
          <Skeleton className="h-5 w-20 rounded-full bg-muted/60" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-24 rounded-md bg-muted/60" />
          <Skeleton className="h-9 w-28 rounded-md bg-muted/70" />
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border/80 bg-card">
        <div className="flex items-center justify-between gap-3 border-b border-border/75 px-4 py-2.5">
          <Skeleton className="h-9 w-64 max-w-full rounded-md bg-muted/60" />
          <div className="hidden items-center gap-2 sm:flex">
            <Skeleton className="h-9 w-28 rounded-md bg-muted/55" />
            <Skeleton className="h-9 w-28 rounded-md bg-muted/55" />
          </div>
        </div>
        <div className="divide-y divide-border/60 px-4">
          {[0, 1, 2, 3, 4, 5].map((idx) => (
            <div key={idx} className="flex items-center justify-between gap-4 py-3.5">
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-4 w-56 max-w-full rounded bg-muted/65" />
                <Skeleton className="h-3.5 w-80 max-w-full rounded bg-muted/45" />
              </div>
              <Skeleton className="hidden h-4 w-32 rounded bg-muted/50 md:block" />
              <Skeleton className="h-6 w-16 rounded-full bg-muted/55" />
            </div>
          ))}
        </div>
      </div>
      <span className="sr-only">{label}</span>
    </div>
  )
}

function GateFailure({
  error,
  retry,
  domain,
  testId,
}: {
  error: ServiceError
  retry: () => void
  domain?: DomainStoreKey | 'production'
  testId: string
}) {
  const hosted = useSystemHostStatus((state) => state.hosted)
  const setScenario = useProduction((state) => state.setScenario)
  const forbidden = error.code === 'FORBIDDEN'
  const extraAction =
    !hosted && forbidden ? (
      <Button type="button" size="sm" variant="outline" onClick={() => setScenario('normal')}>
        切换到正常场景
      </Button>
    ) : undefined
  return (
    <AppPage layout="viewport" data-testid={testId} data-domain={domain}>
      <Empty
        fill
        variant={forbidden ? 'locked' : 'empty'}
        title={forbidden ? '没有访问权限' : '数据暂时无法加载'}
        detail={error.message}
        action={
          <div className="flex flex-wrap items-center justify-center gap-2">
            {extraAction}
            <Button type="button" size="sm" variant="outline" onClick={retry}>
              重试
            </Button>
          </div>
        }
      />
      <Failure
        testId={`${testId}-dialog`}
        domain={domain}
        error={error}
        retry={retry}
        action={extraAction}
      />
    </AppPage>
  )
}

/**
 * Route-level fault-isolating gate for secondary domain stores.
 * Shows a localized layout-stable skeleton while loading and a localized
 * `<Failure retry={...} />` on failure, leaving shell chrome & healthy routes untouched.
 */
export function DomainGate({
  domains,
  label,
  children,
}: {
  domains: readonly DomainStoreKey[]
  label?: string
  children: ReactNode
}) {
  const { loading, ready, error, failedDomain, retry } = useDomainStores(domains)

  if (error) {
    return (
      <GateFailure
        error={error}
        retry={retry}
        domain={failedDomain ?? domains[0]}
        testId="domain-gate-error"
      />
    )
  }

  if (loading || !ready) {
    const resolvedLabel =
      label ??
      `正在加载${domains.map((domain) => DOMAIN_LABELS[domain]).join('与')}`
    return <WorkspaceSkeleton label={resolvedLabel} testId="domain-gate-loading" />
  }

  return children
}

/**
 * Minimal root bootstrap gate.
 * Waits only for the core `production` store (project/stage/personnel index and todos)
 * so the shell and healthy routes mount immediately without blocking on all 6 secondary stores.
 */
export function DataGate({ children }: { children: ReactNode }) {
  const location = useLocation()
  const { hosted, businessAuth } = useSystemHostStatus(
    useShallow((state) => ({
      hosted: state.hosted,
      businessAuth: state.businessAuth,
    })),
  )
  const { data, error, loading, load } = useProduction(
    useShallow((state) => ({
      data: state.data,
      error: state.error,
      loading: state.loading,
      load: state.load,
    })),
  )

  useEffect(() => {
    if (!hosted && !data && !loading && !error) {
      void load()
    }
  }, [hosted, data, loading, error, load])

  // /settings renders its own HostedSessionGate -> HostedSettingsUnavailable in hosted mode.
  if (hosted && location.pathname.startsWith('/settings')) {
    return children
  }

  if (hosted && businessAuth === 'idle') {
    return <WorkspaceSkeleton label="正在建立企业会话" testId="root-data-gate-loading" />
  }

  if (hosted && businessAuth === 'sdk_only') {
    return (
      <GateFailure
        error={error ?? new ServiceError('FORBIDDEN', '企业业务会话不可用，请重新打开生产管理。')}
        retry={() => window.location.reload()}
        domain="production"
        testId="root-data-gate-error"
      />
    )
  }

  if (error) {
    return (
      <GateFailure
        error={error}
        retry={() => void load()}
        domain="production"
        testId="root-data-gate-error"
      />
    )
  }

  if (loading || !data) {
    return (
      <WorkspaceSkeleton
        label={hosted ? '正在加载企业项目数据' : '正在加载工作空间数据'}
        testId="root-data-gate-loading"
      />
    )
  }

  return children
}
