export interface ApiErrorBody {
  code?: string;
  message?: string;
  requestId?: string;
  fieldErrors?: Record<string, string[]>;
  [key: string]: unknown;
}

export interface ApiErrorEnvelope {
  error: ApiErrorBody;
  [key: string]: unknown;
}

export interface SwhiApiErrorInit {
  status: number;
  code: string;
  message: string;
  requestId?: string;
  fieldErrors?: Record<string, string[]>;
  details?: Record<string, unknown>;
  rawBody?: unknown;
  cause?: unknown;
}

export class SwhiApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;
  readonly fieldErrors?: Record<string, string[]>;
  readonly details?: Record<string, unknown>;
  readonly rawBody?: unknown;

  constructor(init: SwhiApiErrorInit) {
    super(init.message, init.cause !== undefined ? { cause: init.cause } : undefined);
    this.name = 'SwhiApiError';
    this.status = init.status;
    this.code = init.code;
    this.requestId = init.requestId;
    this.fieldErrors = init.fieldErrors;
    this.details = init.details;
    this.rawBody = init.rawBody;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseFieldErrors(value: unknown): Record<string, string[]> | undefined {
  if (!isRecord(value)) return undefined;
  const result: Record<string, string[]> = {};
  let hasAny = false;
  for (const [field, messages] of Object.entries(value)) {
    if (Array.isArray(messages)) {
      const normalized = messages.filter((item): item is string => typeof item === 'string');
      if (normalized.length > 0) {
        result[field] = normalized;
        hasAny = true;
      }
    }
  }
  return hasAny ? result : undefined;
}

function extractDetails(
  outer: Record<string, unknown>,
  inner?: Record<string, unknown>
): Record<string, unknown> | undefined {
  const details: Record<string, unknown> = {};
  let hasAny = false;

  for (const [key, value] of Object.entries(outer)) {
    if (key === 'error') continue;
    if (!inner && (key === 'code' || key === 'message' || key === 'requestId' || key === 'fieldErrors')) {
      continue;
    }
    details[key] = value;
    hasAny = true;
  }

  if (inner) {
    for (const [key, value] of Object.entries(inner)) {
      if (key === 'code' || key === 'message' || key === 'requestId' || key === 'fieldErrors') {
        continue;
      }
      if (!(key in details)) {
        details[key] = value;
        hasAny = true;
      }
    }
  }

  return hasAny ? details : undefined;
}

export interface ToSwhiApiErrorOptions {
  fallbackMessage?: string;
  networkMessage?: string;
}

export function toSwhiApiError(
  errorBody: unknown,
  response?: Response,
  options?: string | ToSwhiApiErrorOptions
): SwhiApiError {
  if (errorBody instanceof SwhiApiError) {
    return errorBody;
  }

  const normalizedOptions: ToSwhiApiErrorOptions =
    typeof options === 'string' ? { fallbackMessage: options } : (options ?? {});

  // Network-level or pre-response transport failure
  if (!response) {
    const causeMessage = errorBody instanceof Error && errorBody.message ? errorBody.message : undefined;
    return new SwhiApiError({
      status: 0,
      code: 'NETWORK_ERROR',
      message:
        normalizedOptions.networkMessage ??
        normalizedOptions.fallbackMessage ??
        causeMessage ??
        'Network request failed',
      rawBody: errorBody,
      cause: errorBody,
    });
  }

  const status = response.status;
  const defaultCode = `HTTP_${status}`;
  const headerRequestId = response.headers.get('x-request-id') ?? undefined;
  const defaultFallback =
    normalizedOptions.fallbackMessage ??
    (response.statusText ? `Request failed (${status} ${response.statusText})` : `Request failed with status ${status}`);

  if (isRecord(errorBody)) {
    const nested = isRecord(errorBody.error) ? errorBody.error : undefined;
    const source = nested ?? errorBody;

    const code =
      typeof source.code === 'string' && source.code.trim().length > 0
        ? source.code.trim()
        : defaultCode;
    const message =
      typeof source.message === 'string' && source.message.trim().length > 0
        ? source.message
        : defaultFallback;
    const requestId =
      typeof source.requestId === 'string' && source.requestId.trim().length > 0
        ? source.requestId.trim()
        : headerRequestId;
    const fieldErrors = parseFieldErrors(source.fieldErrors);
    const details = extractDetails(errorBody, nested);

    return new SwhiApiError({
      status,
      code,
      message,
      requestId,
      fieldErrors,
      details,
      rawBody: errorBody,
    });
  }

  if (typeof errorBody === 'string') {
    const trimmed = errorBody.trim();
    return new SwhiApiError({
      status,
      code: defaultCode,
      message: normalizedOptions.fallbackMessage ?? (trimmed.length > 0 ? trimmed : defaultFallback),
      requestId: headerRequestId,
      rawBody: errorBody,
    });
  }

  return new SwhiApiError({
    status,
    code: defaultCode,
    message: defaultFallback,
    requestId: headerRequestId,
    rawBody: errorBody,
  });
}

export type OpenApiFetchResult<TData, TError = unknown> =
  | { data: TData; error?: never; response: Response }
  | { data?: never; error: TError; response: Response };

export type ExtractFetchData<TResult> = TResult extends { data: infer TData; error?: never }
  ? TData
  : never;

export interface UnwrapApiResponseOptions<TCustomError extends Error = SwhiApiError> {
  fallbackMessage?: string | ((response: Response) => string);
  mapError?: (error: SwhiApiError, response: Response) => TCustomError;
}

export function unwrapApiResponse<
  TResult extends { data?: unknown; error?: unknown; response: Response },
  TCustomError extends Error = SwhiApiError,
>(
  result: TResult,
  options?: UnwrapApiResponseOptions<TCustomError>
): ExtractFetchData<TResult> {
  if (result.error !== undefined || !result.response.ok) {
    const fallbackMessage =
      typeof options?.fallbackMessage === 'function'
        ? options.fallbackMessage(result.response)
        : options?.fallbackMessage;
    const apiError = toSwhiApiError(result.error, result.response, { fallbackMessage });
    if (options?.mapError) {
      throw options.mapError(apiError, result.response);
    }
    throw apiError;
  }
  return result.data as ExtractFetchData<TResult>;
}
