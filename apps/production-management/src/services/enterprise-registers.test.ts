import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { productionApiClient, clearProductionCsrfToken } from '@/integration/production-api'
import { enterpriseApi } from '@/integration/enterprise-api'
import {
  registers,
  type Register,
  registerQuery,
  loadRegister,
  registerDetail,
  verifyScope,
} from './enterprise-registers'

const projectId = '1890123456789012349'
const nodeId = '1890123456789012351'
const id = '1890123456789012353'
const engineeringId = '1890123456789012355'
const scope = { projectId, nodeId, engineeringId }
const http: Request[] = []
beforeEach(() => {
  http.length = 0
  productionApiClient.csrf.set('unit-test-token')
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const req = input instanceof Request ? input : new Request(input)
    http.push(req)
    const path = new URL(req.url).pathname
    if (path.endsWith('/page')) return Response.json({ rows: [], current: 1, size: 15, total: 0 })
    return Response.json({
      code: 200,
      data: { id, pmProjectId: projectId, processInstanceId: 'process-1' },
    })
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  clearProductionCsrfToken()
})
const path = (r: Request) => new URL(r.url).pathname.replace('/api/v1/ext/pm/', '')
describe('企业台账使用生成的 SDK 和实际请求序列化', () => {
  it.each(Object.keys(registers) as Register[])('%s 仅通过新版分页接口读取台账', async kind => {
    await loadRegister(kind, scope, 1, '')
    expect(http.map(path)).toEqual([kind + '/v1/page'])
    expect(http[0]!.headers.get('x-csrf-token')).toBe('unit-test-token')
    expect(await http[0]!.json()).toMatchObject(registerQuery(kind, scope, 1))
  })
  it('只暴露九组业务方法，禁用本期不支持的档案删除', () => {
    const pm = enterpriseApi.pm
    expect(Object.values(pm).flatMap(group => Object.keys(group))).toHaveLength(109)
    expect(pm.engineering).not.toHaveProperty('delete')
    expect(pm.project).not.toHaveProperty('delete')
    expect(pm.project).not.toHaveProperty('workflowCallback')
    expect(pm.project).toHaveProperty('approverCandidates')
    expect(pm.project).toHaveProperty('designStageOptions')
    expect(Object.keys(pm.projectStage).sort()).toEqual(['add', 'list'])
    expect(Object.keys(pm.sourceFolder).sort()).toEqual(['add', 'delete', 'move', 'tree', 'update'])
    expect(pm.map).toHaveProperty('spaceDetail')
    expect(pm.map).toHaveProperty('layerTree')
    expect(pm.map).toHaveProperty('objectList')
    expect(pm.map).toHaveProperty('linkCatalog')
    expect(Object.keys(pm.workbench).sort()).toEqual(['calendar', 'donePage', 'items', 'summary', 'todoPage'])
    expect(Object.keys(pm.project).filter(key => key.startsWith('workflow')).sort()).toEqual([
      'workflowAgree',
      'workflowDetail',
      'workflowRefuse',
      'workflowStart',
      'workflowSync',
    ])
    for (const [name, group] of Object.entries(pm)) {
      if (name === 'project') continue
      expect(Object.keys(group).some(key => /^(import|export|workflow|pdf|word)/i.test(key))).toBe(false)
    }
    expect(pm).not.toHaveProperty('collectTask')
    expect(pm).not.toHaveProperty('provideTask')
  })
  it('按校审子任务和踏勘节点分别过滤，缺少节点不发请求', () => {
    expect(registerQuery('taskReview', scope, 1).conditions[0]).toEqual({
      field: 'taskNodeId',
      operator: 'eq',
      value: nodeId,
    })
    expect(registerQuery('surveyRecord', scope, 1).conditions[0]).toEqual({
      field: 'planNodeId',
      operator: 'eq',
      value: nodeId,
    })
    expect(() => registerQuery('surveyRecord', { projectId }, 1)).toThrow()
    expect(() => verifyScope('sourceMaterial', scope, { pmProjectId: 'other' })).toThrow()
    expect(() => verifyScope('project', scope, { id: engineeringId })).toThrow()
    expect(http).toHaveLength(0)
  })
  it('详情返回其他记录时拒绝操作', async () => {
    await expect(registerDetail('sourceMaterial', scope, 'other')).rejects.toThrow('不一致')
  })
})
