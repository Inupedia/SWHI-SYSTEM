import {
  createSwhiApiClient,
  type SwhiApiClient,
  type SwhiApiClientOptions,
} from './core.js';
import type { CsrfTokenStore } from './csrf.js';
import {
  SwhiApiError,
  toSwhiApiError,
  unwrapApiResponse,
  type UnwrapApiResponseOptions,
} from './error.js';

export type SwhiHttpMethod = 'get' | 'post' | 'put' | 'delete' | 'patch' | 'head' | 'options';

export interface SwhiCallOptions {
  /** Optional AbortSignal for request cancellation. */
  signal?: AbortSignal;
  /** Override network failure message when fetch rejects. */
  networkMessage?: string;
  /** Override HTTP fallback error message when response body omits message. */
  fallbackMessage?: string | ((response: Response) => string);
  /** Passed through to `mapError` so auth-lifecycle endpoints can suppress global 401/423 hooks. */
  suppressAuthHook?: boolean;
}

export interface SwhiRequestInput {
  params?: {
    path?: Record<string, unknown>;
    query?: Record<string, unknown>;
    header?: Record<string, unknown>;
  };
  body?: unknown;
}

export interface SwhiTransportOptions extends SwhiApiClientOptions {
  /** Default network error message when fetch rejects. */
  defaultNetworkMessage?: string;
  /** Default HTTP error fallback message builder. */
  fallbackMessage?: (response: Response, defaultMessage?: string) => string;
  /** Optional error mapper applied to HTTP and network errors. */
  mapError?: (error: SwhiApiError, response: Response | undefined, callOptions?: SwhiCallOptions) => Error;
  /** When true (default), clears the bound CSRF store whenever a final 401 error occurs. */
  clearCsrfOnUnauthorized?: boolean;
}

export interface SwhiTransport<Paths extends object = Record<string, never>> {
  /** Underlying openapi-fetch SWHI client (escape hatch). */
  readonly client: SwhiApiClient<Paths>;
  /** Shared in-memory CSRF token store. */
  readonly csrf: CsrfTokenStore;
  /** Configured base URL (without trailing slash). */
  readonly baseUrl: string;
  /** Executes a REST JSON request and unwraps the 2xx response payload. */
  request<TData>(
    method: SwhiHttpMethod,
    path: string,
    input?: SwhiRequestInput,
    options?: SwhiCallOptions
  ): Promise<TData>;
}

interface RawFetchResult {
  data?: unknown;
  error?: unknown;
  response: Response;
}

type DynamicRequestFn = (
  method: SwhiHttpMethod,
  url: string,
  init?: Record<string, unknown>
) => Promise<RawFetchResult>;

/**
 * Shared REST HTTP transport powering generated SWHI native OpenAPI SDKs
 * (such as `createPlatformSdk`).
 */
export function createSwhiTransport<Paths extends object = Record<string, never>>(
  options: SwhiTransportOptions = {}
): SwhiTransport<Paths> {
  const {
    defaultNetworkMessage = '无法连接到平台服务，请稍后重试。',
    fallbackMessage: defaultFallbackBuilder,
    mapError: customMapError,
    clearCsrfOnUnauthorized = true,
    ...clientOptions
  } = options;

  const client = createSwhiApiClient<Paths>(clientOptions);
  const baseUrl = (clientOptions.baseUrl ?? '').replace(/\/+$/, '');
  const rawRequest = client.request as unknown as DynamicRequestFn;

  function applyErrorPolicy(
    apiError: SwhiApiError,
    response: Response | undefined,
    callOptions?: SwhiCallOptions
  ): Error {
    if (clearCsrfOnUnauthorized && apiError.status === 401) {
      client.csrf.clear();
    }
    return customMapError ? customMapError(apiError, response, callOptions) : apiError;
  }

  function buildUnwrapOptions(callOptions?: SwhiCallOptions): UnwrapApiResponseOptions<Error> {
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
      mapError: (err, response) => applyErrorPolicy(err, response, callOptions),
    };
  }

  return {
    client,
    csrf: client.csrf,
    baseUrl,

    async request<TData>(
      method: SwhiHttpMethod,
      path: string,
      input?: SwhiRequestInput,
      callOptions?: SwhiCallOptions
    ): Promise<TData> {
      const init: Record<string, unknown> = {};
      if (input?.params !== undefined) {
        init.params = input.params;
      }
      if (input?.body !== undefined) {
        init.body = input.body;
      }
      if (callOptions?.signal !== undefined) {
        init.signal = callOptions.signal;
      }

      let result: RawFetchResult;
      try {
        result = await rawRequest(method, path, init);
      } catch (error) {
        const apiError = toSwhiApiError(error, undefined, {
          networkMessage: callOptions?.networkMessage ?? defaultNetworkMessage,
        });
        throw applyErrorPolicy(apiError, undefined, callOptions);
      }

      return unwrapApiResponse(result, buildUnwrapOptions(callOptions)) as TData;
    },
  };
}
