import {
  SwhiApiError,
  unwrapApiResponse,
  type ExtractFetchData,
  type UnwrapApiResponseOptions,
} from '../error.js';

export const RUOYI_SUCCESS_CODE = 200;

export interface RuoYiEnvelope<TData = unknown> {
  code?: number;
  msg?: string;
  data?: TData;
}

export interface RuoYiPageEnvelope<TRow = unknown> {
  code?: number;
  msg?: string;
  rows?: TRow[];
  total?: number;
  current?: number;
  size?: number;
}

export interface RuoYiPageData<TRow = unknown> {
  rows: TRow[];
  total: number;
  current: number;
  size: number;
}

export interface RuoYiCondition {
  field?: string;
  operator?: string;
  value?: Record<string, never>;
}

export interface RuoYiPageQueryInput {
  pageNum?: number;
  pageSize?: number;
  sortField?: string;
  sortType?: string;
  conditions?: RuoYiCondition[];
}

export interface RuoYiPageQueryBody {
  pageNum: number;
  pageSize: number;
  sortField: string;
  sortType: string;
  conditions?: RuoYiCondition[];
}

export type ExtractRuoYiData<TResult> =
  ExtractFetchData<TResult> extends { data?: infer TData } ? TData : never;

export type ExtractRuoYiRow<TResult> =
  ExtractFetchData<TResult> extends { rows?: ReadonlyArray<infer TRow> } ? TRow : never;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mapRuoYiClientBusinessCode(upstreamCode: number): { status: number; code: string } {
  if (upstreamCode === 401) {
    return { status: 401, code: 'UPSTREAM_UNAUTHORIZED' };
  }
  if (upstreamCode === 403) {
    return { status: 403, code: 'UPSTREAM_FORBIDDEN' };
  }
  if (upstreamCode === 423) {
    return { status: 423, code: 'SESSION_LOCKED' };
  }
  if (upstreamCode >= 400 && upstreamCode <= 499) {
    return { status: upstreamCode, code: 'UPSTREAM_BUSINESS_ERROR' };
  }
  return { status: 502, code: 'UPSTREAM_BUSINESS_ERROR' };
}

/**
 * Unwraps a legacy RuoYi response envelope after HTTP-level validation via `unwrapApiResponse`.
 *
 * Production BFF translates RuoYi `HTTP 200 + code !== 200` into non-200 HTTP + SWHI error envelopes,
 * and this helper also guards defensively if a non-200 RuoYi `code` ever arrives in a 200 payload.
 */
export function unwrapRuoYiEnvelope<
  TResult extends { data?: unknown; error?: unknown; response: Response },
  TCustomError extends Error = SwhiApiError,
>(
  result: TResult,
  options?: UnwrapApiResponseOptions<TCustomError>
): ExtractFetchData<TResult> {
  const payload = unwrapApiResponse(result, options);

  if (isPlainRecord(payload) && typeof payload.code === 'number' && payload.code !== RUOYI_SUCCESS_CODE) {
    const mapped = mapRuoYiClientBusinessCode(payload.code);
    const fallbackMessage =
      typeof options?.fallbackMessage === 'function'
        ? options.fallbackMessage(result.response)
        : options?.fallbackMessage;
    const message =
      typeof payload.msg === 'string' && payload.msg.trim().length > 0
        ? payload.msg.trim()
        : (fallbackMessage ?? `Enterprise upstream returned business code ${payload.code}`);
    const requestId = result.response.headers.get('x-request-id') ?? undefined;
    const apiError = new SwhiApiError({
      status: mapped.status,
      code: mapped.code,
      message,
      requestId,
      details: { upstreamCode: payload.code },
      rawBody: payload,
    });
    if (options?.mapError) {
      throw options.mapError(apiError, result.response);
    }
    throw apiError;
  }

  return payload;
}

/**
 * Unwraps a standard RuoYi `{ code, msg, data }` response and returns `data`.
 */
export function unwrapRuoYiData<
  TResult extends { data?: unknown; error?: unknown; response: Response },
  TCustomError extends Error = SwhiApiError,
>(
  result: TResult,
  options?: UnwrapApiResponseOptions<TCustomError>
): ExtractRuoYiData<TResult> {
  const envelope = unwrapRuoYiEnvelope(result, options) as RuoYiEnvelope<ExtractRuoYiData<TResult>>;
  return (envelope?.data ?? undefined) as ExtractRuoYiData<TResult>;
}

/**
 * Unwraps a RuoYi paginated `{ code, msg, rows, total, current, size }` response
 * into a normalized `{ rows, total, current, size }` object.
 */
export function unwrapRuoYiPage<
  TResult extends { data?: unknown; error?: unknown; response: Response },
  TCustomError extends Error = SwhiApiError,
>(
  result: TResult,
  options?: UnwrapApiResponseOptions<TCustomError>
): RuoYiPageData<ExtractRuoYiRow<TResult>> {
  const envelope = unwrapRuoYiEnvelope(result, options) as RuoYiPageEnvelope<ExtractRuoYiRow<TResult>>;
  const rows = Array.isArray(envelope?.rows) ? envelope.rows : [];
  const total = typeof envelope?.total === 'number' && Number.isFinite(envelope.total) ? envelope.total : rows.length;
  const current =
    typeof envelope?.current === 'number' && Number.isFinite(envelope.current) && envelope.current >= 1
      ? envelope.current
      : 1;
  const size =
    typeof envelope?.size === 'number' && Number.isFinite(envelope.size) && envelope.size >= 0
      ? envelope.size
      : rows.length;

  return {
    rows,
    total,
    current,
    size,
  };
}

/**
 * Constructs a typed RuoYi `ConditionBo` entry for `PageQueryBo` / `QueryBo`.
 * Keeps Snowflake 64-bit string IDs strictly as decimal strings without numeric coercion.
 */
export function createRuoYiCondition(
  field: string,
  operator: string,
  value: string | number | boolean | readonly string[]
): RuoYiCondition {
  return {
    field,
    operator,
    value: value as unknown as Record<string, never>,
  };
}

/**
 * Constructs a standard RuoYi `PageQueryBo` request payload with safe defaults.
 */
export function createRuoYiPageQuery(input: RuoYiPageQueryInput = {}): RuoYiPageQueryBody {
  const pageNum = typeof input.pageNum === 'number' && input.pageNum >= 1 ? Math.floor(input.pageNum) : 1;
  const pageSize = typeof input.pageSize === 'number' && input.pageSize >= 1 ? Math.floor(input.pageSize) : 20;
  const sortField = input.sortField?.trim() || 'createTime';
  const sortType = input.sortType?.trim() || 'desc';
  const body: RuoYiPageQueryBody = {
    pageNum,
    pageSize,
    sortField,
    sortType,
  };
  if (input.conditions && input.conditions.length > 0) {
    body.conditions = input.conditions;
  }
  return body;
}

function appendQueryValue(search: URLSearchParams, key: string, value: unknown): void {
  if (value === undefined || value === null) return;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    search.append(key, String(value));
    return;
  }
  if (Array.isArray(value)) {
    const primitives = value.filter(
      (item): item is string | number | boolean =>
        typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean'
    );
    if (primitives.length > 0) {
      search.append(key, primitives.map(String).join(','));
    }
  }
}

/**
 * Spring MVC / RuoYi-compatible flat query serializer for OpenAPI GET operations whose specs
 * group query parameters under POJO names (e.g. `user`, `pageQuery`, `bo`, `dept`).
 *
 * Example: `{ user: { deptId: '100' }, pageQuery: { pageNum: 1, pageSize: 20 } }`
 * serializes to `deptId=100&pageNum=1&pageSize=20`.
 */
export function createRuoYiQuerySerializer(): (queryParams: Record<string, unknown>) => string {
  return function ruoyiQuerySerializer(queryParams: Record<string, unknown>): string {
    const search = new URLSearchParams();
    if (!queryParams || typeof queryParams !== 'object') {
      return '';
    }
    for (const [key, value] of Object.entries(queryParams)) {
      if (value === undefined || value === null) continue;
      if (isPlainRecord(value)) {
        for (const [nestedKey, nestedValue] of Object.entries(value)) {
          appendQueryValue(search, nestedKey, nestedValue);
        }
      } else {
        appendQueryValue(search, key, value);
      }
    }
    return search.toString();
  };
}

/**
 * Returns `true` when the error indicates enterprise upstream mode is disabled or unconfigured
 * (`503 UPSTREAM_NOT_CONFIGURED` / `503 UPSTREAM_TOKEN_BRIDGE_UNAVAILABLE` / `409 ENTERPRISE_AUTH_NOT_ENABLED`).
 */
export function isEnterpriseUpstreamUnavailableError(error: unknown): boolean {
  if (!(error instanceof SwhiApiError)) return false;
  if (
    error.status === 503 &&
    (error.code === 'UPSTREAM_NOT_CONFIGURED' ||
      error.code === 'UPSTREAM_TOKEN_BRIDGE_UNAVAILABLE' ||
      error.code === 'HTTP_503')
  ) {
    return true;
  }
  if (error.status === 409 && error.code === 'ENTERPRISE_AUTH_NOT_ENABLED') {
    return true;
  }
  return false;
}

/**
 * Returns `true` when the error indicates the platform session is currently locked (`423 SESSION_LOCKED`).
 */
export function isEnterpriseSessionLockedError(error: unknown): boolean {
  if (!(error instanceof SwhiApiError)) return false;
  return error.status === 423 || error.code === 'SESSION_LOCKED';
}

/**
 * Returns `true` when the error indicates the enterprise or platform session is unauthorized (`401`).
 */
export function isEnterpriseUnauthorizedError(error: unknown): boolean {
  if (!(error instanceof SwhiApiError)) return false;
  return error.status === 401;
}
