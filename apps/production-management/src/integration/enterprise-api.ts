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
const sdk = createEnterpriseSdk({
  csrfStore: productionApiClient.csrf,
  onUnauthorized: sharedEnterpriseReauth,
  clearCsrfOnUnauthorized: true,
  fallbackMessage: buildEnterpriseFallbackMessage,
  mapError: (error) => ProductionApiError.fromSwhiApiError(error),
})

// Only publish operations from the nine numbered PM groups. Archive deletion is unsupported.
function pick<T extends object, K extends keyof T>(source: T, ...keys: K[]): Pick<T, K> {
  return Object.fromEntries(keys.map(key => [key, source[key]])) as Pick<T, K>
}

export const enterpriseApi = {
  ...sdk,
  pm: {
    exchange: pick(sdk.pm.exchange, 'providePackages', 'provideSaveDraft', 'provideSend', 'providePage', 'collectPackages', 'collectPage', 'collectSign', 'details'),
    deliverable: pick(sdk.pm.deliverable, 'version', 'pending', 'deliver', 'archiveAction', 'archive', 'versions', 'batchDetails', 'print'),
    engineering: pick(sdk.pm.engineering, 'add', 'update', 'page', 'details'),
    project: pick(sdk.pm.project, 'add', 'update', 'page', 'details', 'v1List', 'workflowStart', 'workflowAgree', 'workflowRefuse', 'workflowDetail', 'workflowSync', 'approverCandidates', 'designStageOptions'),
    projectStage: pick(sdk.pm.projectStage, 'list', 'add'),
    surveyAssignee: pick(sdk.pm.surveyAssignee, 'save', 'notify', 'notifyLogs'),
    surveyRecord: pick(sdk.pm.surveyRecord, 'add', 'page'),
    map: pick(
      sdk.pm.map,
      'projects',
      'projectDetail',
      'basemapList',
      'basemapSave',
      'basemapResetDefault',
      'basemapTest',
      'spaceDetail',
      'layerTree',
      'layerAdd',
      'layerUpdate',
      'layerDelete',
      'layerReorder',
      'layerImport',
      'objectList',
      'objectDetail',
      'objectAdd',
      'objectUpdate',
      'objectDelete',
      'objectLinks',
      'linkCatalog',
      'linkBySource',
      'linkAdd',
      'linkRemove',
    ),
    workbench: pick(sdk.pm.workbench, 'calendar', 'summary', 'items', 'todoPage', 'donePage'),
    meeting: pick(sdk.pm.meeting, 'add', 'update', 'cancel', 'page', 'details'),
    specialty: pick(sdk.pm.specialty, 'list'),
    projectSpecialty: pick(sdk.pm.projectSpecialty, 'save', 'current', 'history'),
    projectRoleCandidate: pick(sdk.pm.projectRoleCandidate, 'save', 'list', 'delete'),
    planNode: pick(sdk.pm.planNode, 'tree', 'add', 'update', 'delete', 'page', 'details', 'package', 'task', 'taskAssignees', 'taskHandle', 'taskStagePlansSave', 'taskGantt'),
    taskReview: pick(sdk.pm.taskReview, 'reply', 'page', 'details'),
    timeAdjustment: pick(sdk.pm.timeAdjustment, 'submit', 'handle', 'confirm', 'page'),
    sourceFolder: pick(sdk.pm.sourceFolder, 'tree', 'add', 'update', 'delete', 'move'),
    sourceMaterial: pick(sdk.pm.sourceMaterial, 'register', 'version', 'page', 'details', 'delete'),
    documentOverview: pick(sdk.pm.documentOverview, 'page'),
  },
}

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
