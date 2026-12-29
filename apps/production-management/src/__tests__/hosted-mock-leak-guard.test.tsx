// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SpotlightCommandItem } from '@swhi/system-sdk'

const sdkMock = vi.hoisted(() => ({
  createWorkspaceClient: vi.fn(),
  bindStandaloneTheme: vi.fn(() => () => {}),
  bindWorkspaceTheme: vi.fn(() => () => {}),
  shadcnAdapter: vi.fn(() => ({})),
}))

vi.mock('@swhi/system-sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@swhi/system-sdk')>()
  return {
    ...actual,
    createWorkspaceClient: sdkMock.createWorkspaceClient,
  }
})

vi.mock('@swhi/system-theme-adapters', () => ({
  bindStandaloneTheme: sdkMock.bindStandaloneTheme,
  bindWorkspaceTheme: sdkMock.bindWorkspaceTheme,
  shadcnAdapter: sdkMock.shadcnAdapter,
}))

import App from '@/App'
import { resetDomainLoadTracker } from '@/app/domain-stores'
import { enterpriseApi } from '@/integration/enterprise-api'
import { SystemSdkBridge } from '@/integration/SystemSdkBridge'
import { useSystemHostStatus } from '@/integration/host-status'
import { createDatabase } from '@/mocks/database'
import { clearEnterpriseSnapshot, productionService } from '@/services/production'
import { useEnterpriseArchiving } from '@/stores/enterprise-archiving'
import { usePlanning } from '@/stores/planning'
import { defaultQuery, useProduction } from '@/stores/production'
import { useCloseoutAdmin } from '@/stores/closeout-admin'

function createFakeClient() {
  const setTitle = vi.fn().mockResolvedValue(undefined)
  const publishContext = vi.fn().mockResolvedValue(undefined)
  const setCommands = vi.fn().mockResolvedValue(undefined)
  const dispose = vi.fn()
  const client = {
    app: {
      getBootInfo: vi.fn().mockResolvedValue({
        appId: 'production-management',
        capabilities: [],
        initialRoute: '/',
      }),
      ready: vi.fn().mockResolvedValue(undefined),
    },
    session: {
      getUserSummary: vi.fn().mockResolvedValue(null),
      getLaunchTicket: vi.fn().mockResolvedValue({ ticket: 'unused' }),
    },
    lifecycle: {
      onStateChange: vi.fn(() => () => {}),
    },
    navigation: {
      onOpenRoute: vi.fn(() => () => {}),
      openApp: vi.fn(async () => {}),
    },
    window: {
      setTitle,
    },
    context: {
      publish: publishContext,
    },
    spotlight: {
      setCommands,
      open: vi.fn().mockResolvedValue(undefined),
    },
    dispose,
  }
  return { client, setTitle, publishContext, setCommands, dispose }
}

async function flushMicrotasks(rounds = 4) {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

async function waitForCondition(predicate: () => boolean, timeoutMs = 2000) {
  const started = Date.now()
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) {
      throw new Error('Timed out waiting for condition')
    }
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 25))
    })
  }
}

describe('Hosted-mode Mock leak prevention (T2-06)', () => {
  let container: HTMLDivElement
  let root: ReturnType<typeof createRoot>
  const originalLoad = useProduction.getState().load

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('scrollTo', vi.fn())
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      addEventListener() {},
      removeEventListener() {},
    }))
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      value: () => ({ finished: Promise.resolve(), cancel() {} }),
    })
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    useProduction.setState({
      data: null,
      loading: false,
      error: null,
      scenario: 'normal',
      list: { ids: [], total: 0 },
      serverProjects: null,
      listSource: 'mock',
      listLoading: false,
      listError: null,
      projectQuery: defaultQuery,
      load: originalLoad,
    })
    useEnterpriseArchiving.getState().reset()
    useSystemHostStatus.setState({
      hosted: false,
      connected: false,
      businessAuth: 'idle',
      runtimeState: 'active',
      userSummary: null,
    })
    sdkMock.createWorkspaceClient.mockReset()
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })
    container.remove()
    useProduction.setState({ load: originalLoad })
    resetDomainLoadTracker()
    clearEnterpriseSnapshot()
    usePlanning.setState({ data: null, loading: false, error: null })
    useCloseoutAdmin.setState({ data: null, loading: false, error: null })
    window.history.replaceState({}, '', '/')
    Reflect.deleteProperty(Element.prototype, 'animate')
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('does not bootstrap the standalone mock database in hosted mode, but still loads in standalone offline mode', async () => {
    const bootstrap = vi.spyOn(productionService, 'bootstrap')
    const fakeParent = {} as Window
    const parentSpy = vi.spyOn(window, 'parent', 'get').mockReturnValue(fakeParent)
    const fake = createFakeClient()
    sdkMock.createWorkspaceClient.mockResolvedValue(fake.client)
    useSystemHostStatus.setState({ hosted: true, businessAuth: 'idle' })
    window.history.replaceState({}, '', '/settings')

    await act(async () => {
      root.render(<App />)
    })
    await flushMicrotasks()

    expect(bootstrap).not.toHaveBeenCalled()
    expect(useProduction.getState().data).toBeNull()

    await act(async () => {
      root.unmount()
    })
    root = createRoot(container)
    parentSpy.mockRestore()
    useSystemHostStatus.setState({ hosted: false, businessAuth: 'idle' })
    window.history.replaceState({}, '', '/workbench?view=calendar')
    await act(async () => {
      root.render(<App />)
    })
    await flushMicrotasks()

    expect(bootstrap).toHaveBeenCalled()
  })

  it('gates /settings behind EnterpriseSession in hosted mode and never renders Mock SystemAdministration or TC039', async () => {
    const loadSpy = vi.fn().mockResolvedValue(undefined)
    useProduction.setState({ load: loadSpy })

    const fakeParent = {} as Window
    vi.spyOn(window, 'parent', 'get').mockReturnValue(fakeParent)
    const fake = createFakeClient()
    sdkMock.createWorkspaceClient.mockResolvedValue(fake.client)

    window.history.replaceState({}, '', '/settings')
    useSystemHostStatus.setState({
      hosted: true,
      connected: false,
      businessAuth: 'idle',
      userSummary: null,
    })

    await act(async () => {
      root.render(<App />)
    })
    await flushMicrotasks()

    // While businessAuth is not authenticated (sdk_only after boot without session:summary),
    // EnterpriseSession blocks access and Mock admin never renders.
    expect(container.textContent).toContain('企业业务会话不可用')
    expect(container.textContent).not.toContain('权限拒绝 Mock')
    expect(container.textContent).not.toContain('TC039')

    // Once authenticated in hosted mode, /settings renders the hosted gate rather than Mock admin.
    await act(async () => {
      useSystemHostStatus.setState({
        hosted: true,
        connected: true,
        businessAuth: 'authenticated',
        userSummary: { id: 'emp-1', displayName: '张工', login: 'zhangg' },
      })
    })
    await flushMicrotasks()

    expect(container.textContent).toContain('系统配置由平台统一管理')
    expect(container.textContent).not.toContain('权限拒绝 Mock')
    expect(container.textContent).not.toContain('备份恢复 Mock')
    expect(loadSpy).toHaveBeenCalled()
  })

  it('never leaks Mock projects into Spotlight or window context in hosted mode, and emits unique sec-team with 任命', async () => {
    const mockDb = createDatabase()
    const mockProject = mockDb.projects[0]!
    useProduction.setState({ data: mockDb })

    const fakeParent = {} as Window
    vi.spyOn(window, 'parent', 'get').mockReturnValue(fakeParent)
    const fake = createFakeClient()
    sdkMock.createWorkspaceClient.mockResolvedValue(fake.client)

    const enterpriseProjectId = '1890123456789012351'
    const enterpriseStageId = `${enterpriseProjectId}-stage-current`

    useSystemHostStatus.setState({
      hosted: true,
      connected: false,
      businessAuth: 'idle',
      userSummary: { id: 'emp-1', displayName: '张工', login: 'zhangg' },
    })

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={[`/projects/${enterpriseProjectId}/stages/${enterpriseStageId}/overview`]}>
          <SystemSdkBridge />
        </MemoryRouter>,
      )
    })
    await flushMicrotasks()

    // Case 1: Authenticated hosted mode before enterprise projects load -> safe empty fallback, NO Mock projects leaked!
    await act(async () => {
      useSystemHostStatus.setState({
        hosted: true,
        connected: true,
        businessAuth: 'authenticated',
        userSummary: { id: 'emp-1', displayName: '张工', login: 'zhangg' },
      })
    })
    await flushMicrotasks()

    expect(fake.setCommands).toHaveBeenCalled()
    const initialCommands = fake.setCommands.mock.calls.at(-1)?.[0] as SpotlightCommandItem[]
    expect(initialCommands.some((cmd) => cmd.id === `proj-${mockProject.id}`)).toBe(false)
    expect(initialCommands.some((cmd) => cmd.title === mockProject.name)).toBe(false)
    expect(initialCommands.filter((cmd) => cmd.group === '切换项目')).toHaveLength(0)

    // Case 2: Real enterprise project loaded -> Spotlight and context use ONLY enterprise project,
    // and sec-team is unique with keyword '任命'.
    await act(async () => {
      useEnterpriseArchiving.setState({
        mode: 'enterprise',
        projects: [
          {
            id: enterpriseProjectId,
            engineeringId: 'eng-real-1',
            engineeringCode: 'ENG-2026-01',
            engineeringName: '钱塘江防洪工程',
            projectCode: 'SWHI-ENT-2026-01',
            projectName: '钱塘江真实企业项目',
            chiefUserId: 'emp-1',
            chiefUserName: '张工',
            constructionStage: '初步设计',
            engineeringType: '1',
            engineeringTypeName: '防洪工程',
            engineeringSubTypes: [],
            engineeringGrade: 'Ⅰ等',
            engineeringScale: '大(1)型',
            constructionNature: '新建',
            contractNo: 'HT-2026-01',
            contractAmount: '1200',
            plannedStartDate: '2026-01-01',
            plannedEndDate: '2026-12-31',
            approvalBasis: '',
            workContent: '',
            resourceDivision: '',
            technicalRequirement: '',
            timeRequirement: '',
            safetyRequirement: '',
            otherMatters: '',
            location: '杭州市',
            ownerName: '浙江省水利厅',
            ossIds: [],
            createTime: '2026-01-01 09:00:00',
            updateTime: '2026-06-01 09:00:00',
          },
        ],
      })
    })
    await flushMicrotasks()

    const latestCommands = fake.setCommands.mock.calls.at(-1)?.[0] as SpotlightCommandItem[]
    expect(latestCommands.some((cmd) => cmd.id === `proj-${mockProject.id}`)).toBe(false)
    expect(latestCommands.some((cmd) => cmd.id === `proj-${enterpriseProjectId}`)).toBe(true)

    const teamCommands = latestCommands.filter((cmd) => cmd.id === 'sec-team')
    expect(teamCommands).toHaveLength(1)
    expect(teamCommands[0]?.keywords).toContain('任命')

    const latestContext = fake.publishContext.mock.calls.at(-1)?.[0]
    expect(latestContext).toMatchObject({
      type: 'production.project',
      id: enterpriseProjectId,
      label: '钱塘江真实企业项目',
    })
  })

  it('blocks /workbench behind DataGate while hosted auth/load is pending (no null crash or secondary mock store leak) and surfaces calendar error on failure', async () => {
    const fakeParent = {} as Window
    vi.spyOn(window, 'parent', 'get').mockReturnValue(fakeParent)
    // Keep SDK handshake pending so we can drive hosted auth state deterministically.
    sdkMock.createWorkspaceClient.mockReturnValue(new Promise(() => {}))

    let resolveProfile!: (val: { user: { userId: string; nickName: string } }) => void
    vi.spyOn(enterpriseApi.system.user, 'getInfo').mockImplementation(
      () => new Promise((resolve) => {
        resolveProfile = resolve
      }),
    )
    vi.spyOn(enterpriseApi.pm.workbench, 'calendar').mockRejectedValue(
      new Error('Calendar upstream unavailable'),
    )
    vi.spyOn(enterpriseApi.pm.workbench, 'summary').mockResolvedValue({ todoCount: 0, doneCount: 0, overdueCount: 0, dueSoonCount: 0, projectStageGroupCount: 0 })
    vi.spyOn(enterpriseApi.pm.workbench, 'items').mockResolvedValue([])
    vi.spyOn(enterpriseApi.pm.workbench, 'todoPage').mockResolvedValue({ rows: [], total: 0, current: 1, size: 100 })
    vi.spyOn(enterpriseApi.pm.workbench, 'donePage').mockResolvedValue({ rows: [], total: 0, current: 1, size: 100 })

    window.history.replaceState({}, '', '/workbench?view=calendar')
    useSystemHostStatus.setState({
      hosted: true,
      connected: false,
      businessAuth: 'idle',
      userSummary: null,
    })

    await act(async () => {
      root.render(<App />)
    })
    await flushMicrotasks()

    // Phase 1: hosted auth is idle -> DataGate shows skeleton, no crash, no mock planning leak.
    expect(container.querySelector('[data-testid="root-data-gate-loading"]')).not.toBeNull()
    expect(container.textContent).not.toContain('页面遇到问题')
    expect(usePlanning.getState().data).toBeNull()

    // Phase 2: hosted auth succeeds, profile/snapshot bootstrap is in flight -> still gated on skeleton.
    await act(async () => {
      useSystemHostStatus.setState({
        hosted: true,
        connected: true,
        businessAuth: 'authenticated',
        userSummary: { id: 'emp-99', displayName: '测试员', login: 'tester' },
      })
    })
    await flushMicrotasks()

    expect(container.querySelector('[data-testid="root-data-gate-loading"]')).not.toBeNull()
    expect(container.textContent).not.toContain('页面遇到问题')
    expect(usePlanning.getState().data).toBeNull()

    // Phase 3: bootstrap resolves and calendar upstream fails -> Workbench mounts cleanly
    // and presents the calendar error as a Portal AlertDialog without injecting inline layout divs.
    await act(async () => {
      resolveProfile({ user: { userId: 'emp-99', nickName: '测试员' } })
    })
    await waitForCondition(
      () => document.body.querySelector('[data-testid="workbench-calendar-error"]') !== null,
    )

    expect(container.textContent).not.toContain('页面遇到问题')
    expect(container.querySelector('[data-testid="workbench-calendar-error"]')).toBeNull()
    const calendarDialog = document.body.querySelector('[data-testid="workbench-calendar-error"]')
    expect(calendarDialog).not.toBeNull()
    expect(calendarDialog?.getAttribute('role')).toBe('alertdialog')
    expect(calendarDialog?.textContent).toContain('Calendar upstream unavailable')
    // Secondary planning store loaded AFTER installEnterpriseSnapshot must contain zero mock plans.
    expect(usePlanning.getState().data?.versions ?? []).toHaveLength(0)
  })

  it('renders clean enterprise Spatial error modal without inline distortion or Mock demo copy in hosted authenticated mode', async () => {
    const fakeParent = {} as Window
    vi.spyOn(window, 'parent', 'get').mockReturnValue(fakeParent)
    sdkMock.createWorkspaceClient.mockReturnValue(new Promise(() => {}))
    vi.spyOn(enterpriseApi.pm.engineering, 'page').mockResolvedValue({
      rows: [],
      total: 0,
      current: 1,
      size: 100,
    })
    vi.spyOn(enterpriseApi.system.user, 'getInfo').mockResolvedValue({
      user: { userId: 'emp-99', nickName: '测试员' },
    })
    vi.spyOn(enterpriseApi.pm.map, 'projects').mockRejectedValue(
      new Error('Spatial map upstream unavailable'),
    )
    window.history.replaceState({}, '', '/map')
    useSystemHostStatus.setState({
      hosted: true,
      connected: true,
      businessAuth: 'authenticated',
      userSummary: { id: 'emp-99', displayName: '测试员', login: 'tester' },
    })

    await act(async () => {
      root.render(<App />)
    })
    await waitForCondition(
      () => document.body.querySelector('[data-testid="spatial-enterprise-error"]') !== null,
    )

    expect(container.querySelector('[data-testid="spatial-enterprise-error"]')).toBeNull()
    const spatialDialog = document.body.querySelector('[data-testid="spatial-enterprise-error"]')
    expect(spatialDialog).not.toBeNull()
    expect(spatialDialog?.getAttribute('role')).toBe('alertdialog')
    expect(spatialDialog?.textContent).toContain('Spatial map upstream unavailable')
    expect(container.textContent).not.toContain('Mock 演示数据')
    expect(container.textContent).not.toContain('演示坐标')
  })
})
