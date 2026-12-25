import type {
  AiAgentSummary,
  AiAppPolicy,
  AiAuditEventItem,
  AiAvailability,
  AiCallerId,
  AiDiscoverModelsRequest,
  AiDiscoverModelsResponse,
  AiModelSettingsResponse,
  AiPlaygroundMessage,
  AiPlaygroundThread,
  AiRole,
  AiSaveModelSettings,
  AiUpdateAppPolicy,
  AiUsageLedgerItem,
  AiUsageLedgerSummaryByApp,
} from '@swhi/system-contracts';
import {
  BusinessSessionHttpError,
  createBusinessSessionHttpClient,
  type SessionWithCsrf,
} from '@swhi/system-sdk/http';

export interface AiAuthenticatedSession extends SessionWithCsrf {
  authenticated: true;
  user: {
    id: string;
    login: string;
    displayName: string;
    roles: string[];
  };
  isAdmin: boolean;
  expiresAt: string;
}

export interface AiAvailabilityWithApps extends AiAvailability {
  enabledAppIds: string[];
}

export const aiHttpClient = createBusinessSessionHttpClient();

export function describeAiError(error: unknown): string {
  if (error instanceof BusinessSessionHttpError) {
    return error.message;
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message.trim();
  }
  return '请求处理失败，请稍后重试';
}

export async function exchangeAiTicket(
  ticket: string,
  signal?: AbortSignal
): Promise<AiAuthenticatedSession> {
  const res = await aiHttpClient.requestJson<AiAuthenticatedSession>('/api/v1/ai/auth/exchange', {
    method: 'POST',
    body: { ticket },
    signal,
  });
  aiHttpClient.setCsrfToken(res.csrfToken);
  return res;
}

export async function fetchAiSession(signal?: AbortSignal): Promise<AiAuthenticatedSession | null> {
  try {
    const res = await aiHttpClient.requestJson<AiAuthenticatedSession>('/api/v1/ai/session', {
      method: 'GET',
      signal,
    });
    aiHttpClient.setCsrfToken(res.csrfToken);
    return res;
  } catch (err) {
    if (err instanceof BusinessSessionHttpError && err.status === 401) {
      return null;
    }
    throw err;
  }
}

export async function logoutAiSession(): Promise<void> {
  await aiHttpClient
    .requestJson('/api/v1/ai/auth/logout', { method: 'POST' })
    .catch(() => undefined);
  aiHttpClient.setCsrfToken(null);
}

export async function fetchAiAvailability(): Promise<AiAvailabilityWithApps> {
  return aiHttpClient.requestJson('/api/v1/ai/availability', { method: 'GET' });
}

export async function fetchAiAgents(): Promise<AiAgentSummary[]> {
  const res = await aiHttpClient.requestJson<{ items: AiAgentSummary[] }>('/api/v1/ai/agents', {
    method: 'GET',
  });
  return res.items;
}

export async function fetchPlaygroundThreads(): Promise<AiPlaygroundThread[]> {
  const res = await aiHttpClient.requestJson<{ items: AiPlaygroundThread[] }>(
    '/api/v1/ai/threads',
    { method: 'GET' }
  );
  return res.items;
}

export async function createPlaygroundThreadApi(input: {
  title: string;
  agentSlug?: string | null;
  role?: AiRole;
}): Promise<AiPlaygroundThread> {
  return aiHttpClient.requestJson('/api/v1/ai/threads', {
    method: 'POST',
    body: input,
  });
}

export async function fetchPlaygroundMessagesApi(threadId: string): Promise<{
  thread: AiPlaygroundThread;
  items: AiPlaygroundMessage[];
}> {
  return aiHttpClient.requestJson(`/api/v1/ai/threads/${encodeURIComponent(threadId)}/messages`, {
    method: 'GET',
  });
}

export async function deletePlaygroundThreadApi(threadId: string): Promise<void> {
  await aiHttpClient.requestJson(`/api/v1/ai/threads/${encodeURIComponent(threadId)}`, {
    method: 'DELETE',
  });
}

export async function sendPlaygroundMessageApi(
  threadId: string,
  content: string
): Promise<{
  userMessage: AiPlaygroundMessage;
  assistantMessage: AiPlaygroundMessage;
}> {
  return aiHttpClient.requestJson(`/api/v1/ai/threads/${encodeURIComponent(threadId)}/messages`, {
    method: 'POST',
    body: { content },
  });
}

export async function fetchAdminModelSettings(): Promise<AiModelSettingsResponse> {
  return aiHttpClient.requestJson('/api/v1/ai/admin/model-settings', { method: 'GET' });
}

export async function discoverAdminProviderModels(
  input: AiDiscoverModelsRequest,
  signal?: AbortSignal
): Promise<AiDiscoverModelsResponse> {
  return aiHttpClient.requestJson('/api/v1/ai/admin/model-settings/models', {
    method: 'POST',
    body: input,
    signal,
  });
}

export async function saveAdminModelSettings(
  input: AiSaveModelSettings,
  signal?: AbortSignal
): Promise<AiModelSettingsResponse> {
  return aiHttpClient.requestJson('/api/v1/ai/admin/model-settings', {
    method: 'POST',
    body: input,
    signal,
  });
}

export async function fetchAdminAppPolicies(): Promise<AiAppPolicy[]> {
  const res = await aiHttpClient.requestJson<{ items: AiAppPolicy[] }>(
    '/api/v1/ai/admin/app-policies',
    { method: 'GET' }
  );
  return res.items;
}

export async function updateAdminAppPolicy(
  appId: AiCallerId,
  input: AiUpdateAppPolicy
): Promise<AiAppPolicy> {
  return aiHttpClient.requestJson(`/api/v1/ai/admin/app-policies/${encodeURIComponent(appId)}`, {
    method: 'PUT',
    body: input,
  });
}

export async function fetchAdminUsageOverview(): Promise<{
  byApp: AiUsageLedgerSummaryByApp[];
  recent: AiUsageLedgerItem[];
}> {
  return aiHttpClient.requestJson('/api/v1/ai/admin/usage', { method: 'GET' });
}

export async function fetchAdminAuditEvents(): Promise<AiAuditEventItem[]> {
  const res = await aiHttpClient.requestJson<{ items: AiAuditEventItem[] }>(
    '/api/v1/ai/admin/audit',
    { method: 'GET' }
  );
  return res.items;
}
