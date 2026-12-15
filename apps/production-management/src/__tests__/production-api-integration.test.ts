import { afterEach, describe, expect, it, vi } from 'vitest'
import { useSystemHostStatus } from '@/integration/host-status'
import { defaultQuery, useProduction } from '@/stores/production'

describe('Production Management real server DTO integration & zero silent mock fallback (Fix 2)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    useSystemHostStatus.setState({ hosted: false, connected: false, businessAuth: 'idle', userSummary: null })
    useProduction.setState({ serverProjects: null, listSource: 'mock', listError: null, list: { ids: [], total: 0 } })
  })

  it('stores real server DTOs directly in authenticated mode without mockDatabase lookup', async () => {
    useSystemHostStatus.setState({ hosted: true, connected: true, businessAuth: 'authenticated' })
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          items: [
            {
              id: 'server-only-99',
              code: 'SRV-2026-099',
              name: '真实数据库专有工程',
              type: '水库工程',
              region: '杭州市',
              basin: '钱塘江流域',
              owner: '浙江省水利厅',
              contract: 'HT-SRV-099',
              leadId: 'person-chen',
              leadName: '陈文远',
              status: '进行中',
              currentStageId: 'server-only-99-preliminary',
              currentStageName: '初步设计',
              currentStageStart: '2026-09-01',
              currentStageEnd: '2026-12-25',
              currentStageRange: '2026-09-01 — 2026-12-25',
              description: '来自 PostgreSQL 真实服务端 DTO',
              updatedAt: '2026-12-07T08:00:00Z',
              taskStats: { active: 4, completed: 3, ratio: 75, label: '75%' },
              nextMilestone: { title: '成果交付', date: '2026-12-20' },
            },
          ],
          ids: ['server-only-99'],
          total: 1,
          page: 1,
          pageSize: 20,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    )

    await useProduction.getState().queryProjects(defaultQuery)
    const state = useProduction.getState()
    expect(state.listError).toBeNull()
    expect(state.listSource).toBe('api')
    expect(state.list.ids).toEqual(['server-only-99'])
    expect(state.serverProjects?.[0]?.name).toBe('真实数据库专有工程')
    expect(state.serverProjects?.[0]?.taskStats.ratio).toBe(75)
  })

  it('surfaces real FORBIDDEN error on 403 and NEVER silently falls back to mock data', async () => {
    useSystemHostStatus.setState({ hosted: true, connected: true, businessAuth: 'authenticated' })
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({ error: { code: 'FORBIDDEN', message: '无权访问该项目清单' } }),
        { status: 403, headers: { 'content-type': 'application/json' } },
      ),
    )

    await useProduction.getState().queryProjects(defaultQuery)
    const state = useProduction.getState()
    expect(state.listSource).toBe('api')
    expect(state.list.ids).toEqual([])
    expect(state.serverProjects).toBeNull()
    expect(state.listError?.code).toBe('FORBIDDEN')
    expect(state.listError?.message).toContain('无权访问')
  })
})
