export {
  createSwhiApiClient,
  type SwhiApiClient,
  type SwhiApiClientOptions,
} from './core.js';

export {
  createCsrfMiddleware,
  createCsrfTokenStore,
  DEFAULT_CSRF_HEADER_NAME,
  MUTATING_HTTP_METHODS,
  type CsrfMiddlewareOptions,
  type CsrfTokenStore,
} from './csrf.js';

export {
  SwhiApiError,
  toSwhiApiError,
  unwrapApiResponse,
  type ApiErrorBody,
  type ApiErrorEnvelope,
  type ExtractFetchData,
  type OpenApiFetchResult,
  type SwhiApiErrorInit,
  type ToSwhiApiErrorOptions,
  type UnwrapApiResponseOptions,
} from './error.js';

export {
  createReauthMiddleware,
  defaultShouldSkipReauth,
  type ReauthMiddlewareOptions,
} from './reauth.js';

export type { Client, ClientOptions, Middleware } from 'openapi-fetch';
