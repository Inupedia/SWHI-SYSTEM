import type { Middleware } from 'openapi-fetch';

export const DEFAULT_CSRF_HEADER_NAME = 'X-CSRF-Token';

export const MUTATING_HTTP_METHODS: ReadonlySet<string> = new Set([
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
]);

export interface CsrfTokenStore {
  get(): string | null;
  set(token: string | null | undefined): void;
  clear(): void;
}

export function createCsrfTokenStore(initialToken?: string | null): CsrfTokenStore {
  let currentToken: string | null = normalizeToken(initialToken);

  return {
    get(): string | null {
      return currentToken;
    },
    set(token: string | null | undefined): void {
      currentToken = normalizeToken(token);
    },
    clear(): void {
      currentToken = null;
    },
  };
}

function normalizeToken(token: string | null | undefined): string | null {
  if (typeof token !== 'string') return null;
  const trimmed = token.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export interface CsrfMiddlewareOptions {
  headerName?: string;
  methods?: Iterable<string>;
}

export function createCsrfMiddleware(
  store: CsrfTokenStore,
  options?: CsrfMiddlewareOptions
): Middleware {
  const headerName = options?.headerName ?? DEFAULT_CSRF_HEADER_NAME;
  const mutatingMethods = options?.methods
    ? new Set(Array.from(options.methods, (method) => method.toUpperCase()))
    : MUTATING_HTTP_METHODS;

  return {
    onRequest({ request }) {
      if (!mutatingMethods.has(request.method.toUpperCase())) {
        return request;
      }
      if (request.headers.has(headerName)) {
        return request;
      }
      const token = store.get();
      if (token) {
        request.headers.set(headerName, token);
      }
      return request;
    },
  };
}
