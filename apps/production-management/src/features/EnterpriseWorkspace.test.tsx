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
  vi.spyOn(pm.project, 'page').mockImplementation(async query => {
    const scope = query?.conditions?.find(c => c.field === 'engineeringId')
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
it('企业会话仍呈现原有七个页面，切换菜单不重复请求项目目录', async () => {
  const summary = vi.spyOn(nativeApi, 'fetchServerWorkbenchSummary')
  vi.spyOn(pm.map, 'projects').mockResolvedValue({ projects: [] })
  vi.spyOn(pm.workbench, 'calendar').mockResolvedValue([
    { sourceId: '77', pmProjectId: id, title: '日历校审待办', handleStatus: '待办', itemType: '设计校审' },
    { sourceId: '78', pmProjectId: id, title: '已完成踏勘', handleStatus: '已完成', itemType: '踏勘' },
    { sourceId: '79', pmProjectId: id, title: '取消的例会', handleStatus: '已取消', itemType: '会议' },
  ])
  window.history.replaceState({}, '', '/workbench')
  await act(async () => root.render(<SystemUIProvider><App /></SystemUIProvider>))
  for (const [path, label] of [
    ['/workbench','日历校审待办'], ['/workbench?view=handled','已完成踏勘'], ['/projects','工程与项目建档'], ['/applications','暂无立项申请'],
    ['/hours','新增实际工时'], ['/hours-review','选择工时批次'], ['/resources','跨项目负荷核对'], ['/map','项目清单'],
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
      expect(pm.workbench.calendar).toHaveBeenCalledWith({})
      expect(pm.engineering.page).not.toHaveBeenCalled()
      expect(pm.project.page).not.toHaveBeenCalled()
      expect(el.textContent).not.toContain('取消的例会')
    }
    expect(summary).not.toHaveBeenCalled()
    if (path === '/projects') expect(el.textContent).toContain('项目甲')
    expect(el.textContent).not.toContain('请指定所属工程')
  }
  expect(pm.project.page).toHaveBeenCalledTimes(1)
}, 40000)

it('首次进入地图可以用地图响应绘制点位，无需提前查询工程', async () => {
  vi.spyOn(pm.map, 'projects').mockResolvedValue({
    projects: [{ projectId: id, projectName: '地图项目', engineeringId, longitude: 120, latitude: 30 }],
  })
  const points = await loadMapProjects([])
  expect(points.projects[0]?.name).toBe('地图项目')
  expect(points.objects[0]?.geometry.coordinates).toEqual([120, 30])
  expect(pm.engineering.page).not.toHaveBeenCalled()
})

it('日历查询失败不显示空待办，重试成功后恢复日历内容', async () => {
  const calendar = vi.spyOn(pm.workbench, 'calendar')
    .mockRejectedValueOnce(new Error('日历服务异常'))
    .mockResolvedValue([{ sourceId: '55', title: '待处理踏勘', handleStatus: '待办' }])
  window.history.replaceState({}, '', '/workbench')
  await act(async () => root.render(<SystemUIProvider><App /></SystemUIProvider>))
  await vi.waitFor(async () => {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)) })
    expect(el.textContent).toContain('工作台日历加载失败')
  }, { timeout: 5000 })
  expect(el.textContent).not.toContain('暂无待办事项')
  const retry = Array.from(el.querySelectorAll('button')).find(button => button.textContent === '重试')
  expect(retry).toBeDefined()
  await act(async () => retry!.click())
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 50)) })
  expect(el.textContent).toContain('待处理踏勘')
  expect(calendar).toHaveBeenCalledTimes(2)
  expect(pm.engineering.page).not.toHaveBeenCalled()
}, 10000)
