import type {
  BusinessResourceRef,
  BusinessResourceSearchQuery,
  ConversationSummary,
  CreateConversationInput,
  FileRef,
  MessageItem,
  MessageSegment,
  ResolvedBusinessResource,
  UserAvatarSpec,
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

export interface MessageAuthSession {
  authenticated: true;
  user: { id: string; login: string; displayName: string; roles: string[] };
  csrfToken: string;
  expiresAt: string;
}

export class MessageApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'MessageApiError';
  }
}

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
  let parsed: Record<string, unknown> = {};
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    parsed = {};
  }
  if (!res.ok) {
    const err = parsed.error as { code?: string; message?: string } | undefined;
    throw new MessageApiError(
      res.status,
      err?.code ?? `HTTP_${res.status}`,
      err?.message ?? `请求失败 (HTTP ${res.status})`
    );
  }
  return parsed as T;
}

export async function getAuthSession(): Promise<MessageAuthSession> {
  const res = await apiJson<MessageAuthSession>('/api/v1/auth/me');
  setMessageCsrfToken(res.csrfToken);
  return res;
}

export async function redeemLaunchTicket(ticket: string): Promise<MessageAuthSession> {
  const res = await apiJson<MessageAuthSession>('/api/v1/auth/redeem-ticket', {
    method: 'POST',
    body: { ticket },
  });
  setMessageCsrfToken(res.csrfToken);
  return res;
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

export async function listMessages(
  conversationId: string,
  cursor?: { beforeSeq?: number; afterSeq?: number; limit?: number }
): Promise<{ items: MessageItem[]; hasMore: boolean }> {
  const qs = new URLSearchParams();
  if (cursor?.beforeSeq !== undefined) qs.set('beforeSeq', String(cursor.beforeSeq));
  if (cursor?.afterSeq !== undefined) qs.set('afterSeq', String(cursor.afterSeq));
  if (cursor?.limit !== undefined) qs.set('limit', String(cursor.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await apiJson<{ items: MessageItem[]; hasMore?: boolean }>(
    `/api/v1/conversations/${encodeURIComponent(conversationId)}/messages${suffix}`
  );
  return { items: res.items, hasMore: Boolean(res.hasMore) };
}

export async function sendMessage(
  conversationId: string,
  input: {
    body: string;
    segments?: MessageSegment[];
    mentions: BusinessResourceRef[];
    attachments: FileRef[];
    replyToMessageId?: string;
    clientMessageId: string;
  }
): Promise<MessageItem> {
  const res = await apiJson<{ item: MessageItem }>(
    `/api/v1/conversations/${encodeURIComponent(conversationId)}/messages`,
    { method: 'POST', body: input }
  );
  return res.item;
}

export async function markConversationRead(
  conversationId: string,
  lastReadSeq: number
): Promise<void> {
  await apiJson(`/api/v1/conversations/${encodeURIComponent(conversationId)}/read`, {
    method: 'POST',
    body: { lastReadSeq },
  });
}

export async function createTaskFromMessageBff(
  messageId: string,
  input: { title: string; priority?: 'low' | 'normal' | 'high' | 'urgent'; operationId?: string }
): Promise<{ taskId: string; alreadyLinked: boolean }> {
  return apiJson(`/api/v1/messages/${encodeURIComponent(messageId)}/create-task`, {
    method: 'POST',
    body: input,
  });
}

export async function searchResources(
  query: BusinessResourceSearchQuery
): Promise<ResolvedBusinessResource[]> {
  const res = await collabClient.searchResources(query);
  return res.items;
}

export async function resolveResources(
  refs: BusinessResourceRef[]
): Promise<ResolvedBusinessResource[]> {
  if (refs.length === 0) return [];
  return collabClient.resolveResources(refs);
}

export interface ConversationMemberItem {
  userId: string;
  displayName: string;
  subtitle?: string;
  avatar?: UserAvatarSpec | null;
  role: 'owner' | 'member';
  lastReadSeq: number;
  joinedAt: string;
}

export async function listConversationMembers(
  conversationId: string
): Promise<ConversationMemberItem[]> {
  const res = await apiJson<{ items: ConversationMemberItem[] }>(
    `/api/v1/conversations/${encodeURIComponent(conversationId)}/members`
  );
  return res.items;
}

export async function inviteConversationMembers(
  conversationId: string,
  userIds: string[]
): Promise<{ addedUserIds: string[] }> {
  return apiJson(`/api/v1/conversations/${encodeURIComponent(conversationId)}/members`, {
    method: 'POST',
    body: { userIds },
  });
}

export async function removeConversationMember(
  conversationId: string,
  userId: string
): Promise<void> {
  await apiJson(
    `/api/v1/conversations/${encodeURIComponent(conversationId)}/members/${encodeURIComponent(userId)}`,
    { method: 'DELETE' }
  );
}

export async function transferConversationOwner(
  conversationId: string,
  targetUserId: string
): Promise<void> {
  await apiJson(
    `/api/v1/conversations/${encodeURIComponent(conversationId)}/transfer-owner`,
    { method: 'POST', body: { targetUserId } }
  );
}

export async function toggleMessageReaction(
  messageId: string,
  emoji: string
): Promise<{ message: MessageItem; reactions: Record<string, string[]> }> {
  return apiJson(`/api/v1/messages/${encodeURIComponent(messageId)}/reactions`, {
    method: 'POST',
    body: { emoji },
  });
}

export async function recallMessage(messageId: string): Promise<{ message: MessageItem }> {
  return apiJson(`/api/v1/messages/${encodeURIComponent(messageId)}/recall`, {
    method: 'POST',
  });
}

export async function searchConversationMessages(
  conversationId: string,
  q: string
): Promise<MessageItem[]> {
  const qs = new URLSearchParams({ q });
  const res = await apiJson<{ items: MessageItem[] }>(
    `/api/v1/conversations/${encodeURIComponent(conversationId)}/messages/search?${qs.toString()}`
  );
  return res.items;
}

export async function uploadMessageAttachment(
  conversationId: string,
  file: File
): Promise<{ ref?: FileRef; name: string }> {
  const form = new FormData();
  form.append('file', file, file.name);
  const headers: Record<string, string> = {};
  if (csrfToken) headers['x-csrf-token'] = csrfToken;
  const qs = new URLSearchParams({ conversationId, fileName: file.name });
  const res = await fetch(`/api/v1/messages/upload-attachment?${qs.toString()}`, {
    method: 'POST',
    credentials: 'include',
    headers,
    body: form,
  });
  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    parsed = {};
  }
  if (!res.ok) {
    const err = parsed.error as { code?: string; message?: string } | undefined;
    throw new MessageApiError(
      res.status,
      err?.code ?? `HTTP_${res.status}`,
      err?.message ?? '上传附件失败'
    );
  }
  const item = parsed.item as { ref?: FileRef; name?: string } | undefined;
  return { ref: item?.ref, name: item?.name ?? file.name };
}
