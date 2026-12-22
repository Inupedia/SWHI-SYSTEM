import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import type {
  ConversationKind,
  ConversationReadEvent,
  MessageSegment,
  TypingUpdatedEvent,
} from '@swhi/system-contracts';
import { sendTypingStatus, type ConversationMemberItem } from './api';
import { segmentsToPlainText } from './chat-format';

export interface TypingPeer {
  userId: string;
  displayName: string;
  expiresAt: number;
}

export interface MessageReadReceiptSummary {
  label: string;
  allRead: boolean;
  readCount: number;
  totalPeers: number;
  interactive: boolean;
  readMembers: ConversationMemberItem[];
  unreadMembers: ConversationMemberItem[];
}

export function computeMessageReadReceipt(params: {
  messageSeq: number;
  senderUserId: string;
  conversationKind?: ConversationKind;
  members: readonly ConversationMemberItem[];
}): MessageReadReceiptSummary | null {
  const peerHumans = params.members.filter(
    (m) => m.userId !== params.senderUserId && (m.memberKind ?? 'user') !== 'agent'
  );
  const totalPeers = peerHumans.length;
  if (totalPeers === 0) return null;

  const readMembers: ConversationMemberItem[] = [];
  const unreadMembers: ConversationMemberItem[] = [];
  for (const m of peerHumans) {
    if (m.lastReadSeq >= params.messageSeq) readMembers.push(m);
    else unreadMembers.push(m);
  }
  const readCount = readMembers.length;
  const allRead = readCount >= totalPeers;
  const isDirect = params.conversationKind === 'direct';

  const label = isDirect
    ? allRead
      ? '已读'
      : '未读'
    : allRead
      ? '全部已读'
      : readCount > 0
        ? `${readCount} 人已读`
        : '未读';

  return {
    label,
    allRead,
    readCount,
    totalPeers,
    interactive: !isDirect,
    readMembers,
    unreadMembers,
  };
}

export function formatTypingSummary(peers: readonly Pick<TypingPeer, 'displayName'>[]): string {
  if (peers.length === 0) return '';
  if (peers.length === 1) return `${peers[0]!.displayName} 正在输入...`;
  if (peers.length === 2) {
    return `${peers[0]!.displayName}、${peers[1]!.displayName} 正在输入...`;
  }
  return `${peers[0]!.displayName}、${peers[1]!.displayName} 等 ${peers.length} 人正在输入...`;
}

const TYPING_TTL_MS = 4_500;
const TYPING_THROTTLE_MS = 2_400;
const TYPING_IDLE_STOP_MS = 3_600;

export function useRealtimePresence(params: {
  currentUserId: string | null;
  activeConvId: string | null;
  setMembersByConv: Dispatch<SetStateAction<Record<string, ConversationMemberItem[]>>>;
}) {
  const { currentUserId, activeConvId, setMembersByConv } = params;
  const [typingByConv, setTypingByConv] = useState<Record<string, TypingPeer[]>>({});
  const lastTypingSentAtRef = useRef<Record<string, number>>({});
  const activeTypingTimerRef = useRef<Record<string, number>>({});

  const hasAnyTyping = useMemo(
    () => Object.values(typingByConv).some((list) => list.length > 0),
    [typingByConv]
  );

  useEffect(() => {
    if (!hasAnyTyping) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setTypingByConv((prev) => {
        let changed = false;
        const next: Record<string, TypingPeer[]> = {};
        for (const [cid, list] of Object.entries(prev)) {
          const alive = list.filter((p) => p.expiresAt > now);
          if (alive.length !== list.length) changed = true;
          if (alive.length > 0) next[cid] = alive;
        }
        return changed ? next : prev;
      });
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [hasAnyTyping]);

  useEffect(() => {
    const timers = activeTypingTimerRef.current;
    return () => {
      for (const t of Object.values(timers)) {
        window.clearTimeout(t);
      }
    };
  }, []);

  const handleTypingUpdated = useCallback(
    (ev: TypingUpdatedEvent) => {
      if (currentUserId && ev.userId === currentUserId) return;
      setTypingByConv((prev) => {
        const cur = prev[ev.conversationId] ?? [];
        const rest = cur.filter((p) => p.userId !== ev.userId);
        if (!ev.isTyping) {
          if (rest.length === cur.length) return prev;
          const next = { ...prev };
          if (rest.length > 0) next[ev.conversationId] = rest;
          else delete next[ev.conversationId];
          return next;
        }
        return {
          ...prev,
          [ev.conversationId]: [
            ...rest,
            {
              userId: ev.userId,
              displayName: ev.displayName,
              expiresAt: Date.now() + TYPING_TTL_MS,
            },
          ],
        };
      });
    },
    [currentUserId]
  );

  const clearPeerTyping = useCallback((conversationId: string, userId: string) => {
    setTypingByConv((prev) => {
      const cur = prev[conversationId];
      if (!cur || !cur.some((p) => p.userId === userId)) return prev;
      const rest = cur.filter((p) => p.userId !== userId);
      const next = { ...prev };
      if (rest.length > 0) next[conversationId] = rest;
      else delete next[conversationId];
      return next;
    });
  }, []);

  const stopComposerTyping = useCallback((conversationId: string | null) => {
    if (!conversationId) return;
    const timer = activeTypingTimerRef.current[conversationId];
    if (timer !== undefined) {
      window.clearTimeout(timer);
      delete activeTypingTimerRef.current[conversationId];
    }
    if (lastTypingSentAtRef.current[conversationId]) {
      delete lastTypingSentAtRef.current[conversationId];
      void sendTypingStatus(conversationId, false).catch(() => {});
    }
  }, []);

  const notifyTypingActivity = useCallback(
    (conversationId: string, segments: readonly MessageSegment[]) => {
      const hasText = segmentsToPlainText(segments).trim().length > 0;
      if (!hasText) {
        stopComposerTyping(conversationId);
        return;
      }
      const now = Date.now();
      const prevSent = lastTypingSentAtRef.current[conversationId] ?? 0;
      if (now - prevSent >= TYPING_THROTTLE_MS) {
        lastTypingSentAtRef.current[conversationId] = now;
        void sendTypingStatus(conversationId, true).catch(() => {});
      }
      if (activeTypingTimerRef.current[conversationId] !== undefined) {
        window.clearTimeout(activeTypingTimerRef.current[conversationId]);
      }
      activeTypingTimerRef.current[conversationId] = window.setTimeout(() => {
        delete activeTypingTimerRef.current[conversationId];
        delete lastTypingSentAtRef.current[conversationId];
        void sendTypingStatus(conversationId, false).catch(() => {});
      }, TYPING_IDLE_STOP_MS);
    },
    [stopComposerTyping]
  );

  const handleConversationRead = useCallback(
    (ev: ConversationReadEvent) => {
      setMembersByConv((prev) => {
        const list = prev[ev.conversationId];
        if (!list) return prev;
        let changed = false;
        const nextList = list.map((m) => {
          if (m.userId === ev.userId && ev.lastReadSeq > m.lastReadSeq) {
            changed = true;
            return { ...m, lastReadSeq: ev.lastReadSeq };
          }
          return m;
        });
        return changed ? { ...prev, [ev.conversationId]: nextList } : prev;
      });
    },
    [setMembersByConv]
  );

  const activeTypingUsers = useMemo(
    () => (activeConvId ? (typingByConv[activeConvId] ?? []) : []),
    [activeConvId, typingByConv]
  );

  return {
    activeTypingUsers,
    handleTypingUpdated,
    clearPeerTyping,
    notifyTypingActivity,
    stopComposerTyping,
    handleConversationRead,
  };
}
