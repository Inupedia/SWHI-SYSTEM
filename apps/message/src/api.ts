import type {
  BusinessResourceRef,
  BusinessResourceSearchQuery,
  ConversationSummary,
  CreateCollaborationTaskInput,
  CreateConversationInput,
  FileRef,
  MessageItem,
  ResolvedBusinessResource,
} from '@swhi/system-contracts';
import { createCollaborationClient } from '@swhi/system-sdk';

let csrfToken: string | null = null;

export function setMessageCsrfToken(token: string | null): void {
  csrfToken = token;
}

const collabClient = createCollaborationClient({
  baseUrl: '/api/v1/collaboration',
  getCsrfToken: () => csrfToken,
});

async function apiJson<T>(url: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const method = init?.method ?? 'GET';
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (init?.body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET' && csrfToken) headers['x-csrf-token'] = csrfToken;

  const res = await fetch(url, {
    method,
    credentials: 'include',
    headers,
    ...(init?.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });
  const text = await res.text();
  const parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  if (!res.ok) {
    const err = parsed.error as { message?: string } | undefined;
    throw new Error(err?.message ?? `请求失败 (HTTP ${res.status})`);
  }
  return parsed as T;
}

export async function listConversations(): Promise<ConversationSummary[]> {
  const res = await apiJson<{ items: ConversationSummary[] }>('/api/v1/conversations');
  return res.items;
}

export async function createConversation(input: CreateConversationInput): Promise<ConversationSummary> {
  const res = await apiJson<{ item: ConversationSummary }>('/api/v1/conversations', {
    method: 'POST',
    body: input,
  });
  return res.item;
}

export async function listMessages(conversationId: string): Promise<MessageItem[]> {
  const res = await apiJson<{ items: MessageItem[] }>(
    `/api/v1/conversations/${encodeURIComponent(conversationId)}/messages`
  );
  return res.items;
}

export async function sendMessage(
  conversationId: string,
  input: {
    body: string;
    mentions: BusinessResourceRef[];
    attachments: FileRef[];
    clientMessageId: string;
  }
): Promise<MessageItem> {
  const res = await apiJson<{ item: MessageItem }>(
    `/api/v1/conversations/${encodeURIComponent(conversationId)}/messages`,
    { method: 'POST', body: input }
  );
  return res.item;
}

export async function linkTaskToMessage(messageId: string, taskId: string): Promise<MessageItem> {
  const res = await apiJson<{ item: MessageItem }>(
    `/api/v1/messages/${encodeURIComponent(messageId)}/task-link`,
    { method: 'PATCH', body: { taskId } }
  );
  return res.item;
}

export async function searchResources(
  query: BusinessResourceSearchQuery
): Promise<ResolvedBusinessResource[]> {
  const res = await collabClient.searchResources(query);
  return res.items;
}

export async function createTaskFromMessage(input: CreateCollaborationTaskInput) {
  return collabClient.createTask(input);
}
