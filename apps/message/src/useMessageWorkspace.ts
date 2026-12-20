import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ConversationKind,
  ConversationSummary,
  FileRef,
  MessageItem,
  MessageSegment,
} from '@swhi/system-contracts';
import {
  createConversation,
  createTaskFromMessageBff,
  listConversationMembers,
  listConversations,
  listMessages,
  markConversationRead,
  MessageApiError,
  sendMessage,
  type ConversationMemberItem,
} from './api';
import {
  dedupeFileRefs,
  extractMentionsFromSegments,
  fileRefKey,
  segmentsToPlainText,
} from './chat-format';
import type { DisplayMessageItem } from './MessageTimeline';
import { useMessageSessionBootstrap } from './useMessageSessionBootstrap';
import { mergeMessagesById as mergeById, useMessageStream } from './useMessageStream';

export interface ConversationDraft {
  segments: MessageSegment[];
  attachments: FileRef[];
  replyToMessageId: string | null;
}

const EMPTY_DRAFT: ConversationDraft = { segments: [], attachments: [], replyToMessageId: null };

export function useMessageWorkspace(onOpenNewDialog: () => void) {
  const nearBottomRef = useRef(true);
  const activeConvRef = useRef<string | null>(null);
  const syncedSeqByConvRef = useRef<Record<string, number>>({});
  const catchingUpRef = useRef<Set<string>>(new Set());

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messagesByConv, setMessagesByConv] = useState<Record<string, MessageItem[]>>({});
  const [pendingByConv, setPendingByConv] = useState<Record<string, DisplayMessageItem[]>>({});
  const [hasMoreByConv, setHasMoreByConv] = useState<Record<string, boolean>>({});
  const [draftsByConv, setDraftsByConv] = useState<Record<string, ConversationDraft>>({});
  const [membersByConv, setMembersByConv] = useState<Record<string, ConversationMemberItem[]>>({});
  const [membersLoading, setMembersLoading] = useState(false);
  const [unseenBelowByConv, setUnseenBelowByConv] = useState<Record<string, number>>({});
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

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
    for (const k of Object.keys(syncedSeqByConvRef.current)) {
      if (!validIds.has(k)) delete syncedSeqByConvRef.current[k];
    }
  }, []);

  const refreshConversationsRef = useRef<() => Promise<void>>(async () => {});
  const catchUpRef = useRef<(cid: string) => Promise<void>>(async () => {});

  const boot = useMessageSessionBootstrap({
    onOpenNewDialog,
    onWindowBecameActive: () => {
      if (activeConvRef.current) void catchUpRef.current(activeConvRef.current);
      void refreshConversationsRef.current();
    },
    onSessionReady: () => refreshConversationsRef.current(),
  });

  const canMarkReadNow = useCallback(
    () => boot.windowActiveRef.current && document.visibilityState === 'visible' && nearBottomRef.current,
    [boot.windowActiveRef]
  );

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
          const res = await listMessages(convId, cursorSeq !== undefined ? { afterSeq: cursorSeq } : undefined);
          if (res.items.length > 0) {
            const pageMax = res.items[res.items.length - 1]!.seq;
            cursorSeq = pageMax;
            syncedSeqByConvRef.current[convId] = Math.max(syncedSeqByConvRef.current[convId] ?? 0, pageMax);
            newestReadSeq = pageMax;
            setMessagesByConv((prev) => ({ ...prev, [convId]: mergeById(prev[convId] ?? [], res.items) }));
          }
          if (!res.hasMore || res.items.length === 0) break;
        }
        if (newestReadSeq !== null && convId === activeConvRef.current && canMarkReadNow()) {
          void markConversationRead(convId, newestReadSeq).catch(() => {});
        }
      } catch {
        // Resume from confirmed syncedSeq on next reconnect
      } finally {
        catchingUpRef.current.delete(convId);
      }
    },
    [canMarkReadNow]
  );
  catchUpRef.current = catchUpConversation;

  const updateDraft = useCallback(
    (convId: string, updater: (prev: ConversationDraft) => ConversationDraft) => {
      setDraftsByConv((prev) => ({ ...prev, [convId]: updater(prev[convId] ?? EMPTY_DRAFT) }));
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
        setMessagesByConv((prev) => ({ ...prev, [targetConvId]: mergeById(prev[targetConvId] ?? [], res.items) }));
        setHasMoreByConv((prev) => ({ ...prev, [targetConvId]: res.hasMore }));
        const last = res.items[res.items.length - 1];
        syncedSeqByConvRef.current[targetConvId] = last ? last.seq : 0;
        if (last && targetConvId === activeConvRef.current && canMarkReadNow()) {
          void markConversationRead(targetConvId, last.seq).catch(() => {});
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) notifyStatus(err instanceof Error ? err.message : '加载消息失败');
      });
    return () => { cancelled = true; };
  }, [boot.bootState, activeConvId, canMarkReadNow, catchUpConversation, loadMembersForConversation, notifyStatus]);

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
      if (convId === activeConvRef.current && !nearBottomRef.current && msg.senderUserId !== boot.authSession?.user.id) {
        setUnseenBelowByConv((prev) => ({ ...prev, [convId]: (prev[convId] ?? 0) + 1 }));
      }
    },
    onTaskLinked: (convId, msgId, taskId) => {
      setMessagesByConv((prev) => ({
        ...prev,
        [convId]: (prev[convId] ?? []).map((m) => (m.id === msgId ? { ...m, linkedTaskId: taskId } : m)),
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
  const activeConfirmed = useMemo(() => (activeConvId ? (messagesByConv[activeConvId] ?? []) : []), [activeConvId, messagesByConv]);
  const activePending = useMemo(() => (activeConvId ? (pendingByConv[activeConvId] ?? []) : []), [activeConvId, pendingByConv]);
  const activeMessages: DisplayMessageItem[] = useMemo(() => {
    if (activePending.length === 0) return activeConfirmed;
    const confirmedClientIds = new Set(activeConfirmed.map((m) => m.clientMessageId).filter((v): v is string => Boolean(v)));
    return [...activeConfirmed, ...activePending.filter((p) => !p.clientMessageId || !confirmedClientIds.has(p.clientMessageId))];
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
      setMessagesByConv((prev) => ({ ...prev, [targetConvId]: mergeById(res.items, prev[targetConvId] ?? []) }));
      setHasMoreByConv((prev) => ({ ...prev, [targetConvId]: res.hasMore }));
    } catch (err) {
      notifyStatus(err instanceof Error ? err.message : '加载历史消息失败');
    }
  };

  const handlePickFiles = async () => {
    const sdk = boot.sdkRef.current;
    if (!sdk || !activeConvId) {
      notifyStatus('请在桌面环境内打开即时通讯以调用统一文件选择器');
      return;
    }
    const targetConvId = activeConvId;
    try {
      const picked = await sdk.files.pick({ multiple: true, projectId: activeConversation?.projectId ?? undefined, purpose: 'reference' });
      if (picked.status === 'selected' && picked.refs.length > 0) {
        updateDraft(targetConvId, (prev) => ({ ...prev, attachments: dedupeFileRefs([...prev.attachments, ...picked.refs]) }));
      }
    } catch (err) {
      notifyStatus(err instanceof Error ? err.message : '打开文件选择器失败');
    }
  };

  const dispatchMessage = useCallback(
    async (convId: string, optimistic: DisplayMessageItem) => {
      const clientMessageId = optimistic.clientMessageId!;
      try {
        const confirmed = await sendMessage(convId, {
          body: optimistic.body,
          ...(optimistic.segments && optimistic.segments.length > 0 ? { segments: optimistic.segments } : {}),
          mentions: optimistic.mentions,
          attachments: optimistic.attachments,
          ...(optimistic.replyToMessageId ? { replyToMessageId: optimistic.replyToMessageId } : {}),
          clientMessageId,
        });
        setPendingByConv((prev) => ({ ...prev, [convId]: (prev[convId] ?? []).filter((p) => p.clientMessageId !== clientMessageId) }));
        setMessagesByConv((prev) => ({ ...prev, [convId]: mergeById(prev[convId] ?? [], [confirmed]) }));
        syncedSeqByConvRef.current[convId] = Math.max(syncedSeqByConvRef.current[convId] ?? 0, confirmed.seq);
        void refreshConversations();
      } catch (err) {
        const msg = err instanceof Error ? err.message : '发送失败';
        setPendingByConv((prev) => ({
          ...prev,
          [convId]: (prev[convId] ?? []).map((p) =>
            p.clientMessageId === clientMessageId ? { ...p, sendState: 'failed', sendError: msg } : p
          ),
        }));
      }
    },
    [refreshConversations]
  );

  const handleSend = useCallback((): boolean => {
    const targetConvId = activeConvId;
    const user = boot.authSession?.user;
    if (!targetConvId || !user || !canSend) return false;
    const snapshot = activeDraft;
    const bodyText = segmentsToPlainText(snapshot.segments).trim();
    if (bodyText.length > 8000) {
      notifyStatus('消息超过 8000 字，请分段发送');
      return false;
    }
    const clientMessageId = crypto.randomUUID();
    const optimistic: DisplayMessageItem = {
      id: `pending:${clientMessageId}`,
      seq: Number.MAX_SAFE_INTEGER - 1,
      conversationId: targetConvId,
      senderUserId: user.id,
      senderDisplayName: user.displayName,
      body: bodyText,
      segments: snapshot.segments,
      mentions: extractMentionsFromSegments(snapshot.segments),
      attachments: dedupeFileRefs(snapshot.attachments),
      replyToMessageId: snapshot.replyToMessageId,
      linkedTaskId: null,
      clientMessageId,
      createdAt: new Date().toISOString(),
      sendState: 'sending',
    };
    setPendingByConv((prev) => ({ ...prev, [targetConvId]: [...(prev[targetConvId] ?? []), optimistic] }));
    setDraftsByConv((prev) => ({ ...prev, [targetConvId]: EMPTY_DRAFT }));
    void dispatchMessage(targetConvId, optimistic);
    return true;
  }, [activeConvId, activeDraft, boot.authSession, canSend, dispatchMessage, notifyStatus]);

  const handleRetrySend = useCallback(
    (failedMsg: DisplayMessageItem) => {
      if (!failedMsg.clientMessageId) return;
      const retryItem: DisplayMessageItem = { ...failedMsg, sendState: 'sending', sendError: undefined };
      setPendingByConv((prev) => ({
        ...prev,
        [failedMsg.conversationId]: (prev[failedMsg.conversationId] ?? []).map((p) =>
          p.clientMessageId === failedMsg.clientMessageId ? retryItem : p
        ),
      }));
      void dispatchMessage(failedMsg.conversationId, retryItem);
    },
    [dispatchMessage]
  );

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
      if (existing) { setActiveConvId(existing.id); return; }
      await handleCreateConversation({ kind: 'direct', title: user.label, memberUserIds: [user.id] });
    },
    [conversations, handleCreateConversation]
  );

  const handleConvertToTask = async (msg: MessageItem, title: string): Promise<string | null> => {
    try {
      const res = await createTaskFromMessageBff(msg.id, {
        title: title.trim(),
        priority: 'normal',
        operationId: `msg-task:${msg.id}`,
      });
      setMessagesByConv((prev) => ({
        ...prev,
        [msg.conversationId]: (prev[msg.conversationId] ?? []).map((m) =>
          m.id === msg.id ? { ...m, linkedTaskId: res.taskId } : m
        ),
      }));
      notifyStatus('已转为协作任务并关联原消息');
      return res.taskId;
    } catch (err) {
      notifyStatus(err instanceof Error ? err.message : '转为协作任务失败');
      return null;
    }
  };

  const previewFile = useCallback(
    (fileRef: FileRef) => {
      const sdk = boot.sdkRef.current;
      if (!sdk) { notifyStatus('请在桌面环境内打开即时通讯以预览文件'); return; }
      void sdk.files.preview({ ref: fileRef }).catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : '';
        if (/forbidden|403|权限/i.test(msg)) notifyStatus('无权预览该文件');
        else if (/version|conflict|409|404/i.test(msg)) notifyStatus('该固定版本已失效或不存在，请联系发送人确认');
        else notifyStatus(msg || '文件预览打开失败，请稍后重试');
      });
    },
    [boot.sdkRef, notifyStatus]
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
      void markConversationRead(cid, latestSeq)
        .then(() => {
          setConversations((prev) =>
            prev.map((c) => (c.id === cid ? { ...c, unreadCount: 0, hasUnreadMentionMe: false } : c))
          );
        })
        .catch(() => {});
    },
    [boot.windowActiveRef]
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

  return {
    bootState: boot.bootState, bootError: boot.bootError, authSession: boot.authSession,
    bootstrapSession: boot.bootstrapSession, conversations, activeConvId, setActiveConvId,
    activeConversation, activeMessages, activeHasMore, activeDraft, activeMembers,
    membersLoading, activeUnseenBelow, draftPreviewsByConv, statusNotice, canSend,
    refreshConversations, removeLocalConversation, loadMembersForConversation, updateDraft,
    removeAttachment, handleLoadOlder, handlePickFiles, handleSend, handleRetrySend,
    handleCreateConversation, handleDirectMessageUser, handleConvertToTask, previewFile,
    handleNearBottomChange, handleReachedBottom,
  };
}
