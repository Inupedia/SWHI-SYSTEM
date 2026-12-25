import { useCallback, useMemo, useRef, useState } from 'react';
import type {
  AgentStatusEvent,
  ConversationPatchSummary,
  ConversationSummary,
  FileRef,
  MessageItem,
} from '@swhi/system-contracts';
import { notify } from '@swhi/system-ui';
import {
  openOrCreateAgentConversation,
  stopAgentConversation,
  type ConversationMemberItem,
} from './api';
import {
  buildAvatarByUserId,
  fileRefKey,
  segmentsToPlainText,
} from './chat-format';
import { dispatchMessageRoute, type NewConversationDialogMode } from './messageSpotlight';
import type { ConversationFilterTab } from './ConversationSidebar';
import type { DisplayMessageItem } from './MessageTimeline';
import { useConversationActions } from './useConversationActions';
import { useDraftSync } from './useDraftSync';
import {
  EMPTY_DRAFT,
  useMessageDispatch,
  type ConversationDraft,
} from './useMessageDispatch';
import { useMessageSessionBootstrap } from './useMessageSessionBootstrap';
import {
  applyMessageDelta,
  mergeMessagesById as mergeById,
  patchConversationListOnMessage,
  useMessageStream,
} from './useMessageStream';
import { useMessageSync } from './useMessageSync';
import { useRealtimePresence } from './useRealtimePresence';

export type { ConversationDraft };

export interface MessageWorkspaceRouteHandlers {
  onOpenNewDialog: (mode?: NewConversationDialogMode) => void;
  onOpenGlobalSearch?: (initialQuery?: string) => void;
  onOpenAssetsHub?: () => void;
  onOpenArchived?: () => void;
  onOpenSettings?: () => void;
  onOpenShortcuts?: () => void;
  onOpenRouteTask?: (taskId: string) => void;
  onSelectFilterTab?: (tab: ConversationFilterTab) => void;
}

export function useMessageWorkspace(handlers: MessageWorkspaceRouteHandlers) {
  const nearBottomRef = useRef(true);
  const activeConvRef = useRef<string | null>(null);
  const isEditingMessageRef = useRef(false);
  const syncedSeqByConvRef = useRef<Record<string, number>>({});
  const reportedReadSeqByConvRef = useRef<Record<string, number>>({});
  const inFlightReadSeqByConvRef = useRef<Record<string, number>>({});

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
  const [agentStatusByConv, setAgentStatusByConv] = useState<
    Record<string, AgentStatusEvent | null>
  >({});
  const [editorSyncNonce, setEditorSyncNonce] = useState(0);
  const [reactionsByMsg, setReactionsByMsg] = useState<Record<string, Record<string, number>>>({});

  activeConvRef.current = activeConvId;

  const notifyStatus = useCallback((msg: string) => {
    if (/失败|无权|不能|无效|异常|错误/.test(msg)) {
      notify.error(msg);
    } else {
      notify.info(msg);
    }
  }, []);

  const evictConversationState = useCallback((validIds: Set<string>) => {
    const prune = <T,>(prev: Record<string, T>): Record<string, T> => {
      const next: Record<string, T> = {};
      let changed = false;
      for (const [k, v] of Object.entries(prev)) { if (validIds.has(k)) next[k] = v; else changed = true; }
      return changed ? next : prev;
    };
    setMessagesByConv(prune); setPendingByConv(prune); setHasMoreByConv(prune);
    setDraftsByConv(prune); setMembersByConv(prune); setUnseenBelowByConv(prune); setAgentStatusByConv(prune);
    for (const map of [syncedSeqByConvRef.current, reportedReadSeqByConvRef.current, inFlightReadSeqByConvRef.current]) {
      for (const k of Object.keys(map)) { if (!validIds.has(k)) delete map[k]; }
    }
  }, []);

  const refreshConversationsRef = useRef<() => Promise<void>>(async () => {});
  const catchUpRef = useRef<(cid: string) => Promise<void>>(async () => {});
  const pendingAgentSlugRef = useRef<string | null>(null);
  const sessionReadyRef = useRef(false);
  const openAgentConv = useCallback(async (slug: string) => {
    try {
      const conv = await openOrCreateAgentConversation(slug);
      setConversations((prev) => (prev.some((c) => c.id === conv.id) ? prev : [conv, ...prev]));
      setActiveConvId(conv.id);
      void refreshConversationsRef.current();
    } catch (err) {
      notifyStatus(err instanceof Error ? err.message : '打开智能体会话失败');
    }
  }, [notifyStatus]);

  const boot = useMessageSessionBootstrap({
    onOpenRoute: (route) =>
      dispatchMessageRoute(route, {
        onOpenNewDialog: (mode) => handlers.onOpenNewDialog(mode),
        onOpenGlobalSearch: (q) => handlers.onOpenGlobalSearch?.(q),
        onOpenAssetsHub: () => handlers.onOpenAssetsHub?.(),
        onOpenArchived: () => handlers.onOpenArchived?.(),
        onOpenSettings: () => handlers.onOpenSettings?.(),
        onOpenShortcuts: () => handlers.onOpenShortcuts?.(),
        onSelectUnread: () => handlers.onSelectFilterTab?.('unread'),
        onOpenRouteTask: (taskId) => handlers.onOpenRouteTask?.(taskId),
        onOpenAgentConversation: (slug) => {
          if (sessionReadyRef.current) void openAgentConv(slug);
          else pendingAgentSlugRef.current = slug;
        },
        onOpenConversation: (cid, msgId) => {
          setActiveConvId(cid);
          if (msgId) setPendingJumpMsgId(msgId);
          void refreshConversationsRef.current();
        },
      }),
    onWindowBecameActive: () => {
      if (activeConvRef.current) void catchUpRef.current(activeConvRef.current);
      void refreshConversationsRef.current();
    },
    onSessionReady: async () => {
      sessionReadyRef.current = true;
      await refreshConversationsRef.current();
      if (pendingAgentSlugRef.current) {
        const slug = pendingAgentSlugRef.current;
        pendingAgentSlugRef.current = null;
        await openAgentConv(slug);
      }
    },
    onSessionReset: () => {
      sessionReadyRef.current = false;
      setConversations([]); setActiveConvId(null); setReactionsByMsg({}); evictConversationState(new Set());
    },
  });

  const currentUserId = boot.authSession?.user.id ?? null;
  const presence = useRealtimePresence({
    currentUserId,
    activeConvId,
    setMembersByConv,
  });

  const {
    canMarkReadNow, reportConversationRead, loadMembersForConversation,
    refreshConversations, catchUpConversation, loadOlderMessages, jumpToConversationMessage,
  } = useMessageSync({
    bootState: boot.bootState, sessionEpochRef: boot.sessionEpochRef, windowActiveRef: boot.windowActiveRef,
    nearBottomRef, activeConvId, activeConvRef, syncedSeqByConvRef, reportedReadSeqByConvRef, inFlightReadSeqByConvRef,
    setBootState: boot.setBootState, setConversations, setActiveConvId, setMessagesByConv, setHasMoreByConv,
    setMembersByConv, setMembersLoading, setUnseenBelowByConv, evictConversationState, notifyStatus,
  });
  refreshConversationsRef.current = refreshConversations;
  catchUpRef.current = catchUpConversation;

  const applyLocalConversationPatch = useCallback(
    (
      eventType: 'message.created' | 'message.updated',
      convId: string,
      message: MessageItem,
      summary?: ConversationPatchSummary
    ) => {
      let needsRefresh = false;
      const isReading = convId === activeConvRef.current && canMarkReadNow();
      setConversations((prev) => {
        const res = patchConversationListOnMessage(prev, {
          eventType,
          conversationId: convId,
          message,
          summary,
          currentUserId,
          isActivelyReading: isReading,
        });
        if (!res.matched) needsRefresh = true;
        return res.next;
      });
      if (needsRefresh) {
        void refreshConversations();
      }
    },
    [canMarkReadNow, currentUserId, refreshConversations]
  );

  const draftSync = useDraftSync({
    bootState: boot.bootState,
    activeConvRef,
    isEditingMessageRef,
    draftsByConv,
    setDraftsByConv,
    setEditorSyncNonce,
  });

  const updateDraft = useCallback(
    (convId: string, updater: (prev: ConversationDraft) => Omit<ConversationDraft, 'revision'>) => {
      setDraftsByConv((prev) => {
        const cur = prev[convId] ?? EMPTY_DRAFT;
        const next = updater(cur);
        draftSync.scheduleDraftSync(convId, next);
        return { ...prev, [convId]: { ...next, revision: cur.revision + 1 } };
      });
    },
    [draftSync]
  );

  const handleJumpToConversationMessage = useCallback(
    (convId: string, messageId: string, seq?: number) => {
      setPendingJumpMsgId(messageId);
      void jumpToConversationMessage(convId, messageId, seq);
    },
    [jumpToConversationMessage]
  );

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
    sessionKey: currentUserId,
    currentUserId,
    activeConvRef,
    canMarkReadNow,
    onMessageCreated: (convId, msg, summary) => {
      presence.clearPeerTyping(convId, msg.senderUserId);
      let stillHasStreaming = false;
      setMessagesByConv((prev) => {
        const merged = mergeById(prev[convId] ?? [], [msg]);
        stillHasStreaming = merged.some((m) => m.status === 'streaming');
        return { ...prev, [convId]: merged };
      });
      syncedSeqByConvRef.current[convId] = Math.max(
        syncedSeqByConvRef.current[convId] ?? 0,
        msg.seq
      );
      if (msg.senderKind === 'agent' && !stillHasStreaming) {
        setAgentStatusByConv((prev) => (prev[convId] ? { ...prev, [convId]: null } : prev));
      }
      if (convId === activeConvRef.current) {
        if (!nearBottomRef.current && msg.senderUserId !== currentUserId) {
          setUnseenBelowByConv((prev) => ({ ...prev, [convId]: (prev[convId] ?? 0) + 1 }));
        } else if (canMarkReadNow()) {
          reportConversationRead(convId, msg.seq);
        }
      }
      applyLocalConversationPatch('message.created', convId, msg, summary);
    },
    onMessageUpdated: (convId, msg, summary) => {
      setMessagesByConv((prev) => ({ ...prev, [convId]: mergeById(prev[convId] ?? [], [msg]) }));
      applyLocalConversationPatch('message.updated', convId, msg, summary);
    },
    onTypingUpdated: presence.handleTypingUpdated,
    onConversationRead: presence.handleConversationRead,
    onDraftUpdated: draftSync.applyRemoteDraftUpdate,
    onMessageDelta: (delta) => {
      setMessagesByConv((prev) => ({
        ...prev,
        [delta.conversationId]: applyMessageDelta(prev[delta.conversationId] ?? [], delta),
      }));
    },
    onAgentStatus: (status) => {
      setAgentStatusByConv((prev) => ({
        ...prev,
        [status.conversationId]: status.phase === 'idle' ? null : status,
      }));
      if (status.phase === 'idle') {
        setMessagesByConv((prev) => {
          const cur = prev[status.conversationId];
          if (!cur || !cur.some((m) => m.status === 'streaming')) return prev;
          const healed = cur
            .filter((m) => m.status !== 'streaming' || m.body.trim().length > 0 || Boolean(m.metadata?.reasoningContent))
            .map((m) => (m.status === 'streaming' ? { ...m, status: 'complete' as const } : m));
          return { ...prev, [status.conversationId]: healed };
        });
      }
    },
    onConversationUpdated: (payload) => {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === payload.conversationId
            ? {
                ...c,
                ...(payload.title !== undefined ? { title: payload.title } : {}),
                ...(payload.announcement !== undefined ? { announcement: payload.announcement } : {}),
                ...(payload.announcementUpdatedAt !== undefined ? { announcementUpdatedAt: payload.announcementUpdatedAt } : {}),
              }
            : c
        )
      );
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
      ...activePending.filter(
        (p) => !p.clientMessageId || !confirmedClientIds.has(p.clientMessageId)
      ),
    ];
  }, [activeConfirmed, activePending]);

  const activeHasMore = activeConvId ? Boolean(hasMoreByConv[activeConvId]) : false;
  const activeDraft = activeConvId ? (draftsByConv[activeConvId] ?? EMPTY_DRAFT) : EMPTY_DRAFT;
  const activeMembers = activeConvId ? (membersByConv[activeConvId] ?? []) : [];
  const activeUnseenBelow = activeConvId ? (unseenBelowByConv[activeConvId] ?? 0) : 0;
  const activeAgentStatus = activeConvId ? (agentStatusByConv[activeConvId] ?? null) : null;
  const isActiveAgentGenerating = useMemo(
    () =>
      Boolean(activeAgentStatus && activeAgentStatus.phase !== 'idle') ||
      activeMessages.some((m) => m.senderKind === 'agent' && m.status === 'streaming'),
    [activeAgentStatus, activeMessages]
  );
  const isComposerBeamActive = useMemo(() => {
    if (!isActiveAgentGenerating) return false;
    const subCardOwnsBeam = activeMessages.some((m) => {
      if (m.senderKind !== 'agent' || m.status !== 'streaming' || m.recalledAt) return false;
      const hasReasoningBeam = !m.body && !m.card;
      const hasToolBeam =
        m.card?.kind === 'tool_call' &&
        (!m.card.actions || m.card.actions.length === 0) &&
        m.card.statusTone !== 'danger' &&
        m.card.statusTone !== 'warning';
      return hasReasoningBeam || hasToolBeam;
    });
    return !subCardOwnsBeam;
  }, [activeMessages, isActiveAgentGenerating]);

  const stopActiveAgent = useCallback(async () => {
    if (!activeConvId) return;
    try {
      await stopAgentConversation(activeConvId);
      setAgentStatusByConv((prev) => ({ ...prev, [activeConvId]: null }));
    } catch (err) {
      notifyStatus(err instanceof Error ? err.message : '停止智能体生成失败');
    }
  }, [activeConvId, notifyStatus]);

  const canSend = useMemo(() => {
    if (!activeConvId) return false;
    return (
      segmentsToPlainText(activeDraft.segments).trim().length > 0 ||
      activeDraft.attachments.length > 0
    );
  }, [activeConvId, activeDraft]);

  const handleLoadOlder = useCallback(async () => {
    if (!activeConvId || activeConfirmed.length === 0) return;
    await loadOlderMessages(activeConvId, activeConfirmed[0]!.seq);
  }, [activeConfirmed, activeConvId, loadOlderMessages]);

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
    onSentConfirmed: (cid, confirmed) =>
      applyLocalConversationPatch('message.created', cid, confirmed),
    onStopTyping: presence.stopComposerTyping,
    onDraftCleared: draftSync.markDraftClearedLocally,
    notifyStatus,
  });

  const convActions = useConversationActions({
    activeConvId,
    activeDraft,
    conversations,
    setActiveConvId,
    setConversations,
    setMessagesByConv,
    setDraftsByConv,
    setReactionsByMsg,
    setEditorSyncNonce,
    refreshConversations,
    notifyStatus,
  });
  isEditingMessageRef.current = Boolean(convActions.editingMessage);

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
      updateDraft(activeConvId, (prev) => ({ ...prev, attachments: prev.attachments.filter((x) => fileRefKey(x) !== targetKey) }));
    },
    [activeConvId, updateDraft]
  );

  const avatarByUserId = useMemo(
    () => buildAvatarByUserId(conversations, membersByConv, boot.hostUser),
    [conversations, membersByConv, boot.hostUser]
  );

  const syncWindowTitle = useCallback(
    (unreadTotal: number) => {
      const title = unreadTotal > 0 ? `即时通讯 (${unreadTotal > 99 ? '99+' : unreadTotal})` : '即时通讯';
      void boot.sdkRef.current?.window.setTitle(title).catch(() => {});
    },
    [boot.sdkRef]
  );

  const clearPendingJumpMsgId = useCallback(() => setPendingJumpMsgId(null), []);

  return {
    sdkRef: boot.sdkRef, sdkConnected: boot.sdkConnected, bootState: boot.bootState, bootError: boot.bootError,
    authSession: boot.authSession, hostUser: boot.hostUser, avatarByUserId, bootstrapSession: boot.bootstrapSession,
    conversations, activeConvId, setActiveConvId, pendingJumpMsgId, clearPendingJumpMsgId,
    activeConversation, activeConfirmed, activeMessages, activeHasMore, activeDraft, activeMembers,
    membersByConv, membersLoading, activeUnseenBelow, activeAgentStatus,
    isActiveAgentGenerating, isComposerBeamActive, stopActiveAgent,
    activeTypingUsers: presence.activeTypingUsers, notifyTypingActivity: presence.notifyTypingActivity,
    stopComposerTyping: presence.stopComposerTyping, draftPreviewsByConv: draftSync.draftPreviewsByConv,
    canSend, editorSyncNonce, reactionsByMsg, refreshConversations, removeLocalConversation,
    loadMembersForConversation, updateDraft, removeAttachment, handleLoadOlder,
    handleJumpToConversationMessage, handleNearBottomChange, handleReachedBottom, syncWindowTitle, openAgentConv,
    ...dispatch, ...convActions,
  };
}
