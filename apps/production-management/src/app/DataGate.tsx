import { useEffect, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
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
      className="space-y-5 p-5 lg:p-7"
      role="status"
      aria-label={label}
      data-testid={testId}
    >
      <div className="space-y-2">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((idx) => (
          <Skeleton key={idx} className="h-28 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-72 rounded-xl" />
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
  previewOnly = false,
  children,
}: {
  domains: readonly DomainStoreKey[]
  label?: string
  previewOnly?: boolean
  children: ReactNode
}) {
  const hosted = useSystemHostStatus((state) => state.hosted)
  const effectiveDomains = hosted && previewOnly ? ([] as const) : domains
  const { loading, ready, error, failedDomain, retry } = useDomainStores(effectiveDomains)

  if (hosted && previewOnly) {
    return (
      <AppPage layout="viewport" data-testid="hosted-preview-domain-gate">
        <Empty
          fill
          variant="locked"
          title="该模块尚未接入企业生产数据源"
          detail="宿主模式下已隔离本地内存演示模块（ADR-039），请使用已对接企业上游（BFF）或原生协同服务的业务功能。"
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button asChild size="sm" variant="outline">
                <Link to="/workbench">返回工作台</Link>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link to="/collab">进入协同设计流程</Link>
              </Button>
            </div>
          }
        />
      </AppPage>
    )
  }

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
