import {
  createSingleFlightReauth,
  isEnterpriseSessionLockedError,
  isEnterpriseUnauthorizedError,
  isEnterpriseUpstreamUnavailableError,
  SwhiApiError,
} from '@swhi/api-client'
import { createEnterpriseSdk } from '@swhi/api-client/legacy'
import {
  checkProductionSession,
  ProductionApiError,
  productionApiClient,
} from './production-api'

export type EnterpriseErrorKind =
  | 'unavailable'
  | 'locked'
  | 'unauthorized'
  | 'forbidden'
  | 'error'

export interface ClassifiedEnterpriseError {
  kind: EnterpriseErrorKind
  status: number
  code: string
  message: string
  retryable: boolean
}

type UnauthorizedHandler = () => Promise<boolean>

let customUnauthorizedHandler: UnauthorizedHandler | null = null

/**
 * Registers the host-aware re-authentication callback (e.g. SDK launch-ticket redeem in
 * `SystemSdkBridge`) used by the shared enterprise SDK on HTTP 401.
 */
export function setEnterpriseUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  customUnauthorizedHandler = handler
}

const sharedEnterpriseReauth = createSingleFlightReauth(async () => {
  if (customUnauthorizedHandler) {
    return customUnauthorizedHandler()
  }
  const session = await checkProductionSession(true)
  return Boolean(session?.authenticated)
})

function buildEnterpriseFallbackMessage(response: Response, defaultMessage?: string): string {
  if (response.status === 423) {
    return '平台会话已锁屏，请先在桌面解锁后再继续操作。'
  }
  if (response.status === 401) {
    return '企业会话已过期或未授权，请重新登录后再试。'
  }
  if (response.status === 403) {
    return '当前账号无权访问该企业接口资源。'
  }
  if (response.status === 503 || response.status === 409) {
    return '当前环境未启用企业上游网关，已切换至本地降级视图。'
  }
  return defaultMessage ?? '企业后端请求失败，请重试。'
}

/**
 * Singleton generated Enterprise Legacy SDK (`pm` / `system` / `resource`).
 *
 * All modules and Zustand stores call `enterpriseApi.pm.<module>.<op>(...)`,
 * `enterpriseApi.system.<module>.<op>(...)`, and `enterpriseApi.resource.*`
 * directly with zero per-endpoint wrapper boilerplate.
 */
export const enterpriseApi = createEnterpriseSdk({
  csrfStore: productionApiClient.csrf,
  onUnauthorized: sharedEnterpriseReauth,
  clearCsrfOnUnauthorized: true,
  fallbackMessage: buildEnterpriseFallbackMessage,
  mapError: (error) => ProductionApiError.fromSwhiApiError(error),
})

export function classifyEnterpriseApiError(error: unknown): ClassifiedEnterpriseError {
  if (isEnterpriseUpstreamUnavailableError(error)) {
    const apiErr = error as SwhiApiError
    return {
      kind: 'unavailable',
      status: apiErr.status,
      code: apiErr.code,
      message: '当前环境未启用企业上游直连或上游网关未配置，已自动降级为本地演示数据。',
      retryable: false,
    }
  }
  if (isEnterpriseSessionLockedError(error)) {
    const apiErr = error as SwhiApiError
    return {
      kind: 'locked',
      status: apiErr.status,
      code: apiErr.code,
      message: '平台会话已锁屏，请先在桌面解锁后再刷新或提交。',
      retryable: true,
    }
  }
  if (isEnterpriseUnauthorizedError(error)) {
    const apiErr = error as SwhiApiError
    return {
      kind: 'unauthorized',
      status: apiErr.status,
      code: apiErr.code,
      message: '企业会话已过期，自动续期未成功，请重新登录或重新打开应用。',
      retryable: true,
    }
  }
  if (error instanceof SwhiApiError) {
    if (error.status === 403) {
      return {
        kind: 'forbidden',
        status: error.status,
        code: error.code,
        message: error.message || '当前账号无权执行该操作。',
        retryable: false,
      }
    }
    return {
      kind: 'error',
      status: error.status,
      code: error.code,
      message: error.message || '企业后端请求失败，请稍后重试。',
      retryable: true,
    }
  }
  return {
    kind: 'error',
    status: 0,
    code: 'UNKNOWN_ERROR',
    message: error instanceof Error ? error.message : '企业后端请求失败，请稍后重试。',
    retryable: true,
  }
}
