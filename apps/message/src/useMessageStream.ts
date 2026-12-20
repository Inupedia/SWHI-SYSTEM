import { useEffect } from 'react';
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

export function useMessageStream(params: {
  enabled: boolean;
  activeConvRef: React.MutableRefObject<string | null>;
  canMarkReadNow: () => boolean;
  onMessageCreated: (conversationId: string, message: MessageItem) => void;
  onTaskLinked: (conversationId: string, messageId: string, taskId: string) => void;
  onRefreshConversations: () => void;
  onCatchUpActive: (convId: string) => void;
  onSessionExpired?: () => void;
  onSessionLocked?: () => void;
}): void {
  const {
    enabled,
    activeConvRef,
    canMarkReadNow,
    onMessageCreated,
    onTaskLinked,
    onRefreshConversations,
    onCatchUpActive,
    onSessionExpired,
    onSessionLocked,
  } = params;

  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined') return;
    let connectedBefore = false;
    const es = new EventSource('/api/v1/stream', { withCredentials: true });

    const runReconnectSync = () => {
      onRefreshConversations();
      if (activeConvRef.current) onCatchUpActive(activeConvRef.current);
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
        if (data.message) {
          onMessageCreated(data.conversationId, data.message);
          if (data.conversationId === activeConvRef.current && canMarkReadNow()) {
            void markConversationRead(data.conversationId, data.message.seq).catch(() => {});
          }
        }
        onRefreshConversations();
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
          onTaskLinked(data.conversationId, data.messageId, data.linkedTaskId);
        }
      } catch {
        // ignore
      }
    });

    es.addEventListener('member.added', () => onRefreshConversations());
    es.addEventListener('member.removed', () => onRefreshConversations());
    es.addEventListener('session.expired', () => {
      es.close();
      onSessionExpired?.();
    });
    es.addEventListener('session.locked', () => {
      es.close();
      onSessionLocked?.();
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
  }, [
    enabled,
    activeConvRef,
    canMarkReadNow,
    onMessageCreated,
    onTaskLinked,
    onRefreshConversations,
    onCatchUpActive,
    onSessionExpired,
    onSessionLocked,
  ]);
}
