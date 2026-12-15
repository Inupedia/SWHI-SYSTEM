import {
  SwhiApiError,
  toSwhiApiError,
  unwrapApiResponse,
  type SwhiApiErrorInit,
} from '@swhi/api-client'
import {
  createProductionApiClient,
  type operations,
} from '@swhi/api-client/production'
import type { ProjectQuery } from '@/types/domain'

export type BusinessAuthMeResponse =
  operations['getAuthMe']['responses'][200]['content']['application/json']

export type BusinessAuthAuthenticatedResponse =
  operations['redeemLaunchTicket']['responses'][200]['content']['application/json']

export type ServerProjectPage =
  operations['listProjects']['responses'][200]['content']['application/json']

export type ServerProjectItem = ServerProjectPage['items'][number]

export type ServerProjectExportResponse =
  operations['exportProjects']['responses'][200]['content']['application/json']

export type ServerProjectDetailResponse =
  operations['getProjectDetail']['responses'][200]['content']['application/json']

export type ServerWorkbenchSummaryResponse =
  operations['getWorkbenchSummary']['responses'][200]['content']['application/json']

export type ServerValidateWbsPlanBody =
  operations['validateWbsPlan']['requestBody']['content']['application/json']

export type ServerValidateWbsPlanNode = ServerValidateWbsPlanBody['nodes'][number]

export type ServerValidateWbsPlanResponse =
  operations['validateWbsPlan']['responses'][200]['content']['application/json']

type ServerProjectListQuery = NonNullable<operations['listProjects']['parameters']['query']>

export class ProductionApiError extends SwhiApiError {
  constructor(
    statusOrInit: number | SwhiApiErrorInit,
    code?: string,
    message?: string,
  ) {
    if (typeof statusOrInit === 'number') {
      super({
        status: statusOrInit,
        code: code ?? `HTTP_${statusOrInit}`,
        message: message ?? `Request failed with status ${statusOrInit}`,
      })
    } else {
      super(statusOrInit)
    }
    this.name = 'ProductionApiError'
  }

  static fromSwhiApiError(error: SwhiApiError): ProductionApiError {
    if (error instanceof ProductionApiError) {
      return error
    }
    return new ProductionApiError({
      status: error.status,
      code: error.code,
      message: error.message,
      requestId: error.requestId,
      fieldErrors: error.fieldErrors,
      details: error.details,
      rawBody: error.rawBody,
      cause: error.cause,
    })
  }
}

export const productionApiClient = createProductionApiClient()

export function getProductionCsrfToken(): string | null {
  return productionApiClient.csrf.get()
}

export function clearProductionCsrfToken(): void {
  productionApiClient.csrf.clear()
}

function buildProjectQueryParams(
  query: ProjectQuery,
  includePagination: boolean,
): ServerProjectListQuery {
  const params: ServerProjectListQuery = {}
  if (query.search) params.search = query.search
  if (query.status === '进行中' || query.status === '已关闭') {
    params.status = query.status
  }
  if (query.type) params.type = query.type
  if (query.region) params.region = query.region
  if (query.basin) params.basin = query.basin
  if (query.leadId) params.leadId = query.leadId
  if (query.stage) params.stage = query.stage
  if (query.sort) params.sort = query.sort
  if (includePagination) {
    params.page = query.page
    params.pageSize = query.pageSize
  }
  return params
}

function clearCsrfOnUnauthorized(status: number): void {
  if (status === 401) {
    productionApiClient.csrf.clear()
  }
}

async function runTransport<T>(fn: () => Promise<T>, networkMessage: string): Promise<T> {
  try {
    return await fn()
  } catch (error) {
    throw ProductionApiError.fromSwhiApiError(
      toSwhiApiError(error, undefined, { networkMessage }),
    )
  }
}

export async function checkProductionSession(
  forceVerify = true,
): Promise<BusinessAuthMeResponse | null> {
  try {
    const result = await productionApiClient.GET('/api/v1/auth/me', {
      params: {
        query: forceVerify ? { forceVerify: '1' } : {},
      },
    })
    if (result.error !== undefined || !result.response.ok || !result.data) {
      clearCsrfOnUnauthorized(result.response.status)
      return null
    }
    if (result.data.authenticated) {
      productionApiClient.csrf.set(result.data.csrfToken)
      return result.data
    }
    productionApiClient.csrf.clear()
    return { authenticated: false, user: null }
  } catch {
    return null
  }
}

export const fetchProductionSession = checkProductionSession

export async function logoutProductionSession(): Promise<void> {
  try {
    await productionApiClient.POST('/api/v1/auth/logout')
  } catch {
    // Best-effort clear of stale cookie before redeeming a new user's ticket
  } finally {
    productionApiClient.csrf.clear()
  }
}

export async function redeemProductionLaunchTicket(
  ticket: string,
): Promise<BusinessAuthAuthenticatedResponse | null> {
  try {
    const result = await productionApiClient.POST('/api/v1/auth/redeem-ticket', {
      body: { ticket },
    })
    if (result.error !== undefined || !result.response.ok || !result.data) {
      clearCsrfOnUnauthorized(result.response.status)
      return null
    }
    productionApiClient.csrf.set(result.data.csrfToken)
    return result.data
  } catch {
    return null
  }
}

/**
 * Queries authoritative server-scoped projects from `@swhi/production-api`.
 * Throws ProductionApiError on 401/403/423/5xx — NEVER silently returns null for mock fallback.
 */
export async function queryServerProjects(query: ProjectQuery): Promise<ServerProjectPage> {
  const result = await runTransport(
    () =>
      productionApiClient.GET('/api/v1/projects', {
        params: { query: buildProjectQueryParams(query, true) },
      }),
    '无法连接到生产业务后端服务，请检查网络或稍后重试。',
  )

  const body = unwrapApiResponse(result, {
    fallbackMessage: (res) =>
      res.status === 401 || res.status === 423
        ? '业务会话已失效或已锁屏，请重新打开应用。'
        : res.status === 403
          ? '当前账号无权查询此项目范围。'
          : '服务端项目查询失败，请重试。',
    mapError: (err) => {
      clearCsrfOnUnauthorized(err.status)
      return ProductionApiError.fromSwhiApiError(err)
    },
  })

  if (!body || !Array.isArray(body.items) || !Array.isArray(body.ids) || typeof body.total !== 'number') {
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
  const result = await runTransport(
    () =>
      productionApiClient.GET('/api/v1/projects/export', {
        params: { query: buildProjectQueryParams(query, false) },
      }),
    '无法连接到生产业务后端服务，导出失败。',
  )

  const body = unwrapApiResponse(result, {
    fallbackMessage: (res) =>
      res.status === 401 || res.status === 423
        ? '业务会话已失效或已锁屏，无法导出项目清单。'
        : res.status === 403
          ? '当前账号无权导出此项目范围。'
          : '服务端项目清单导出失败，请重试。',
    mapError: (err) => {
      clearCsrfOnUnauthorized(err.status)
      return ProductionApiError.fromSwhiApiError(err)
    },
  })

  if (!body || !Array.isArray(body.items)) {
    throw new ProductionApiError(502, 'INVALID_PAYLOAD', '服务端返回的导出数据格式异常。')
  }
  return body.items
}

/**
 * Fetches single project detail enforcing real per-user authorization on `@swhi/production-api`.
 */
export async function fetchServerProjectDetail(
  projectId: string,
): Promise<ServerProjectDetailResponse> {
  const result = await runTransport(
    () =>
      productionApiClient.GET('/api/v1/projects/{projectId}', {
        params: { path: { projectId } },
      }),
    '无法连接到生产业务后端服务，获取项目详情失败。',
  )

  return unwrapApiResponse(result, {
    fallbackMessage: (res) =>
      res.status === 401 || res.status === 423
        ? '业务会话已失效或已锁屏，请重新打开应用。'
        : res.status === 403
          ? '当前账号无权查看该项目详情。'
          : res.status === 404
            ? '未找到对应项目。'
            : '服务端项目详情获取失败，请重试。',
    mapError: (err) => {
      clearCsrfOnUnauthorized(err.status)
      return ProductionApiError.fromSwhiApiError(err)
    },
  })
}

/**
 * Fetches user-scoped workbench counts, pending tasks, and upcoming milestones.
 */
export async function fetchServerWorkbenchSummary(): Promise<ServerWorkbenchSummaryResponse> {
  const result = await runTransport(
    () => productionApiClient.GET('/api/v1/workbench/summary'),
    '无法连接到生产业务后端服务，获取工作台摘要失败。',
  )

  return unwrapApiResponse(result, {
    fallbackMessage: (res) =>
      res.status === 401 || res.status === 423
        ? '业务会话已失效或已锁屏，请重新打开应用。'
        : '服务端工作台摘要获取失败，请重试。',
    mapError: (err) => {
      clearCsrfOnUnauthorized(err.status)
      return ProductionApiError.fromSwhiApiError(err)
    },
  })
}

/**
 * Validates a WBS plan tree against authoritative Production Management domain rules.
 * Automatically sends the session-bound `X-CSRF-Token` header captured from auth endpoints.
 */
export async function validateServerWbsPlan(
  nodes: ServerValidateWbsPlanNode[],
): Promise<ServerValidateWbsPlanResponse> {
  const result = await runTransport(
    () =>
      productionApiClient.POST('/api/v1/rules/validate-plan', {
        body: { nodes },
      }),
    '无法连接到生产业务后端服务，WBS 规则校验失败。',
  )

  return unwrapApiResponse(result, {
    fallbackMessage: (res) =>
      res.status === 401 || res.status === 423
        ? '业务会话已失效或已锁屏，请重新打开应用。'
        : res.status === 403
          ? '安全校验未通过或当前账号无权执行 WBS 规则校验。'
          : '服务端 WBS 规则校验失败，请重试。',
    mapError: (err) => {
      clearCsrfOnUnauthorized(err.status)
      return ProductionApiError.fromSwhiApiError(err)
    },
  })
}
