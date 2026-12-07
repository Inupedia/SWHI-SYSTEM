import type { PageResult, ProjectQuery } from '@/types/domain'

export interface BusinessAuthMeResponse {
  authenticated: boolean
  user: {
    id: string
    login: string
    displayName: string
    roles: string[]
  }
  businessSessionId: string
  sessionExpiresAt: string
}

export async function checkProductionSession(): Promise<BusinessAuthMeResponse | null> {
  try {
    const res = await fetch('/api/v1/auth/me', {
      method: 'GET',
      credentials: 'include',
    })
    if (!res.ok) return null
    return (await res.json()) as BusinessAuthMeResponse
  } catch {
    return null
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

export async function queryServerProjects(query: ProjectQuery): Promise<PageResult | null> {
  try {
    const params = new URLSearchParams()
    if (query.search) params.set('search', query.search)
    if (query.status) params.set('status', query.status)
    if (query.type) params.set('type', query.type)
    if (query.region) params.set('region', query.region)
    if (query.basin) params.set('basin', query.basin)
    if (query.leadId) params.set('leadId', query.leadId)
    if (query.stage) params.set('stage', query.stage)
    if (query.sort) params.set('sort', query.sort)
    params.set('page', String(query.page))
    params.set('pageSize', String(query.pageSize))

    const res = await fetch(`/api/v1/projects?${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
    })
    if (!res.ok) return null
    const body = (await res.json()) as { ids?: string[]; total?: number }
    if (!Array.isArray(body.ids) || typeof body.total !== 'number') return null
    return { ids: body.ids, total: body.total }
  } catch {
    return null
  }
}
