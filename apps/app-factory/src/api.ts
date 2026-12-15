import {
  SwhiApiError,
  toSwhiApiError,
  unwrapApiResponse,
  type ExtractFetchData,
  type SwhiApiErrorInit,
} from '@swhi/api-client';
import {
  createAppFactoryApiClient,
  type AppFactoryApiOperations,
} from '@swhi/api-client/app-factory';
import {
  BudgetSettingsResponseSchema,
  CancelJobResponseSchema,
  CreateCreationResponseSchema,
  CreationDetailSchema,
  DiscoverModelsResponseSchema,
  JobEventPageSchema,
  JobSnapshotSchema,
  ListCreationsResponseSchema,
  ModelSettingsResponseSchema,
  OperationAcceptedResponseSchema,
  PreviewResponseSchema,
  ReleaseOperationSchema,
  SessionResponseSchema,
  VersionAcceptanceSchema,
  type BudgetSettingsResponse,
  type CancelJobResponse,
  type CreateCreationResponse,
  type CreationDetail,
  type DiscoverModelsRequest,
  type DiscoverModelsResponse,
  type JobEventPage,
  type JobSnapshot,
  type ListCreationsResponse,
  type ModelSettingsResponse,
  type OperationAcceptedResponse,
  type PreviewResponse,
  type ReleaseOperation,
  type ResumeJobRequest,
  type SaveBudgetSettings,
  type SaveModelSettings,
  type SessionResponse,
  type VersionAcceptance,
} from '@swhi/app-factory-contracts';

export type FactoryRefinementResponse =
  AppFactoryApiOperations['createCreationRefinement']['responses'][202]['content']['application/json'];

export type FactoryRenameCreationResponse =
  AppFactoryApiOperations['renameCreation']['responses'][200]['content']['application/json'];

export type FactoryDeleteCreationResponse =
  AppFactoryApiOperations['deleteCreation']['responses'][200]['content']['application/json'];

export interface FactoryCreationDetail extends CreationDetail {
  /**
   * Platform catalog revision used for install/rollback CAS. Derived from the
   * trusted `catalogRevision` on CreationDetail; null means the UI falls back
   * to 1 and surfaces 409 conflicts as a refreshable message.
   */
  expectedRevision: number | null;
}

export interface FactoryJobSnapshot extends JobSnapshot {
  /** Optional snapshot field; PreviewPanel also reads the authoritative PreviewResponse. */
  previewExpiresAt: string | null;
}

export class FactoryApiError extends SwhiApiError {
  constructor(
    statusOrInit: number | SwhiApiErrorInit,
    code?: string,
    message?: string
  ) {
    if (typeof statusOrInit === 'number') {
      super({
        status: statusOrInit,
        code: code ?? `HTTP_${statusOrInit}`,
        message: message ?? defaultMessage(statusOrInit),
      });
    } else {
      super(statusOrInit);
    }
    this.name = 'FactoryApiError';
  }

  get recoverable(): boolean {
    return (
      this.status === 0 ||
      this.status === 403 ||
      this.status === 409 ||
      this.status === 429 ||
      this.status >= 500
    );
  }

  static fromSwhiApiError(error: SwhiApiError): FactoryApiError {
    if (error instanceof FactoryApiError) {
      return error;
    }
    return new FactoryApiError({
      status: error.status,
      code: error.code,
      message: error.message,
      requestId: error.requestId,
      fieldErrors: error.fieldErrors,
      details: error.details,
      rawBody: error.rawBody,
      cause: error.cause,
    });
  }
}

let reauthHandler: (() => Promise<boolean>) | null = null;
let authIssueHandler: ((issue: 'unauthorized' | 'locked') => void) | null = null;
let reauthThrewLocked = false;

function shouldSkipFactoryReauth(request: Request): boolean {
  try {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    return /(?:^|\/)(?:auth(?:\/|$)|session$)/i.test(pathname);
  } catch {
    return /\/(?:auth(?:\/|$)|session$)/i.test(request.url);
  }
}

export const factoryApiClient = createAppFactoryApiClient({
  onUnauthorized: async () => {
    reauthThrewLocked = false;
    if (!reauthHandler) return false;
    try {
      return await reauthHandler();
    } catch (error) {
      if (error instanceof FactoryApiError && error.status === 423) {
        reauthThrewLocked = true;
      }
      return false;
    }
  },
  shouldSkipReauth: shouldSkipFactoryReauth,
});

export function setFactoryCsrfToken(token: string | null | undefined): void {
  factoryApiClient.csrf.set(token);
}

export function getFactoryCsrfToken(): string | null {
  return factoryApiClient.csrf.get();
}

export function setFactoryReauthHandler(handler: (() => Promise<boolean>) | null): void {
  reauthHandler = handler;
}

export function setFactoryAuthIssueHandler(
  handler: ((issue: 'unauthorized' | 'locked') => void) | null
): void {
  authIssueHandler = handler;
}

export function newIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `factory-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function isAbortError(error: unknown): boolean {
  return (
    (typeof DOMException !== 'undefined' && error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

export function toFactoryError(error: unknown): Error {
  if (error instanceof Error) return error;
  return new Error(typeof error === 'string' ? error : '操作失败，请稍后重试。');
}

function defaultMessage(status: number): string {
  switch (status) {
    case 400:
      return '输入内容不符合要求，请检查后重试。';
    case 401:
      return '登录会话已失效。';
    case 403:
      return '写操作安全校验失败（CSRF/Origin）。';
    case 404:
      return '找不到对应的应用或任务。';
    case 409:
      return '应用目录版本或操作状态已变化。';
    case 410:
      return '预览已过期。';
    case 423:
      return '系统已锁定。';
    case 429:
      return '操作过于频繁。';
    case 503:
      return '应用工厂服务暂时不可用。';
    default:
      return `请求失败（HTTP ${status}）。`;
  }
}

const NETWORK_ERROR_MESSAGE = '无法连接应用工厂服务，请确认 Factory BFF 已启动后重试。';

async function runTransport<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw FactoryApiError.fromSwhiApiError(
      toSwhiApiError(error, undefined, { networkMessage: NETWORK_ERROR_MESSAGE })
    );
  }
}

function unwrapFactoryResult<TResult extends { data?: unknown; error?: unknown; response: Response }>(
  result: TResult,
  options?: { notifyAuthIssue?: boolean }
): ExtractFetchData<TResult> {
  const notifyAuthIssue = options?.notifyAuthIssue ?? true;
  const data = unwrapApiResponse(result, {
    fallbackMessage: (response) => defaultMessage(response.status),
    mapError: (apiError, response) => {
      if (response.status === 423) {
        if (notifyAuthIssue) authIssueHandler?.('locked');
      } else if (response.status === 401) {
        factoryApiClient.csrf.clear();
        if (notifyAuthIssue && !reauthThrewLocked) {
          authIssueHandler?.('unauthorized');
        }
        reauthThrewLocked = false;
      }
      return FactoryApiError.fromSwhiApiError(apiError);
    },
  });

  const contentType = result.response.headers.get('content-type') ?? '';
  if (data === undefined || (contentType && !contentType.includes('application/json'))) {
    throw new FactoryApiError(
      result.response.status,
      'INVALID_RESPONSE',
      '应用工厂接口返回了非 JSON 内容，请确认后端 factory-api 服务已启动并正常代理。'
    );
  }

  return data;
}

interface ParseSchema<T> {
  parse(value: unknown): T;
}

function parseContract<T>(raw: unknown, schema: ParseSchema<T>, status = 200): T {
  try {
    return schema.parse(raw);
  } catch (caught) {
    console.warn('[app-factory] API response schema mismatch:', caught);
    throw new FactoryApiError(
      status,
      'INVALID_RESPONSE',
      '应用工厂服务返回的数据格式与当前前端版本不匹配，请重启并同步升级后端 factory-api 服务后重试。'
    );
  }
}

function rememberSession(session: SessionResponse): SessionResponse {
  if (session.csrfToken) {
    factoryApiClient.csrf.set(session.csrfToken);
  }
  return session;
}

export async function fetchFactorySession(signal?: AbortSignal): Promise<SessionResponse | null> {
  const result = await runTransport(() =>
    factoryApiClient.GET('/api/v1/app-factory/session', { signal })
  );
  if (result.response.status === 401) {
    factoryApiClient.csrf.clear();
    return null;
  }
  const raw = unwrapFactoryResult(result, { notifyAuthIssue: true });
  return rememberSession(parseContract(raw, SessionResponseSchema, result.response.status));
}

export async function fetchModelSettings(signal?: AbortSignal): Promise<ModelSettingsResponse> {
  const result = await runTransport(() =>
    factoryApiClient.GET('/api/v1/app-factory/model-settings', { signal })
  );
  const raw = unwrapFactoryResult(result);
  return parseContract(raw, ModelSettingsResponseSchema, result.response.status);
}

export async function discoverProviderModels(
  body: DiscoverModelsRequest,
  signal?: AbortSignal
): Promise<DiscoverModelsResponse> {
  const result = await runTransport(() =>
    factoryApiClient.POST('/api/v1/app-factory/model-settings/models', {
      body,
      signal,
    })
  );
  const raw = unwrapFactoryResult(result);
  return parseContract(raw, DiscoverModelsResponseSchema, result.response.status);
}

export async function saveModelSettings(
  body: SaveModelSettings,
  signal?: AbortSignal
): Promise<ModelSettingsResponse> {
  const result = await runTransport(() =>
    factoryApiClient.POST('/api/v1/app-factory/model-settings', {
      body,
      signal,
    })
  );
  const raw = unwrapFactoryResult(result);
  return parseContract(raw, ModelSettingsResponseSchema, result.response.status);
}

export async function fetchBudgetSettings(signal?: AbortSignal): Promise<BudgetSettingsResponse> {
  const result = await runTransport(() =>
    factoryApiClient.GET('/api/v1/app-factory/budget-settings', { signal })
  );
  const raw = unwrapFactoryResult(result);
  return parseContract(raw, BudgetSettingsResponseSchema, result.response.status);
}

export async function saveBudgetSettings(
  body: SaveBudgetSettings,
  signal?: AbortSignal
): Promise<BudgetSettingsResponse> {
  const result = await runTransport(() =>
    factoryApiClient.POST('/api/v1/app-factory/budget-settings', {
      body,
      signal,
    })
  );
  const raw = unwrapFactoryResult(result);
  return parseContract(raw, BudgetSettingsResponseSchema, result.response.status);
}

export async function exchangeFactoryTicket(ticket: string): Promise<SessionResponse> {
  // A new launch ticket establishes a fresh session; do not leak a stale CSRF token.
  factoryApiClient.csrf.clear();
  const result = await runTransport(() =>
    factoryApiClient.POST('/api/v1/app-factory/auth/exchange', {
      body: { ticket },
    })
  );
  const raw = unwrapFactoryResult(result, { notifyAuthIssue: result.response.status === 423 });
  return rememberSession(parseContract(raw, SessionResponseSchema, result.response.status));
}

export async function logoutFactorySession(): Promise<void> {
  try {
    await factoryApiClient.POST('/api/v1/app-factory/auth/logout');
  } catch {
    // Best-effort clear before exchanging a fresh launch ticket for another user.
  } finally {
    factoryApiClient.csrf.clear();
  }
}

export interface FetchCreationsOptions {
  cursor?: string | null;
  limit?: number;
  signal?: AbortSignal;
}

export async function fetchCreations(
  options: FetchCreationsOptions = {}
): Promise<ListCreationsResponse> {
  const result = await runTransport(() =>
    factoryApiClient.GET('/api/v1/app-factory/creations', {
      params: {
        query: {
          limit: options.limit ?? 30,
          ...(options.cursor ? { cursor: options.cursor } : {}),
        },
      },
      signal: options.signal,
    })
  );
  const raw = unwrapFactoryResult(result);
  return parseContract(raw, ListCreationsResponseSchema, result.response.status);
}

export async function createCreation(
  requirement: string,
  idempotencyKey: string
): Promise<CreateCreationResponse> {
  const result = await runTransport(() =>
    factoryApiClient.POST('/api/v1/app-factory/creations', {
      body: { requirement, idempotencyKey },
    })
  );
  const raw = unwrapFactoryResult(result);
  return parseContract(raw, CreateCreationResponseSchema, result.response.status);
}

export async function createRefinement(
  creationId: string,
  feedback: string,
  baseVersionId: string,
  idempotencyKey: string
): Promise<FactoryRefinementResponse> {
  const result = await runTransport(() =>
    factoryApiClient.POST('/api/v1/app-factory/creations/{id}/refinements', {
      params: { path: { id: creationId } },
      body: { feedback, baseVersionId, idempotencyKey },
    })
  );
  return unwrapFactoryResult(result);
}

export async function renameCreation(
  creationId: string,
  title: string
): Promise<FactoryRenameCreationResponse> {
  const result = await runTransport(() =>
    factoryApiClient.PATCH('/api/v1/app-factory/creations/{id}', {
      params: { path: { id: creationId } },
      body: { title },
    })
  );
  return unwrapFactoryResult(result);
}

export async function deleteCreation(creationId: string): Promise<FactoryDeleteCreationResponse> {
  const result = await runTransport(() =>
    factoryApiClient.DELETE('/api/v1/app-factory/creations/{id}', {
      params: { path: { id: creationId } },
    })
  );
  return unwrapFactoryResult(result);
}

export async function fetchCreation(
  creationId: string,
  signal?: AbortSignal
): Promise<FactoryCreationDetail> {
  const result = await runTransport(() =>
    factoryApiClient.GET('/api/v1/app-factory/creations/{id}', {
      params: { path: { id: creationId } },
      signal,
    })
  );
  const raw = unwrapFactoryResult(result);
  const data = parseContract(raw, CreationDetailSchema, result.response.status);
  const expectedRevision =
    typeof data.catalogRevision === 'number' &&
    Number.isInteger(data.catalogRevision) &&
    data.catalogRevision >= 0
      ? data.catalogRevision
      : null;
  return {
    ...data,
    expectedRevision,
  };
}

export async function fetchJob(jobId: string, signal?: AbortSignal): Promise<FactoryJobSnapshot> {
  const result = await runTransport(() =>
    factoryApiClient.GET('/api/v1/app-factory/jobs/{id}', {
      params: { path: { id: jobId } },
      signal,
    })
  );
  const raw = unwrapFactoryResult(result);
  const data = parseContract(raw, JobSnapshotSchema, result.response.status);
  return {
    ...data,
    previewExpiresAt: data.preview.expiresAt ?? null,
  };
}

export async function fetchVersionAcceptance(
  creationId: string,
  versionId: string,
  signal?: AbortSignal
): Promise<VersionAcceptance> {
  const result = await runTransport(() =>
    factoryApiClient.GET('/api/v1/app-factory/creations/{id}/versions/{versionId}/acceptance', {
      params: { path: { id: creationId, versionId } },
      signal,
    })
  );
  const raw = unwrapFactoryResult(result);
  return parseContract(raw, VersionAcceptanceSchema, result.response.status);
}

export const DEFAULT_JOB_EVENT_PAGE_LIMIT = 200;

export async function fetchJobEvents(
  jobId: string,
  after: number,
  signal?: AbortSignal,
  limit: number = DEFAULT_JOB_EVENT_PAGE_LIMIT
): Promise<JobEventPage> {
  const result = await runTransport(() =>
    factoryApiClient.GET('/api/v1/app-factory/jobs/{id}/events', {
      params: {
        path: { id: jobId },
        query: { after, limit },
      },
      signal,
    })
  );
  const raw = unwrapFactoryResult(result);
  return parseContract(raw, JobEventPageSchema, result.response.status);
}

export async function fetchJobEventsToTail(
  jobId: string,
  after: number,
  signal?: AbortSignal,
  maxPages = 20
): Promise<{ events: JobEventPage['events']; nextAfter: number; resyncRequired: boolean }> {
  let cursor = after;
  let resyncRequired = false;
  const collected: JobEventPage['events'] = [];

  for (let pageIndex = 0; pageIndex < maxPages; pageIndex += 1) {
    const page = await fetchJobEvents(jobId, cursor, signal, DEFAULT_JOB_EVENT_PAGE_LIMIT);
    if (page.resyncRequired && pageIndex === 0) {
      resyncRequired = true;
      return { events: page.events, nextAfter: page.nextAfter, resyncRequired };
    }
    if (page.events.length > 0) {
      collected.push(...page.events);
    }
    if (page.nextAfter <= cursor || page.events.length < DEFAULT_JOB_EVENT_PAGE_LIMIT) {
      cursor = Math.max(cursor, page.nextAfter);
      break;
    }
    cursor = page.nextAfter;
  }

  return { events: collected, nextAfter: cursor, resyncRequired };
}

export async function requestJobPreview(
  jobId: string,
  versionId?: string,
  signal?: AbortSignal
): Promise<PreviewResponse> {
  const result = await runTransport(() =>
    factoryApiClient.POST('/api/v1/app-factory/jobs/{id}/preview', {
      params: { path: { id: jobId } },
      body: versionId ? { versionId } : {},
      signal,
    })
  );
  const raw = unwrapFactoryResult(result);
  return parseContract(raw, PreviewResponseSchema, result.response.status);
}

export async function resumeJob(jobId: string, options?: ResumeJobRequest): Promise<void> {
  const result = await runTransport(() =>
    factoryApiClient.POST('/api/v1/app-factory/jobs/{id}/resume', {
      params: { path: { id: jobId } },
      body: options ?? {},
    })
  );
  unwrapFactoryResult(result);
}

export async function cancelJob(
  jobId: string,
  idempotencyKey: string
): Promise<CancelJobResponse> {
  const result = await runTransport(() =>
    factoryApiClient.POST('/api/v1/app-factory/jobs/{id}/cancel', {
      params: { path: { id: jobId } },
      body: { idempotencyKey },
    })
  );
  const raw = unwrapFactoryResult(result);
  return parseContract(raw, CancelJobResponseSchema, result.response.status);
}

export async function installRelease(
  creationId: string,
  version: string,
  expectedRevision: number,
  idempotencyKey: string
): Promise<OperationAcceptedResponse> {
  const result = await runTransport(() =>
    factoryApiClient.POST('/api/v1/app-factory/creations/{id}/releases/{version}/install', {
      params: { path: { id: creationId, version } },
      body: { expectedRevision, idempotencyKey },
    })
  );
  const raw = unwrapFactoryResult(result);
  return parseContract(raw, OperationAcceptedResponseSchema, result.response.status);
}

export async function rollbackRelease(
  creationId: string,
  versionId: string,
  expectedRevision: number,
  idempotencyKey: string
): Promise<OperationAcceptedResponse> {
  const result = await runTransport(() =>
    factoryApiClient.POST('/api/v1/app-factory/creations/{id}/rollback', {
      params: { path: { id: creationId } },
      body: { versionId, expectedRevision, idempotencyKey },
    })
  );
  const raw = unwrapFactoryResult(result);
  return parseContract(raw, OperationAcceptedResponseSchema, result.response.status);
}

export async function uninstallCreation(
  creationId: string,
  expectedRevision: number,
  idempotencyKey: string
): Promise<OperationAcceptedResponse> {
  const result = await runTransport(() =>
    factoryApiClient.POST('/api/v1/app-factory/creations/{id}/uninstall', {
      params: { path: { id: creationId } },
      body: { expectedRevision, idempotencyKey },
    })
  );
  const raw = unwrapFactoryResult(result);
  return parseContract(raw, OperationAcceptedResponseSchema, result.response.status);
}

export async function fetchOperation(
  operationId: string,
  signal?: AbortSignal
): Promise<ReleaseOperation> {
  const result = await runTransport(() =>
    factoryApiClient.GET('/api/v1/app-factory/operations/{id}', {
      params: { path: { id: operationId } },
      signal,
    })
  );
  const raw = unwrapFactoryResult(result);
  return parseContract(raw, ReleaseOperationSchema, result.response.status);
}

function hasCustomDomainMessage(error: FactoryApiError): boolean {
  const trimmed = error.message.trim();
  return Boolean(trimmed) && trimmed !== defaultMessage(error.status);
}

/** Maps Browser API/network failures to concise product copy for inline notices. */
export function describeFactoryError(error: unknown): string {
  if (error instanceof FactoryApiError) {
    const code = error.code.toUpperCase();
    switch (error.status) {
      case 0:
        return '无法连接应用工厂服务，请稍后重试。';
      case 400:
        return error.message || '输入内容不符合要求，请检查后重试。';
      case 401:
        return '登录会话已失效，请从 InupediaOS 启动台重新打开应用工厂。';
      case 403:
        if (code.includes('CSRF') || code.includes('ORIGIN')) {
          return '写操作安全校验失败（CSRF/Origin）。请从启动台重新打开应用工厂后再试。';
        }
        return hasCustomDomainMessage(error)
          ? error.message
          : '当前账号无权执行此操作，请联系系统管理员。';
      case 404:
        return hasCustomDomainMessage(error) && code !== 'HTTP_404'
          ? error.message
          : '找不到对应的应用或任务，请刷新后重试。';
      case 409:
        if (code === 'REVISION_CONFLICT') {
          return '应用目录版本或操作状态已变化，请刷新后重试。';
        }
        return hasCustomDomainMessage(error)
          ? error.message
          : '应用目录版本或操作状态已变化，请刷新后重试。';
      case 410:
        return '预览已过期，请重新生成预览。';
      case 423:
        return '系统已锁定，请先在 InupediaOS 中解锁。';
      case 429:
        if (code === 'RATE_LIMITED') {
          return '操作过于频繁，请稍候再试。';
        }
        return hasCustomDomainMessage(error) ? error.message : '操作过于频繁，请稍候再试。';
      case 503:
        return hasCustomDomainMessage(error)
          ? error.message
          : '应用工厂服务暂时不可用，请稍后重试。';
      default:
        return error.message || defaultMessage(error.status);
    }
  }
  return error instanceof Error ? error.message : '操作失败，请稍后重试。';
}
