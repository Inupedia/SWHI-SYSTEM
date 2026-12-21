import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ConversationKind,
  ConversationSummary,
  FileRef,
  MessageItem,
} from '@swhi/system-contracts';
import {
  createConversation,
  listConversationMembers,
  listConversations,
  listMessages,
  markConversationRead,
  MessageApiError,
  toggleMessageReaction,
  type ConversationMemberItem,
} from './api';
import { buildAvatarByUserId, fileRefKey, segmentsToPlainText } from './chat-format';
import type { DisplayMessageItem } from './MessageTimeline';
import {
  EMPTY_DRAFT,
  useMessageDispatch,
  type ConversationDraft,
} from './useMessageDispatch';
import { useMessageSessionBootstrap } from './useMessageSessionBootstrap';
import { mergeMessagesById as mergeById, useMessageStream } from './useMessageStream';

export type { ConversationDraft };

export function useMessageWorkspace(
  onOpenNewDialog: () => void,
  onOpenRouteTask?: (taskId: string) => void
) {
  const nearBottomRef = useRef(true);
  const activeConvRef = useRef<string | null>(null);
  const syncedSeqByConvRef = useRef<Record<string, number>>({});
  const reportedReadSeqByConvRef = useRef<Record<string, number>>({});
  const inFlightReadSeqByConvRef = useRef<Record<string, number>>({});
  const catchingUpRef = useRef<Set<string>>(new Set());

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [pendingJumpMsgId, setPendingJumpMsgId] = useState<string | null>(null);
  const [messagesByConv, setMessagesByConv] = useState<Record<string, MessageItem[]>>({});
  const [pendingByConv, setPendingByConv] = useState<Record<string, DisplayMessageItem[]>>({});
  const [hasMoreByConv, setHasMoreByConv] = useState<Record<string, boolean>>({});
  const [draftsByConv, setDraftsByConv] = useState<Record<string, ConversationDraft>>({});
  const [membersByConv, setMembersByConv] = useState<Record<string, ConversationMemberItem[]>>({});
  const [membersLoading, setMembersLoading] = useState(false);
  const [unseenBelowByConv, setUnseenBelowByConv] = useState<Record<string, number>>({});
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [editorSyncNonce, setEditorSyncNonce] = useState(0);
  const [reactionsByMsg, setReactionsByMsg] = useState<Record<string, Record<string, number>>>({});

  activeConvRef.current = activeConvId;

  const notifyStatus = useCallback((msg: string) => setStatusNotice(msg), []);
  useEffect(() => {
    if (!statusNotice) return;
    const t = window.setTimeout(() => setStatusNotice(null), 3200);
    return () => window.clearTimeout(t);
  }, [statusNotice]);

  const evictConversationState = useCallback((validIds: Set<string>) => {
    const prune = <T,>(prev: Record<string, T>): Record<string, T> => {
      const next: Record<string, T> = {};
      let changed = false;
      for (const [k, v] of Object.entries(prev)) {
        if (validIds.has(k)) next[k] = v;
        else changed = true;
      }
      return changed ? next : prev;
    };
    setMessagesByConv(prune);
    setPendingByConv(prune);
    setHasMoreByConv(prune);
    setDraftsByConv(prune);
    setMembersByConv(prune);
    setUnseenBelowByConv(prune);
    for (const map of [
      syncedSeqByConvRef.current,
      reportedReadSeqByConvRef.current,
      inFlightReadSeqByConvRef.current,
    ]) {
      for (const k of Object.keys(map)) {
        if (!validIds.has(k)) delete map[k];
      }
    }
  }, []);

  const refreshConversationsRef = useRef<() => Promise<void>>(async () => {});
  const catchUpRef = useRef<(cid: string) => Promise<void>>(async () => {});

  const boot = useMessageSessionBootstrap({
    onOpenNewDialog,
    onOpenRoute: (route) => {
      if (route === '/new') {
        onOpenNewDialog();
        return;
      }
      const taskMatch = /^\/tasks\/([^/?#]+)/.exec(route);
      if (taskMatch) {
        onOpenRouteTask?.(decodeURIComponent(taskMatch[1]!));
        return;
      }
      const convMatch = /^\/conversations\/([^/?#]+)(?:\?(.*))?$/.exec(route);
      if (convMatch) {
        const cid = decodeURIComponent(convMatch[1]!);
        setActiveConvId(cid);
        const query = convMatch[2];
        if (query) {
          const msgId = new URLSearchParams(query).get('msg');
          if (msgId) setPendingJumpMsgId(msgId);
        }
        void refreshConversationsRef.current();
      }
    },
    onWindowBecameActive: () => {
      if (activeConvRef.current) void catchUpRef.current(activeConvRef.current);
      void refreshConversationsRef.current();
    },
    onSessionReady: () => refreshConversationsRef.current(),
  });

  const canMarkReadNow = useCallback(
    () =>
      boot.windowActiveRef.current &&
      document.visibilityState === 'visible' &&
      nearBottomRef.current,
    [boot.windowActiveRef]
  );

  // Deduplicated read-receipt reporter: never posts duplicate or lower seqs
  const reportConversationRead = useCallback((cid: string, seq: number) => {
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
          prev.map((c) => (c.id === cid ? { ...c, unreadCount: 0, hasUnreadMentionMe: false } : c))
        );
      })
      .catch(() => {
        if (inFlightReadSeqByConvRef.current[cid] === seq) {
          delete inFlightReadSeqByConvRef.current[cid];
        }
      });
  }, []);

  const loadMembersForConversation = useCallback(async (convId: string) => {
    setMembersLoading(true);
    try {
      const items = await listConversationMembers(convId);
      setMembersByConv((prev) => ({ ...prev, [convId]: items }));
    } catch {
      // ignore transient failure
    } finally {
      setMembersLoading(false);
    }
  }, []);

  const refreshConversations = useCallback(async () => {
    const epoch = boot.sessionEpochRef.current;
    try {
      const list = await listConversations();
      if (epoch !== boot.sessionEpochRef.current) return;
      const validIds = new Set(list.map((c) => c.id));
      setConversations(list);
      setActiveConvId((prev) => (prev && validIds.has(prev) ? prev : (list[0]?.id ?? null)));
      evictConversationState(validIds);
    } catch (err) {
      if (epoch !== boot.sessionEpochRef.current) return;
      if (err instanceof MessageApiError && err.status === 423) boot.setBootState('locked');
      else notifyStatus(err instanceof Error ? err.message : '加载会话列表失败');
    }
  }, [boot, evictConversationState, notifyStatus]);
  refreshConversationsRef.current = refreshConversations;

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
    [canMarkReadNow, reportConversationRead]
  );
  catchUpRef.current = catchUpConversation;

  const updateDraft = useCallback(
    (convId: string, updater: (prev: ConversationDraft) => Omit<ConversationDraft, 'revision'>) => {
      setDraftsByConv((prev) => {
        const cur = prev[convId] ?? EMPTY_DRAFT;
        const next = updater(cur);
        return { ...prev, [convId]: { ...next, revision: cur.revision + 1 } };
      });
    },
    []
  );

  useEffect(() => {
    if (boot.bootState !== 'ready' || !activeConvId) return;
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
          [targetConvId]: mergeById(prev[targetConvId] ?? [], res.items),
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
    boot.bootState,
    activeConvId,
    canMarkReadNow,
    catchUpConversation,
    loadMembersForConversation,
    notifyStatus,
    reportConversationRead,
  ]);

  const removeLocalConversation = useCallback(
    (cid: string) => {
      setConversations((prev) => {
        const next = prev.filter((c) => c.id !== cid);
        evictConversationState(new Set(next.map((c) => c.id)));
        return next;
      });
      setActiveConvId((prev) => (prev === cid ? null : prev));
    },
    [evictConversationState]
  );

  useMessageStream({
    enabled: boot.bootState === 'ready',
    sessionKey: boot.authSession?.user.id ?? null,
    currentUserId: boot.authSession?.user.id ?? null,
    activeConvRef,
    canMarkReadNow,
    onMessageCreated: (convId, msg) => {
      setMessagesByConv((prev) => ({ ...prev, [convId]: mergeById(prev[convId] ?? [], [msg]) }));
      if (convId === activeConvRef.current) {
        if (!nearBottomRef.current && msg.senderUserId !== boot.authSession?.user.id) {
          setUnseenBelowByConv((prev) => ({ ...prev, [convId]: (prev[convId] ?? 0) + 1 }));
        } else if (canMarkReadNow()) {
          reportConversationRead(convId, msg.seq);
        }
      }
    },
    onMessageUpdated: (convId, msg) => {
      setMessagesByConv((prev) => ({ ...prev, [convId]: mergeById(prev[convId] ?? [], [msg]) }));
    },
    onTaskLinked: (convId, msgId, taskId) => {
      setMessagesByConv((prev) => ({
        ...prev,
        [convId]: (prev[convId] ?? []).map((m) =>
          m.id === msgId ? { ...m, linkedTaskId: taskId } : m
        ),
      }));
    },
    onRefreshConversations: () => void refreshConversations(),
    onCatchUpActive: (cid) => void catchUpConversation(cid),
    onSelfRemovedFromConversation: removeLocalConversation,
    onConversationMembersChanged: (cid) => {
      if (cid === activeConvRef.current) void loadMembersForConversation(cid);
    },
    onSessionExpired: () => {
      boot.setBootError('会话已过期或被撤销，请重新连接');
      boot.setBootState('error');
    },
    onSessionLocked: () => boot.setBootState('locked'),
  });

  const activeConversation = conversations.find((c) => c.id === activeConvId) ?? null;
  const activeConfirmed = useMemo(
    () => (activeConvId ? (messagesByConv[activeConvId] ?? []) : []),
    [activeConvId, messagesByConv]
  );
  const activePending = useMemo(
    () => (activeConvId ? (pendingByConv[activeConvId] ?? []) : []),
    [activeConvId, pendingByConv]
  );
  const activeMessages: DisplayMessageItem[] = useMemo(() => {
    if (activePending.length === 0) return activeConfirmed;
    const confirmedClientIds = new Set(
      activeConfirmed.map((m) => m.clientMessageId).filter((v): v is string => Boolean(v))
    );
    return [
      ...activeConfirmed,
      ...activePending.filter((p) => !p.clientMessageId || !confirmedClientIds.has(p.clientMessageId)),
    ];
  }, [activeConfirmed, activePending]);

  const activeHasMore = activeConvId ? Boolean(hasMoreByConv[activeConvId]) : false;
  const activeDraft = activeConvId ? (draftsByConv[activeConvId] ?? EMPTY_DRAFT) : EMPTY_DRAFT;
  const activeMembers = activeConvId ? (membersByConv[activeConvId] ?? []) : [];
  const activeUnseenBelow = activeConvId ? (unseenBelowByConv[activeConvId] ?? 0) : 0;

  const draftPreviewsByConv = useMemo(() => {
    const out: Record<string, string> = {};
    for (const [cid, d] of Object.entries(draftsByConv)) {
      const txt = segmentsToPlainText(d.segments).trim();
      if (txt) out[cid] = txt;
      else if (d.attachments.length > 0) out[cid] = `[文件 × ${d.attachments.length}]`;
    }
    return out;
  }, [draftsByConv]);

  const canSend = useMemo(() => {
    if (!activeConvId) return false;
    return segmentsToPlainText(activeDraft.segments).trim().length > 0 || activeDraft.attachments.length > 0;
  }, [activeConvId, activeDraft]);

  const handleLoadOlder = async () => {
    const targetConvId = activeConvId;
    if (!targetConvId || activeConfirmed.length === 0) return;
    try {
      const res = await listMessages(targetConvId, { beforeSeq: activeConfirmed[0]!.seq });
      setMessagesByConv((prev) => ({
        ...prev,
        [targetConvId]: mergeById(res.items, prev[targetConvId] ?? []),
      }));
      setHasMoreByConv((prev) => ({ ...prev, [targetConvId]: res.hasMore }));
    } catch (err) {
      notifyStatus(err instanceof Error ? err.message : '加载历史消息失败');
    }
  };

  const dispatch = useMessageDispatch({
    sdkRef: boot.sdkRef,
    syncedSeqByConvRef,
    authSession: boot.authSession,
    activeConvId,
    activeConversation,
    activeDraft,
    canSend,
    setMessagesByConv,
    setPendingByConv,
    setDraftsByConv,
    setEditorSyncNonce,
    updateDraft,
    refreshConversations,
    notifyStatus,
  });

  const handleCreateConversation = useCallback(
    async (input: {
      kind: ConversationKind;
      title: string;
      projectId?: string;
      memberUserIds: string[];
    }): Promise<boolean> => {
      try {
        const conv = await createConversation(input);
        setConversations((prev) => [conv, ...prev.filter((c) => c.id !== conv.id)]);
        setActiveConvId(conv.id);
        return true;
      } catch (err) {
        notifyStatus(err instanceof Error ? err.message : '创建会话失败');
        return false;
      }
    },
    [notifyStatus]
  );

  const handleDirectMessageUser = useCallback(
    async (user: { id: string; label: string }) => {
      const existing = conversations.find((c) => c.kind === 'direct' && c.peerUserId === user.id);
      if (existing) {
        setActiveConvId(existing.id);
        return;
      }
      await handleCreateConversation({ kind: 'direct', title: user.label, memberUserIds: [user.id] });
    },
    [conversations, handleCreateConversation]
  );

  const handleNearBottomChange = useCallback((near: boolean) => {
    nearBottomRef.current = near;
    if (near && activeConvRef.current) {
      const cid = activeConvRef.current;
      setUnseenBelowByConv((prev) => (prev[cid] ? { ...prev, [cid]: 0 } : prev));
    }
  }, []);

  const handleReachedBottom = useCallback(
    (latestSeq: number) => {
      const cid = activeConvRef.current;
      if (!cid || !boot.windowActiveRef.current || document.visibilityState !== 'visible') return;
      reportConversationRead(cid, latestSeq);
    },
    [boot.windowActiveRef, reportConversationRead]
  );

  const removeAttachment = useCallback(
    (att: FileRef) => {
      if (!activeConvId) return;
      const targetKey = fileRefKey(att);
      updateDraft(activeConvId, (prev) => ({
        ...prev,
        attachments: prev.attachments.filter((x) => fileRefKey(x) !== targetKey),
      }));
    },
    [activeConvId, updateDraft]
  );

  const toggleReaction = useCallback(
    (messageId: string, emoji: string) => {
      setReactionsByMsg((prev) => {
        const cur = prev[messageId] ?? {};
        const next = { ...cur };
        if (cur[emoji]) delete next[emoji];
        else next[emoji] = 1;
        return { ...prev, [messageId]: next };
      });
      if (!messageId.startsWith('pending:')) {
        void toggleMessageReaction(messageId, emoji)
          .then(({ message }) => {
            setMessagesByConv((prev) => ({
              ...prev,
              [message.conversationId]: mergeById(prev[message.conversationId] ?? [], [message]),
            }));
          })
          .catch(() => {
            // Keep optimistic toggle if backend reactions unavailable
          });
      }
    },
    []
  );

  const avatarByUserId = useMemo(
    () => buildAvatarByUserId(conversations, membersByConv, boot.hostUser),
    [conversations, membersByConv, boot.hostUser]
  );

  return {
    bootState: boot.bootState,
    bootError: boot.bootError,
    authSession: boot.authSession,
    hostUser: boot.hostUser,
    avatarByUserId,
    bootstrapSession: boot.bootstrapSession,
    conversations,
    activeConvId,
    setActiveConvId,
    pendingJumpMsgId,
    clearPendingJumpMsgId: () => setPendingJumpMsgId(null),
    activeConversation,
    activeConfirmed,
    activeMessages,
    activeHasMore,
    activeDraft,
    activeMembers,
    membersByConv,
    membersLoading,
    activeUnseenBelow,
    draftPreviewsByConv,
    statusNotice,
    canSend,
    editorSyncNonce,
    reactionsByMsg,
    refreshConversations,
    removeLocalConversation,
    loadMembersForConversation,
    updateDraft,
    removeAttachment,
    handleLoadOlder,
    handleCreateConversation,
    handleDirectMessageUser,
    handleNearBottomChange,
    handleReachedBottom,
    toggleReaction,
    ...dispatch,
  };
}
