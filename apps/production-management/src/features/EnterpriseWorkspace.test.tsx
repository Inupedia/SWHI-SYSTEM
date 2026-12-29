// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { SystemUIProvider } from '@swhi/system-ui'
import { it, expect, vi, beforeEach, afterEach } from 'vitest'
import { enterpriseApi } from '@/integration/enterprise-api'
import { useSystemHostStatus } from '@/integration/host-status'
import { clearEnterpriseSnapshot } from '@/services/production'
import { loadMapProjects } from '@/services/enterprise-map'
import { loadProjectDirectory, projectPage } from '@/services/enterprise-directory'
import { useEnterpriseArchiving } from '@/stores/enterprise-archiving'
import { useProduction } from '@/stores/production'
import { useProjectSetup } from '@/stores/project-setup'
import { resetDomainLoadTracker } from '@/app/domain-stores'
import App from '@/App'

import * as nativeApi from '@/integration/production-api'
vi.mock('@/integration/SystemSdkBridge', () => ({ SystemSdkBridge: () => null }))
const pm = enterpriseApi.pm
const id = '1890123456789012351'
const engineeringId = '1890123456789012359'
const user = { id: 'host-user', login: 'test', displayName: '测试用户' }
const page = <T,>(rows: T[]) => ({ rows, total: rows.length, current: 1, size: 100 })
const el = document.createElement('div')
let root: ReturnType<typeof createRoot>
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion'), addEventListener() {}, removeEventListener() {} }))
  Object.defineProperty(Element.prototype, 'animate', { configurable: true, value: () => ({ finished: Promise.resolve(), cancel() {} }) })
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} })
  useSystemHostStatus.setState({ hosted: true, businessAuth: 'authenticated', connected: true, userSummary: user })
  vi.spyOn(enterpriseApi.system.user, 'getInfo').mockResolvedValue({ user: { userId: '28', nickName: user.displayName } })
  vi.spyOn(pm.engineering, 'page').mockResolvedValue(page([{ id: engineeringId, engineeringName: '工程甲' }]))
  vi.spyOn(pm.workbench, 'summary').mockResolvedValue({ todoCount: 0, doneCount: 0, overdueCount: 0, dueSoonCount: 0, projectStageGroupCount: 0 })
  vi.spyOn(pm.workbench, 'items').mockResolvedValue([])
  vi.spyOn(pm.workbench, 'todoPage').mockResolvedValue(page([]))
  vi.spyOn(pm.workbench, 'donePage').mockResolvedValue(page([]))
  vi.spyOn(pm.project, 'details').mockResolvedValue({
    id,
    engineeringId,
    projectName: '项目甲',
    constructionStage: '初步设计',
    approvalBasis: '依据合同立项',
    workContent: '完成初步设计',
    resourceDivision: '水工与地质协同',
    technicalRequirement: '执行现行规范',
    timeRequirement: '按合同节点完成',
    safetyRequirement: '进场前核对现场',
    otherMatters: '无',
  })
  vi.spyOn(pm.project, 'v1List').mockImplementation(async query => {
    const conditions = query?.conditions ?? []
    const catalog = conditions.length === 1 ? conditions[0] : undefined
    if (catalog?.field !== 'delFlag' || catalog.operator !== 'eq' || String(catalog.value) !== '0') {
      throw new Error('项目列表只能按未删除条件查询')
    }
    return page([{
      id,
      engineeringId,
      projectName: '项目甲',
      constructionStage: '初步设计',
      approvalBasis: '列表里的旧依据',
      workContent: '列表里的旧内容',
    }])
  })
  vi.spyOn(pm.project, 'page').mockImplementation(async query => {
    const scope = query?.conditions?.find(c => c.field === 'engineeringId')
    const catalog = query?.conditions?.find(c => c.field === 'delFlag')
    if (!scope && catalog?.operator === 'eq' && String(catalog.value) === '0') {
      return page([{ id, engineeringId, projectName: '项目甲', constructionStage: '初步设计' }])
    }
    if (!scope || scope.operator !== 'eq' || String(scope.value) !== engineeringId) throw new Error('请指定所属工程')
    return page([{ id, engineeringId, projectName: '项目甲', constructionStage: '初步设计' }])
  })
  document.body.appendChild(el)
  root = createRoot(el)
})
afterEach(async () => {
  await act(async () => root.unmount())
  el.remove()
  resetDomainLoadTracker()
  clearEnterpriseSnapshot()
  useSystemHostStatus.setState({ hosted: false, businessAuth: 'idle', userSummary: null })
  useProduction.setState(useProduction.getInitialState())
  useProjectSetup.setState(useProjectSetup.getInitialState())
  Reflect.deleteProperty(Element.prototype, 'animate')
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('工程不存在或已取消选择时不查询项目', async () => {
  vi.mocked(pm.engineering.page).mockResolvedValue(page([]))
  expect(await loadProjectDirectory(() => true)).toEqual([])
  await useEnterpriseArchiving.getState().selectEngineering(null)
  await useEnterpriseArchiving.getState().loadProjects({ page: 1, search: '测试' })
  await expect(projectPage(' ', 1, 10)).rejects.toThrow('所属工程')
  expect(pm.project.page).not.toHaveBeenCalled()
})
it('多工程各自分页，空工程不发项目请求', async () => {
  vi.mocked(pm.engineering.page).mockResolvedValue(page([{ id: '1' }, { id: '2' }, { id: '3', projectCount: '0' }]))
  vi.mocked(pm.project.page).mockImplementation(async q => {
    const owner = String(q?.conditions?.[0]?.value)
    return { ...page([{ id: owner + '-' + q?.pageNum, engineeringId: owner }]), total: 2 }
  })
  expect((await loadProjectDirectory(() => true)).map(row => row.id)).toEqual(['1-1','1-2','2-1','2-2'])
  expect(pm.project.page).toHaveBeenCalledTimes(4)
})
it('后端返回不同工程的记录时拒绝混用', async () => {
  vi.mocked(pm.project.page).mockResolvedValue(page([{ id, engineeringId: 'other' }]))
  await expect(projectPage(engineeringId, 1, 20)).rejects.toThrow('不一致')
})
it('切换用户时丢弃旧会话请求', async () => {
  let active = true
  vi.mocked(pm.engineering.page).mockImplementation(async () => {
    active = false
    return page([{ id: engineeringId }])
  })
  expect(await loadProjectDirectory(() => active)).toEqual([])
  expect(pm.project.page).not.toHaveBeenCalled()
})
it('企业会话仅开放已接入权威数据源的页面，未接入的演示模块由 DomainGate 统一拦截且切换菜单不重复请求项目目录', async () => {
  const summary = vi.spyOn(nativeApi, 'fetchServerWorkbenchSummary')
  vi.spyOn(pm.map, 'projects').mockResolvedValue({ projects: [] })
  vi.spyOn(pm.workbench, 'calendar').mockResolvedValue([
    { sourceId: '77', pmProjectId: id, title: '日历校审待办', handleStatus: '待办', itemType: '设计校审', startTime: '2026-12-18 09:00:00', endTime: '2026-12-18 10:00:00' },
  ])
  window.history.replaceState({}, '', '/workbench')
  await act(async () => root.render(<SystemUIProvider><App /></SystemUIProvider>))
  for (const [path, label] of [
    ['/workbench','暂无待办事项'], ['/workbench?view=handled','暂无已办记录'], ['/projects','工程与项目建档'], ['/applications','项目甲'],
    ['/hours','该模块尚未接入企业生产数据源'], ['/hours-review','该模块尚未接入企业生产数据源'], ['/resources','该模块尚未接入企业生产数据源'], ['/map','项目清单'],
  ] as const) {
    await act(async () => {
      window.history.pushState({}, '', path)
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    await vi.waitFor(async () => {
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 50)) })
      expect(el.innerHTML, path + ' ' + el.textContent?.slice(-180)).toContain(label)
    }, { timeout: 5000 })
    if (path.startsWith('/workbench')) {
      expect(pm.workbench.calendar).not.toHaveBeenCalled()
      expect(pm.workbench.summary).toHaveBeenCalled()
      expect(pm.workbench.todoPage).toHaveBeenCalled()
      expect(pm.workbench.donePage).toHaveBeenCalled()
      expect(pm.workbench.items).toHaveBeenCalledWith(expect.objectContaining({ category: 'ALL' }))
      expect(pm.engineering.page).not.toHaveBeenCalled()
      expect(pm.project.page).not.toHaveBeenCalled()
      expect(pm.project.v1List).not.toHaveBeenCalled()
      expect(el.textContent).not.toContain('日历校审待办')
    }
    expect(summary).not.toHaveBeenCalled()
    if (path === '/projects') expect(el.textContent).toContain('项目甲')
    expect(el.textContent).not.toContain('请指定所属工程')
  }
  expect(pm.project.v1List).toHaveBeenCalled()
  expect(vi.mocked(pm.project.v1List).mock.calls.every(call => call[0]?.conditions?.length === 1 && call[0]?.conditions?.[0]?.field === 'delFlag' && call[0]?.conditions?.[0]?.operator === 'eq' && String(call[0]?.conditions?.[0]?.value) === '0')).toBe(true)
  expect(pm.project.page).not.toHaveBeenCalled()
}, 40000)

it('立项申请详情从项目详情回填立项正文', async () => {
  window.history.replaceState({}, '', `/applications/${id}`)
  await act(async () => root.render(<SystemUIProvider><App /></SystemUIProvider>))
  await vi.waitFor(async () => {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 50)) })
    expect((el.querySelector('#application-basis') as HTMLTextAreaElement | null)?.value).toBe('依据合同立项')
    expect((el.querySelector('#application-work-content') as HTMLTextAreaElement | null)?.value).toBe('完成初步设计')
    expect((el.querySelector('#application-safety') as HTMLTextAreaElement | null)?.value).toBe('进场前核对现场')
  }, { timeout: 5000 })
  expect(pm.project.details).toHaveBeenCalled()
  expect(pm.project.v1List).toHaveBeenCalled()
}, 10000)

it('首次进入地图可以用地图响应绘制点位，无需提前查询工程', async () => {
  vi.spyOn(pm.map, 'projects').mockResolvedValue({
    projects: [{ projectId: id, projectName: '地图项目', engineeringId, longitude: 120, latitude: 30 }],
  })
  const points = await loadMapProjects([])
  expect(points.projects[0]?.name).toBe('地图项目')
  expect(points.objects[0]?.geometry.coordinates).toEqual([120, 30])
  expect(pm.engineering.page).not.toHaveBeenCalled()
})

it('待办和已办不请求工作台日历，只有日历视图才请求', async () => {
  const calendar = vi.spyOn(pm.workbench, 'calendar')
    .mockRejectedValueOnce(new Error('日历服务异常'))
    .mockResolvedValue([{ sourceId: '55', title: '待处理踏勘', handleStatus: '待办', itemType: '踏勘', startTime: '2026-12-18 09:00:00', endTime: '2026-12-18 11:00:00' }])
  window.history.replaceState({}, '', '/workbench')
  await act(async () => root.render(<SystemUIProvider><App /></SystemUIProvider>))
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 40)) })
  expect(el.textContent).toContain('暂无待办事项')
  expect(calendar).not.toHaveBeenCalled()
  expect(pm.workbench.todoPage).toHaveBeenCalled()
  expect(pm.workbench.donePage).toHaveBeenCalled()
  expect(pm.workbench.summary).toHaveBeenCalled()
  await act(async () => {
    window.history.pushState({}, '', '/workbench?view=calendar')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  await vi.waitFor(async () => {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)) })
    expect(el.querySelector('[data-testid="workbench-calendar-error"]')).toBeNull()
    expect(document.body.querySelector('[data-testid="workbench-calendar-error"]')?.textContent).toContain('日历服务异常')
  }, { timeout: 5000 })
  const retry = document.body.querySelector<HTMLButtonElement>('[data-testid="workbench-calendar-error-retry"]')
  expect(retry).not.toBeNull()
  await act(async () => retry!.click())
  await vi.waitFor(async () => {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)) })
    expect(el.textContent).toContain('待处理踏勘')
  }, { timeout: 5000 })
  expect(calendar.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ startDate: expect.any(String), endDate: expect.any(String) }))
  expect(calendar).toHaveBeenCalledTimes(2)
  expect(pm.engineering.page).not.toHaveBeenCalled()
}, 10000)
