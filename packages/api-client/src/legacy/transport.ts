import {
  createSwhiApiClient,
  type SwhiApiClient,
  type SwhiApiClientOptions,
} from '../core.js';
import type { CsrfTokenStore } from '../csrf.js';
import {
  SwhiApiError,
  toSwhiApiError,
  type UnwrapApiResponseOptions,
} from '../error.js';
import {
  createRuoYiQuerySerializer,
  unwrapRuoYiData,
  unwrapRuoYiEnvelope,
  unwrapRuoYiPage,
  type RuoYiPageData,
} from './ruoyi.js';

export type RuoYiHttpMethod = 'get' | 'post' | 'put' | 'delete' | 'patch' | 'head' | 'options';

export interface RuoYiCallOptions {
  /** Override network error message when fetch rejects. */
  networkMessage?: string;
  /** Override fallback error message when server returns an error without message. */
  fallbackMessage?: string | ((response: Response) => string);
  /** Optional AbortSignal for cancelling the request. */
  signal?: AbortSignal;
}

export interface RuoYiRequestInput {
  params?: {
    path?: Record<string, unknown>;
    query?: Record<string, unknown>;
    header?: Record<string, unknown>;
  };
  body?: unknown;
}

export interface RuoYiTransportOptions extends SwhiApiClientOptions {
  /** Default message when fetch rejects due to network/connectivity failure. */
  defaultNetworkMessage?: string;
  /** Default HTTP error fallback message builder when response body carries no message. */
  fallbackMessage?: (response: Response, defaultMessage?: string) => string;
  /** Optional error mapper applied to both HTTP/business errors and network errors. */
  mapError?: (error: SwhiApiError, response?: Response) => Error;
  /** When true (default), clears the bound CSRF token store whenever a final HTTP 401 error is thrown. */
  clearCsrfOnUnauthorized?: boolean;
}

export interface RuoYiTransport<Paths extends object = Record<string, never>> {
  /** Underlying openapi-fetch SWHI client (escape hatch). */
  readonly client: SwhiApiClient<Paths>;
  /** Shared in-memory CSRF token store. */
  readonly csrf: CsrfTokenStore;
  /** Base URL configured on this transport (without trailing slash). */
  readonly baseUrl: string;
  /** Executes a request expecting a RuoYi `{ code, msg, data }` envelope and returns `data`. */
  data<TData>(
    method: RuoYiHttpMethod,
    path: string,
    input?: RuoYiRequestInput,
    options?: RuoYiCallOptions
  ): Promise<TData | undefined>;
  /** Executes a request expecting a RuoYi `{ code, msg, data: TItem[] }` envelope and returns a normalized array. */
  list<TItem>(
    method: RuoYiHttpMethod,
    path: string,
    input?: RuoYiRequestInput,
    options?: RuoYiCallOptions
  ): Promise<TItem[]>;
  /** Executes a request expecting a RuoYi `{ code, msg, rows, total, current, size }` page envelope. */
  page<TRow>(
    method: RuoYiHttpMethod,
    path: string,
    input?: RuoYiRequestInput,
    options?: RuoYiCallOptions
  ): Promise<RuoYiPageData<TRow>>;
  /** Executes a request expecting a RuoYi `RVoid` / empty success response. */
  void(
    method: RuoYiHttpMethod,
    path: string,
    input?: RuoYiRequestInput,
    options?: RuoYiCallOptions
  ): Promise<void>;
  /** Executes a request expecting a binary `Blob` download. */
  blob(
    method: RuoYiHttpMethod,
    path: string,
    input?: RuoYiRequestInput,
    options?: RuoYiCallOptions
  ): Promise<Blob>;
}

interface RawFetchResult {
  data?: unknown;
  error?: unknown;
  response: Response;
}

type DynamicRequestFn = (
  method: RuoYiHttpMethod,
  url: string,
  init?: Record<string, unknown>
) => Promise<RawFetchResult>;

/**
 * Shared RuoYi HTTP transport powering all generated legacy enterprise SDKs.
 *
 * Centralizes:
 * - Same-origin cookies, CSRF token injection, and single-flight 401 re-authentication
 * - Spring MVC / RuoYi flat query serialization
 * - RuoYi `{ code, msg, data }` and `{ rows, total, current, size }` unwrapping
 * - Unified network error & HTTP/business error normalization
 */
export function createRuoYiTransport<Paths extends object = Record<string, never>>(
  options: RuoYiTransportOptions = {}
): RuoYiTransport<Paths> {
  const {
    defaultNetworkMessage = '无法连接到企业后端服务，请稍后重试。',
    fallbackMessage: defaultFallbackBuilder,
    mapError: customMapError,
    clearCsrfOnUnauthorized = true,
    ...clientOptions
  } = options;

  const client = createSwhiApiClient<Paths>({
    querySerializer: createRuoYiQuerySerializer(),
    ...clientOptions,
  });

  const baseUrl = (clientOptions.baseUrl ?? '').replace(/\/+$/, '');
  const rawRequest = client.request as unknown as DynamicRequestFn;

  function applyErrorPolicy(apiError: SwhiApiError, response?: Response): Error {
    if (clearCsrfOnUnauthorized && apiError.status === 401) {
      client.csrf.clear();
    }
    return customMapError ? customMapError(apiError, response) : apiError;
  }

  function buildUnwrapOptions(callOptions?: RuoYiCallOptions): UnwrapApiResponseOptions<Error> {
    const callFallback = callOptions?.fallbackMessage;
    let fallbackMessage: UnwrapApiResponseOptions<Error>['fallbackMessage'];
    if (typeof callFallback === 'function') {
      fallbackMessage = callFallback;
    } else if (typeof callFallback === 'string') {
      fallbackMessage = defaultFallbackBuilder
        ? (res) => defaultFallbackBuilder(res, callFallback)
        : callFallback;
    } else if (defaultFallbackBuilder) {
      fallbackMessage = (res) => defaultFallbackBuilder(res);
    }

    return {
      ...(fallbackMessage !== undefined ? { fallbackMessage } : {}),
      mapError: (err, response) => applyErrorPolicy(err, response),
    };
  }

  async function executeRaw(
    method: RuoYiHttpMethod,
    path: string,
    input?: RuoYiRequestInput,
    callOptions?: RuoYiCallOptions,
    extraInit?: Record<string, unknown>
  ): Promise<RawFetchResult> {
    const init: Record<string, unknown> = { ...extraInit };
    if (input?.params !== undefined) {
      init.params = input.params;
    }
    if (input?.body !== undefined) {
      init.body = input.body;
    }
    if (callOptions?.signal !== undefined) {
      init.signal = callOptions.signal;
    }

    try {
      return await rawRequest(method, path, init);
    } catch (error) {
      const apiError = toSwhiApiError(error, undefined, {
        networkMessage: callOptions?.networkMessage ?? defaultNetworkMessage,
      });
      throw applyErrorPolicy(apiError);
    }
  }

  return {
    client,
    csrf: client.csrf,
    baseUrl,

    async data<TData>(
      method: RuoYiHttpMethod,
      path: string,
      input?: RuoYiRequestInput,
      callOptions?: RuoYiCallOptions
    ): Promise<TData | undefined> {
      const result = await executeRaw(method, path, input, callOptions);
      return unwrapRuoYiData(result, buildUnwrapOptions(callOptions)) as TData | undefined;
    },

    async list<TItem>(
      method: RuoYiHttpMethod,
      path: string,
      input?: RuoYiRequestInput,
      callOptions?: RuoYiCallOptions
    ): Promise<TItem[]> {
      const result = await executeRaw(method, path, input, callOptions);
      const unwrapped = unwrapRuoYiData(result, buildUnwrapOptions(callOptions));
      return Array.isArray(unwrapped) ? (unwrapped as TItem[]) : [];
    },

    async page<TRow>(
      method: RuoYiHttpMethod,
      path: string,
      input?: RuoYiRequestInput,
      callOptions?: RuoYiCallOptions
    ): Promise<RuoYiPageData<TRow>> {
      const result = await executeRaw(method, path, input, callOptions);
      return unwrapRuoYiPage(result, buildUnwrapOptions(callOptions)) as RuoYiPageData<TRow>;
    },

    async void(
      method: RuoYiHttpMethod,
      path: string,
      input?: RuoYiRequestInput,
      callOptions?: RuoYiCallOptions
    ): Promise<void> {
      const result = await executeRaw(method, path, input, callOptions);
      unwrapRuoYiEnvelope(result, buildUnwrapOptions(callOptions));
    },

    async blob(
      method: RuoYiHttpMethod,
      path: string,
      input?: RuoYiRequestInput,
      callOptions?: RuoYiCallOptions
    ): Promise<Blob> {
      const result = await executeRaw(method, path, input, callOptions, { parseAs: 'blob' });
      if (result.error !== undefined || !result.response.ok || !(result.data instanceof Blob)) {
        const unwrapOpts = buildUnwrapOptions(callOptions);
        const resolvedFallback =
          typeof unwrapOpts.fallbackMessage === 'function'
            ? unwrapOpts.fallbackMessage(result.response)
            : unwrapOpts.fallbackMessage;
        const apiError = toSwhiApiError(result.error, result.response, {
          fallbackMessage: resolvedFallback ?? '文件下载失败，请重试。',
        });
        throw applyErrorPolicy(apiError, result.response);
      }
      return result.data;
    },
  };
}
