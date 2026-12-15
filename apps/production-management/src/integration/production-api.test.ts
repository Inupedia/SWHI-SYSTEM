import { afterEach, describe, expect, it, vi } from 'vitest'
import { SwhiApiError } from '@swhi/api-client'
import { defaultQuery } from '@/stores/production'
import {
  checkProductionSession,
  clearProductionCsrfToken,
  exportServerProjects,
  fetchProductionSession,
  fetchServerProjectDetail,
  fetchServerWorkbenchSummary,
  getProductionCsrfToken,
  logoutProductionSession,
  ProductionApiError,
  queryServerProjects,
  redeemProductionLaunchTicket,
  validateServerWbsPlan,
  type ServerProjectItem,
} from './production-api'

const SAMPLE_PROJECT: ServerProjectItem = {
  id: 'proj-101',
  code: 'SWHI-2026-101',
  name: '太湖防洪一期工程',
  type: '防洪排涝',
  region: '湖州市',
  basin: '太湖流域',
  owner: '浙江省水利厅',
  contract: 'HT-2026-101',
  leadId: 'person-chen',
  leadName: '陈文远',
  status: '进行中',
  currentStageId: 'stage-101',
  currentStageName: '初步设计',
  currentStageStart: '2026-09-01',
  currentStageEnd: '2026-12-31',
  currentStageRange: '2026-09-01 — 2026-12-31',
  description: 'OpenAPI 契约测试项目',
  updatedAt: '2026-12-10T08:00:00.000Z',
  taskStats: { active: 5, completed: 3, ratio: 60, label: '60%' },
  nextMilestone: { title: '初设评审', date: '2026-12-20' },
}

describe('production-api OpenAPI client & CSRF alignment', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    clearProductionCsrfToken()
  })

  it('captures csrfToken from redeemProductionLaunchTicket and sends X-CSRF-Token on logout', async () => {
    const requests: Array<{ url: string; method: string; csrf: string | null }> = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const req = input instanceof Request ? input : new Request(input)
      requests.push({
        url: new URL(req.url, 'http://localhost').pathname,
        method: req.method,
        csrf: req.headers.get('x-csrf-token'),
      })
      if (requests.length === 1) {
        return new Response(
          JSON.stringify({
            authenticated: true,
            user: {
              id: '11111111-1111-4111-8111-111111111111',
              login: 'chenwy',
              displayName: '陈文远',
              roles: ['engineer'],
            },
            businessSessionId: '22222222-2222-4222-8222-222222222222',
            grantedCapabilities: ['session:summary'],
            sessionExpiresAt: '2026-12-16T00:00:00.000Z',
            csrfToken: 'redeem-csrf-token-0123456789abcdef',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    })

    const redeemed = await redeemProductionLaunchTicket('a'.repeat(40))
    expect(redeemed?.authenticated).toBe(true)
    expect(getProductionCsrfToken()).toBe('redeem-csrf-token-0123456789abcdef')

    await logoutProductionSession()
    expect(getProductionCsrfToken()).toBeNull()
    expect(requests).toEqual([
      { url: '/api/v1/auth/redeem-ticket', method: 'POST', csrf: null },
      { url: '/api/v1/auth/logout', method: 'POST', csrf: 'redeem-csrf-token-0123456789abcdef' },
    ])
  })

  it('captures csrfToken from fetchProductionSession (/auth/me) and sends X-CSRF-Token on validateServerWbsPlan', async () => {
    const requests: Array<{ url: string; method: string; csrf: string | null; body: string }> = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const req = input instanceof Request ? input : new Request(input)
      const parsed = new URL(req.url, 'http://localhost')
      const body = req.method === 'POST' ? await req.text() : ''
      requests.push({
        url: `${parsed.pathname}${parsed.search}`,
        method: req.method,
        csrf: req.headers.get('x-csrf-token'),
        body,
      })

      if (parsed.pathname === '/api/v1/auth/me') {
        return new Response(
          JSON.stringify({
            authenticated: true,
            user: {
              id: '11111111-1111-4111-8111-111111111111',
              login: 'chenwy',
              displayName: '陈文远',
              roles: ['engineer'],
            },
            businessSessionId: '22222222-2222-4222-8222-222222222222',
            grantedCapabilities: ['session:summary'],
            sessionExpiresAt: '2026-12-16T00:00:00.000Z',
            csrfToken: 'me-csrf-token-fedcba9876543210',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }

      return new Response(
        JSON.stringify({
          valid: false,
          issues: [{ code: 'WBS_CYCLE', message: '检测到循环依赖', targetId: 'node-1' }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    })

    const session = await fetchProductionSession(true)
    expect(session?.authenticated).toBe(true)
    expect(getProductionCsrfToken()).toBe('me-csrf-token-fedcba9876543210')

    const validation = await validateServerWbsPlan([
      {
        id: 'node-1',
        stageId: 'stage-101',
        parentId: null,
        title: '总体设计',
        discipline: '水工',
        ownerId: 'person-chen',
        ownerName: '陈文远',
        startDate: '2026-09-01',
        endDate: '2026-10-01',
        baselineStartDate: null,
        baselineEndDate: null,
        deliverable: '总体设计报告',
        isMilestone: false,
        isWorkPackageRoot: true,
        order: 1,
        dependencies: [],
      },
    ])

    expect(validation.valid).toBe(false)
    expect(validation.issues[0]?.code).toBe('WBS_CYCLE')
    expect(requests[0]).toEqual({
      url: '/api/v1/auth/me?forceVerify=1',
      method: 'GET',
      csrf: null,
      body: '',
    })
    expect(requests[1]?.url).toBe('/api/v1/rules/validate-plan')
    expect(requests[1]?.method).toBe('POST')
    expect(requests[1]?.csrf).toBe('me-csrf-token-fedcba9876543210')
    expect(JSON.parse(requests[1]?.body ?? '{}')).toHaveProperty('nodes')
  })

  it('clears CSRF token when /auth/me returns unauthenticated or 401', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            authenticated: true,
            user: {
              id: '11111111-1111-4111-8111-111111111111',
              login: 'chenwy',
              displayName: '陈文远',
              roles: ['engineer'],
            },
            businessSessionId: '22222222-2222-4222-8222-222222222222',
            grantedCapabilities: [],
            sessionExpiresAt: '2026-12-16T00:00:00.000Z',
            csrfToken: 'session-csrf-token-1234567890',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ authenticated: false, user: null }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )

    await checkProductionSession(false)
    expect(getProductionCsrfToken()).toBe('session-csrf-token-1234567890')

    const unauth = await checkProductionSession(false)
    expect(unauth).toEqual({ authenticated: false, user: null })
    expect(getProductionCsrfToken()).toBeNull()
  })

  it('queries and exports server projects with typed filters', async () => {
    const urls: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const req = input instanceof Request ? input : new Request(input)
      const parsed = new URL(req.url, 'http://localhost')
      urls.push(`${parsed.pathname}${parsed.search}`)
      if (parsed.pathname === '/api/v1/projects') {
        return new Response(
          JSON.stringify({
            items: [SAMPLE_PROJECT],
            ids: [SAMPLE_PROJECT.id],
            total: 1,
            page: 2,
            pageSize: 10,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      return new Response(
        JSON.stringify({ items: [SAMPLE_PROJECT], total: 1 }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    })

    const query = {
      ...defaultQuery,
      search: '太湖',
      status: '进行中',
      sort: 'name' as const,
      page: 2,
      pageSize: 10,
    }
    const page = await queryServerProjects(query)
    expect(page.total).toBe(1)
    expect(page.page).toBe(2)
    expect(page.items[0]?.code).toBe('SWHI-2026-101')

    const exported = await exportServerProjects(query)
    expect(exported).toHaveLength(1)
    expect(exported[0]?.id).toBe('proj-101')

    expect(urls[0]).toContain('/api/v1/projects?')
    expect(urls[0]).toContain('page=2')
    expect(urls[0]).toContain('pageSize=10')
    expect(urls[1]).toContain('/api/v1/projects/export?')
    expect(urls[1]).not.toContain('page=')
  })

  it('fetches project detail and workbench summary and preserves structured error metadata', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            project: {
              id: 'proj-101',
              code: 'SWHI-2026-101',
              name: '太湖防洪一期工程',
              type: '防洪排涝',
              region: '湖州市',
              basin: '太湖流域',
              owner_name: '浙江省水利厅',
              contract_ref: 'HT-2026-101',
              lead_id: 'person-chen',
              lead_name: '陈文远',
              status: '进行中',
              current_stage_id: 'stage-101',
              description: '详情描述',
              updated_at: '2026-12-10T08:00:00.000Z',
            },
            stages: [
              {
                id: 'stage-101',
                project_id: 'proj-101',
                name: '初步设计',
                status: '进行中',
                start_date: '2026-09-01',
                end_date: '2026-12-31',
                approved_hours: 1200,
              },
            ],
            milestones: [
              {
                id: 'ms-1',
                stage_id: 'stage-101',
                title: '初设评审',
                target_date: '2026-12-20',
                done: false,
              },
            ],
            taskCompletion: { ratio: 60, label: '60%' },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            user: {
              id: '11111111-1111-4111-8111-111111111111',
              login: 'chenwy',
              displayName: '陈文远',
              roles: ['engineer'],
            },
            counts: { activeProjects: 3, openTasks: 7, overdueTasks: 1 },
            pendingTasks: [
              {
                id: 'task-1',
                project_id: 'proj-101',
                stage_id: 'stage-101',
                project_name: '太湖防洪一期工程',
                stage_name: '初步设计',
                title: '校核水力计算书',
                state: '待校核',
                role_label: '校核主办',
                due_date: '2026-12-18T00:00:00.000Z',
              },
            ],
            upcomingMilestones: [
              {
                id: 'ms-1',
                project_id: 'proj-101',
                project_name: '太湖防洪一期工程',
                title: '初设评审',
                target_date: '2026-12-20',
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: 'VALIDATION_ERROR',
              message: '无效的 WBS 节点输入',
              requestId: 'req-wbs-400',
              fieldErrors: { nodes: ['Expected array'] },
            },
          }),
          { status: 400, headers: { 'content-type': 'application/json' } },
        ),
      )

    const detail = await fetchServerProjectDetail('proj-101')
    expect(detail.project.code).toBe('SWHI-2026-101')
    expect(detail.stages[0]?.approved_hours).toBe(1200)
    expect(detail.taskCompletion.ratio).toBe(60)

    const summary = await fetchServerWorkbenchSummary()
    expect(summary.counts).toEqual({ activeProjects: 3, openTasks: 7, overdueTasks: 1 })
    expect(summary.pendingTasks[0]?.title).toBe('校核水力计算书')

    let caught: unknown
    try {
      await validateServerWbsPlan([])
    } catch (err) {
      caught = err
    }
    expect(caught).toBeInstanceOf(ProductionApiError)
    expect(caught).toBeInstanceOf(SwhiApiError)
    const apiErr = caught as ProductionApiError
    expect(apiErr.status).toBe(400)
    expect(apiErr.code).toBe('VALIDATION_ERROR')
    expect(apiErr.requestId).toBe('req-wbs-400')
    expect(apiErr.fieldErrors).toEqual({ nodes: ['Expected array'] })
  })
})
