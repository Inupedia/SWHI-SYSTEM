// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { SystemUIProvider } from '@swhi/system-ui'
import { EnterpriseArchivingPanel } from './projects/enterprise/EnterpriseArchivingPanel'
import { useSystemHostStatus } from '@/integration/host-status'
import {
  clearProductionCsrfToken,
  productionApiClient,
} from '@/integration/production-api'
import { ENTERPRISE_DICT_TYPES } from '@/services/enterprise-archiving'
import { useEnterpriseArchiving } from '@/stores/enterprise-archiving'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

const SNOWFLAKE_ENG_ID = '1890123456789012401'
const SNOWFLAKE_PROJ_ID = '1890123456789012403'

async function flushAsync(ticks = 6): Promise<void> {
  for (let i = 0; i < ticks; i += 1) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

function buildEnterpriseFetchMock(capturedPaths: string[], capturedCsrfByPath: Record<string, string | null>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const req = input instanceof Request ? input : new Request(input)
    const url = new URL(req.url, 'http://localhost')
    capturedPaths.push(url.pathname)
    capturedCsrfByPath[url.pathname] = req.headers.get('x-csrf-token')

    const json = (payload: unknown) =>
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })

    if (url.pathname.startsWith('/api/v1/ext/system/dict/data/type/')) {
      const dictType = decodeURIComponent(url.pathname.split('/').pop() ?? '')
      return json({
        code: 200,
        msg: 'ok',
        data: [
          {
            dictCode: 101,
            dictType,
            dictLabel: dictType === ENTERPRISE_DICT_TYPES.engineeringType ? '水库工程' : '可行性研究',
            dictValue: dictType === ENTERPRISE_DICT_TYPES.engineeringType ? '01' : 'feasibility',
            dictSort: 1,
            isDefault: 'Y',
          },
        ],
      })
    }
    if (url.pathname === '/api/v1/ext/system/user/list') {
      return json({
        code: 200,
        msg: 'ok',
        current: 1,
        size: 200,
        total: 1,
        rows: [
          {
            userId: 1,
            userName: 'admin',
            nickName: '总院管理员',
            deptId: 100,
            deptName: '水利设计总院',
          },
        ],
      })
    }
    if (url.pathname === '/api/v1/ext/system/dept/getDeptAndUserTree') {
      return json({
        code: 200,
        msg: 'ok',
        data: [
          {
            deptId: 100,
            parentId: 0,
            deptName: '水利设计总院',
            deptCode: 'D00',
            userVos: [{ userId: 1, userName: 'admin', nickName: '总院管理员' }],
          },
        ],
      })
    }
    if (url.pathname === '/api/v1/ext/pm/engineering/v1/page') {
      return json({
        code: 200,
        msg: 'ok',
        current: 1,
        size: 10,
        total: 1,
        rows: [
          {
            id: SNOWFLAKE_ENG_ID,
            engineeringCode: 'GC-2026-0801',
            engineeringName: '钱塘江防洪枢纽工程',
            engineeringType: '01',
            engineeringTypeName: '水库工程',
            projectCount: 1,
          },
        ],
      })
    }
    if (url.pathname === '/api/v1/ext/pm/project/v1/details') {
      return json({
        code: 200,
        msg: 'ok',
        data: {
          id: SNOWFLAKE_PROJ_ID,
          engineeringId: SNOWFLAKE_ENG_ID,
          projectCode: 'XM-2026-0801',
          projectName: '钱塘江防洪可行性研究',
          chiefUserId: 1,
          chiefUserName: '总院管理员',
          constructionStage: '可行性研究',
        },
      })
    }
    if (url.pathname === '/api/v1/ext/pm/project/v1/page') {
      const body = await req.json()
      expect(body.conditions).toContainEqual({ field: 'engineeringId', operator: 'eq', value: SNOWFLAKE_ENG_ID })
      return json({
        code: 200,
        msg: 'ok',
        current: 1,
        size: 10,
        total: 1,
        rows: [
          {
            id: SNOWFLAKE_PROJ_ID,
            engineeringId: SNOWFLAKE_ENG_ID,
            projectCode: 'XM-2026-0801',
            projectName: '钱塘江防洪可行性研究',
            chiefUserId: 1,
            chiefUserName: '总院管理员',
            constructionStage: '可行性研究',
          },
        ],
      })
    }
    return new Response('Not found', { status: 404 })
  })
}

describe('EnterpriseArchivingPanel host auth handshake & reload behavior', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    if (typeof window.matchMedia !== 'function') {
      Object.defineProperty(window, 'matchMedia', {
        writable: true,
        configurable: true,
        value: (query: string) => ({
          matches: false,
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        }),
      })
    }
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      value: () => ({ finished: Promise.resolve(), cancel() {} }),
    })
    if (typeof globalThis.ResizeObserver !== 'function') {
      globalThis.ResizeObserver = class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }
    useEnterpriseArchiving.getState().reset()
    clearProductionCsrfToken()
    useSystemHostStatus.setState({
      hosted: true,
      connected: false,
      businessAuth: 'idle',
      runtimeState: 'active',
      userSummary: null,
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })
    container.remove()
    vi.restoreAllMocks()
    clearProductionCsrfToken()
    useEnterpriseArchiving.getState().reset()
    useSystemHostStatus.setState({
      hosted: false,
      connected: false,
      businessAuth: 'idle',
      runtimeState: 'active',
      userSummary: null,
    })
  })

  it('defers all /api/v1/ext/* requests while hosted && businessAuth === idle and auto-loads once authenticated', async () => {
    const capturedPaths: string[] = []
    const capturedCsrfByPath: Record<string, string | null> = {}
    const fetchSpy = buildEnterpriseFetchMock(capturedPaths, capturedCsrfByPath)

    await act(async () => {
      root.render(
        <MemoryRouter>
          <SystemUIProvider>
            <EnterpriseArchivingPanel />
          </SystemUIProvider>
        </MemoryRouter>,
      )
    })
    await flushAsync()

    // While hosted && businessAuth === 'idle': ZERO /api/v1/ext/* requests and clean waiting UI
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(capturedPaths).toEqual([])
    expect(container.querySelector('[data-enterprise-auth-waiting="true"]')).not.toBeNull()
    expect(container.querySelector('[role="status"]')).not.toBeNull()

    // Host handshake completes and writes CSRF token + transitions businessAuth -> 'authenticated'
    productionApiClient.csrf.set('csrf-host-handshake-ready')
    await act(async () => {
      useSystemHostStatus.setState({
        hosted: true,
        connected: true,
        businessAuth: 'authenticated',
      })
    })
    await flushAsync()

    // Automatically triggers dicts, user/dept tree, engineerings, and projects with CSRF token
    expect(capturedPaths).toContain('/api/v1/ext/pm/engineering/v1/page')
    expect(capturedPaths).toContain('/api/v1/ext/pm/project/v1/page')
    expect(capturedPaths).toContain('/api/v1/ext/system/user/list')
    expect(capturedPaths).toContain('/api/v1/ext/system/dept/getDeptAndUserTree')
    for (const dictType of Object.values(ENTERPRISE_DICT_TYPES)) {
      expect(capturedPaths).toContain(`/api/v1/ext/system/dict/data/type/${dictType}`)
    }
    expect(capturedCsrfByPath['/api/v1/ext/pm/engineering/v1/page']).toBe('csrf-host-handshake-ready')
    expect(capturedCsrfByPath['/api/v1/ext/pm/project/v1/page']).toBe('csrf-host-handshake-ready')

    const state = useEnterpriseArchiving.getState()
    expect(state.mode).toBe('enterprise')
    expect(state.referenceSource).toBe('enterprise')
    expect(state.statusKind).toBe('ready')
    expect(state.statusMessage).toBeNull()
    expect(state.engineerings[0]?.id).toBe(SNOWFLAKE_ENG_ID)
    expect(state.projects[0]?.id).toBe(SNOWFLAKE_PROJ_ID)
    expect(state.projects[0]?.chiefUserId).toBe('1')
    expect(container.querySelector('[data-enterprise-auth-waiting="true"]')).toBeNull()
    expect(container.textContent).toContain('钱塘江防洪枢纽工程')
    expect(container.textContent).toContain('钱塘江防洪可行性研究')
  })

  it('recovers cleanly from stale sdk_only fallback/unavailable state when businessAuth transitions to authenticated', async () => {
    // 1. Mount in sdk_only where initial probe returns 503 UPSTREAM_NOT_CONFIGURED -> fallback
    useSystemHostStatus.setState({
      hosted: true,
      connected: true,
      businessAuth: 'sdk_only',
    })
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(
        JSON.stringify({
          error: {
            code: 'UPSTREAM_NOT_CONFIGURED',
            message: 'Enterprise upstream gateway is not configured',
          },
        }),
        { status: 503, headers: { 'content-type': 'application/json' } },
      ),
    )

    await act(async () => {
      root.render(
        <MemoryRouter>
          <SystemUIProvider>
            <EnterpriseArchivingPanel />
          </SystemUIProvider>
        </MemoryRouter>,
      )
    })
    await flushAsync()

    expect(useEnterpriseArchiving.getState().mode).toBe('fallback')
    expect(useEnterpriseArchiving.getState().referenceSource).toBe('fallback')
    expect(useEnterpriseArchiving.getState().referenceLoaded).toBe(true)
    expect(useEnterpriseArchiving.getState().statusKind).toBe('unavailable')

    // 2. Now auth completes -> mock succeeds, panel forces reference reload and clears stale state
    vi.restoreAllMocks()
    const capturedPaths: string[] = []
    const capturedCsrfByPath: Record<string, string | null> = {}
    buildEnterpriseFetchMock(capturedPaths, capturedCsrfByPath)
    productionApiClient.csrf.set('csrf-after-sdk-only')

    await act(async () => {
      useSystemHostStatus.setState({
        hosted: true,
        connected: true,
        businessAuth: 'authenticated',
      })
    })
    await flushAsync()

    const state = useEnterpriseArchiving.getState()
    expect(state.mode).toBe('enterprise')
    expect(state.referenceSource).toBe('enterprise')
    expect(state.statusKind).toBe('ready')
    expect(state.statusMessage).toBeNull()
    expect(capturedPaths).toContain('/api/v1/ext/pm/engineering/v1/page')
    expect(capturedPaths).toContain('/api/v1/ext/pm/project/v1/page')
    expect(capturedPaths).toContain('/api/v1/ext/system/user/list')
  })

  it('preserves standalone non-hosted local fallback behavior with zero network fetch calls', async () => {
    useSystemHostStatus.setState({
      hosted: false,
      connected: false,
      businessAuth: 'idle',
    })
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    await act(async () => {
      root.render(
        <MemoryRouter>
          <SystemUIProvider>
            <EnterpriseArchivingPanel />
          </SystemUIProvider>
        </MemoryRouter>,
      )
    })
    await flushAsync()

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(container.querySelector('[data-enterprise-auth-waiting="true"]')).toBeNull()
    const state = useEnterpriseArchiving.getState()
    expect(state.mode).toBe('fallback')
    expect(state.referenceSource).toBe('fallback')
    expect(state.engineerings.length).toBeGreaterThan(0)
    expect(state.projects.length).toBeGreaterThan(0)
    const createEngineering = Array.from(container.querySelectorAll('button')).find((button) => button.textContent === '新建工程')
    const createProject = Array.from(container.querySelectorAll('button')).find((button) => button.textContent === '新建项目')
    expect(createEngineering).toBeInstanceOf(HTMLButtonElement)
    expect(createProject).toBeInstanceOf(HTMLButtonElement)
    expect((createEngineering as HTMLButtonElement).disabled).toBe(true)
    expect((createProject as HTMLButtonElement).disabled).toBe(true)
  })

  it('keeps 新建工程 available when the engineering page fails, and keeps 新建项目 closed until an engineering is selected', async () => {
    useSystemHostStatus.setState({
      hosted: true,
      connected: true,
      businessAuth: 'authenticated',
      userSummary: { id: '1', login: 'admin', displayName: '总院管理员' },
    })
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ code: 500, msg: '服务器内部错误' }), {
        status: 500,
        headers: { 'content-type': 'application/json' },
      }),
    )

    await act(async () => {
      root.render(
        <MemoryRouter>
          <SystemUIProvider>
            <EnterpriseArchivingPanel />
          </SystemUIProvider>
        </MemoryRouter>,
      )
    })
    await flushAsync()

    const createEngineering = Array.from(container.querySelectorAll('button')).find((button) => button.textContent === '新建工程')
    const createProject = Array.from(container.querySelectorAll('button')).find((button) => button.textContent === '新建项目')
    expect(createEngineering).toBeInstanceOf(HTMLButtonElement)
    expect(createProject).toBeInstanceOf(HTMLButtonElement)
    expect((createEngineering as HTMLButtonElement).disabled).toBe(false)
    expect((createProject as HTMLButtonElement).disabled).toBe(true)
  })

  it('hides create-dialog helper text and titles the project dialog 工程下新建项目', async () => {
    const capturedPaths: string[] = []
    const capturedCsrfByPath: Record<string, string | null> = {}
    buildEnterpriseFetchMock(capturedPaths, capturedCsrfByPath)
    productionApiClient.csrf.set('csrf-create-dialog-copy')
    useSystemHostStatus.setState({
      hosted: true,
      connected: true,
      businessAuth: 'authenticated',
      userSummary: { id: '1', login: 'admin', displayName: '总院管理员' },
    })

    await act(async () => {
      root.render(
        <MemoryRouter>
          <SystemUIProvider>
            <EnterpriseArchivingPanel />
          </SystemUIProvider>
        </MemoryRouter>,
      )
    })
    await flushAsync()

    const createEngineering = Array.from(container.querySelectorAll('button')).find((button) => button.textContent === '新建工程')
    expect(createEngineering).toBeInstanceOf(HTMLButtonElement)
    await act(async () => {
      createEngineering?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    await flushAsync()

    const engineeringDialog = document.querySelector('[role="dialog"]')
    expect(engineeringDialog?.textContent).toContain('新建工程档案')
    expect(engineeringDialog?.textContent).not.toContain('/api/v1/ext/pm/engineering/v1/add')
    expect(engineeringDialog?.textContent).not.toContain('由企业后端自动生成 GC 编码')

    await act(async () => {
      engineeringDialog?.querySelector('button')?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    const engineeringRow = Array.from(container.querySelectorAll('button, [role="button"], tr, li')).find((node) =>
      node.textContent?.includes('钱塘江防洪枢纽工程'),
    )
    await act(async () => {
      engineeringRow?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    await flushAsync()

    const createProject = Array.from(container.querySelectorAll('button')).find((button) => button.textContent === '新建项目')
    expect(createProject).toBeInstanceOf(HTMLButtonElement)
    expect((createProject as HTMLButtonElement).disabled).toBe(false)
    await act(async () => {
      createProject?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    await flushAsync()

    const projectDialog = document.querySelector('[role="dialog"]')
    expect(projectDialog?.textContent).toContain('工程下新建项目')
    expect(projectDialog?.textContent).not.toContain('在工程下新建项目')
    expect(projectDialog?.textContent).not.toContain('/api/v1/ext/pm/project/v1/add')
    expect(projectDialog?.textContent).not.toContain('自动生成 XM 编码并关联所属工程')
  })

  it('echoes department and chief when editing a project archive', async () => {
    const capturedPaths: string[] = []
    const capturedCsrfByPath: Record<string, string | null> = {}
    buildEnterpriseFetchMock(capturedPaths, capturedCsrfByPath)
    productionApiClient.csrf.set('csrf-edit-project-echo')
    useSystemHostStatus.setState({
      hosted: true,
      connected: true,
      businessAuth: 'authenticated',
      userSummary: { id: '1', login: 'admin', displayName: '总院管理员' },
    })

    await act(async () => {
      root.render(
        <MemoryRouter>
          <SystemUIProvider>
            <EnterpriseArchivingPanel />
          </SystemUIProvider>
        </MemoryRouter>,
      )
    })
    await flushAsync()

    const editProject = Array.from(container.querySelectorAll('button')).find(
      (button) => button.getAttribute('aria-label') === '编辑项目 钱塘江防洪可行性研究',
    )
    expect(editProject).toBeInstanceOf(HTMLButtonElement)
    await act(async () => {
      editProject?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    await flushAsync()

    const projectDialog = document.querySelector('[role="dialog"]')
    expect(projectDialog?.textContent).toContain('编辑项目档案')
    expect(projectDialog?.textContent).not.toContain('正在修改项目')
    expect(projectDialog?.textContent).not.toContain('项目编码与所属工程不可修改')
    expect(projectDialog?.querySelector('[aria-label="部门筛选"]')?.textContent).toContain('水利设计总院')
    expect(projectDialog?.querySelector('[aria-label="项目设总"]')?.textContent).toContain('总院管理员')
  })
})
