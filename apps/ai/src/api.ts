import type {
  AiActiveWorkspaceContext,
  AiAgentDefinition,
  AiAgentObservabilitySummary,
  AiAgentSummary,
  AiAgentToolStep,
  AiAppPolicy,
  AiAuditEventItem,
  AiAvailability,
  AiCallerId,
  AiClientAction,
  AiDiscoverModelsRequest,
  AiDiscoverModelsResponse,
  AiModelSettingsResponse,
  AiMutationCommitResponse,
  AiPlaygroundMessage,
  AiPlaygroundThread,
  AiRole,
  AiSaveModelSettings,
  AiTaskContext,
  AiTaskRunItem,
  AiToolObservabilitySummary,
  AiToolRichOutput,
  AiUpdateAppPolicy,
  AiUpsertAgent,
  AiUsageLedgerItem,
  AiUsageLedgerSummaryByApp,
  AppAiToolDescriptor,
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

export async function fetchAiTaskContextApi(taskId: string): Promise<AiTaskContext> {
  return aiHttpClient.requestJson(`/api/v1/ai/task-contexts/${encodeURIComponent(taskId)}`, {
    method: 'GET',
  });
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

export type PlaygroundStreamEvent =
  | { type: 'reasoning.delta'; delta: string }
  | { type: 'text.delta'; delta: string }
  | { type: 'tool.start'; step: AiAgentToolStep }
  | {
      type: 'tool.result';
      step: AiAgentToolStep;
      output?: AiToolRichOutput;
      clientActions?: AiClientAction[];
    }
  | {
      type: 'done';
      userMessage: AiPlaygroundMessage;
      assistantMessage: AiPlaygroundMessage;
    }
  | { type: 'error'; code: string; message: string };

function drainSseFrames(buffer: string, onData: (json: string) => void): string {
  const normalized = buffer.replace(/\r\n/g, '\n');
  let cursor = 0;
  while (true) {
    const boundary = normalized.indexOf('\n\n', cursor);
    if (boundary === -1) break;
    const frame = normalized.slice(cursor, boundary);
    cursor = boundary + 2;
    const lines: string[] = [];
    for (const line of frame.split('\n')) {
      if (line.startsWith('data:')) {
        lines.push(line.slice(5).trimStart());
      }
    }
    if (lines.length > 0) {
      const payload = lines.join('\n').trim();
      if (payload && payload !== '[DONE]') onData(payload);
    }
  }
  return normalized.slice(cursor);
}

export async function stopPlaygroundStreamApi(
  threadId: string
): Promise<{ ok: true; stopped: boolean }> {
  return aiHttpClient.requestJson(
    `/api/v1/ai/threads/${encodeURIComponent(threadId)}/stop`,
    {
      method: 'POST',
      body: {},
    }
  );
}

export async function commitPlaygroundPlanApi(
  threadId: string,
  messageId: string,
  planToken: string
): Promise<{
  message: AiPlaygroundMessage;
  commit: AiMutationCommitResponse;
}> {
  return aiHttpClient.requestJson(
    `/api/v1/ai/threads/${encodeURIComponent(threadId)}/messages/${encodeURIComponent(messageId)}/commit-plan`,
    {
      method: 'POST',
      body: { planToken },
    }
  );
}

export async function streamPlaygroundMessageApi(
  threadId: string,
  content: string,
  options: {
    activeContext?: AiActiveWorkspaceContext | null;
    taskId?: string | null;
    signal?: AbortSignal;
    onEvent: (event: PlaygroundStreamEvent) => void;
  }
): Promise<void> {
  const csrf = aiHttpClient.getCsrfToken();
  const payload: Record<string, unknown> = { content };
  if (options.activeContext) payload.activeContext = options.activeContext;
  if (options.taskId) payload.taskId = options.taskId;
  const res = await globalThis.fetch(
    `/api/v1/ai/threads/${encodeURIComponent(threadId)}/messages/stream`,
    {
      method: 'POST',
      credentials: 'include',
      headers: {
        Accept: 'text/event-stream',
        'Content-Type': 'application/json',
        ...(csrf ? { 'x-csrf-token': csrf } : {}),
      },
      body: JSON.stringify(payload),
      signal: options.signal,
    }
  );

  if (!res.ok) {
    let message = `请求失败 (${res.status})`;
    let code = 'AI_STREAM_FAILED';
    try {
      const parsed = (await res.json()) as {
        error?: { code?: string; message?: string };
      };
      if (parsed.error?.message) message = parsed.error.message;
      if (parsed.error?.code) code = parsed.error.code;
    } catch {
      // ignore non-json error body
    }
    throw new BusinessSessionHttpError({ status: res.status, code, message });
  }

  if (!res.body) {
    throw new Error('模型流式响应通道不可用');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let streamError: Error | null = null;

  const dispatchFrame = (rawJson: string) => {
    try {
      const ev = JSON.parse(rawJson) as PlaygroundStreamEvent;
      options.onEvent(ev);
      if (ev.type === 'error') {
        streamError = new BusinessSessionHttpError({
          status: 502,
          code: ev.code || 'AI_STREAM_FAILED',
          message: ev.message || '模型流式生成失败',
        });
      }
    } catch {
      // ignore malformed SSE frame
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        buffer += decoder.decode(value, { stream: true });
        buffer = drainSseFrames(buffer, dispatchFrame);
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      drainSseFrames(`${buffer}\n\n`, dispatchFrame);
    }
  } finally {
    reader.releaseLock();
  }

  if (streamError) throw streamError;
}

export async function fetchAdminToolCatalogApi(): Promise<AppAiToolDescriptor[]> {
  const res = await aiHttpClient.requestJson<{ items: AppAiToolDescriptor[] }>(
    '/api/v1/ai/admin/tools',
    { method: 'GET' }
  );
  return res.items;
}

export async function fetchAdminAgentsApi(): Promise<AiAgentDefinition[]> {
  const res = await aiHttpClient.requestJson<{ items: AiAgentDefinition[] }>(
    '/api/v1/ai/admin/agents',
    { method: 'GET' }
  );
  return res.items;
}

export async function upsertAdminAgentApi(input: AiUpsertAgent): Promise<AiAgentDefinition> {
  return aiHttpClient.requestJson('/api/v1/ai/admin/agents', {
    method: 'POST',
    body: input,
  });
}

export async function deleteAdminAgentApi(slug: string): Promise<void> {
  await aiHttpClient.requestJson(`/api/v1/ai/admin/agents/${encodeURIComponent(slug)}`, {
    method: 'DELETE',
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
  taskRuns?: AiTaskRunItem[];
  byAgent?: AiAgentObservabilitySummary[];
  byTool?: AiToolObservabilitySummary[];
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

export * from './api-skills';
