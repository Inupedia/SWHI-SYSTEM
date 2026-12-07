import type { ProjectQuery } from '@/types/domain'

export interface BusinessAuthMeResponse {
  authenticated: boolean
  user: {
    id: string
    login: string
    displayName: string
    roles: string[]
  } | null
  businessSessionId?: string
  sessionExpiresAt?: string
}

export interface ServerProjectItem {
  id: string
  code: string
  name: string
  type: string
  region: string
  basin: string
  owner: string
  contract: string
  leadId: string
  leadName: string
  status: '进行中' | '已关闭'
  currentStageId: string
  currentStageName: string
  currentStageStart: string
  currentStageEnd: string
  currentStageRange: string
  description: string
  updatedAt: string
  taskStats: {
    active: number
    completed: number
    ratio: number | null
    label: string
  }
  nextMilestone: {
    title: string
    date: string
  } | null
}

export interface ServerProjectPage {
  items: ServerProjectItem[]
  ids: string[]
  total: number
  page: number
  pageSize: number
}

export class ProductionApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ProductionApiError'
    this.status = status
    this.code = code
  }
}

async function parseErrorResponse(res: Response, fallbackMessage: string): Promise<ProductionApiError> {
  try {
    const body = (await res.json()) as { error?: { code?: string; message?: string } }
    const code = body?.error?.code ?? `HTTP_${res.status}`
    const message = body?.error?.message ?? fallbackMessage
    return new ProductionApiError(res.status, code, message)
  } catch {
    return new ProductionApiError(res.status, `HTTP_${res.status}`, fallbackMessage)
  }
}

function buildProjectSearchParams(query: ProjectQuery, includePagination: boolean): URLSearchParams {
  const params = new URLSearchParams()
  if (query.search) params.set('search', query.search)
  if (query.status) params.set('status', query.status)
  if (query.type) params.set('type', query.type)
  if (query.region) params.set('region', query.region)
  if (query.basin) params.set('basin', query.basin)
  if (query.leadId) params.set('leadId', query.leadId)
  if (query.stage) params.set('stage', query.stage)
  if (query.sort) params.set('sort', query.sort)
  if (includePagination) {
    params.set('page', String(query.page))
    params.set('pageSize', String(query.pageSize))
  }
  return params
}

export async function checkProductionSession(forceVerify = true): Promise<BusinessAuthMeResponse | null> {
  try {
    const url = forceVerify ? '/api/v1/auth/me?forceVerify=1' : '/api/v1/auth/me'
    const res = await fetch(url, {
      method: 'GET',
      credentials: 'include',
    })
    if (!res.ok) return null
    return (await res.json()) as BusinessAuthMeResponse
  } catch {
    return null
  }
}

export async function logoutProductionSession(): Promise<void> {
  try {
    await fetch('/api/v1/auth/logout', {
      method: 'POST',
      credentials: 'include',
    })
  } catch {
    // Best-effort clear of stale cookie before redeeming a new user's ticket
  }
}

export async function redeemProductionLaunchTicket(
  ticket: string,
): Promise<BusinessAuthMeResponse | null> {
  try {
    const res = await fetch('/api/v1/auth/redeem-ticket', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ticket }),
    })
    if (!res.ok) return null
    return (await res.json()) as BusinessAuthMeResponse
  } catch {
    return null
  }
}

/**
 * Queries authoritative server-scoped projects from `@swhi/production-api`.
 * Throws ProductionApiError on 401/403/423/5xx — NEVER silently returns null for mock fallback.
 */
export async function queryServerProjects(query: ProjectQuery): Promise<ServerProjectPage> {
  const params = buildProjectSearchParams(query, true)
  let res: Response
  try {
    res = await fetch(`/api/v1/projects?${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
    })
  } catch {
    throw new ProductionApiError(0, 'NETWORK_ERROR', '无法连接到生产业务后端服务，请检查网络或稍后重试。')
  }
  if (!res.ok) {
    throw await parseErrorResponse(
      res,
      res.status === 401 || res.status === 423
        ? '业务会话已失效或已锁屏，请重新打开应用。'
        : res.status === 403
          ? '当前账号无权查询此项目范围。'
          : '服务端项目查询失败，请重试。',
    )
  }
  const body = (await res.json()) as Partial<ServerProjectPage>
  if (!Array.isArray(body.items) || !Array.isArray(body.ids) || typeof body.total !== 'number') {
    throw new ProductionApiError(502, 'INVALID_PAYLOAD', '服务端返回的项目列表格式异常。')
  }
  return {
    items: body.items,
    ids: body.ids,
    total: body.total,
    page: typeof body.page === 'number' ? body.page : query.page,
    pageSize: typeof body.pageSize === 'number' ? body.pageSize : query.pageSize,
  }
}

/**
 * Exports authoritative server-scoped project rows matching the current filters.
 */
export async function exportServerProjects(query: ProjectQuery): Promise<ServerProjectItem[]> {
  const params = buildProjectSearchParams(query, false)
  let res: Response
  try {
    res = await fetch(`/api/v1/projects/export?${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
    })
  } catch {
    throw new ProductionApiError(0, 'NETWORK_ERROR', '无法连接到生产业务后端服务，导出失败。')
  }
  if (!res.ok) {
    throw await parseErrorResponse(
      res,
      res.status === 401 || res.status === 423
        ? '业务会话已失效或已锁屏，无法导出项目清单。'
        : res.status === 403
          ? '当前账号无权导出此项目范围。'
          : '服务端项目清单导出失败，请重试。',
    )
  }
  const body = (await res.json()) as { items?: ServerProjectItem[] }
  if (!Array.isArray(body.items)) {
    throw new ProductionApiError(502, 'INVALID_PAYLOAD', '服务端返回的导出数据格式异常。')
  }
  return body.items
}
