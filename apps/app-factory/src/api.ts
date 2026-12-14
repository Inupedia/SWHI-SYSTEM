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
  type SaveBudgetSettings,
  type SaveModelSettings,
  type OperationAcceptedResponse,
  type PreviewResponse,
  type ResumeJobRequest,
  type ReleaseOperation,
  type SessionResponse,
  type VersionAcceptance,
} from '@swhi/app-factory-contracts';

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

export interface FactoryRequestSpec {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
}

export class FactoryApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'FactoryApiError';
    this.status = status;
    this.code = code;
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
}

let csrfToken = '';
let reauthHandler: (() => Promise<boolean>) | null = null;
let reauthPromise: Promise<boolean> | null = null;
let authIssueHandler: ((issue: 'unauthorized' | 'locked') => void) | null = null;

export function setFactoryCsrfToken(token: string | null | undefined): void {
  csrfToken = token ?? '';
}

export function setFactoryReauthHandler(handler: (() => Promise<boolean>) | null): void {
  reauthHandler = handler;
}

export function setFactoryAuthIssueHandler(
  handler: ((issue: 'unauthorized' | 'locked') => void) | null
): void {
  authIssueHandler = handler;
}

function isMutation(method: string): boolean {
  return method !== 'GET' && method !== 'HEAD';
}

/**
 * Builds the fetch options used by every Factory Browser API call.
 * CSRF is only attached to mutations and cookies are always included.
 */
export function buildRequestInit(spec: FactoryRequestSpec, token: string): RequestInit {
  const method = spec.method ?? 'GET';
  const headers: Record<string, string> = {};
  let body: string | undefined;
  if (spec.body !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(spec.body);
  }
  if (isMutation(method) && token) {
    headers['x-csrf-token'] = token;
  }
  return {
    method,
    credentials: 'include',
    headers,
    body,
    signal: spec.signal,
  };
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

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
}

function readNonNegativeInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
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

async function parseError(response: Response): Promise<FactoryApiError> {
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  const record = asRecord(body);
  const errorRecord = asRecord(record?.error);
  const code = typeof errorRecord?.code === 'string' ? errorRecord.code : `HTTP_${response.status}`;
  const message =
    typeof errorRecord?.message === 'string' && errorRecord.message.trim()
      ? errorRecord.message
      : defaultMessage(response.status);
  return new FactoryApiError(response.status, code, message);
}

async function send(path: string, spec: FactoryRequestSpec): Promise<Response> {
  try {
    return await fetch(path, buildRequestInit(spec, csrfToken));
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw new FactoryApiError(
      0,
      'NETWORK_ERROR',
      '无法连接应用工厂服务，请确认 Factory BFF 已启动后重试。'
    );
  }
}

async function recoverSession(): Promise<boolean> {
  if (!reauthHandler) return false;
  if (!reauthPromise) {
    reauthPromise = reauthHandler().finally(() => {
      reauthPromise = null;
    });
  }
  return reauthPromise;
}

async function requestRaw(
  path: string,
  spec: FactoryRequestSpec,
  allowReauth = true
): Promise<Response> {
  const response = await send(path, spec);

  if (response.status === 423) {
    authIssueHandler?.('locked');
    throw await parseError(response);
  }

  if (response.status === 401) {
    if (allowReauth && reauthHandler) {
      const recovered = await recoverSession();
      if (recovered) {
        const retried = await send(path, spec);
        if (retried.status === 423) {
          authIssueHandler?.('locked');
          throw await parseError(retried);
        }
        if (retried.status === 401) {
          authIssueHandler?.('unauthorized');
          throw await parseError(retried);
        }
        if (!retried.ok) throw await parseError(retried);
        return retried;
      }
    }
    authIssueHandler?.('unauthorized');
    throw await parseError(response);
  }

  if (!response.ok) throw await parseError(response);
  return response;
}

interface ParseSchema<T> {
  parse(value: unknown): T;
}

async function parseResponse<T>(
  response: Response,
  schema: ParseSchema<T>
): Promise<{ data: T; raw: unknown }> {
  let raw: unknown = null;
  let jsonFailed = false;
  try {
    raw = await response.json();
  } catch {
    raw = null;
    jsonFailed = true;
  }
  if (jsonFailed) {
    throw new FactoryApiError(
      response.status,
      'INVALID_RESPONSE',
      '应用工厂接口返回了非 JSON 内容，请确认后端 factory-api 服务已启动并正常代理。'
    );
  }
  try {
    return { data: schema.parse(raw), raw };
  } catch (caught) {
    console.warn('[app-factory] API response schema mismatch:', caught);
    throw new FactoryApiError(
      response.status,
      'INVALID_RESPONSE',
      '应用工厂服务返回的数据格式与当前前端版本不匹配，请重启并同步升级后端 factory-api 服务后重试。'
    );
  }
}

function rememberSession(session: SessionResponse): SessionResponse {
  if (session.csrfToken) csrfToken = session.csrfToken;
  return session;
}

function findExpectedRevision(record: Record<string, unknown> | null): number | null {
  if (!record) return null;
  const direct =
    readNonNegativeInt(record.expectedRevision) ?? readNonNegativeInt(record.catalogRevision);
  if (direct !== null) return direct;

  const latestVersion = asRecord(record.latestVersion);
  const fromLatest =
    readNonNegativeInt(latestVersion?.catalogRevision) ?? readNonNegativeInt(latestVersion?.expectedRevision);
  if (fromLatest !== null) return fromLatest;

  const versions = Array.isArray(record.versions) ? record.versions : [];
  for (const version of versions) {
    const fromVersion = readNonNegativeInt(asRecord(version)?.catalogRevision);
    if (fromVersion !== null) return fromVersion;
  }
  return null;
}

export async function fetchFactorySession(signal?: AbortSignal): Promise<SessionResponse | null> {
  const response = await send('/api/v1/app-factory/session', { method: 'GET', signal });
  if (response.status === 401) return null;
  if (response.status === 423) {
    authIssueHandler?.('locked');
    throw await parseError(response);
  }
  if (!response.ok) throw await parseError(response);
  const { data } = await parseResponse(response, SessionResponseSchema);
  return rememberSession(data);
}

export async function fetchModelSettings(signal?: AbortSignal): Promise<ModelSettingsResponse> {
  const response = await requestRaw('/api/v1/app-factory/model-settings', { signal });
  return (await parseResponse(response, ModelSettingsResponseSchema)).data;
}

export async function discoverProviderModels(
  body: DiscoverModelsRequest,
  signal?: AbortSignal
): Promise<DiscoverModelsResponse> {
  const response = await requestRaw('/api/v1/app-factory/model-settings/models', {
    method: 'POST',
    body,
    signal,
  });
  return (await parseResponse(response, DiscoverModelsResponseSchema)).data;
}

export async function saveModelSettings(
  body: SaveModelSettings,
  signal?: AbortSignal
): Promise<ModelSettingsResponse> {
  const response = await requestRaw('/api/v1/app-factory/model-settings', {
    method: 'POST',
    body,
    signal,
  });
  return (await parseResponse(response, ModelSettingsResponseSchema)).data;
}

export async function fetchBudgetSettings(signal?: AbortSignal): Promise<BudgetSettingsResponse> {
  const response = await requestRaw('/api/v1/app-factory/budget-settings', { signal });
  return (await parseResponse(response, BudgetSettingsResponseSchema)).data;
}

export async function saveBudgetSettings(
  body: SaveBudgetSettings,
  signal?: AbortSignal
): Promise<BudgetSettingsResponse> {
  const response = await requestRaw('/api/v1/app-factory/budget-settings', {
    method: 'POST',
    body,
    signal,
  });
  return (await parseResponse(response, BudgetSettingsResponseSchema)).data;
}

export async function exchangeFactoryTicket(ticket: string): Promise<SessionResponse> {
  // A new launch ticket establishes a fresh session; do not leak a stale CSRF token.
  csrfToken = '';
  const response = await send('/api/v1/app-factory/auth/exchange', {
    method: 'POST',
    body: { ticket },
  });
  if (response.status === 423) authIssueHandler?.('locked');
  if (!response.ok) throw await parseError(response);
  const { data } = await parseResponse(response, SessionResponseSchema);
  return rememberSession(data);
}

export async function logoutFactorySession(): Promise<void> {
  try {
    await send('/api/v1/app-factory/auth/logout', { method: 'POST' });
  } catch {
    // Best-effort clear before exchanging a fresh launch ticket for another user.
  } finally {
    csrfToken = '';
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
  const query = new URLSearchParams();
  query.set('limit', String(options.limit ?? 30));
  if (options.cursor) query.set('cursor', options.cursor);
  const response = await requestRaw(`/api/v1/app-factory/creations?${query.toString()}`, {
    method: 'GET',
    signal: options.signal,
  });
  const { data } = await parseResponse(response, ListCreationsResponseSchema);
  return data;
}

export async function createCreation(
  requirement: string,
  idempotencyKey: string
): Promise<CreateCreationResponse> {
  const response = await requestRaw('/api/v1/app-factory/creations', {
    method: 'POST',
    body: { requirement, idempotencyKey },
  });
  const { data } = await parseResponse(response, CreateCreationResponseSchema);
  return data;
}

export async function createRefinement(
  creationId: string,
  feedback: string,
  baseVersionId: string,
  idempotencyKey: string
): Promise<{ jobId: string }> {
  const response = await requestRaw(
    `/api/v1/app-factory/creations/${encodeURIComponent(creationId)}/refinements`,
    {
      method: 'POST',
      body: { feedback, baseVersionId, idempotencyKey },
    }
  );
  const raw = (await response.json().catch(() => null)) as { jobId?: unknown } | null;
  if (!raw || typeof raw.jobId !== 'string' || raw.jobId.length < 8) {
    throw new FactoryApiError(502, 'INVALID_RESPONSE', '应用工厂返回了无法识别的修改任务。');
  }
  return { jobId: raw.jobId };
}

export async function renameCreation(
  creationId: string,
  title: string
): Promise<{ id: string; title: string; updatedAt: string }> {
  const response = await requestRaw(
    `/api/v1/app-factory/creations/${encodeURIComponent(creationId)}`,
    { method: 'PATCH', body: { title } }
  );
  const raw = (await response.json().catch(() => null)) as
    | { id?: unknown; title?: unknown; updatedAt?: unknown }
    | null;
  if (!raw || typeof raw.id !== 'string' || typeof raw.title !== 'string') {
    throw new FactoryApiError(502, 'INVALID_RESPONSE', '应用工厂返回了无法识别的重命名结果。');
  }
  return {
    id: raw.id,
    title: raw.title,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
  };
}

export async function deleteCreation(creationId: string): Promise<{ deleted: true }> {
  await requestRaw(`/api/v1/app-factory/creations/${encodeURIComponent(creationId)}`, {
    method: 'DELETE',
  });
  return { deleted: true };
}

export async function fetchCreation(
  creationId: string,
  signal?: AbortSignal
): Promise<FactoryCreationDetail> {
  const response = await requestRaw(
    `/api/v1/app-factory/creations/${encodeURIComponent(creationId)}`,
    { method: 'GET', signal }
  );
  const { data, raw } = await parseResponse(response, CreationDetailSchema);
  return {
    ...data,
    expectedRevision: findExpectedRevision(asRecord(raw)),
  };
}

export async function fetchJob(jobId: string, signal?: AbortSignal): Promise<FactoryJobSnapshot> {
  const response = await requestRaw(`/api/v1/app-factory/jobs/${encodeURIComponent(jobId)}`, {
    method: 'GET',
    signal,
  });
  const { data, raw } = await parseResponse(response, JobSnapshotSchema);
  const preview = asRecord(asRecord(raw)?.preview);
  const previewExpiresAt =
    data.preview.expiresAt ??
    (typeof preview?.expiresAt === 'string' && preview.expiresAt ? preview.expiresAt : null);
  return { ...data, previewExpiresAt };
}

export async function fetchVersionAcceptance(
  creationId: string,
  versionId: string,
  signal?: AbortSignal
): Promise<VersionAcceptance> {
  const response = await requestRaw(
    `/api/v1/app-factory/creations/${encodeURIComponent(creationId)}/versions/${encodeURIComponent(versionId)}/acceptance`,
    { signal }
  );
  return (await parseResponse(response, VersionAcceptanceSchema)).data;
}

export const DEFAULT_JOB_EVENT_PAGE_LIMIT = 200;

export async function fetchJobEvents(
  jobId: string,
  after: number,
  signal?: AbortSignal,
  limit: number = DEFAULT_JOB_EVENT_PAGE_LIMIT
): Promise<JobEventPage> {
  const query = new URLSearchParams({ after: String(after), limit: String(limit) });
  const response = await requestRaw(
    `/api/v1/app-factory/jobs/${encodeURIComponent(jobId)}/events?${query.toString()}`,
    { method: 'GET', signal }
  );
  const { data } = await parseResponse(response, JobEventPageSchema);
  return data;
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
  const response = await requestRaw(
    `/api/v1/app-factory/jobs/${encodeURIComponent(jobId)}/preview`,
    { method: 'POST', body: versionId ? { versionId } : {}, signal }
  );
  const { data } = await parseResponse(response, PreviewResponseSchema);
  return data;
}

export async function resumeJob(jobId: string, options?: ResumeJobRequest): Promise<void> {
  await requestRaw(`/api/v1/app-factory/jobs/${encodeURIComponent(jobId)}/resume`, {
    method: 'POST',
    body: options ?? {},
  });
}

export async function cancelJob(
  jobId: string,
  idempotencyKey: string
): Promise<CancelJobResponse> {
  const response = await requestRaw(`/api/v1/app-factory/jobs/${encodeURIComponent(jobId)}/cancel`, {
    method: 'POST',
    body: { idempotencyKey },
  });
  const { data } = await parseResponse(response, CancelJobResponseSchema);
  return data;
}

export async function installRelease(
  creationId: string,
  version: string,
  expectedRevision: number,
  idempotencyKey: string
): Promise<OperationAcceptedResponse> {
  const response = await requestRaw(
    `/api/v1/app-factory/creations/${encodeURIComponent(creationId)}/releases/${encodeURIComponent(version)}/install`,
    { method: 'POST', body: { expectedRevision, idempotencyKey } }
  );
  const { data } = await parseResponse(response, OperationAcceptedResponseSchema);
  return data;
}

export async function rollbackRelease(
  creationId: string,
  versionId: string,
  expectedRevision: number,
  idempotencyKey: string
): Promise<OperationAcceptedResponse> {
  const response = await requestRaw(
    `/api/v1/app-factory/creations/${encodeURIComponent(creationId)}/rollback`,
    { method: 'POST', body: { versionId, expectedRevision, idempotencyKey } }
  );
  const { data } = await parseResponse(response, OperationAcceptedResponseSchema);
  return data;
}

export async function uninstallCreation(
  creationId: string,
  expectedRevision: number,
  idempotencyKey: string
): Promise<OperationAcceptedResponse> {
  const response = await requestRaw(
    `/api/v1/app-factory/creations/${encodeURIComponent(creationId)}/uninstall`,
    { method: 'POST', body: { expectedRevision, idempotencyKey } }
  );
  const { data } = await parseResponse(response, OperationAcceptedResponseSchema);
  return data;
}

export async function fetchOperation(
  operationId: string,
  signal?: AbortSignal
): Promise<ReleaseOperation> {
  const response = await requestRaw(
    `/api/v1/app-factory/operations/${encodeURIComponent(operationId)}`,
    { method: 'GET', signal }
  );
  const { data } = await parseResponse(response, ReleaseOperationSchema);
  return data;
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
