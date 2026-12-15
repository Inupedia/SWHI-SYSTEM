import createClient, { type Client, type ClientOptions, type Middleware } from 'openapi-fetch';
import {
  createCsrfMiddleware,
  createCsrfTokenStore,
  DEFAULT_CSRF_HEADER_NAME,
  type CsrfTokenStore,
} from './csrf.js';
import { createReauthMiddleware } from './reauth.js';

let cachedDefaultBaseUrl: string | null = null;

function resolveDefaultBaseUrl(): string {
  if (cachedDefaultBaseUrl !== null) {
    return cachedDefaultBaseUrl;
  }
  try {
    // Browsers & Web Workers natively resolve relative Request URLs against their origin.
    // Pure Node runtimes (e.g. Vitest without jsdom) throw on relative Request URLs.
    new Request('/__swhi_api_client_probe__');
    cachedDefaultBaseUrl = '';
  } catch {
    cachedDefaultBaseUrl = 'http://localhost';
  }
  return cachedDefaultBaseUrl;
}

export interface SwhiApiClientOptions extends Omit<ClientOptions, 'baseUrl'> {
  /**
   * Optional origin/base URL prefix. Defaults to `''` (same-origin relative URLs)
   * in browsers/Web Workers, or `'http://localhost'` in runtimes that disallow
   * relative `Request` URLs (such as Node unit tests).
   */
  baseUrl?: string;
  /**
   * Shared in-memory CSRF token store. Created automatically if omitted.
   */
  csrfStore?: CsrfTokenStore;
  /**
   * Header name used by the CSRF middleware (defaults to `X-CSRF-Token`).
   */
  csrfHeaderName?: string;
  /**
   * Optional single-flight 401 re-authentication callback.
   * When provided, concurrent 401 responses trigger a single call and retry once on `true`.
   */
  onUnauthorized?: () => Promise<boolean>;
  /**
   * Optional predicate controlling which requests bypass 401 reauth.
   */
  shouldSkipReauth?: (request: Request) => boolean;
  /**
   * Additional openapi-fetch middlewares registered after CSRF & reauth middlewares.
   */
  middlewares?: ReadonlyArray<Middleware>;
}

export interface SwhiApiClient<Paths extends object> {
  /** Underlying openapi-fetch client (escape hatch for custom parseAs, streaming, or query integrations). */
  readonly client: Client<Paths>;
  /** In-memory CSRF token store bound to this client's middleware. */
  readonly csrf: CsrfTokenStore;
  readonly GET: Client<Paths>['GET'];
  readonly POST: Client<Paths>['POST'];
  readonly PUT: Client<Paths>['PUT'];
  readonly PATCH: Client<Paths>['PATCH'];
  readonly DELETE: Client<Paths>['DELETE'];
  readonly HEAD: Client<Paths>['HEAD'];
  readonly OPTIONS: Client<Paths>['OPTIONS'];
  readonly request: Client<Paths>['request'];
  readonly use: Client<Paths>['use'];
  readonly eject: Client<Paths>['eject'];
}

export function createSwhiApiClient<Paths extends object>(
  options: SwhiApiClientOptions = {}
): SwhiApiClient<Paths> {
  const {
    baseUrl,
    csrfStore,
    csrfHeaderName = DEFAULT_CSRF_HEADER_NAME,
    onUnauthorized,
    shouldSkipReauth,
    middlewares,
    credentials = 'include',
    fetch: customFetch,
    ...restClientOptions
  } = options;

  const csrf = csrfStore ?? createCsrfTokenStore();
  const resolvedBaseUrl = baseUrl !== undefined ? baseUrl : resolveDefaultBaseUrl();

  // Resolve globalThis.fetch dynamically on each call when no custom fetch is supplied so
  // test spies installed after client creation intercept requests cleanly.
  const effectiveFetch: (input: Request) => Promise<Response> = customFetch
    ? customFetch
    : (input: Request) => globalThis.fetch(input);

  const client = createClient<Paths>({
    ...restClientOptions,
    baseUrl: resolvedBaseUrl,
    credentials,
    fetch: effectiveFetch,
  });

  // Register CSRF middleware first so cloned requests in reauth middleware already carry headers,
  // and reauth middleware refreshes X-CSRF-Token on retry if CSRF rotated during reauth.
  client.use(createCsrfMiddleware(csrf, { headerName: csrfHeaderName }));

  if (onUnauthorized) {
    client.use(
      createReauthMiddleware({
        onUnauthorized,
        shouldSkipReauth,
        csrfStore: csrf,
        csrfHeaderName,
      })
    );
  }

  if (middlewares && middlewares.length > 0) {
    client.use(...middlewares);
  }

  return {
    client,
    csrf,
    GET: client.GET,
    POST: client.POST,
    PUT: client.PUT,
    PATCH: client.PATCH,
    DELETE: client.DELETE,
    HEAD: client.HEAD,
    OPTIONS: client.OPTIONS,
    request: client.request,
    use: client.use,
    eject: client.eject,
  };
}
