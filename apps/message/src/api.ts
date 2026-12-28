import type {
  AggregatedAssetItem,
  AiActiveWorkspaceContext,
  BusinessResourceRef,
  BusinessResourceSearchQuery,
  BusinessResourceSearchResult,
  CollaborationTask,
  ConversationAssetKind,
  ConversationMemberKind,
  ConversationNotifyLevel,
  ConversationSummary,
  CreateConversationInput,
  EditMessageInput,
  FileAccessTier,
  FileRef,
  ForwardMessagesInput,
  GlobalMessageSearchHit,
  MessageItem,
  MessageSegment,
  ResolvedBusinessResource,
  ServerConversationDraft,
  UpdateCollaborationTaskInput,
  UpdateConversationInfoInput,
  UpdateConversationMemberSettingsInput,
  UpsertConversationDraftInput,
  UserAvatarSpec,
} from '@swhi/system-contracts';
import {
  BusinessSessionHttpError,
  createBusinessSessionHttpClient,
  createCollaborationClient,
} from '@swhi/system-sdk/http';

export const httpClient = createBusinessSessionHttpClient({
  csrfHeaderName: 'x-csrf-token',
});

export function setMessageCsrfToken(token: string | null): void {
  httpClient.setCsrfToken(token);
}

const collabClient = createCollaborationClient({
  baseUrl: '/api/v1/collaboration',
  getCsrfToken: () => httpClient.getCsrfToken(),
  fetchImpl: (input, init) => globalThis.fetch(input, init),
});

export interface MessageAuthSession {
  authenticated: true;
  user: { id: string; login: string; displayName: string; roles: string[] };
  csrfToken: string;
  expiresAt: string;
}

export class MessageApiError extends BusinessSessionHttpError {
  constructor(status: number, code: string, message: string) {
    super({ status, code, message });
    this.name = 'MessageApiError';
  }
}

async function mapHttpError<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise;
  } catch (err) {
    if (err instanceof BusinessSessionHttpError) {
      throw new MessageApiError(err.status, err.code, err.message);
    }
    throw err;
  }
}

export async function getAuthSession(options?: {
  forceVerify?: boolean;
}): Promise<MessageAuthSession> {
  return mapHttpError(
    httpClient.getSession<MessageAuthSession>(
      options?.forceVerify ? { query: { forceVerify: '1' } } : undefined
    )
  );
}

export async function logoutMessageSession(): Promise<void> {
  await httpClient.logout();
}

export async function redeemLaunchTicket(ticket: string): Promise<MessageAuthSession> {
  return mapHttpError(httpClient.redeemLaunchTicket<MessageAuthSession>(ticket));
}

export async function listConversations(): Promise<ConversationSummary[]> {
  const res = await mapHttpError(
    httpClient.requestJson<{ items: ConversationSummary[] }>('/api/v1/conversations')
  );
  return res.items;
}

export async function createConversation(
  input: CreateConversationInput
): Promise<ConversationSummary> {
  const res = await mapHttpError(
    httpClient.requestJson<{ item: ConversationSummary }>('/api/v1/conversations', {
      method: 'POST',
      body: input,
    })
  );
  return res.item;
}

export async function openOrCreateAgentConversation(
  slug: string,
  title?: string
): Promise<ConversationSummary> {
  const res = await mapHttpError(
    httpClient.requestJson<{ item: ConversationSummary }>(
      `/api/v1/agents/${encodeURIComponent(slug)}/conversation`,
      {
        method: 'POST',
        body: title ? { title } : {},
      }
    )
  );
  return res.item;
}

export async function stopAgentConversation(
  conversationId: string
): Promise<{ ok: true; stopped: boolean }> {
  return mapHttpError(
    httpClient.requestJson<{ ok: true; stopped: boolean }>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/agent/stop`,
      { method: 'POST', body: {} }
    )
  );
}

export async function updateConversationSettings(
  conversationId: string,
  input: UpdateConversationMemberSettingsInput
): Promise<{
  notifyLevel: ConversationNotifyLevel;
  pinnedAt: string | null;
  archivedAt: string | null;
}> {
  const res = await mapHttpError(
    httpClient.requestJson<{
      ok: boolean;
      settings: {
        notifyLevel: ConversationNotifyLevel;
        pinnedAt: string | null;
        archivedAt: string | null;
      };
    }>(`/api/v1/conversations/${encodeURIComponent(conversationId)}/settings`, {
      method: 'PATCH',
      body: input,
    })
  );
  return res.settings;
}

export async function updateConversationInfo(
  conversationId: string,
  input: UpdateConversationInfoInput
): Promise<ConversationSummary> {
  const res = await mapHttpError(
    httpClient.requestJson<{ item: ConversationSummary }>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}`,
      {
        method: 'PATCH',
        body: input,
      }
    )
  );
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
  const res = await mapHttpError(
    httpClient.requestJson<{ items: MessageItem[]; hasMore?: boolean }>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/messages${suffix}`
    )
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
    attachmentAccessTier?: FileAccessTier;
    attachmentExpiresAt?: string;
    replyToMessageId?: string;
    activeContext?: AiActiveWorkspaceContext | null;
    clientMessageId: string;
  }
): Promise<MessageItem> {
  const res = await mapHttpError(
    httpClient.requestJson<{ item: MessageItem }>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/messages`,
      { method: 'POST', body: input }
    )
  );
  return res.item;
}

export async function editMessage(
  messageId: string,
  input: EditMessageInput
): Promise<MessageItem> {
  const res = await mapHttpError(
    httpClient.requestJson<{ item: MessageItem }>(
      `/api/v1/messages/${encodeURIComponent(messageId)}`,
      { method: 'PATCH', body: input }
    )
  );
  return res.item;
}

export async function forwardMessages(
  input: ForwardMessagesInput
): Promise<{ items: MessageItem[]; targetCount: number }> {
  return mapHttpError(
    httpClient.requestJson<{ items: MessageItem[]; targetCount: number }>(
      '/api/v1/messages/forward',
      { method: 'POST', body: input }
    )
  );
}

export async function markConversationRead(
  conversationId: string,
  lastReadSeq: number
): Promise<void> {
  await mapHttpError(
    httpClient.requestJson(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/read`,
      { method: 'POST', body: { lastReadSeq } }
    )
  );
}

export async function sendTypingStatus(
  conversationId: string,
  isTyping: boolean
): Promise<void> {
  await mapHttpError(
    httpClient.requestJson(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/typing`,
      { method: 'POST', body: { isTyping } }
    )
  );
}

export async function createTaskFromMessageBff(
  messageId: string,
  input: {
    title: string;
    description?: string;
    priority?: 'low' | 'normal' | 'high' | 'urgent';
    assigneeUserId?: string;
    dueAt?: string;
    operationId?: string;
  }
): Promise<{ taskId: string; alreadyLinked: boolean }> {
  return mapHttpError(
    httpClient.requestJson(`/api/v1/messages/${encodeURIComponent(messageId)}/create-task`, {
      method: 'POST',
      body: input,
    })
  );
}

export async function searchResourcesWithStatus(
  query: BusinessResourceSearchQuery
): Promise<BusinessResourceSearchResult> {
  return collabClient.searchResources(query);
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
  departmentName?: string | null;
  departmentPath?: string | null;
  username?: string | null;
  avatar?: UserAvatarSpec | null;
  role: 'owner' | 'member';
  memberKind?: ConversationMemberKind;
  lastReadSeq: number;
  joinedAt: string;
}

export async function listConversationMembers(
  conversationId: string
): Promise<ConversationMemberItem[]> {
  const res = await mapHttpError(
    httpClient.requestJson<{ items: ConversationMemberItem[] }>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/members`
    )
  );
  return res.items;
}

export async function inviteConversationMembers(
  conversationId: string,
  userIds: string[]
): Promise<{ addedUserIds: string[] }> {
  return mapHttpError(
    httpClient.requestJson(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/members`,
      { method: 'POST', body: { userIds } }
    )
  );
}

export async function removeConversationMember(
  conversationId: string,
  userId: string
): Promise<void> {
  await mapHttpError(
    httpClient.requestJson(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/members/${encodeURIComponent(userId)}`,
      { method: 'DELETE' }
    )
  );
}

export async function transferConversationOwner(
  conversationId: string,
  targetUserId: string
): Promise<void> {
  await mapHttpError(
    httpClient.requestJson(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/transfer-owner`,
      { method: 'POST', body: { targetUserId } }
    )
  );
}

export async function toggleMessageReaction(
  messageId: string,
  emoji: string
): Promise<{ message: MessageItem; reactions: Record<string, string[]> }> {
  return mapHttpError(
    httpClient.requestJson(`/api/v1/messages/${encodeURIComponent(messageId)}/reactions`, {
      method: 'POST',
      body: { emoji },
    })
  );
}

export async function recallMessage(messageId: string): Promise<{ message: MessageItem }> {
  return mapHttpError(
    httpClient.requestJson(`/api/v1/messages/${encodeURIComponent(messageId)}/recall`, {
      method: 'POST',
    })
  );
}

export async function searchConversationMessages(
  conversationId: string,
  q: string
): Promise<MessageItem[]> {
  const qs = new URLSearchParams({ q });
  const res = await mapHttpError(
    httpClient.requestJson<{ items: MessageItem[] }>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/messages/search?${qs.toString()}`
    )
  );
  return res.items;
}

export async function searchGlobalMessages(params: {
  q: string;
  conversationId?: string;
  onlyWithAttachments?: boolean;
  limit?: number;
}): Promise<{ items: GlobalMessageSearchHit[]; hasMore: boolean }> {
  const qs = new URLSearchParams({ q: params.q });
  if (params.conversationId) qs.set('conversationId', params.conversationId);
  if (params.onlyWithAttachments) qs.set('onlyWithAttachments', 'true');
  if (params.limit !== undefined) qs.set('limit', String(params.limit));
  return mapHttpError(
    httpClient.requestJson<{ items: GlobalMessageSearchHit[]; hasMore: boolean }>(
      `/api/v1/search/messages?${qs.toString()}`
    )
  );
}

export async function listAggregatedAssets(params: {
  kind: ConversationAssetKind;
  conversationId?: string;
  q?: string;
  limit?: number;
}): Promise<AggregatedAssetItem[]> {
  const qs = new URLSearchParams({ kind: params.kind });
  if (params.conversationId) qs.set('conversationId', params.conversationId);
  if (params.q?.trim()) qs.set('q', params.q.trim());
  if (params.limit !== undefined) qs.set('limit', String(params.limit));
  const res = await mapHttpError(
    httpClient.requestJson<{ items: AggregatedAssetItem[] }>(`/api/v1/assets?${qs.toString()}`)
  );
  return res.items;
}

export async function listConversationDrafts(): Promise<ServerConversationDraft[]> {
  const res = await mapHttpError(
    httpClient.requestJson<{ items: ServerConversationDraft[] }>('/api/v1/drafts')
  );
  return res.items;
}

export async function saveConversationDraft(
  conversationId: string,
  input: UpsertConversationDraftInput
): Promise<ServerConversationDraft | null> {
  const res = await mapHttpError(
    httpClient.requestJson<{ item: ServerConversationDraft | null }>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/draft`,
      { method: 'PUT', body: input }
    )
  );
  return res.item;
}

export interface CollaborationTaskDetailResponse {
  item: CollaborationTask;
  creatorDisplayName: string | null;
  sourceConversationId: string | null;
  sourceMessageId: string | null;
  expired: boolean;
}

export async function fetchCollaborationTaskDetail(
  taskId: string
): Promise<CollaborationTaskDetailResponse> {
  return mapHttpError(
    httpClient.requestJson<CollaborationTaskDetailResponse>(
      `/api/v1/collaboration/tasks/${encodeURIComponent(taskId)}`
    )
  );
}

export async function updateCollaborationTask(
  taskId: string,
  patch: UpdateCollaborationTaskInput
): Promise<CollaborationTaskDetailResponse> {
  return mapHttpError(
    httpClient.requestJson<CollaborationTaskDetailResponse>(
      `/api/v1/collaboration/tasks/${encodeURIComponent(taskId)}`,
      { method: 'PATCH', body: patch }
    )
  );
}

export async function uploadMessageAttachment(
  conversationId: string,
  file: File
): Promise<{ ref?: FileRef; name: string }> {
  const form = new FormData();
  form.append('file', file, file.name);
  const qs = new URLSearchParams({ conversationId, fileName: file.name });
  const parsed = await mapHttpError(
    httpClient.uploadFormData<{ item?: { ref?: FileRef; name?: string } }>(
      `/api/v1/messages/upload-attachment?${qs.toString()}`,
      form,
      { fallbackErrorMessage: '上传附件失败' }
    )
  );
  return { ref: parsed.item?.ref, name: parsed.item?.name ?? file.name };
}
