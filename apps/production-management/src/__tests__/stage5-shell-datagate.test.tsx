import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Zustand v5 uses getInitialState() as getServerSnapshot during renderToStaticMarkup.
// Mirror current store state for SSR assertions without altering production code.
vi.mock('zustand', async (importOriginal) => {
  const actual = await importOriginal<typeof import('zustand')>()
  const vanilla = await import('zustand/vanilla')
  const useLiveStore = <T, U = T>(api: { subscribe: (l: () => void) => () => void; getState: () => T }, selector?: (s: T) => U) => {
    const read = () => (selector ? selector(api.getState()) : (api.getState() as unknown as U))
    return React.useSyncExternalStore(api.subscribe, read, read)
  }
  const createLive = ((createState?: import('zustand/vanilla').StateCreator<unknown>) => {
    if (!createState) return createLive
    const api = vanilla.createStore(createState)
    const useBoundStore = (selector?: (s: unknown) => unknown) => useLiveStore(api, selector)
    Object.assign(useBoundStore, api)
    return useBoundStore
  }) as unknown as typeof actual.create
  return { ...actual, create: createLive, useStore: useLiveStore }
})
import { SystemUIProvider } from '@swhi/system-ui'
import { DataGate, DomainGate } from '@/app/DataGate'
import { resetDomainLoadTracker } from '@/app/domain-stores'
import { Shell } from '@/app/Shell'
import { WorkspaceTransition } from '@/app/WorkspaceTransition'
import { Commercial, Outsourcing } from '@/features/CommercialOutsourcing'
import { Materials } from '@/features/Materials'
import { ProjectPlanning } from '@/features/Planning'
import { WbsTree } from '@/features/planning/WbsTree'
import { Progress } from '@/features/Progress'
import { useSystemHostStatus } from '@/integration/host-status'
import { createDatabase } from '@/mocks/database'
import { ServiceError } from '@/services/production'
import { useDispatch } from '@/stores/dispatch'
import { useOperations } from '@/stores/operations'
import { usePlanning } from '@/stores/planning'
import { useProduction } from '@/stores/production'
import { useProgress } from '@/stores/progress'
import { useS8 } from '@/stores/s8'
import { useWorkflow } from '@/stores/workflow'
import { CURRENT_PERSON } from '@/types/domain'

function renderRoute(initialPath: string, element: React.ReactElement) {
  return renderToStaticMarkup(
    <SystemUIProvider>
      <MemoryRouter initialEntries={[initialPath]}>{element}</MemoryRouter>
    </SystemUIProvider>,
  )
}

function resetAllStores() {
  resetDomainLoadTracker()
  useProduction.setState({
    data: null,
    loading: false,
    error: null,
    scenario: 'normal',
    actorId: CURRENT_PERSON,
  })
  usePlanning.setState({ data: null, loading: false, error: null })
  useProgress.setState({ data: null, loading: false, error: null })
  useDispatch.setState({ data: null, loading: false, error: null })
  useWorkflow.setState({ data: null, loading: false, error: null })
  useOperations.setState({ data: null, loading: false, error: null })
  useS8.setState({ data: null, loading: false, error: null })
  useSystemHostStatus.setState({
    hosted: false,
    connected: false,
    businessAuth: 'idle',
    runtimeState: 'active',
    userSummary: null,
  })
}

describe('Stage 5: DataGate on-demand loading & fault isolation', () => {
  beforeEach(() => {
    resetAllStores()
  })

  afterEach(() => {
    resetAllStores()
  })

  it('mounts root Shell and DataGate immediately with core production data without waiting for secondary stores', () => {
    const db = createDatabase()
    useProduction.setState({ data: db, loading: false, error: null, actorId: CURRENT_PERSON })
    // Simulate all 6 secondary stores still unloaded / loading
    usePlanning.setState({ data: null, loading: true, error: null })
    useProgress.setState({ data: null, loading: true, error: null })
    useDispatch.setState({ data: null, loading: true, error: null })
    useWorkflow.setState({ data: null, loading: true, error: null })
    useOperations.setState({ data: null, loading: true, error: null })
    useS8.setState({ data: null, loading: true, error: null })

    const html = renderRoute(
      '/workbench',
      <Routes>
        <Route element={<Shell />}>
          <Route path="workbench" element={<div data-testid="root-child">根外壳已挂载</div>} />
        </Route>
      </Routes>,
    )

    expect(html).toContain('data-testid="root-child"')
    expect(html).toContain('根外壳已挂载')
    expect(html).not.toContain('data-testid="root-data-gate-loading"')
    expect(html).not.toContain('data-testid="root-data-gate-error"')
    expect(html).not.toContain('aria-label="系统配置"')

    // Shell derives admin settings entry from core production.systemConfigReleases without waiting for s8
    useProduction.setState({ actorId: 'person-tech' })
    const adminHtml = renderRoute(
      '/workbench',
      <Routes>
        <Route element={<Shell />}>
          <Route path="workbench" element={<div data-testid="root-child">根外壳已挂载</div>} />
        </Route>
      </Routes>,
    )
    expect(adminHtml).toContain('aria-label="系统配置"')
  })

  it('shows a layout-stable skeleton at root while core production store is loading and Failure on core error', () => {
    useProduction.setState({ data: null, loading: true, error: null })
    const loadingHtml = renderRoute(
      '/workbench',
      <DataGate>
        <div>不会提前渲染</div>
      </DataGate>,
    )
    expect(loadingHtml).toContain('data-testid="root-data-gate-loading"')
    expect(loadingHtml).toContain('role="status"')
    expect(loadingHtml).not.toContain('不会提前渲染')

    useProduction.setState({
      data: null,
      loading: false,
      error: new ServiceError('SERVICE_ERROR', '核心索引暂不可用'),
    })
    const errorHtml = renderRoute(
      '/workbench',
      <DataGate>
        <div>不会渲染</div>
      </DataGate>,
    )
    expect(errorHtml).toContain('data-testid="root-data-gate-error"')
    expect(errorHtml).toContain('data-domain="production"')
    expect(errorHtml).toContain('核心索引暂不可用')
  })

  it('isolates a secondary store failure (s8 / operations) to its own route without blocking healthy routes or Shell nav', () => {
    const db = createDatabase()
    useProduction.setState({ data: db, loading: false, error: null })
    usePlanning.setState({ data: { versions: [], nodes: [] }, loading: false, error: null })
    useS8.setState({
      data: null,
      loading: false,
      error: new ServiceError('SERVICE_ERROR', 'S8 空间与配置服务不可用'),
    })
    useOperations.setState({
      data: null,
      loading: false,
      error: new ServiceError('SERVICE_ERROR', '经营外协服务异常'),
    })

    const routes = (
      <Routes>
        <Route element={<Shell />}>
          <Route
            path="workbench"
            element={
              <DomainGate domains={['planning']}>
                <div data-testid="healthy-workbench">健康工作台</div>
              </DomainGate>
            }
          />
          <Route
            path="settings"
            element={
              <DomainGate domains={['s8']}>
                <div data-testid="settings-page">系统配置内容</div>
              </DomainGate>
            }
          />
          <Route
            path="hours"
            element={
              <DomainGate domains={['operations']}>
                <div data-testid="hours-page">工时内容</div>
              </DomainGate>
            }
          />
        </Route>
      </Routes>
    )

    // 1. Healthy route (/workbench) renders completely unaffected despite s8 & operations errors
    const healthyHtml = renderRoute('/workbench', routes)
    expect(healthyHtml).toContain('data-testid="healthy-workbench"')
    expect(healthyHtml).toContain('健康工作台')
    expect(healthyHtml).not.toContain('data-testid="domain-gate-error"')
    expect(healthyHtml).not.toContain('S8 空间与配置服务不可用')

    // 2. Failing s8 route (/settings) renders localized Failure while Shell navigation stays functional
    const failedS8Html = renderRoute('/settings', routes)
    expect(failedS8Html).toContain('data-testid="domain-gate-error"')
    expect(failedS8Html).toContain('data-domain="s8"')
    expect(failedS8Html).toContain('S8 空间与配置服务不可用')
    expect(failedS8Html).not.toContain('data-testid="settings-page"')
    // Shell nav links remain rendered so user can navigate away to healthy routes
    expect(failedS8Html).toContain('href="/workbench"')
    expect(failedS8Html).toContain('href="/projects"')

    // 3. Failing operations route (/hours) renders localized Failure scoped to operations
    const failedOpsHtml = renderRoute('/hours', routes)
    expect(failedOpsHtml).toContain('data-testid="domain-gate-error"')
    expect(failedOpsHtml).toContain('data-domain="operations"')
    expect(failedOpsHtml).toContain('经营外协服务异常')
    expect(failedOpsHtml).not.toContain('data-testid="hours-page"')
    expect(failedOpsHtml).toContain('href="/workbench"')
  })

  it('shows localized skeleton inside DomainGate while only the active route store is loading', () => {
    useProduction.setState({ data: createDatabase(), loading: false, error: null })
    useWorkflow.setState({ data: null, loading: true, error: null })

    const html = renderRoute(
      '/execution',
      <DomainGate domains={['workflow']}>
        <div data-testid="workflow-content">任务办理内容</div>
      </DomainGate>,
    )

    expect(html).toContain('data-testid="domain-gate-loading"')
    expect(html).toContain('正在加载任务办理与协同数据')
    expect(html).not.toContain('data-testid="workflow-content"')
  })
})

describe('Stage 5: Shell convergence onto @swhi/system-ui AppShell, AppShellNavItem & authBadge', () => {
  beforeEach(() => {
    resetAllStores()
    useProduction.setState({ data: createDatabase(), loading: false, error: null, actorId: CURRENT_PERSON })
  })

  afterEach(() => {
    resetAllStores()
  })

  it('renders collapsed project sidebar with Radix Tooltip nav items (no native title) and 4 collapsed group separators', () => {
    const db = createDatabase()
    const project = db.projects.find((item) => item.accessible)!
    const stageId = project.currentStageId

    const html = renderRoute(
      `/projects/${project.id}/stages/${stageId}/overview`,
      <Routes>
        <Route element={<Shell initialCollapsed />}>
          <Route path="projects/:projectId/stages/:stageId/overview" element={<div>项目概况</div>} />
        </Route>
      </Routes>,
    )

    // All 4 project-space nav groups render collapsed with visual separators
    expect(html).toContain('aria-label="策划与组织"')
    expect(html).toContain('aria-label="任务与协同"')
    expect(html).toContain('aria-label="经营与交付"')
    expect(html).toContain('aria-label="资料与空间"')
    expect(html).toContain('data-collapsed="true"')
    const separatorMatches = html.match(/data-slot="app-shell-nav-separator"/g) ?? []
    expect(separatorMatches.length).toBeGreaterThanOrEqual(4)

    // Nav links use AppShellNavItem (asChild) wrapped in Radix Tooltip trigger (data-state="closed")
    // and never fall back to native HTML title attributes on collapsed nav items
    const navItems = html.match(/<a[^>]*data-slot="app-shell-nav-item"[^>]*>/g) ?? []
    // 14 project modules + 1 back-to-projects link = 15 nav items in desktop collapsed sidebar
    expect(navItems.length).toBeGreaterThanOrEqual(15)
    for (const anchorTag of navItems) {
      expect(anchorTag).toContain('data-state="closed"')
      expect(anchorTag).toMatch(/aria-label="[^"]+"/)
      expect(anchorTag).not.toMatch(/\stitle="/)
    }
  })

  it('harmonizes top-bar authBadge across standalone demo mode and SWHI SSO hosted mode', () => {
    const demoHtml = renderRoute(
      '/workbench',
      <Routes>
        <Route element={<Shell />}>
          <Route path="workbench" element={<div>工作台</div>} />
        </Route>
      </Routes>,
    )
    expect(demoHtml).toContain('data-slot="auth-status-badge"')
    expect(demoHtml).toContain('data-testid="production-management-auth-badge"')
    expect(demoHtml).toContain('data-auth-mode="demo"')
    expect(demoHtml).toContain('演示数据')

    useSystemHostStatus.setState({
      hosted: true,
      connected: true,
      businessAuth: 'authenticated',
      runtimeState: 'active',
      userSummary: {
        id: 'u-1',
        displayName: '陈文远',
        login: 'chenwy',
      },
    })
    const hostedHtml = renderRoute(
      '/workbench',
      <Routes>
        <Route element={<Shell />}>
          <Route path="workbench" element={<div>工作台</div>} />
        </Route>
      </Routes>,
    )
    expect(hostedHtml).not.toContain('data-slot="auth-status-badge"')
    expect(hostedHtml).not.toContain('SWHI 统一认证')
    expect(hostedHtml).not.toContain('演示数据')
  })

  it('preserves clean entry re-exports for the 4 decomposed feature modules', () => {
    expect(typeof Commercial).toBe('function')
    expect(typeof Outsourcing).toBe('function')
    expect(typeof ProjectPlanning).toBe('function')
    expect(typeof Progress).toBe('function')
    expect(typeof Materials).toBe('function')
  })

  it('adopts unified SDK motion primitives in Shell, WorkspaceTransition, and WbsTree', () => {
    const db = createDatabase()
    const project = db.projects.find((item) => item.accessible)!
    const stageId = project.currentStageId

    const html = renderRoute(
      `/projects/${project.id}/stages/${stageId}/overview`,
      <Routes>
        <Route element={<Shell />}>
          <Route path="projects/:projectId/stages/:stageId/overview" element={<div>项目概况</div>} />
        </Route>
      </Routes>,
    )
    expect(html).toContain('data-slot="app-shell-brand"')
    expect(html).toContain('pl-3.5')
    expect(html).toContain('data-slot="app-shell-collapsible-section"')
    expect(html).toContain('data-slot="app-shell-nav-group-trigger"')
    expect(html).toContain('data-slot="stage-transition"')
    expect(html).toContain('aria-label="页面工作区"')

    const transitionHtml = renderRoute(
      '/workbench',
      <WorkspaceTransition>
        <div data-testid="transition-body">工作区</div>
      </WorkspaceTransition>,
    )
    expect(transitionHtml).toContain('data-slot="stage-transition"')
    expect(transitionHtml).toContain('role="region"')
    expect(transitionHtml).toContain('aria-label="页面工作区"')
    expect(transitionHtml).toContain('data-testid="transition-body"')

    const wbsHtml = renderRoute(
      '/workbench',
      <WbsTree
        nodes={[
          {
            id: 'node-1',
            planVersionId: 'pv-1',
            parentId: null,
            order: 0,
            name: '总体勘测设计',
            disciplineId: null,
            ownerId: null,
            startDate: '2026-01-01',
            endDate: '2026-02-01',
            progress: 100,
            scope: '',
            inputRefs: '',
            outputRequirement: '',
            predecessorIds: [],
            isMilestone: false,
            handoffDate: '',
            note: '',
            done: true,
          },
        ]}
        selectedId="node-1"
        onSelect={vi.fn()}
        editable
        expandedIds={new Set()}
        expandedInitialized
        onExpandedChange={vi.fn()}
        checkedIds={new Set()}
        onToggleChecked={vi.fn()}
        onMove={vi.fn()}
        onAdd={vi.fn()}
        onIndent={vi.fn()}
        onOutdent={vi.fn()}
        onDuplicate={vi.fn()}
        onDelete={vi.fn()}
        onRename={vi.fn()}
        disciplineName={() => '水工专业'}
        personName={() => '陈文远'}
        search=""
      />,
    )
    expect(wbsHtml).toContain('data-slot="progress"')
    expect(wbsHtml).toContain('bg-success')
    expect(wbsHtml).toContain('总体勘测设计')
  })
})
