export interface BusinessSessionHttpClientOptions {
  /** Base URL prefix for requests (defaults to same-origin `''`). */
  baseUrl?: string;
  /** Auth endpoints prefix (defaults to `/api/v1/auth`). */
  authPrefix?: string;
  /** CSRF header name (defaults to `X-CSRF-Token`). */
  csrfHeaderName?: string;
  /** Custom fetch implementation for tests or non-browser runtimes. */
  fetchImpl?: typeof fetch;
  /** Optional hook invoked when a request fails with HTTP 401. */
  onUnauthorized?: () => void;
  /** Optional hook invoked when a request fails with HTTP 423 (session locked). */
  onLocked?: () => void;
}

export interface BusinessSessionHttpErrorInit {
  status: number;
  code: string;
  message: string;
  requestId?: string;
  retryable?: boolean;
}

export class BusinessSessionHttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;
  readonly retryable?: boolean;

  constructor(init: BusinessSessionHttpErrorInit) {
    super(init.message);
    this.name = 'BusinessSessionHttpError';
    this.status = init.status;
    this.code = init.code;
    this.requestId = init.requestId;
    this.retryable = init.retryable;
  }
}

export interface SessionWithCsrf {
  authenticated?: boolean;
  csrfToken?: string | null;
}

export interface BusinessSessionHttpClient {
  getCsrfToken(): string | null;
  setCsrfToken(token: string | null | undefined): void;
  clearCsrfToken(): void;
  getSession<TSession extends SessionWithCsrf = SessionWithCsrf>(options?: {
    query?: Record<string, string>;
    signal?: AbortSignal;
  }): Promise<TSession>;
  redeemLaunchTicket<TSession extends SessionWithCsrf = SessionWithCsrf>(
    ticket: string,
    signal?: AbortSignal
  ): Promise<TSession>;
  logout(signal?: AbortSignal): Promise<void>;
  requestJson<T>(
    path: string,
    init?: {
      method?: string;
      body?: unknown;
      headers?: Record<string, string>;
      signal?: AbortSignal;
      fallbackErrorMessage?: string;
    }
  ): Promise<T>;
  uploadFormData<T>(
    path: string,
    formData: FormData,
    init?: {
      headers?: Record<string, string>;
      signal?: AbortSignal;
      fallbackErrorMessage?: string;
    }
  ): Promise<T>;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function parseJsonBody(text: string): Record<string, unknown> {
  if (!text.trim()) return {};
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function toHttpError(
  status: number,
  parsed: Record<string, unknown>,
  fallbackMessage?: string
): BusinessSessionHttpError {
  const errObj =
    parsed.error && typeof parsed.error === 'object'
      ? (parsed.error as Record<string, unknown>)
      : undefined;
  const code =
    typeof errObj?.code === 'string' && errObj.code.trim() ? errObj.code.trim() : `HTTP_${status}`;
  const message =
    typeof errObj?.message === 'string' && errObj.message.trim()
      ? errObj.message.trim()
      : (fallbackMessage ?? `请求失败 (HTTP ${status})`);
  const requestId = typeof errObj?.requestId === 'string' ? errObj.requestId : undefined;
  const retryable = typeof errObj?.retryable === 'boolean' ? errObj.retryable : undefined;
  return new BusinessSessionHttpError({ status, code, message, requestId, retryable });
}

/**
 * Shared HTTP data-plane & launch-ticket session client for SWHI first-party apps.
 * Standardizes `credentials: 'include'`, session-bound `X-CSRF-Token` injection,
 * 401/423 lifecycle handling, and SWHI error envelope parsing.
 */
export function createBusinessSessionHttpClient(
  options: BusinessSessionHttpClientOptions = {}
): BusinessSessionHttpClient {
  const baseUrl = (options.baseUrl ?? '').trim().replace(/\/+$/, '');
  const authPrefix = (options.authPrefix ?? '/api/v1/auth').trim().replace(/\/+$/, '');
  const csrfHeaderName = options.csrfHeaderName ?? 'X-CSRF-Token';
  const fetchFn = options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  let csrfToken: string | null = null;

  function setCsrfToken(token: string | null | undefined): void {
    const trimmed = token?.trim();
    csrfToken = trimmed ? trimmed : null;
  }

  function clearCsrfToken(): void {
    csrfToken = null;
  }

  function handleStatusHooks(status: number): void {
    if (status === 401) {
      clearCsrfToken();
      options.onUnauthorized?.();
    } else if (status === 423) {
      options.onLocked?.();
    }
  }

  async function requestJson<T>(
    path: string,
    init?: {
      method?: string;
      body?: unknown;
      headers?: Record<string, string>;
      signal?: AbortSignal;
      fallbackErrorMessage?: string;
    }
  ): Promise<T> {
    const method = (init?.method ?? 'GET').toUpperCase();
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(init?.headers ?? {}),
    };
    if (init?.body !== undefined && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    if (!SAFE_METHODS.has(method) && csrfToken) {
      headers[csrfHeaderName] = csrfToken;
    }

    const response = await fetchFn(`${baseUrl}${path}`, {
      method,
      credentials: 'include',
      headers,
      ...(init?.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      ...(init?.signal ? { signal: init.signal } : {}),
    });
    const parsed = parseJsonBody(await response.text());
    if (!response.ok) {
      handleStatusHooks(response.status);
      throw toHttpError(response.status, parsed, init?.fallbackErrorMessage);
    }
    return parsed as T;
  }

  async function uploadFormData<T>(
    path: string,
    formData: FormData,
    init?: {
      headers?: Record<string, string>;
      signal?: AbortSignal;
      fallbackErrorMessage?: string;
    }
  ): Promise<T> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(init?.headers ?? {}),
    };
    if (csrfToken) {
      headers[csrfHeaderName] = csrfToken;
    }
    const response = await fetchFn(`${baseUrl}${path}`, {
      method: 'POST',
      credentials: 'include',
      headers,
      body: formData,
      ...(init?.signal ? { signal: init.signal } : {}),
    });
    const parsed = parseJsonBody(await response.text());
    if (!response.ok) {
      handleStatusHooks(response.status);
      throw toHttpError(response.status, parsed, init?.fallbackErrorMessage);
    }
    return parsed as T;
  }

  return {
    getCsrfToken: () => csrfToken,
    setCsrfToken,
    clearCsrfToken,

    async getSession<TSession extends SessionWithCsrf = SessionWithCsrf>(reqOpts?: {
      query?: Record<string, string>;
      signal?: AbortSignal;
    }): Promise<TSession> {
      const qs = reqOpts?.query ? new URLSearchParams(reqOpts.query).toString() : '';
      const suffix = qs ? `?${qs}` : '';
      const session = await requestJson<TSession>(`${authPrefix}/me${suffix}`, {
        method: 'GET',
        signal: reqOpts?.signal,
      });
      if (session.authenticated === false) {
        clearCsrfToken();
      } else if (typeof session.csrfToken === 'string') {
        setCsrfToken(session.csrfToken);
      }
      return session;
    },

    async redeemLaunchTicket<TSession extends SessionWithCsrf = SessionWithCsrf>(
      ticket: string,
      signal?: AbortSignal
    ): Promise<TSession> {
      clearCsrfToken();
      const session = await requestJson<TSession>(`${authPrefix}/redeem-ticket`, {
        method: 'POST',
        body: { ticket },
        signal,
      });
      if (typeof session.csrfToken === 'string') {
        setCsrfToken(session.csrfToken);
      }
      return session;
    },

    async logout(signal?: AbortSignal): Promise<void> {
      try {
        await requestJson(`${authPrefix}/logout`, { method: 'POST', signal });
      } catch {
        // Best-effort clear
      } finally {
        clearCsrfToken();
      }
    },

    requestJson,
    uploadFormData,
  };
}
