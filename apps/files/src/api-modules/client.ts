import {
  DEFAULT_CSRF_HEADER_NAME,
  SwhiApiError,
  toSwhiApiError,
  unwrapApiResponse,
  type ExtractFetchData,
  type SwhiApiErrorInit,
} from '@swhi/api-client';
import { createFileApiClient, createFilesEditLockClient } from '@swhi/api-client/files';
import type { FileAuthAuthenticatedResponse, FileAuthMeResponse } from './types';

export class FileApiError extends SwhiApiError {
  constructor(statusOrInit: number | SwhiApiErrorInit, code?: string, message?: string) {
    if (typeof statusOrInit === 'number') {
      super({
        status: statusOrInit,
        code: code ?? `HTTP_${statusOrInit}`,
        message: message ?? `请求失败 (${statusOrInit})`,
      });
    } else {
      super(statusOrInit);
    }
    this.name = 'FileApiError';
  }

  static fromSwhiApiError(error: SwhiApiError): FileApiError {
    if (error instanceof FileApiError) {
      return error;
    }
    return new FileApiError({
      status: error.status,
      code: error.code,
      message: error.message,
      requestId: error.requestId,
      fieldErrors: error.fieldErrors,
      details: error.details,
      rawBody: error.rawBody,
      cause: error.cause,
    });
  }
}

export const fileApiClient = createFileApiClient();
export const filesEditLockClient = createFilesEditLockClient(fileApiClient);

export function getFileCsrfToken(): string | null {
  return fileApiClient.csrf.get();
}

export function setFileCsrfToken(token: string | null | undefined): void {
  fileApiClient.csrf.set(token);
}

export function clearFileCsrfToken(): void {
  fileApiClient.csrf.clear();
}

export function clearCsrfOnUnauthorized(status: number): void {
  if (status === 401) {
    fileApiClient.csrf.clear();
  }
}

export function unwrapFileResult<
  TResult extends { data?: unknown; error?: unknown; response: Response },
>(result: TResult, fallbackMessage: string): ExtractFetchData<TResult> {
  return unwrapApiResponse(result, {
    fallbackMessage,
    mapError: (apiError, response) => {
      clearCsrfOnUnauthorized(response.status);
      return FileApiError.fromSwhiApiError(apiError);
    },
  });
}

export async function ensureBinaryJsonOk<T>(res: Response, fallbackMessage: string): Promise<T> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    clearCsrfOnUnauthorized(res.status);
    throw FileApiError.fromSwhiApiError(toSwhiApiError(body, res, { fallbackMessage }));
  }
  return body as T;
}

export function buildBinaryWriteHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  const token = fileApiClient.csrf.get();
  if (token) {
    headers[DEFAULT_CSRF_HEADER_NAME] = token;
  }
  return headers;
}

export async function checkFileSession(): Promise<FileAuthMeResponse | null> {
  try {
    const result = await fileApiClient.GET('/api/v1/auth/me');
    if (result.error !== undefined || !result.response.ok || !result.data) {
      clearCsrfOnUnauthorized(result.response.status);
      return null;
    }
    if (result.data.authenticated) {
      fileApiClient.csrf.set(result.data.csrfToken);
      return result.data;
    }
    fileApiClient.csrf.clear();
    return { authenticated: false, user: null };
  } catch {
    return null;
  }
}

export async function logoutFileSession(): Promise<void> {
  try {
    await fileApiClient.POST('/api/v1/auth/logout');
  } catch {
    // Best-effort clear before redeeming a fresh launch ticket
  } finally {
    fileApiClient.csrf.clear();
  }
}

export async function redeemFileLaunchTicket(
  ticket: string
): Promise<FileAuthAuthenticatedResponse | null> {
  try {
    fileApiClient.csrf.clear();
    const result = await fileApiClient.POST('/api/v1/auth/redeem-ticket', {
      body: { ticket },
    });
    if (result.error !== undefined || !result.response.ok || !result.data) {
      clearCsrfOnUnauthorized(result.response.status);
      return null;
    }
    fileApiClient.csrf.set(result.data.csrfToken);
    return result.data;
  } catch {
    return null;
  }
}
