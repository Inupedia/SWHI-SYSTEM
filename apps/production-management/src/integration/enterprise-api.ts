import {
  createSingleFlightReauth,
  isEnterpriseSessionLockedError,
  isEnterpriseUnauthorizedError,
  isEnterpriseUpstreamUnavailableError,
  SwhiApiError,
  toSwhiApiError,
} from '@swhi/api-client'
import {
  createEnterprisePmApiClient,
  createRuoYiCondition,
  createRuoYiPageQuery,
  unwrapRuoYiData,
  unwrapRuoYiPage,
  type ConditionBo,
  type PmEngineeringBo,
  type PmEngineeringVo,
  type PmProjectBo,
  type PmProjectVo,
  type RuoYiPageData,
} from '@swhi/api-client/legacy/enterprise-pm'
import {
  createEnterpriseSystemApiClient,
  type SysDeptAndUserVo,
  type SysDictDataVo,
  type SysUserVo,
} from '@swhi/api-client/legacy/enterprise-system'
import {
  buildEnterpriseOssDownloadUrl,
  createEnterpriseResourceApiClient,
  uploadEnterpriseOssFile,
  type SysOssUploadVo,
  type SysOssVo,
} from '@swhi/api-client/legacy/enterprise-resource'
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

export interface EnterprisePageRequest {
  pageNum?: number
  pageSize?: number
  sortField?: string
  sortType?: string
  conditions?: ConditionBo[]
}

export interface EnterpriseUserListRequest {
  pageNum?: number
  pageSize?: number
  deptId?: string
  nickName?: string
  userName?: string
  phonenumber?: string
}

export interface EnterpriseOssListRequest {
  pageNum?: number
  pageSize?: number
  fileName?: string
  originalName?: string
}

type UnauthorizedHandler = () => Promise<boolean>

let customUnauthorizedHandler: UnauthorizedHandler | null = null

/**
 * Registers the host-aware re-authentication callback (e.g. SDK launch-ticket redeem in
 * `SystemSdkBridge`) used by all three legacy enterprise API clients on HTTP 401.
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

export const enterprisePmApiClient = createEnterprisePmApiClient({
  csrfStore: productionApiClient.csrf,
  onUnauthorized: sharedEnterpriseReauth,
})

export const enterpriseSystemApiClient = createEnterpriseSystemApiClient({
  csrfStore: productionApiClient.csrf,
  onUnauthorized: sharedEnterpriseReauth,
})

export const enterpriseResourceApiClient = createEnterpriseResourceApiClient({
  csrfStore: productionApiClient.csrf,
  onUnauthorized: sharedEnterpriseReauth,
})

function handleEnterpriseStatusSideEffects(error: SwhiApiError): ProductionApiError {
  if (error.status === 401) {
    productionApiClient.csrf.clear()
  }
  return ProductionApiError.fromSwhiApiError(error)
}

function buildEnterpriseFallbackMessage(response: Response, defaultMessage: string): string {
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
  return defaultMessage
}

async function runEnterpriseTransport<T>(
  fn: () => Promise<T>,
  networkMessage: string,
): Promise<T> {
  try {
    return await fn()
  } catch (error) {
    throw ProductionApiError.fromSwhiApiError(
      toSwhiApiError(error, undefined, { networkMessage }),
    )
  }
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

// ============================================================================
// 1. Enterprise PM: Engineering & Project Archiving (/api/v1/ext/pm/*)
// ============================================================================

export async function pageEnterpriseEngineerings(
  input: EnterprisePageRequest = {},
): Promise<RuoYiPageData<PmEngineeringVo>> {
  const result = await runEnterpriseTransport(
    () =>
      enterprisePmApiClient.POST('/api/v1/ext/pm/engineering/v1/page', {
        body: createRuoYiPageQuery(input),
      }),
    '无法连接到企业项目管理服务，工程列表查询失败。',
  )
  return unwrapRuoYiPage(result, {
    fallbackMessage: (res) => buildEnterpriseFallbackMessage(res, '工程分页查询失败，请重试。'),
    mapError: handleEnterpriseStatusSideEffects,
  })
}

export async function getEnterpriseEngineeringDetails(
  id: string,
): Promise<PmEngineeringVo | undefined> {
  const result = await runEnterpriseTransport(
    () =>
      enterprisePmApiClient.POST('/api/v1/ext/pm/engineering/v1/details', {
        body: {
          conditions: [createRuoYiCondition('id', 'eq', id)],
        },
      }),
    '无法连接到企业项目管理服务，获取工程详情失败。',
  )
  return unwrapRuoYiData(result, {
    fallbackMessage: (res) => buildEnterpriseFallbackMessage(res, '获取工程详情失败，请重试。'),
    mapError: handleEnterpriseStatusSideEffects,
  })
}

export async function addEnterpriseEngineering(
  body: PmEngineeringBo,
): Promise<PmEngineeringVo | undefined> {
  const result = await runEnterpriseTransport(
    () =>
      enterprisePmApiClient.POST('/api/v1/ext/pm/engineering/v1/add', {
        body,
      }),
    '无法连接到企业项目管理服务，新建工程失败。',
  )
  return unwrapRuoYiData(result, {
    fallbackMessage: (res) => buildEnterpriseFallbackMessage(res, '新建工程失败，请检查表单后重试。'),
    mapError: handleEnterpriseStatusSideEffects,
  })
}

export async function updateEnterpriseEngineering(
  body: PmEngineeringBo,
): Promise<PmEngineeringVo | undefined> {
  const result = await runEnterpriseTransport(
    () =>
      enterprisePmApiClient.POST('/api/v1/ext/pm/engineering/v1/update', {
        body,
      }),
    '无法连接到企业项目管理服务，更新工程失败。',
  )
  return unwrapRuoYiData(result, {
    fallbackMessage: (res) => buildEnterpriseFallbackMessage(res, '更新工程失败，请检查表单后重试。'),
    mapError: handleEnterpriseStatusSideEffects,
  })
}

export async function pageEnterpriseProjects(
  input: EnterprisePageRequest = {},
): Promise<RuoYiPageData<PmProjectVo>> {
  const result = await runEnterpriseTransport(
    () =>
      enterprisePmApiClient.POST('/api/v1/ext/pm/project/v1/page', {
        body: createRuoYiPageQuery(input),
      }),
    '无法连接到企业项目管理服务，项目列表查询失败。',
  )
  return unwrapRuoYiPage(result, {
    fallbackMessage: (res) => buildEnterpriseFallbackMessage(res, '项目分页查询失败，请重试。'),
    mapError: handleEnterpriseStatusSideEffects,
  })
}

export async function getEnterpriseProjectDetails(
  id: string,
): Promise<PmProjectVo | undefined> {
  const result = await runEnterpriseTransport(
    () =>
      enterprisePmApiClient.POST('/api/v1/ext/pm/project/v1/details', {
        body: {
          conditions: [createRuoYiCondition('id', 'eq', id)],
        },
      }),
    '无法连接到企业项目管理服务，获取项目详情失败。',
  )
  return unwrapRuoYiData(result, {
    fallbackMessage: (res) => buildEnterpriseFallbackMessage(res, '获取项目详情失败，请重试。'),
    mapError: handleEnterpriseStatusSideEffects,
  })
}

export async function addEnterpriseProject(
  body: PmProjectBo,
): Promise<PmProjectVo | undefined> {
  const result = await runEnterpriseTransport(
    () =>
      enterprisePmApiClient.POST('/api/v1/ext/pm/project/v1/add', {
        body,
      }),
    '无法连接到企业项目管理服务，新建项目失败。',
  )
  return unwrapRuoYiData(result, {
    fallbackMessage: (res) => buildEnterpriseFallbackMessage(res, '新建项目失败，请检查表单后重试。'),
    mapError: handleEnterpriseStatusSideEffects,
  })
}

export async function updateEnterpriseProject(
  body: PmProjectBo,
): Promise<PmProjectVo | undefined> {
  const result = await runEnterpriseTransport(
    () =>
      enterprisePmApiClient.POST('/api/v1/ext/pm/project/v1/update', {
        body,
      }),
    '无法连接到企业项目管理服务，更新项目失败。',
  )
  return unwrapRuoYiData(result, {
    fallbackMessage: (res) => buildEnterpriseFallbackMessage(res, '更新项目失败，请检查表单后重试。'),
    mapError: handleEnterpriseStatusSideEffects,
  })
}

export async function deleteEnterpriseProject(id: string): Promise<void> {
  const result = await runEnterpriseTransport(
    () =>
      enterprisePmApiClient.POST('/api/v1/ext/pm/project/v1/delete', {
        body: {
          conditions: [createRuoYiCondition('id', 'eq', id)],
        },
      }),
    '无法连接到企业项目管理服务，删除项目失败。',
  )
  unwrapRuoYiData(result, {
    fallbackMessage: (res) => buildEnterpriseFallbackMessage(res, '删除项目失败，请重试。'),
    mapError: handleEnterpriseStatusSideEffects,
  })
}

// ============================================================================
// 2. Enterprise System Read-Only (/api/v1/ext/system/*)
// ============================================================================

export async function fetchEnterpriseDictByType(dictType: string): Promise<SysDictDataVo[]> {
  const result = await runEnterpriseTransport(
    () =>
      enterpriseSystemApiClient.GET('/api/v1/ext/system/dict/data/type/{dictType}', {
        params: { path: { dictType } },
      }),
    '无法连接到企业基础数据服务，字典查询失败。',
  )
  const data = unwrapRuoYiData(result, {
    fallbackMessage: (res) => buildEnterpriseFallbackMessage(res, `加载字典「${dictType}」失败。`),
    mapError: handleEnterpriseStatusSideEffects,
  })
  return Array.isArray(data) ? data : []
}

export async function fetchEnterpriseUserList(
  input: EnterpriseUserListRequest = {},
): Promise<RuoYiPageData<SysUserVo>> {
  const userFilter: {
    deptId?: string
    nickName: string
    phonenumber: string
    userName: string
  } = {
    nickName: input.nickName ?? '',
    phonenumber: input.phonenumber ?? '',
    userName: input.userName ?? '',
    ...(input.deptId ? { deptId: input.deptId } : {}),
  }

  const result = await runEnterpriseTransport(
    () =>
      enterpriseSystemApiClient.GET('/api/v1/ext/system/user/list', {
        params: {
          query: {
            pageQuery: {
              pageNum: input.pageNum ?? 1,
              pageSize: input.pageSize ?? 200,
            },
            user: userFilter,
          },
        },
      }),
    '无法连接到企业基础数据服务，用户列表查询失败。',
  )
  return unwrapRuoYiPage(result, {
    fallbackMessage: (res) => buildEnterpriseFallbackMessage(res, '加载企业用户列表失败。'),
    mapError: handleEnterpriseStatusSideEffects,
  })
}

export async function fetchEnterpriseDeptAndUserTree(): Promise<SysDeptAndUserVo[]> {
  const result = await runEnterpriseTransport(
    () => enterpriseSystemApiClient.GET('/api/v1/ext/system/dept/getDeptAndUserTree'),
    '无法连接到企业基础数据服务，部门与人员树查询失败。',
  )
  const data = unwrapRuoYiData(result, {
    fallbackMessage: (res) => buildEnterpriseFallbackMessage(res, '加载部门与人员树失败。'),
    mapError: handleEnterpriseStatusSideEffects,
  })
  return Array.isArray(data) ? data : []
}

// ============================================================================
// 3. Enterprise Resource OSS — Allowlisted Only (/api/v1/ext/resource/oss/*)
// ============================================================================

export async function uploadEnterpriseOssAttachment(
  file: Blob,
  fileName?: string,
): Promise<SysOssUploadVo> {
  const uploaded = await runEnterpriseTransport(
    () =>
      uploadEnterpriseOssFile(enterpriseResourceApiClient, file, {
        fileName,
        unwrap: {
          fallbackMessage: (res) => buildEnterpriseFallbackMessage(res, '附件上传失败，请重试。'),
          mapError: handleEnterpriseStatusSideEffects,
        },
      }),
    '无法连接到企业对象存储服务，附件上传失败。',
  )

  if (!uploaded?.ossId) {
    throw new ProductionApiError(502, 'INVALID_PAYLOAD', '服务端未返回有效的附件 ossId。')
  }
  return uploaded
}

export async function listEnterpriseOssAttachmentsByIds(
  ossIds: readonly string[],
): Promise<SysOssVo[]> {
  const normalizedIds = [...new Set(ossIds.map((id) => id.trim()).filter(Boolean))]
  if (normalizedIds.length === 0) {
    return []
  }
  const result = await runEnterpriseTransport(
    () =>
      enterpriseResourceApiClient.GET('/api/v1/ext/resource/oss/listByIds/{ossIds}', {
        params: { path: { ossIds: normalizedIds } },
      }),
    '无法连接到企业对象存储服务，附件信息查询失败。',
  )
  const data = unwrapRuoYiData(result, {
    fallbackMessage: (res) => buildEnterpriseFallbackMessage(res, '查询附件信息失败。'),
    mapError: handleEnterpriseStatusSideEffects,
  })
  return Array.isArray(data) ? data : []
}

export async function listEnterpriseOssAttachments(
  input: EnterpriseOssListRequest = {},
): Promise<RuoYiPageData<SysOssVo>> {
  const result = await runEnterpriseTransport(
    () =>
      enterpriseResourceApiClient.GET('/api/v1/ext/resource/oss/list', {
        params: {
          query: {
            pageQuery: {
              pageNum: input.pageNum ?? 1,
              pageSize: input.pageSize ?? 50,
            },
            bo: {
              ...(input.fileName ? { fileName: input.fileName } : {}),
              ...(input.originalName ? { originalName: input.originalName } : {}),
            },
          },
        },
      }),
    '无法连接到企业对象存储服务，附件列表查询失败。',
  )
  return unwrapRuoYiPage(result, {
    fallbackMessage: (res) => buildEnterpriseFallbackMessage(res, '查询附件列表失败。'),
    mapError: handleEnterpriseStatusSideEffects,
  })
}

export async function downloadEnterpriseOssAttachment(ossId: string): Promise<Blob> {
  const result = await runEnterpriseTransport(
    () =>
      enterpriseResourceApiClient.client.GET('/api/v1/ext/resource/oss/download/{ossId}', {
        params: { path: { ossId } },
        parseAs: 'blob',
      }),
    '无法连接到企业对象存储服务，附件下载失败。',
  )
  if (result.error !== undefined || !result.response.ok || !(result.data instanceof Blob)) {
    const apiErr = toSwhiApiError(result.error, result.response, {
      fallbackMessage: buildEnterpriseFallbackMessage(result.response, '附件下载失败，请重试。'),
    })
    throw handleEnterpriseStatusSideEffects(apiErr)
  }
  return result.data
}

export function getEnterpriseOssDownloadUrl(ossId: string): string {
  return buildEnterpriseOssDownloadUrl(ossId)
}
