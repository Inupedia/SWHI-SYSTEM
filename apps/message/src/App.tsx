import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import { Button, ResourcePickerDialog } from '@swhi/system-ui';
import {
  createConversation,
  createTaskFromMessageBff,
  getAuthSession,
  listConversations,
  listMessages,
  markConversationRead,
  MessageApiError,
  redeemLaunchTicket,
  searchResources,
  sendMessage,
  type MessageAuthSession,
} from './api';
import { ConversationSidebar } from './ConversationSidebar';
import { GroupMembersDrawer } from './GroupMembersDrawer';
import { MessageComposer } from './MessageComposer';
import { CreateTaskFromMessageDialog, NewConversationDialog } from './MessageDialogs';
import { MessageTimeline } from './MessageTimeline';
import { mergeMessagesById as mergeById, useMessageStream } from './useMessageStream';

type BootState = 'loading' | 'ready' | 'locked' | 'error';

interface ConversationDraft {
  text: string;
  mentions: BusinessResourceRef[];
  attachments: FileRef[];
  clientMessageId: string | null;
}

const EMPTY_DRAFT: ConversationDraft = { text: '', mentions: [], attachments: [], clientMessageId: null };

export function App() {
  const sdkRef = useRef<WorkspaceClient | null>(null);
  const initPromiseRef = useRef<Promise<void> | null>(null);
  const sessionEpochRef = useRef(0);
  const windowActiveRef = useRef(true);
  const activeConvRef = useRef<string | null>(null);
  const messagesByConvRef = useRef<Record<string, MessageItem[]>>({});

  const [bootState, setBootState] = useState<BootState>('loading');
  const [bootError, setBootError] = useState<string | null>(null);
  const [authSession, setAuthSession] = useState<MessageAuthSession | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messagesByConv, setMessagesByConv] = useState<Record<string, MessageItem[]>>({});
  const [hasMoreByConv, setHasMoreByConv] = useState<Record<string, boolean>>({});
  const [draftsByConv, setDraftsByConv] = useState<Record<string, ConversationDraft>>({});
  const [pickerOpen, setPickerOpen] = useState(false);
  const [newConvOpen, setNewConvOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [taskSourceMsg, setTaskSourceMsg] = useState<MessageItem | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  activeConvRef.current = activeConvId;
  messagesByConvRef.current = messagesByConv;

  const activeConversation = conversations.find((c) => c.id === activeConvId) ?? null;
  const activeMessages = activeConvId ? (messagesByConv[activeConvId] ?? []) : [];
  const activeHasMore = activeConvId ? Boolean(hasMoreByConv[activeConvId]) : false;
  const activeDraft = activeConvId ? (draftsByConv[activeConvId] ?? EMPTY_DRAFT) : EMPTY_DRAFT;

  const updateDraft = useCallback(
    (convId: string, updater: (prev: ConversationDraft) => ConversationDraft) => {
      setDraftsByConv((prev) => ({
        ...prev,
        [convId]: updater(prev[convId] ?? EMPTY_DRAFT),
      }));
    },
    []
  );

  const canMarkReadNow = useCallback(() => {
    return windowActiveRef.current && document.visibilityState === 'visible';
  }, []);

  const refreshConversations = useCallback(async () => {
    const epoch = sessionEpochRef.current;
    try {
      const list = await listConversations();
      if (epoch !== sessionEpochRef.current) return;
      setConversations(list);
      setActiveConvId((prev) => prev ?? list[0]?.id ?? null);
    } catch (err) {
      if (epoch !== sessionEpochRef.current) return;
      if (err instanceof MessageApiError && err.status === 423) {
        setBootState('locked');
      } else {
        setErrorText(err instanceof Error ? err.message : '加载会话列表失败');
      }
    }
  }, []);

  const catchUpConversation = useCallback(
    async (convId: string) => {
      const existing = messagesByConvRef.current[convId] ?? [];
      const lastSeq = existing.length > 0 ? existing[existing.length - 1]!.seq : undefined;
      try {
        const res = await listMessages(convId, lastSeq !== undefined ? { afterSeq: lastSeq } : undefined);
        if (res.items.length > 0) {
          setMessagesByConv((prev) => ({
            ...prev,
            [convId]: mergeById(prev[convId] ?? [], res.items),
          }));
          const newest = res.items[res.items.length - 1]!;
          if (convId === activeConvRef.current && canMarkReadNow()) {
            void markConversationRead(convId, newest.seq).catch(() => {});
          }
        }
      } catch {
        // Ignore transient catch-up failures; next reconnect retries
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
              setNewConvOpen(true);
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

  // Initial load for active conversation (writes strictly into its own conversation bucket)
  useEffect(() => {
    if (bootState !== 'ready' || !activeConvId) return;
    const targetConvId = activeConvId;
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
  }, [bootState, activeConvId, canMarkReadNow]);

  const handleStreamMessage = useCallback((convId: string, msg: MessageItem) => {
    setMessagesByConv((prev) => ({ ...prev, [convId]: mergeById(prev[convId] ?? [], [msg]) }));
  }, []);

  const handleStreamTaskLinked = useCallback((convId: string, msgId: string, taskId: string) => {
    setMessagesByConv((prev) => ({
      ...prev,
      [convId]: (prev[convId] ?? []).map((m) => (m.id === msgId ? { ...m, linkedTaskId: taskId } : m)),
    }));
  }, []);

  useMessageStream({
    enabled: bootState === 'ready',
    activeConvRef,
    canMarkReadNow,
    onMessageCreated: handleStreamMessage,
    onTaskLinked: handleStreamTaskLinked,
    onRefreshConversations: () => void refreshConversations(),
    onCatchUpActive: (cid) => void catchUpConversation(cid),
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
      text: prev.text.endsWith('@') ? `${prev.text}${label} ` : `${prev.text}@${label} `,
      mentions: prev.mentions.some((m) => buildBusinessResourceKey(m) === key)
        ? prev.mentions
        : [...prev.mentions, item.ref],
    }));
  };

  const handlePickFiles = async () => {
    if (!activeConvId) return;
    const targetConvId = activeConvId;
    const sdk = sdkRef.current;
    if (!sdk) {
      setErrorText('文件选择需在 SWHI 桌面环境中运行');
      return;
    }
    try {
      const picked = await sdk.files.pick({
        purpose: 'reference',
        ...(activeConversation?.projectId ? { projectId: activeConversation.projectId } : {}),
        multiple: true,
      });
      if (picked.status !== 'selected' || picked.refs.length === 0) return;
      updateDraft(targetConvId, (prev) => ({
        ...prev,
        attachments: [...prev.attachments, ...picked.refs],
        mentions: [
          ...prev.mentions,
          ...picked.refs.map((ref) =>
            fileRefToBusinessResourceRef(ref, {
              projectId: activeConversation?.projectId ?? undefined,
              label: `文件 ${ref.resourceId.slice(0, 8)}`,
            })
          ),
        ],
      }));
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : '选择文件失败');
    }
  };

  const canSend =
    Boolean(activeConvId) &&
    !sending &&
    (activeDraft.text.trim().length > 0 ||
      activeDraft.attachments.length > 0 ||
      activeDraft.mentions.length > 0);

  const handleSend = async () => {
    if (!canSend || !activeConvId) return;
    const targetConvId = activeConvId;
    const snapshot = activeDraft;
    const clientMessageId =
      snapshot.clientMessageId ??
      `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    updateDraft(targetConvId, (prev) => ({ ...prev, clientMessageId }));
    setSending(true);
    setErrorText(null);
    try {
      const sent = await sendMessage(targetConvId, {
        body: snapshot.text.trim(),
        mentions: snapshot.mentions,
        attachments: snapshot.attachments,
        clientMessageId,
      });
      setMessagesByConv((prev) => ({
        ...prev,
        [targetConvId]: mergeById(prev[targetConvId] ?? [], [sent]),
      }));
      setDraftsByConv((prev) => {
        const cur = prev[targetConvId];
        if (!cur || cur.clientMessageId !== clientMessageId) return prev;
        return { ...prev, [targetConvId]: EMPTY_DRAFT };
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
  }) => {
    try {
      const conv = await createConversation(input);
      setConversations((prev) => [conv, ...prev.filter((c) => c.id !== conv.id)]);
      setActiveConvId(conv.id);
      setNewConvOpen(false);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : '创建会话失败');
    }
  };

  const handleConfirmCreateTask = async () => {
    if (!taskSourceMsg || !taskTitle.trim()) return;
    const targetConvId = taskSourceMsg.conversationId;
    try {
      const res = await createTaskFromMessageBff(taskSourceMsg.id, {
        title: taskTitle.trim(),
        priority: 'normal',
        operationId: `msg-task:${taskSourceMsg.id}`,
      });
      setMessagesByConv((prev) => ({
        ...prev,
        [targetConvId]: (prev[targetConvId] ?? []).map((m) =>
          m.id === taskSourceMsg.id ? { ...m, linkedTaskId: res.taskId } : m
        ),
      }));
      setTaskSourceMsg(null);
      setTaskTitle('');
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : '转为协作任务失败');
    }
  };

  if (bootState !== 'ready') {
    const statusLabel =
      bootState === 'loading'
        ? '正在建立即时通讯安全会话...'
        : bootState === 'locked'
          ? '桌面已锁屏，请解锁后继续使用即时通讯'
          : bootError || '无法连接即时通讯服务';
    return (
      <div className="flex h-full w-full items-center justify-center bg-background p-6 text-foreground">
        <div className="max-w-sm space-y-3 text-center">
          <p className="text-sm font-medium">{statusLabel}</p>
          {bootState !== 'loading' ? (
            <Button size="sm" onClick={() => void bootstrapSession()}>重试连接</Button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full w-full bg-background text-foreground">
      <ConversationSidebar
        conversations={conversations}
        activeConvId={activeConvId}
        onSelect={(id) => { setActiveConvId(id); setMembersOpen(false); }}
        onCreateNew={() => setNewConvOpen(true)}
      />
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-border px-5 py-3">
          <div>
            <h1 className="text-sm font-semibold">{activeConversation?.title ?? '请选择或发起聊天'}</h1>
            {activeConversation?.projectId ? (
              <p className="text-xs text-muted-foreground">关联项目：{activeConversation.projectId}</p>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            {errorText ? <span className="text-xs text-destructive">{errorText}</span> : null}
            {activeConversation && activeConversation.kind !== 'direct' ? (
              <Button size="sm" variant="outline" onClick={() => setMembersOpen((v) => !v)}>
                群成员 ({activeConversation.memberCount})
              </Button>
            ) : null}
          </div>
        </header>
        <MessageTimeline
          messages={activeMessages}
          hasMore={activeHasMore}
          onLoadOlder={() => void handleLoadOlder()}
          onConvertToTask={(msg) => { setTaskSourceMsg(msg); setTaskTitle((msg.body || '消息跟进任务').slice(0, 60)); }}
          onPreviewFile={(fileRef) => void sdkRef.current?.files.preview({ ref: fileRef }).catch(() => {})}
        />
        <MessageComposer
          disabled={!activeConvId}
          canSend={canSend}
          draft={activeDraft.text}
          mentions={activeDraft.mentions}
          attachments={activeDraft.attachments}
          onDraftChange={(text) => { if (activeConvId) updateDraft(activeConvId, (prev) => ({ ...prev, text })); }}
          onRemoveMention={(r) => {
            if (!activeConvId) return;
            updateDraft(activeConvId, (prev) => ({ ...prev, mentions: prev.mentions.filter((x) => buildBusinessResourceKey(x) !== buildBusinessResourceKey(r)) }));
          }}
          onOpenPicker={() => setPickerOpen(true)}
          onPickFiles={() => void handlePickFiles()}
          onSend={() => void handleSend()}
        />
      </main>
      {activeConversation && activeConversation.kind !== 'direct' ? (
        <GroupMembersDrawer
          open={membersOpen}
          conversation={activeConversation}
          currentUserId={authSession?.user.id ?? null}
          onClose={() => setMembersOpen(false)}
          onLeftGroup={(cid) => {
            setMembersOpen(false);
            setConversations((prev) => prev.filter((c) => c.id !== cid));
            setActiveConvId((prev) => (prev === cid ? null : prev));
          }}
          onMembersChanged={() => void refreshConversations()}
        />
      ) : null}
      <ResourcePickerDialog open={pickerOpen} onOpenChange={setPickerOpen} projectId={activeConversation?.projectId ?? undefined} onSearch={searchResources} onSelect={handleSelectResource} />
      <NewConversationDialog open={newConvOpen} onOpenChange={setNewConvOpen} currentUserId={authSession?.user.id ?? null} onConfirm={(input) => void handleCreateConversation(input)} />
      <CreateTaskFromMessageDialog open={Boolean(taskSourceMsg)} onOpenChange={(o) => !o && setTaskSourceMsg(null)} taskTitle={taskTitle} onTaskTitleChange={setTaskTitle} onConfirm={() => void handleConfirmCreateTask()} />
    </div>
  );
}
