import { afterEach, describe, expect, it, vi } from 'vitest'
import { useSystemHostStatus } from '@/integration/host-status'
import { defaultQuery, useProduction } from '@/stores/production'

import { enterpriseApi } from '@/integration/enterprise-api'
import { productionApiClient } from '@/integration/production-api'
import { clearEnterpriseSnapshot } from '@/services/production'

describe('企业项目目录查询与访问控制', () => {
  const initial = useProduction.getState()
  function login() {
    useSystemHostStatus.setState({
      hosted: true, connected: true, businessAuth: 'authenticated',
      userSummary: { id: '123', login: 'test', displayName: '测试用户' },
    })
    productionApiClient.csrf.set('test-token')
    vi.spyOn(enterpriseApi.system.user, 'getInfo').mockResolvedValue({ user: { userId: '123' } })
  }
  afterEach(() => {
    vi.restoreAllMocks()
    productionApiClient.csrf.clear()
    clearEnterpriseSnapshot()
    useSystemHostStatus.setState({ hosted: false, connected: false, businessAuth: 'idle', userSummary: null })
    useProduction.setState(initial)
  })

  it('项目列表直接分页查询全部未删除项目，不依赖工程编号', async () => {
    login()
    const requests: Request[] = []
    const page = (row: object) => Response.json({ rows: [row], current: 1, size: 20, total: 1 })
    vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
      const request = input instanceof Request ? input : new Request(input)
      requests.push(request)
      return page({ id: '99', engineeringId: '98', projectName: '企业专有项目', constructionStage: '初步设计' })
    })
    await useProduction.getState().load()
    await useProduction.getState().queryProjects(defaultQuery)
    const state = useProduction.getState()
    expect(state.listError).toBeNull()
    expect(state.listSource).toBe('api')
    expect(state.list.ids).toEqual(['99'])
    expect(state.data?.projects[0]?.name).toBe('企业专有项目')
    expect((await state.exportProjects(defaultQuery)).map(project => project.id)).toEqual(['99'])
    expect(requests.map(req => new URL(req.url).pathname)).toEqual([
      '/api/v1/ext/pm/project/v1/list',
      '/api/v1/ext/pm/project/v1/list',
    ])
    const catalogCondition = [{ field: 'delFlag', operator: 'eq', value: '0' }]
    expect((await requests[0]!.clone().json()).conditions).toEqual(catalogCondition)
    expect((await requests[1]!.clone().json()).conditions).toEqual(catalogCondition)
    expect(JSON.stringify(await requests[0]!.json())).not.toContain('engineeringId')
    expect(JSON.stringify(await requests[1]!.json())).not.toContain('projectName')

    await useProduction.getState().queryProjects({ ...defaultQuery, search: '不存在', status: '已关闭', type: '其他' })
    expect(useProduction.getState().list.ids).toEqual([])
    await useProduction.getState().queryProjects({ ...defaultQuery, search: '企业专有', status: '进行中' })
    expect(useProduction.getState().list.ids).toEqual(['99'])
    expect(requests).toHaveLength(4)
    for (const request of requests.slice(2)) {
      expect(new URL(request.url).pathname).toBe('/api/v1/ext/pm/project/v1/list')
      expect((await request.json()).conditions).toEqual(catalogCondition)
    }
  })

  it('surfaces real FORBIDDEN error on 403 and NEVER silently falls back to mock data', async () => {
    login()
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({ error: { code: 'FORBIDDEN', message: '无权访问该项目清单' } }),
        { status: 403, headers: { 'content-type': 'application/json' } },
      ),
    )
    await useProduction.getState().load()
    await useProduction.getState().queryProjects(defaultQuery)
    const state = useProduction.getState()
    expect(state.listSource).toBe('api')
    expect(state.list.ids).toEqual([])
    expect(state.serverProjects).toBeNull()
    expect(state.listError?.code).toBe('FORBIDDEN')
    expect(state.listError?.message).toContain('无权访问')
  })
})
