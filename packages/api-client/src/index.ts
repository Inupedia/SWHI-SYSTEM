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
  createSingleFlightReauth,
  defaultShouldSkipReauth,
  type ReauthMiddlewareOptions,
} from './reauth.js';

export {
  createRuoYiCondition,
  createRuoYiPageQuery,
  createRuoYiQuerySerializer,
  isEnterpriseSessionLockedError,
  isEnterpriseUnauthorizedError,
  isEnterpriseUpstreamUnavailableError,
  RUOYI_SUCCESS_CODE,
  unwrapRuoYiData,
  unwrapRuoYiEnvelope,
  unwrapRuoYiPage,
  type ExtractRuoYiData,
  type ExtractRuoYiRow,
  type RuoYiCondition,
  type RuoYiEnvelope,
  type RuoYiPageData,
  type RuoYiPageEnvelope,
  type RuoYiPageQueryBody,
  type RuoYiPageQueryInput,
} from './legacy/ruoyi.js';

export {
  createSwhiTransport,
  type SwhiCallOptions,
  type SwhiHttpMethod,
  type SwhiRequestInput,
  type SwhiTransport,
  type SwhiTransportOptions,
} from './transport.js';

export {
  createRuoYiTransport,
  type RuoYiCallOptions,
  type RuoYiHttpMethod,
  type RuoYiRequestInput,
  type RuoYiTransport,
  type RuoYiTransportOptions,
} from './legacy/transport.js';

export type { Client, ClientOptions, Middleware } from 'openapi-fetch';
