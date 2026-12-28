import {
  useCallback,
  useEffect,
  useRef,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';
import type { ConversationSummary, MessageItem } from '@swhi/system-contracts';
import { getActiveMessageWorkspaceSdk } from './agent-actions-client';
import {
  listConversationMembers,
  listConversations,
  listMessages,
  markConversationRead,
  MessageApiError,
  type ConversationMemberItem,
} from './api';
import { sortConversationsPinnedFirst } from './chat-format';
import { mergeMessagesById as mergeById } from './useMessageStream';

export function useMessageSync(params: {
  bootState: 'loading' | 'ready' | 'locked' | 'error';
  sessionEpochRef: MutableRefObject<number>;
  windowActiveRef: MutableRefObject<boolean>;
  nearBottomRef: MutableRefObject<boolean>;
  activeConvId: string | null;
  activeConvRef: MutableRefObject<string | null>;
  syncedSeqByConvRef: MutableRefObject<Record<string, number>>;
  reportedReadSeqByConvRef: MutableRefObject<Record<string, number>>;
  inFlightReadSeqByConvRef: MutableRefObject<Record<string, number>>;
  setBootState: (s: 'loading' | 'ready' | 'locked' | 'error') => void;
  setConversations: Dispatch<SetStateAction<ConversationSummary[]>>;
  setActiveConvId: Dispatch<SetStateAction<string | null>>;
  setMessagesByConv: Dispatch<SetStateAction<Record<string, MessageItem[]>>>;
  setHasMoreByConv: Dispatch<SetStateAction<Record<string, boolean>>>;
  setMembersByConv: Dispatch<SetStateAction<Record<string, ConversationMemberItem[]>>>;
  setMembersLoading: Dispatch<SetStateAction<boolean>>;
  setUnseenBelowByConv: Dispatch<SetStateAction<Record<string, number>>>;
  evictConversationState: (validIds: Set<string>) => void;
  notifyStatus: (msg: string) => void;
}) {
  const {
    bootState,
    sessionEpochRef,
    windowActiveRef,
    nearBottomRef,
    activeConvId,
    activeConvRef,
    syncedSeqByConvRef,
    reportedReadSeqByConvRef,
    inFlightReadSeqByConvRef,
    setBootState,
    setConversations,
    setActiveConvId,
    setMessagesByConv,
    setHasMoreByConv,
    setMembersByConv,
    setMembersLoading,
    setUnseenBelowByConv,
    evictConversationState,
    notifyStatus,
  } = params;

  const catchingUpRef = useRef<Set<string>>(new Set());

  const canMarkReadNow = useCallback(
    () =>
      windowActiveRef.current &&
      document.visibilityState === 'visible' &&
      nearBottomRef.current,
    [nearBottomRef, windowActiveRef]
  );

  const reportConversationRead = useCallback(
    (cid: string, seq: number) => {
      if (seq <= 0) return;
      const highWater = Math.max(
        reportedReadSeqByConvRef.current[cid] ?? 0,
        inFlightReadSeqByConvRef.current[cid] ?? 0
      );
      if (seq <= highWater) return;
      inFlightReadSeqByConvRef.current[cid] = seq;
      void markConversationRead(cid, seq)
        .then(() => {
          reportedReadSeqByConvRef.current[cid] = Math.max(
            reportedReadSeqByConvRef.current[cid] ?? 0,
            seq
          );
          if (inFlightReadSeqByConvRef.current[cid] === seq) {
            delete inFlightReadSeqByConvRef.current[cid];
          }
          setConversations((prev) =>
            prev.map((c) =>
              c.id === cid ? { ...c, unreadCount: 0, hasUnreadMentionMe: false } : c
            )
          );
          void getActiveMessageWorkspaceSdk()
            ?.sync.invalidate({ topic: 'message.unread.changed' })
            .catch(() => {});
        })
        .catch(() => {
          if (inFlightReadSeqByConvRef.current[cid] === seq) {
            delete inFlightReadSeqByConvRef.current[cid];
          }
        });
    },
    [inFlightReadSeqByConvRef, reportedReadSeqByConvRef, setConversations]
  );

  const loadMembersForConversation = useCallback(
    async (convId: string) => {
      setMembersLoading(true);
      try {
        const items = await listConversationMembers(convId);
        setMembersByConv((prev) => ({ ...prev, [convId]: items }));
      } catch {
        // ignore transient failure
      } finally {
        setMembersLoading(false);
      }
    },
    [setMembersByConv, setMembersLoading]
  );

  const refreshConversations = useCallback(async () => {
    const epoch = sessionEpochRef.current;
    try {
      const list = sortConversationsPinnedFirst(await listConversations());
      if (epoch !== sessionEpochRef.current) return;
      const validIds = new Set(list.map((c) => c.id));
      setConversations(list);
      const firstUnarchived = list.find((c) => !c.archivedAt) ?? list[0];
      setActiveConvId((prev) => (prev && validIds.has(prev) ? prev : (firstUnarchived?.id ?? null)));
      evictConversationState(validIds);
    } catch (err) {
      if (epoch !== sessionEpochRef.current) return;
      if (err instanceof MessageApiError && err.status === 423) setBootState('locked');
      else notifyStatus(err instanceof Error ? err.message : '加载会话列表失败');
    }
  }, [
    evictConversationState,
    notifyStatus,
    sessionEpochRef,
    setActiveConvId,
    setBootState,
    setConversations,
  ]);

  const catchUpConversation = useCallback(
    async (convId: string) => {
      if (catchingUpRef.current.has(convId)) return;
      catchingUpRef.current.add(convId);
      try {
        let cursorSeq = syncedSeqByConvRef.current[convId];
        let pages = 0;
        let newestReadSeq: number | null = null;
        while (pages < 20) {
          pages += 1;
          const res = await listMessages(
            convId,
            cursorSeq !== undefined ? { afterSeq: cursorSeq } : undefined
          );
          if (res.items.length > 0) {
            const pageMax = res.items[res.items.length - 1]!.seq;
            cursorSeq = pageMax;
            syncedSeqByConvRef.current[convId] = Math.max(
              syncedSeqByConvRef.current[convId] ?? 0,
              pageMax
            );
            newestReadSeq = pageMax;
            setMessagesByConv((prev) => ({
              ...prev,
              [convId]: mergeById(prev[convId] ?? [], res.items),
            }));
          }
          if (!res.hasMore || res.items.length === 0) break;
        }
        if (newestReadSeq !== null && convId === activeConvRef.current && canMarkReadNow()) {
          reportConversationRead(convId, newestReadSeq);
        }
      } catch {
        // Resume from confirmed syncedSeq on next reconnect
      } finally {
        catchingUpRef.current.delete(convId);
      }
    },
    [activeConvRef, canMarkReadNow, reportConversationRead, setMessagesByConv, syncedSeqByConvRef]
  );

  useEffect(() => {
    if (bootState !== 'ready' || !activeConvId) return;
    const targetConvId = activeConvId;
    nearBottomRef.current = true;
    setUnseenBelowByConv((prev) => (prev[targetConvId] ? { ...prev, [targetConvId]: 0 } : prev));
    void loadMembersForConversation(targetConvId);

    if (syncedSeqByConvRef.current[targetConvId] !== undefined) {
      void catchUpConversation(targetConvId);
      return;
    }
    let cancelled = false;
    void listMessages(targetConvId)
      .then((res) => {
        if (cancelled) return;
        setMessagesByConv((prev) => ({
          ...prev,
          [targetConvId]: mergeById(
            (prev[targetConvId] ?? []).filter((m) => m.status !== 'streaming'),
            res.items
          ),
        }));
        setHasMoreByConv((prev) => ({ ...prev, [targetConvId]: res.hasMore }));
        const last = res.items[res.items.length - 1];
        syncedSeqByConvRef.current[targetConvId] = last ? last.seq : 0;
        if (last && targetConvId === activeConvRef.current && canMarkReadNow()) {
          reportConversationRead(targetConvId, last.seq);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) notifyStatus(err instanceof Error ? err.message : '加载消息失败');
      });
    return () => {
      cancelled = true;
    };
  }, [
    activeConvId,
    activeConvRef,
    bootState,
    canMarkReadNow,
    catchUpConversation,
    loadMembersForConversation,
    nearBottomRef,
    notifyStatus,
    reportConversationRead,
    setHasMoreByConv,
    setMessagesByConv,
    setUnseenBelowByConv,
    syncedSeqByConvRef,
  ]);

  const loadOlderMessages = useCallback(
    async (convId: string, beforeSeq: number) => {
      try {
        const res = await listMessages(convId, { beforeSeq });
        setMessagesByConv((prev) => ({
          ...prev,
          [convId]: mergeById(res.items, prev[convId] ?? []),
        }));
        setHasMoreByConv((prev) => ({ ...prev, [convId]: res.hasMore }));
      } catch (err) {
        notifyStatus(err instanceof Error ? err.message : '加载历史消息失败');
      }
    },
    [notifyStatus, setHasMoreByConv, setMessagesByConv]
  );

  const jumpToConversationMessage = useCallback(
    async (convId: string, _messageId: string, seq?: number) => {
      setActiveConvId(convId);
      if (seq !== undefined && seq > 0) {
        try {
          const res = await listMessages(convId, { beforeSeq: seq + 15, limit: 40 });
          if (res.items.length > 0) {
            setMessagesByConv((prev) => ({
              ...prev,
              [convId]: mergeById(prev[convId] ?? [], res.items),
            }));
          }
        } catch {
          // Best-effort historical slice hydration; regular conversation fetch still runs
        }
      }
    },
    [setActiveConvId, setMessagesByConv]
  );

  return {
    canMarkReadNow,
    reportConversationRead,
    loadMembersForConversation,
    refreshConversations,
    catchUpConversation,
    loadOlderMessages,
    jumpToConversationMessage,
  };
}
