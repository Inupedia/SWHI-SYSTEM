// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Outlet, Route, Routes, useParams } from 'react-router-dom'
import { SystemUIProvider } from '@swhi/system-ui'
import { it, expect, vi, beforeEach, afterEach } from 'vitest'
import { enterpriseApi } from '@/integration/enterprise-api'
import { useEnterpriseScope } from '@/app/enterprise-scope'
import { EnterpriseProjectPage } from './EnterpriseWorkspace'

const id = '1890123456789012351'
const pm = enterpriseApi.pm
function Frame() {
  const { projectId, stageId } = useParams()
  const scope = useEnterpriseScope(true, projectId, stageId)
  return <Outlet context={scope} />
}
const el = document.createElement('div')
let root: ReturnType<typeof createRoot>
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  document.body.appendChild(el)
  root = createRoot(el)
})
afterEach(async () => {
  await act(async () => root.unmount())
  el.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
async function open(path: string, stage = id + '-stage-current') {
  await act(async () => {
    root.render(
      <SystemUIProvider>
        <MemoryRouter initialEntries={['/projects/' + id + '/stages/' + stage + '/' + path]}>
          <Routes>
            <Route path="/projects/:projectId/stages/:stageId" element={<Frame />}>
              <Route path="*" element={<EnterpriseProjectPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </SystemUIProvider>,
    )
  })
}
it('项目团队直接按真实项目编号查团队，不用工程或阶段编号', async () => {
  vi.spyOn(pm.project, 'details').mockResolvedValue({ id, engineeringId: '888', projectName: '合同项目' })
  const team = vi
    .spyOn(pm.projectSpecialty, 'current')
    .mockResolvedValue({ pmProjectId: id, chiefUserName: '负责人甲' })
  await open('team')
  expect(team).toHaveBeenCalledWith({ pmProjectId: id })
  expect(el.textContent).toContain('负责人甲')
})
it('详情编号不匹配时不加载材料', async () => {
  vi.spyOn(pm.project, 'details').mockResolvedValue({ id: 'wrong' })
  const folders = vi.spyOn(pm.sourceFolder, 'tree')
  await open('materials')
  expect(folders).not.toHaveBeenCalled()
  expect(el.textContent).toContain('不一致')
})
it('不将本地模拟阶段映射到真实项目', async () => {
  const details = vi.spyOn(pm.project, 'details')
  await open('planning', 'local-stage')
  expect(details).not.toHaveBeenCalled()
  expect(el.textContent).toContain('无法识别')
})
it('收资与提资分页分别调用各自的方法', async () => {
  vi.spyOn(pm.project, 'details').mockResolvedValue({ id })
  const empty = { total: 0, size: 15, current: 1, rows: [] }
  const send = vi.spyOn(pm.exchange, 'providePage').mockResolvedValue(empty)
  const receive = vi.spyOn(pm.exchange, 'collectPage').mockResolvedValue(empty)
  await open('collaboration')
  expect(send).toHaveBeenCalledTimes(1)
  expect(receive).not.toHaveBeenCalled()
  await act(async () => {
    Array.from(el.querySelectorAll('button'))
      .find((b) => b.textContent === '收资记录')!
      .click()
  })
  expect(receive).toHaveBeenCalledWith(
    expect.objectContaining({ conditions: [{ field: 'pmProjectId', operator: 'eq', value: id }] }),
  )
})
