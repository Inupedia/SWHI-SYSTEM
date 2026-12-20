import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildBusinessResourceKey,
  fileRefToBusinessResourceRef,
  type BusinessResourceRef,
  type ConversationKind,
  type ConversationSummary,
  type FileRef,
  type MessageItem,
  type ResolvedBusinessResource,
} from '@swhi/system-contracts';
import { createWorkspaceClient, type WorkspaceClient } from '@swhi/system-sdk';
import { bindWorkspaceTheme, shadcnAdapter } from '@swhi/system-theme-adapters';
import {
  createConversation,
  createTaskFromMessageBff,
  getAuthSession,
  listConversations,
  listMessages,
  markConversationRead,
  MessageApiError,
  redeemLaunchTicket,
  sendMessage,
  type MessageAuthSession,
} from './api';
import { mergeMessagesById as mergeById, useMessageStream } from './useMessageStream';

export type BootState = 'loading' | 'ready' | 'locked' | 'error';

export interface ConversationDraft {
  text: string;
  mentions: BusinessResourceRef[];
  attachments: FileRef[];
  revision: number;
  clientMessageId: string | null;
}

const EMPTY_DRAFT: ConversationDraft = { text: '', mentions: [], attachments: [], revision: 0, clientMessageId: null };

export function useMessageWorkspace(onOpenNewDialog: () => void) {
  const sdkRef = useRef<WorkspaceClient | null>(null);
  const initPromiseRef = useRef<Promise<void> | null>(null);
  const sessionEpochRef = useRef(0);
  const windowActiveRef = useRef(true);
  const activeConvRef = useRef<string | null>(null);
  const syncedSeqByConvRef = useRef<Record<string, number>>({});
  const catchingUpRef = useRef<Set<string>>(new Set());
  const onOpenNewDialogRef = useRef(onOpenNewDialog);
  onOpenNewDialogRef.current = onOpenNewDialog;

  const [bootState, setBootState] = useState<BootState>('loading');
  const [bootError, setBootError] = useState<string | null>(null);
  const [authSession, setAuthSession] = useState<MessageAuthSession | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messagesByConv, setMessagesByConv] = useState<Record<string, MessageItem[]>>({});
  const [hasMoreByConv, setHasMoreByConv] = useState<Record<string, boolean>>({});
  const [draftsByConv, setDraftsByConv] = useState<Record<string, ConversationDraft>>({});
  const [errorText, setErrorText] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  activeConvRef.current = activeConvId;

  const activeConversation = conversations.find((c) => c.id === activeConvId) ?? null;
  const activeMessages = activeConvId ? (messagesByConv[activeConvId] ?? []) : [];
  const activeHasMore = activeConvId ? Boolean(hasMoreByConv[activeConvId]) : false;
  const activeDraft = activeConvId ? (draftsByConv[activeConvId] ?? EMPTY_DRAFT) : EMPTY_DRAFT;

  const evictConversationState = useCallback((validIds: Set<string>) => {
    const pruneRecord = <T,>(prev: Record<string, T>): Record<string, T> => {
      const next: Record<string, T> = {};
      let changed = false;
      for (const [k, v] of Object.entries(prev)) {
        if (validIds.has(k)) next[k] = v;
        else changed = true;
      }
      return changed ? next : prev;
    };
    setMessagesByConv(pruneRecord);
    setHasMoreByConv(pruneRecord);
    setDraftsByConv(pruneRecord);
    for (const k of Object.keys(syncedSeqByConvRef.current)) {
      if (!validIds.has(k)) delete syncedSeqByConvRef.current[k];
    }
  }, []);

  const updateDraft = useCallback(
    (convId: string, updater: (prev: ConversationDraft) => ConversationDraft) => {
      setDraftsByConv((prev) => {
        const cur = prev[convId] ?? EMPTY_DRAFT;
        const next = updater(cur);
        return {
          ...prev,
          [convId]: { ...next, revision: cur.revision + 1, clientMessageId: null },
        };
      });
    },
    []
  );

  const canMarkReadNow = useCallback(
    () => windowActiveRef.current && document.visibilityState === 'visible',
    []
  );

  const refreshConversations = useCallback(async () => {
    const epoch = sessionEpochRef.current;
    try {
      const list = await listConversations();
      if (epoch !== sessionEpochRef.current) return;
      const validIds = new Set(list.map((c) => c.id));
      setConversations(list);
      setActiveConvId((prev) => (prev && validIds.has(prev) ? prev : (list[0]?.id ?? null)));
      evictConversationState(validIds);
    } catch (err) {
      if (epoch !== sessionEpochRef.current) return;
      if (err instanceof MessageApiError && err.status === 423) {
        setBootState('locked');
      } else {
        setErrorText(err instanceof Error ? err.message : '加载会话列表失败');
      }
    }
  }, [evictConversationState]);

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
          void markConversationRead(convId, newestReadSeq).catch(() => {});
        }
      } catch {
        // Transient catch-up failure; next reconnect/focus resumes from confirmed syncedSeq
      } finally {
        catchingUpRef.current.delete(convId);
      }
    },
    [canMarkReadNow]
  );

  const bootstrapSession = useCallback(async () => {
    if (initPromiseRef.current) return initPromiseRef.current;
    const epoch = ++sessionEpochRef.current;
    setBootState('loading');
    setBootError(null);

    const run = (async () => {
      try {
        let sdk = sdkRef.current;
        if (!sdk && window.parent !== window) {
          sdk = await createWorkspaceClient();
          sdkRef.current = sdk;
          bindWorkspaceTheme(sdk, { adapter: shadcnAdapter() });
          sdk.lifecycle.onStateChange((state) => {
            windowActiveRef.current = state === 'active';
            if (state === 'active' && activeConvRef.current) {
              void catchUpConversation(activeConvRef.current);
              void refreshConversations();
            }
          });
          sdk.spotlight.onExecuteCommand((invocation) => {
            if (invocation.commandId === 'message.new-conversation') {
              onOpenNewDialogRef.current();
              return { status: 'accepted', message: '已打开新建会话窗口' };
            }
            return { status: 'rejected', code: 'REJECTED', message: '未知命令' };
          });
          await sdk.spotlight
            .setCommands([
              {
                id: 'message.new-conversation',
                title: '新建协作会话',
                subtitle: '在即时通讯中发起单聊或专业群聊',
                mode: 'navigate',
                route: '/new',
                keywords: ['消息', '会话', '群聊', 'message', 'IM'],
              },
            ])
            .catch(() => {});
        }

        let session: MessageAuthSession | null = null;
        try {
          session = await getAuthSession();
        } catch (err) {
          if (err instanceof MessageApiError && err.status === 423) {
            if (epoch === sessionEpochRef.current) setBootState('locked');
            return;
          }
          if (sdk) {
            const ticket = await sdk.session.getLaunchTicket();
            session = await redeemLaunchTicket(ticket.ticket);
          } else {
            throw err;
          }
        }

        if (epoch !== sessionEpochRef.current) return;
        setAuthSession(session);
        setBootState('ready');
        await refreshConversations();
      } catch (err) {
        if (epoch !== sessionEpochRef.current) return;
        setBootError(err instanceof Error ? err.message : '初始化即时通讯会话失败');
        setBootState('error');
      } finally {
        initPromiseRef.current = null;
      }
    })();

    initPromiseRef.current = run;
    return run;
  }, [catchUpConversation, refreshConversations]);

  useEffect(() => {
    void bootstrapSession();
    return () => {
      sdkRef.current?.dispose();
      sdkRef.current = null;
    };
  }, [bootstrapSession]);

  useEffect(() => {
    if (bootState !== 'ready' || !activeConvId) return;
    const targetConvId = activeConvId;
    let cancelled = false;
    if (syncedSeqByConvRef.current[targetConvId] !== undefined) {
      void catchUpConversation(targetConvId);
      return;
    }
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
          void markConversationRead(targetConvId, last.seq).catch(() => {});
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setErrorText(err instanceof Error ? err.message : '加载消息失败');
      });
    return () => {
      cancelled = true;
    };
  }, [bootState, activeConvId, canMarkReadNow, catchUpConversation]);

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
    enabled: bootState === 'ready',
    sessionKey: authSession?.user.id ?? null,
    activeConvRef,
    canMarkReadNow,
    onMessageCreated: (convId, msg) => {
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
    onMemberRemoved: removeLocalConversation,
    onSessionExpired: () => {
      setBootError('会话已过期或被撤销，请重新连接');
      setBootState('error');
    },
    onSessionLocked: () => setBootState('locked'),
  });

  const handleLoadOlder = async () => {
    const targetConvId = activeConvId;
    if (!targetConvId || activeMessages.length === 0) return;
    const oldestSeq = activeMessages[0]!.seq;
    try {
      const res = await listMessages(targetConvId, { beforeSeq: oldestSeq });
      setMessagesByConv((prev) => ({
        ...prev,
        [targetConvId]: mergeById(res.items, prev[targetConvId] ?? []),
      }));
      setHasMoreByConv((prev) => ({ ...prev, [targetConvId]: res.hasMore }));
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : '加载历史消息失败');
    }
  };

  const handleSelectResource = (item: ResolvedBusinessResource) => {
    if (!activeConvId) return;
    const key = buildBusinessResourceKey(item.ref);
    const label = item.ref.label || item.title;
    updateDraft(activeConvId, (prev) => ({
      ...prev,
      mentions: prev.mentions.some((m) => buildBusinessResourceKey(m) === key) ? prev.mentions : [...prev.mentions, item.ref],
      text: prev.text.endsWith('@') ? `${prev.text}${label} ` : `${prev.text}${prev.text ? ' ' : ''}@${label} `,
    }));
  };

  const handlePickFiles = async () => {
    const sdk = sdkRef.current;
    if (!sdk || !activeConvId) {
      setErrorText('请在桌面环境内打开即时通讯以调用统一文件选择器');
      return;
    }
    const targetConvId = activeConvId;
    try {
      const picked = await sdk.files.pick({ multiple: true, projectId: activeConversation?.projectId ?? undefined, purpose: 'reference' });
      if (picked.status === 'selected' && picked.refs.length > 0) {
        const refs = [...picked.refs];
        const mentionRefs = refs.map((ref) =>
          fileRefToBusinessResourceRef(ref, { projectId: activeConversation?.projectId ?? undefined })
        );
        updateDraft(targetConvId, (prev) => {
          const map = new Map(prev.mentions.map((m) => [buildBusinessResourceKey(m), m]));
          for (const mr of mentionRefs) map.set(buildBusinessResourceKey(mr), mr);
          return { ...prev, attachments: [...prev.attachments, ...refs], mentions: Array.from(map.values()) };
        });
      }
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : '打开文件选择器失败');
    }
  };

  const canSend =
    Boolean(activeConvId) &&
    !sending &&
    (activeDraft.text.trim().length > 0 || activeDraft.attachments.length > 0 || activeDraft.mentions.length > 0);

  const handleSend = async () => {
    const targetConvId = activeConvId;
    if (!targetConvId || !canSend) return;
    const snapshot = activeDraft;
    const snapshotRevision = snapshot.revision;
    const clientMessageId = snapshot.clientMessageId ?? crypto.randomUUID();
    setDraftsByConv((prev) => ({
      ...prev,
      [targetConvId]: { ...(prev[targetConvId] ?? snapshot), clientMessageId },
    }));
    setSending(true);
    setErrorText(null);
    try {
      const msg = await sendMessage(targetConvId, {
        body: snapshot.text.trim(),
        mentions: snapshot.mentions,
        attachments: snapshot.attachments,
        clientMessageId,
      });
      setMessagesByConv((prev) => ({
        ...prev,
        [targetConvId]: mergeById(prev[targetConvId] ?? [], [msg]),
      }));
      syncedSeqByConvRef.current[targetConvId] = Math.max(
        syncedSeqByConvRef.current[targetConvId] ?? 0,
        msg.seq
      );
      setDraftsByConv((prev) => {
        const cur = prev[targetConvId];
        if (!cur || cur.revision !== snapshotRevision) return prev;
        return { ...prev, [targetConvId]: { ...EMPTY_DRAFT, revision: cur.revision + 1 } };
      });
      void refreshConversations();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : '发送消息失败（可重试）');
    } finally {
      setSending(false);
    }
  };

  const handleCreateConversation = async (input: {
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
      setErrorText(err instanceof Error ? err.message : '创建会话失败');
      return false;
    }
  };

  const handleConvertToTask = async (msg: MessageItem, title: string): Promise<boolean> => {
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
      return true;
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : '转为协作任务失败');
      return false;
    }
  };

  const previewFile = (fileRef: FileRef) => {
    void sdkRef.current?.files.preview({ ref: fileRef }).catch(() => {});
  };

  return {
    bootState, bootError, authSession, conversations, activeConvId, setActiveConvId,
    activeConversation, activeMessages, activeHasMore, activeDraft, errorText, setErrorText,
    sending, canSend, bootstrapSession, refreshConversations, removeLocalConversation,
    updateDraft, handleLoadOlder, handleSelectResource, handlePickFiles, handleSend,
    handleCreateConversation, handleConvertToTask, previewFile,
  };
}
