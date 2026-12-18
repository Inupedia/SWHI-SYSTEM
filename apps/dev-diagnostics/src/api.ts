import { SwhiApiError, toSwhiApiError } from '@swhi/api-client';
import { createPlatformSdk, type PlatformApiOperations } from '@swhi/api-client/platform';

export type DiagnosticsAuthMeResponse =
  PlatformApiOperations['getDiagnosticsSession']['responses'][200]['content']['application/json'];

export type DiagnosticsAuthenticatedSession =
  PlatformApiOperations['redeemDiagnosticsLaunchTicket']['responses'][200]['content']['application/json'];

export type DiagnosticsOverviewResponse =
  PlatformApiOperations['getDiagnosticsOverview']['responses'][200]['content']['application/json'];

export type DiagnosticsConnectivityResponse =
  PlatformApiOperations['runDiagnosticsConnectivityCheck']['responses'][200]['content']['application/json'];

export type DiagnosticsCheckStage = DiagnosticsConnectivityResponse['stages'][number];

export type DiagnosticsTracesQuery = NonNullable<
  PlatformApiOperations['listDiagnosticsTraces']['parameters']['query']
>;

export type DiagnosticsTracesResponse =
  PlatformApiOperations['listDiagnosticsTraces']['responses'][200]['content']['application/json'];

export type DiagnosticsTraceItem = DiagnosticsTracesResponse['traces'][number];

export type DiagnosticsProbeRunRequest =
  PlatformApiOperations['runDiagnosticsProbe']['requestBody']['content']['application/json'];

export type DiagnosticsProbeRunResponse =
  PlatformApiOperations['runDiagnosticsProbe']['responses'][200]['content']['application/json'];

export type DiagnosticsProbeCatalogItem = DiagnosticsOverviewResponse['probeCatalog'][number];

export type DiagnosticsGrantSummary = DiagnosticsOverviewResponse['grants'][number];

let reauthHandler: (() => Promise<boolean>) | null = null;
let authIssueHandler: ((issue: 'unauthorized' | 'locked' | 'disabled') => void) | null = null;
let reauthThrewLocked = false;

function shouldSkipDiagnosticsReauth(request: Request): boolean {
  try {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    return /\/api\/v1\/diagnostics\/auth\//i.test(pathname);
  } catch {
    return /\/api\/v1\/diagnostics\/auth\//i.test(request.url);
  }
}

export const diagnosticsSdk = createPlatformSdk({
  onUnauthorized: async () => {
    reauthThrewLocked = false;
    if (!reauthHandler) return false;
    try {
      return await reauthHandler();
    } catch (error) {
      if (error instanceof SwhiApiError && error.status === 423) {
        reauthThrewLocked = true;
      }
      return false;
    }
  },
  shouldSkipReauth: shouldSkipDiagnosticsReauth,
});

export function setDiagnosticsCsrfToken(token: string | null | undefined): void {
  diagnosticsSdk.transport.csrf.set(token);
}

export function setDiagnosticsReauthHandler(handler: (() => Promise<boolean>) | null): void {
  reauthHandler = handler;
}

export function setDiagnosticsAuthIssueHandler(
  handler: ((issue: 'unauthorized' | 'locked' | 'disabled') => void) | null
): void {
  authIssueHandler = handler;
}

function handleApiFailure(error: unknown): never {
  const apiError = toSwhiApiError(error);
  if (apiError.status === 423 || reauthThrewLocked) {
    reauthThrewLocked = false;
    authIssueHandler?.('locked');
  } else if (apiError.status === 404 && apiError.code === 'NOT_FOUND') {
    authIssueHandler?.('disabled');
  } else if (apiError.status === 401) {
    authIssueHandler?.('unauthorized');
  }
  throw apiError;
}

export async function fetchDiagnosticsSession(
  signal?: AbortSignal
): Promise<DiagnosticsAuthMeResponse> {
  try {
    const res = await diagnosticsSdk.diagnostics.getDiagnosticsSession({ signal });
    if (res.authenticated) {
      setDiagnosticsCsrfToken(res.csrfToken);
    }
    return res;
  } catch (error) {
    throw toSwhiApiError(error);
  }
}

export async function redeemDiagnosticsTicket(
  ticket: string,
  signal?: AbortSignal
): Promise<DiagnosticsAuthenticatedSession> {
  try {
    const res = await diagnosticsSdk.diagnostics.redeemDiagnosticsLaunchTicket(
      { ticket },
      { signal }
    );
    setDiagnosticsCsrfToken(res.csrfToken);
    return res;
  } catch (error) {
    throw toSwhiApiError(error);
  }
}

export async function logoutDiagnosticsSession(): Promise<void> {
  try {
    await diagnosticsSdk.diagnostics.logoutDiagnosticsSession();
  } catch {
    // Best-effort cleanup before re-exchanging a fresh Launch Ticket.
  } finally {
    setDiagnosticsCsrfToken('');
  }
}

export async function fetchDiagnosticsOverview(
  signal?: AbortSignal
): Promise<DiagnosticsOverviewResponse> {
  try {
    return await diagnosticsSdk.diagnostics.getDiagnosticsOverview({ signal });
  } catch (error) {
    return handleApiFailure(error);
  }
}

export async function runConnectivityCheck(
  signal?: AbortSignal
): Promise<DiagnosticsConnectivityResponse> {
  try {
    return await diagnosticsSdk.diagnostics.runDiagnosticsConnectivityCheck({ signal });
  } catch (error) {
    return handleApiFailure(error);
  }
}

export async function fetchDiagnosticsTraces(
  query: DiagnosticsTracesQuery = {},
  signal?: AbortSignal
): Promise<DiagnosticsTracesResponse> {
  try {
    return await diagnosticsSdk.diagnostics.listDiagnosticsTraces(query, { signal });
  } catch (error) {
    return handleApiFailure(error);
  }
}

export async function runDiagnosticsProbe(
  body: DiagnosticsProbeRunRequest,
  signal?: AbortSignal
): Promise<DiagnosticsProbeRunResponse> {
  try {
    return await diagnosticsSdk.diagnostics.runDiagnosticsProbe(body, { signal });
  } catch (error) {
    return handleApiFailure(error);
  }
}

export function describeDiagnosticsError(error: unknown): string {
  const apiError = toSwhiApiError(error);
  if (apiError.status === 404 && apiError.code === 'NOT_FOUND') {
    return '网关与联调诊断服务未启用（DIAGNOSTICS_ENABLED=false），请联系平台运维开启。';
  }
  if (apiError.status === 423) {
    return '桌面会话已锁屏，请先在 InupediaOS 桌面解锁后重试。';
  }
  if (apiError.status === 401) {
    return '诊断会话已过期或未授权，请重试连接。';
  }
  if (apiError.status === 403) {
    return apiError.message || '当前操作未获授权或来源校验未通过。';
  }
  if (apiError.status === 0) {
    return '无法连接到诊断服务，请检查网络或刷新重试。';
  }
  return apiError.message || '诊断请求失败，请稍后重试。';
}
