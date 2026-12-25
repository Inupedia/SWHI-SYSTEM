import { useEffect, useRef } from 'react';
import {
  MENTION_ALL_USER_ID,
  type AgentStatusEvent,
  type ConversationPatchSummary,
  type ConversationReadEvent,
  type ConversationSummary,
  type DraftUpdatedEvent,
  type MessageDeltaEvent,
  type MessageItem,
  type TypingUpdatedEvent,
} from '@swhi/system-contracts';
import { markConversationRead } from './api';
import { sortConversationsPinnedFirst } from './chat-format';

export function mergeMessagesById(
  existing: MessageItem[],
  incoming: MessageItem[]
): MessageItem[] {
  const map = new Map<string, MessageItem>();
  for (const m of existing) map.set(m.id, m);
  for (const m of incoming) map.set(m.id, m);
  return Array.from(map.values()).sort((a, b) => a.seq - b.seq);
}

/**
 * Patches the local conversation sidebar list in O(1) upon `message.created` or `message.updated`,
 * eliminating full `GET /api/v1/conversations` refetch storms on every incoming chat message.
 * Returns `matched: false` only when the conversation ID is unknown locally (triggering a one-off refresh).
 */
export function patchConversationListOnMessage(
  conversations: ConversationSummary[],
  params: {
    eventType: 'message.created' | 'message.updated';
    conversationId: string;
    message: MessageItem;
    summary?: ConversationPatchSummary;
    currentUserId: string | null;
    isActivelyReading: boolean;
  }
): { next: ConversationSummary[]; matched: boolean } {
  const idx = conversations.findIndex((c) => c.id === params.conversationId);
  if (idx === -1) {
    return { next: conversations, matched: false };
  }
  const cur = conversations[idx]!;
  const isFromSelf = Boolean(
    params.currentUserId && params.message.senderUserId === params.currentUserId
  );

  let nextPreview = cur.lastMessagePreview;
  let nextLastAt = cur.lastMessageAt;
  let nextUpdatedAt = cur.updatedAt;

  if (params.eventType === 'message.created' || params.summary) {
    const fallbackPreview = params.message.recalledAt
      ? '此消息已撤回'
      : params.message.body.replace(/\s+/g, ' ').trim().slice(0, 120) ||
        (params.message.attachments.length > 0 ? '[文件]' : cur.lastMessagePreview);
    nextPreview = params.summary?.lastMessagePreview ?? fallbackPreview;
    nextLastAt = params.summary?.lastMessageAt ?? params.message.createdAt;
    nextUpdatedAt = params.summary?.updatedAt ?? params.message.createdAt;
  }

  let nextUnread = cur.unreadCount;
  let nextMentionMe = Boolean(cur.hasUnreadMentionMe);

  if (params.eventType === 'message.created') {
    if (isFromSelf || params.isActivelyReading) {
      nextUnread = 0;
      nextMentionMe = false;
    } else {
      nextUnread = cur.unreadCount + 1;
      const mentionedIds =
        params.summary?.mentionedUserIds ??
        params.message.mentions.filter((m) => m.type === 'user').map((m) => m.id);
      const hasAll =
        Boolean(params.summary?.hasMentionAll) ||
        params.message.mentions.some((m) => m.type === 'user' && m.id === MENTION_ALL_USER_ID);
      const mentionsCurrent = Boolean(
        params.currentUserId && (hasAll || mentionedIds.includes(params.currentUserId))
      );
      nextMentionMe = Boolean(cur.hasUnreadMentionMe || mentionsCurrent);
    }
  } else if (params.message.recalledAt && !isFromSelf && cur.unreadCount > 0) {
    nextUnread = Math.max(0, cur.unreadCount - 1);
  }

  const patched: ConversationSummary = {
    ...cur,
    lastMessagePreview: nextPreview,
    lastMessageAt: nextLastAt,
    updatedAt: nextUpdatedAt,
    unreadCount: nextUnread,
    hasUnreadMentionMe: nextMentionMe,
  };
  const copy = [...conversations];
  copy[idx] = patched;
  return {
    next: sortConversationsPinnedFirst(copy),
    matched: true,
  };
}

/**
 * Applies a reserved `message.delta` streaming chunk onto an in-memory message list.
 * Kept pure so streaming agent bubble transitions can be verified deterministically without live LLMs.
 */
export function applyMessageDelta(
  existing: MessageItem[],
  delta: MessageDeltaEvent
): MessageItem[] {
  const idx = existing.findIndex((m) => m.id === delta.messageId);
  if (idx === -1) {
    const initialMeta: Record<string, unknown> = {};
    if (delta.agentSlug) initialMeta.agentSlug = delta.agentSlug;
    if (delta.reasoningDelta) initialMeta.reasoningContent = delta.reasoningDelta;
    const placeholder: MessageItem = {
      id: delta.messageId,
      seq: delta.seq,
      conversationId: delta.conversationId,
      senderUserId: delta.senderUserId ?? '00000000-0000-4000-8000-000000000000',
      senderDisplayName: delta.senderDisplayName ?? '智能体',
      senderKind: 'agent',
      status: delta.status,
      body: delta.deltaText,
      metadata: Object.keys(initialMeta).length > 0 ? initialMeta : null,
      mentions: [],
      attachments: [],
      linkedTaskId: null,
      createdAt: new Date().toISOString(),
    };
    return mergeMessagesById(existing, [placeholder]);
  }
  const target = existing[idx]!;
  const prevMeta = (target.metadata ?? {}) as Record<string, unknown>;
  const prevReasoning =
    typeof prevMeta.reasoningContent === 'string' ? prevMeta.reasoningContent : '';
  const nextReasoning = delta.reasoningDelta
    ? `${prevReasoning}${delta.reasoningDelta}`
    : prevReasoning;
  const nextMeta: Record<string, unknown> = {
    ...prevMeta,
    ...(delta.agentSlug ? { agentSlug: delta.agentSlug } : {}),
    ...(nextReasoning ? { reasoningContent: nextReasoning } : {}),
  };
  const updated: MessageItem = {
    ...target,
    senderUserId: delta.senderUserId ?? target.senderUserId,
    senderDisplayName: delta.senderDisplayName ?? target.senderDisplayName,
    body: `${target.body}${delta.deltaText}`,
    metadata: Object.keys(nextMeta).length > 0 ? nextMeta : target.metadata,
    status: delta.status,
  };
  const next = [...existing];
  next[idx] = updated;
  return next;
}

export interface ConversationUpdatedPayload {
  conversationId: string;
  title?: string;
  announcement?: string | null;
  announcementUpdatedAt?: string | null;
}

export interface MessageStreamHandlers {
  currentUserId: string | null;
  activeConvRef: React.MutableRefObject<string | null>;
  canMarkReadNow: () => boolean;
  onMessageCreated: (
    conversationId: string,
    message: MessageItem,
    summary?: ConversationPatchSummary
  ) => void;
  onMessageUpdated?: (
    conversationId: string,
    message: MessageItem,
    summary?: ConversationPatchSummary
  ) => void;
  onTypingUpdated?: (event: TypingUpdatedEvent) => void;
  onConversationRead?: (event: ConversationReadEvent) => void;
  onDraftUpdated?: (event: DraftUpdatedEvent) => void;
  onMessageDelta?: (delta: MessageDeltaEvent) => void;
  onAgentStatus?: (status: AgentStatusEvent) => void;
  onConversationUpdated?: (payload: ConversationUpdatedPayload) => void;
  onTaskLinked: (conversationId: string, messageId: string, taskId: string) => void;
  onRefreshConversations: () => void;
  onCatchUpActive: (convId: string) => void;
  onSelfRemovedFromConversation?: (conversationId: string) => void;
  onConversationMembersChanged?: (conversationId: string) => void;
  onSessionExpired?: () => void;
  onSessionLocked?: () => void;
}

/**
 * Maintains ONE long-lived SSE connection per authenticated session (`enabled` + `sessionKey`).
 * Event handlers are read through `handlersRef`, so typing, switching conversations, opening drawers,
 * or receiving messages NEVER tears down or reconnects the EventSource (R03).
 */
export function useMessageStream(
  params: {
    enabled: boolean;
    sessionKey: string | null;
  } & MessageStreamHandlers
): void {
  const { enabled, sessionKey } = params;
  const handlersRef = useRef<MessageStreamHandlers>(params);
  handlersRef.current = params;

  useEffect(() => {
    if (!enabled || !sessionKey || typeof EventSource === 'undefined') return;
    let connectedBefore = false;
    const es = new EventSource('/api/v1/stream', { withCredentials: true });

    const runReconnectSync = () => {
      const h = handlersRef.current;
      h.onRefreshConversations();
      if (h.activeConvRef.current) h.onCatchUpActive(h.activeConvRef.current);
    };

    es.addEventListener('connected', (ev) => {
      let fullSyncRequired = true;
      try {
        const raw = (ev as MessageEvent<string>).data;
        if (raw) {
          const parsed = JSON.parse(raw) as { fullSyncRequired?: boolean };
          if (typeof parsed.fullSyncRequired === 'boolean') {
            fullSyncRequired = parsed.fullSyncRequired;
          }
        }
      } catch {
        fullSyncRequired = true;
      }
      if (connectedBefore && fullSyncRequired) {
        runReconnectSync();
      }
      connectedBefore = true;
    });

    es.addEventListener('message.created', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as {
          conversationId: string;
          message?: MessageItem;
          summary?: ConversationPatchSummary;
        };
        const h = handlersRef.current;
        if (data.message) {
          h.onMessageCreated(data.conversationId, data.message, data.summary);
          if (data.conversationId === h.activeConvRef.current && h.canMarkReadNow()) {
            void markConversationRead(data.conversationId, data.message.seq).catch(() => {});
          }
        }
      } catch {
        // ignore malformed SSE payload
      }
    });

    es.addEventListener('message.updated', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as {
          conversationId: string;
          message?: MessageItem;
          summary?: ConversationPatchSummary;
        };
        if (data.message) {
          handlersRef.current.onMessageUpdated?.(
            data.conversationId,
            data.message,
            data.summary
          );
        }
      } catch {
        // ignore malformed SSE payload
      }
    });

    es.addEventListener('typing.updated', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as TypingUpdatedEvent;
        if (data.conversationId && data.userId) {
          handlersRef.current.onTypingUpdated?.(data);
        }
      } catch {
        // ignore
      }
    });

    es.addEventListener('conversation.read', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as ConversationReadEvent;
        if (data.conversationId && data.userId) {
          handlersRef.current.onConversationRead?.(data);
        }
      } catch {
        // ignore
      }
    });

    es.addEventListener('draft.updated', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as DraftUpdatedEvent;
        if (data.conversationId && data.userId) {
          handlersRef.current.onDraftUpdated?.(data);
        }
      } catch {
        // ignore
      }
    });

    // Reserved ADR-030 SSE slot: streaming agent message delta
    es.addEventListener('message.delta', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as MessageDeltaEvent;
        if (data.conversationId && data.messageId) {
          handlersRef.current.onMessageDelta?.(data);
        }
      } catch {
        // ignore
      }
    });

    // Reserved ADR-030 SSE slot: agent thinking / tool-calling status
    es.addEventListener('agent.status', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as AgentStatusEvent;
        if (data.conversationId && data.agentId) {
          handlersRef.current.onAgentStatus?.(data);
        }
      } catch {
        // ignore
      }
    });

    es.addEventListener('conversation.updated', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as ConversationUpdatedPayload;
        if (data.conversationId) {
          handlersRef.current.onConversationUpdated?.(data);
        }
      } catch {
        // ignore
      }
    });

    es.addEventListener('message.task_linked', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as {
          conversationId?: string;
          messageId?: string;
          linkedTaskId?: string;
        };
        if (data.conversationId && data.messageId && data.linkedTaskId) {
          handlersRef.current.onTaskLinked(data.conversationId, data.messageId, data.linkedTaskId);
        }
      } catch {
        // ignore
      }
    });

    es.addEventListener('member.added', (ev) => {
      const h = handlersRef.current;
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as { conversationId?: string };
        if (data.conversationId) h.onConversationMembersChanged?.(data.conversationId);
      } catch {
        // ignore
      }
      h.onRefreshConversations();
    });

    es.addEventListener('member.removed', (ev) => {
      const h = handlersRef.current;
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as {
          conversationId?: string;
          userId?: string;
        };
        if (data.conversationId) {
          if (data.userId && data.userId === h.currentUserId) {
            h.onSelfRemovedFromConversation?.(data.conversationId);
          } else {
            h.onConversationMembersChanged?.(data.conversationId);
          }
        }
      } catch {
        // ignore
      }
      h.onRefreshConversations();
    });

    es.addEventListener('session.expired', () => {
      es.close();
      handlersRef.current.onSessionExpired?.();
    });
    es.addEventListener('session.locked', () => {
      es.close();
      handlersRef.current.onSessionLocked?.();
    });

    const handleOnline = () => runReconnectSync();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') runReconnectSync();
    };
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      es.close();
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [enabled, sessionKey]);
}
