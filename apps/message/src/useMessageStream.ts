import { useEffect, useRef } from 'react';
import type { MessageItem } from '@swhi/system-contracts';
import { markConversationRead } from './api';

export function mergeMessagesById(
  existing: MessageItem[],
  incoming: MessageItem[]
): MessageItem[] {
  const map = new Map<string, MessageItem>();
  for (const m of existing) map.set(m.id, m);
  for (const m of incoming) map.set(m.id, m);
  return Array.from(map.values()).sort((a, b) => a.seq - b.seq);
}

export interface MessageStreamHandlers {
  activeConvRef: React.MutableRefObject<string | null>;
  canMarkReadNow: () => boolean;
  onMessageCreated: (conversationId: string, message: MessageItem) => void;
  onTaskLinked: (conversationId: string, messageId: string, taskId: string) => void;
  onRefreshConversations: () => void;
  onCatchUpActive: (convId: string) => void;
  onMemberRemoved?: (conversationId: string) => void;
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

    es.addEventListener('connected', () => {
      if (connectedBefore) runReconnectSync();
      connectedBefore = true;
    });

    es.addEventListener('message.created', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as {
          conversationId: string;
          message?: MessageItem;
        };
        const h = handlersRef.current;
        if (data.message) {
          h.onMessageCreated(data.conversationId, data.message);
          if (data.conversationId === h.activeConvRef.current && h.canMarkReadNow()) {
            void markConversationRead(data.conversationId, data.message.seq).catch(() => {});
          }
        }
        h.onRefreshConversations();
      } catch {
        // ignore malformed SSE payload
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

    es.addEventListener('member.added', () => handlersRef.current.onRefreshConversations());
    es.addEventListener('member.removed', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as { conversationId?: string };
        if (data.conversationId) {
          handlersRef.current.onMemberRemoved?.(data.conversationId);
        }
      } catch {
        // ignore
      }
      handlersRef.current.onRefreshConversations();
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
