import type { Middleware } from 'openapi-fetch';
import {
  DEFAULT_CSRF_HEADER_NAME,
  MUTATING_HTTP_METHODS,
  type CsrfTokenStore,
} from './csrf.js';

export interface ReauthMiddlewareOptions {
  /**
   * Attempt to refresh/re-establish the session after a 401 response.
   * Return `true` to retry the original request once, or `false` to surface the 401.
   */
  onUnauthorized: () => Promise<boolean>;
  /**
   * Optional predicate returning `true` for requests that must never trigger reauth
   * (e.g. auth/login/logout/redeem-ticket/refresh endpoints).
   */
  shouldSkipReauth?: (request: Request) => boolean;
  /**
   * Optional CSRF store used to refresh the CSRF header on retried mutating requests
   * after `onUnauthorized()` succeeds.
   */
  csrfStore?: CsrfTokenStore;
  /**
   * Custom CSRF header name (defaults to `X-CSRF-Token`).
   */
  csrfHeaderName?: string;
}

export function defaultShouldSkipReauth(request: Request): boolean {
  try {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    return /(?:^|\/)auth(?:\/|$)/i.test(pathname);
  } catch {
    return /\/auth(?:\/|$)/i.test(request.url);
  }
}

/**
 * Wraps an async re-authentication callback so concurrent callers (including across
 * multiple `SwhiApiClient` instances sharing the same browser session) deduplicate into
 * a single in-flight refresh attempt.
 */
export function createSingleFlightReauth(
  onUnauthorized: () => Promise<boolean>
): () => Promise<boolean> {
  let inFlight: Promise<boolean> | null = null;

  return function runSingleFlightReauth(): Promise<boolean> {
    if (!inFlight) {
      inFlight = Promise.resolve()
        .then(() => onUnauthorized())
        .then((refreshed) => Boolean(refreshed))
        .catch(() => false)
        .finally(() => {
          inFlight = null;
        });
    }
    return inFlight;
  };
}

export function createReauthMiddleware(options: ReauthMiddlewareOptions): Middleware {
  const shouldSkip = options.shouldSkipReauth ?? defaultShouldSkipReauth;
  const csrfHeaderName = options.csrfHeaderName ?? DEFAULT_CSRF_HEADER_NAME;

  // Saved request clones keyed by openapi-fetch per-request ID so bodies can be safely replayed once.
  const requestClones = new Map<string, Request>();
  const retriedIds = new Set<string>();
  const runSingleFlightReauth = createSingleFlightReauth(options.onUnauthorized);

  return {
    onRequest({ request, id }) {
      if (shouldSkip(request)) {
        return request;
      }
      try {
        requestClones.set(id, request.clone());
      } catch {
        // Non-cloneable request bodies (e.g. one-shot streams) cannot be replayed safely.
      }
      return request;
    },

    onError({ id }) {
      requestClones.delete(id);
      retriedIds.delete(id);
    },

    async onResponse({ request, response, id, options: fetchOptions }) {
      const savedClone = requestClones.get(id);
      requestClones.delete(id);

      if (response.status !== 401 || shouldSkip(request) || retriedIds.has(id) || !savedClone) {
        return response;
      }

      retriedIds.add(id);
      try {
        const refreshed = await runSingleFlightReauth();
        if (!refreshed) {
          return response;
        }

        const retryRequest = savedClone;
        if (options.csrfStore && MUTATING_HTTP_METHODS.has(retryRequest.method.toUpperCase())) {
          const freshToken = options.csrfStore.get();
          if (freshToken) {
            retryRequest.headers.set(csrfHeaderName, freshToken);
          } else {
            retryRequest.headers.delete(csrfHeaderName);
          }
        }

        // Calling options.fetch directly executes exactly one retry without re-entering middleware.
        return await fetchOptions.fetch(retryRequest);
      } finally {
        retriedIds.delete(id);
      }
    },
  };
}
