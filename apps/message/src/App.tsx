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
import { MessageComposer } from './MessageComposer';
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
import { CreateTaskFromMessageDialog, NewConversationDialog } from './MessageDialogs';
import { MessageTimeline } from './MessageTimeline';

type BootState = 'loading' | 'ready' | 'locked' | 'error';

function mergeById(existing: MessageItem[], incoming: MessageItem[]): MessageItem[] {
  const map = new Map<string, MessageItem>();
  for (const m of existing) map.set(m.id, m);
  for (const m of incoming) map.set(m.id, m);
  return Array.from(map.values()).sort((a, b) => a.seq - b.seq);
}

export function App() {
  const sdkRef = useRef<WorkspaceClient | null>(null);
  const initPromiseRef = useRef<Promise<void> | null>(null);
  const sessionEpochRef = useRef(0);
  const draftsRef = useRef(new Map<string, string>());
  const pendingClientMsgIdRef = useRef<string | null>(null);

  const [bootState, setBootState] = useState<BootState>('loading');
  const [bootError, setBootError] = useState<string | null>(null);
  const [authSession, setAuthSession] = useState<MessageAuthSession | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [draft, setDraft] = useState('');
  const [mentions, setMentions] = useState<BusinessResourceRef[]>([]);
  const [attachments, setAttachments] = useState<FileRef[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [newConvOpen, setNewConvOpen] = useState(false);
  const [taskSourceMsg, setTaskSourceMsg] = useState<MessageItem | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const activeConversation = conversations.find((c) => c.id === activeConvId) ?? null;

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
  }, [refreshConversations]);

  useEffect(() => {
    void bootstrapSession();
    return () => {
      sdkRef.current?.dispose();
      sdkRef.current = null;
    };
  }, [bootstrapSession]);

  // Load latest 50 messages when switching conversations and preserve per-conversation drafts
  const handleSelectConversation = (nextId: string) => {
    if (activeConvId) draftsRef.current.set(activeConvId, draft);
    setActiveConvId(nextId);
    setDraft(draftsRef.current.get(nextId) ?? '');
    setMentions([]);
    setAttachments([]);
    pendingClientMsgIdRef.current = null;
  };

  useEffect(() => {
    if (bootState !== 'ready' || !activeConvId) {
      setMessages([]);
      setHasMore(false);
      return;
    }
    let cancelled = false;
    void listMessages(activeConvId)
      .then((res) => {
        if (cancelled) return;
        setMessages(res.items);
        setHasMore(res.hasMore);
        const last = res.items[res.items.length - 1];
        if (last && document.visibilityState === 'visible') {
          void markConversationRead(activeConvId, last.seq).catch(() => {});
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setErrorText(err instanceof Error ? err.message : '加载消息失败');
      });
    return () => {
      cancelled = true;
    };
  }, [bootState, activeConvId]);

  // Single session-scoped SSE connection (does not reconnect when switching conversations)
  const activeConvRef = useRef<string | null>(null);
  activeConvRef.current = activeConvId;

  useEffect(() => {
    if (bootState !== 'ready' || typeof EventSource === 'undefined') return;
    const es = new EventSource('/api/v1/stream', { withCredentials: true });
    es.addEventListener('message.created', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as {
          conversationId: string;
          message?: MessageItem;
        };
        if (data.message && data.conversationId === activeConvRef.current) {
          setMessages((prev) => mergeById(prev, [data.message!]));
          if (document.visibilityState === 'visible') {
            void markConversationRead(data.conversationId, data.message.seq).catch(() => {});
          }
        }
        void refreshConversations();
      } catch {
        // ignore malformed SSE payload
      }
    });
    es.addEventListener('message.task_linked', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as {
          messageId?: string;
          linkedTaskId?: string;
        };
        if (data.messageId && data.linkedTaskId) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === data.messageId ? { ...m, linkedTaskId: data.linkedTaskId! } : m
            )
          );
        }
      } catch {
        // ignore
      }
    });
    es.addEventListener('member.added', () => void refreshConversations());
    es.addEventListener('member.removed', () => void refreshConversations());
    return () => es.close();
  }, [bootState, refreshConversations]);

  const handleLoadOlder = async () => {
    if (!activeConvId || messages.length === 0) return;
    const oldestSeq = messages[0]!.seq;
    try {
      const res = await listMessages(activeConvId, { beforeSeq: oldestSeq });
      setMessages((prev) => mergeById(res.items, prev));
      setHasMore(res.hasMore);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : '加载历史消息失败');
    }
  };

  const handleSelectResource = (item: ResolvedBusinessResource) => {
    const key = buildBusinessResourceKey(item.ref);
    setMentions((prev) =>
      prev.some((m) => buildBusinessResourceKey(m) === key) ? prev : [...prev, item.ref]
    );
    const label = item.ref.label || item.title;
    setDraft((prev) => (prev.endsWith('@') ? `${prev}${label} ` : `${prev}@${label} `));
  };

  const handlePickFiles = async () => {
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
      setAttachments((prev) => [...prev, ...picked.refs]);
      setMentions((prev) => [
        ...prev,
        ...picked.refs.map((ref) =>
          fileRefToBusinessResourceRef(ref, {
            projectId: activeConversation?.projectId ?? undefined,
            label: `文件 ${ref.resourceId.slice(0, 8)}`,
          })
        ),
      ]);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : '选择文件失败');
    }
  };

  const canSend =
    Boolean(activeConvId) &&
    !sending &&
    (draft.trim().length > 0 || attachments.length > 0 || mentions.length > 0);

  const handleSend = async () => {
    if (!canSend || !activeConvId) return;
    const targetConvId = activeConvId;
    const clientMessageId =
      pendingClientMsgIdRef.current ??
      `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    pendingClientMsgIdRef.current = clientMessageId;

    setSending(true);
    setErrorText(null);
    try {
      const sent = await sendMessage(targetConvId, {
        body: draft.trim(),
        mentions,
        attachments,
        clientMessageId,
      });
      if (targetConvId === activeConvRef.current) {
        setMessages((prev) => mergeById(prev, [sent]));
      }
      pendingClientMsgIdRef.current = null;
      draftsRef.current.delete(targetConvId);
      setDraft('');
      setMentions([]);
      setAttachments([]);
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
    memberUserIds: string[];
  }) => {
    try {
      const conv = await createConversation(input);
      setConversations((prev) => [conv, ...prev.filter((c) => c.id !== conv.id)]);
      handleSelectConversation(conv.id);
      setNewConvOpen(false);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : '创建会话失败');
    }
  };

  const handleConfirmCreateTask = async () => {
    if (!taskSourceMsg || !taskTitle.trim()) return;
    try {
      const res = await createTaskFromMessageBff(taskSourceMsg.id, {
        title: taskTitle.trim(),
        priority: 'normal',
        operationId: `msg-task:${taskSourceMsg.id}`,
      });
      setMessages((prev) =>
        prev.map((m) => (m.id === taskSourceMsg.id ? { ...m, linkedTaskId: res.taskId } : m))
      );
      setTaskSourceMsg(null);
      setTaskTitle('');
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : '转为协作任务失败');
    }
  };

  if (bootState !== 'ready') {
    return (
      <div className="flex h-full w-full items-center justify-center bg-background p-6 text-foreground">
        <div className="max-w-sm space-y-3 text-center">
          <p className="text-sm font-medium">
            {bootState === 'loading'
              ? '正在建立即时通讯安全会话...'
              : bootState === 'locked'
                ? '桌面已锁屏，请解锁后继续使用即时通讯'
                : bootError || '无法连接即时通讯服务'}
          </p>
          {bootState !== 'loading' ? (
            <Button size="sm" onClick={() => void bootstrapSession()}>
              重试连接
            </Button>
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
        onSelect={handleSelectConversation}
        onCreateNew={() => setNewConvOpen(true)}
      />

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-border px-5 py-3">
          <div>
            <h1 className="text-sm font-semibold">
              {activeConversation?.title ?? '请选择或发起聊天'}
            </h1>
            {activeConversation?.projectId ? (
              <p className="text-xs text-muted-foreground">关联项目：{activeConversation.projectId}</p>
            ) : null}
          </div>
          {errorText ? <span className="text-xs text-destructive">{errorText}</span> : null}
        </header>

        <MessageTimeline
          messages={messages}
          hasMore={hasMore}
          onLoadOlder={() => void handleLoadOlder()}
          onConvertToTask={(msg) => {
            setTaskSourceMsg(msg);
            setTaskTitle((msg.body || '消息跟进任务').slice(0, 60));
          }}
          onPreviewFile={(fileRef) => {
            void sdkRef.current?.files.preview({ ref: fileRef }).catch(() => {});
          }}
        />

        <MessageComposer
          disabled={!activeConvId}
          canSend={canSend}
          draft={draft}
          mentions={mentions}
          attachments={attachments}
          onDraftChange={setDraft}
          onRemoveMention={(r) =>
            setMentions((prev) =>
              prev.filter((x) => buildBusinessResourceKey(x) !== buildBusinessResourceKey(r))
            )
          }
          onOpenPicker={() => setPickerOpen(true)}
          onPickFiles={() => void handlePickFiles()}
          onSend={() => void handleSend()}
        />
      </main>

      <ResourcePickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        projectId={activeConversation?.projectId ?? undefined}
        onSearch={searchResources}
        onSelect={handleSelectResource}
      />

      <NewConversationDialog
        open={newConvOpen}
        onOpenChange={setNewConvOpen}
        currentUserId={authSession?.user.id ?? null}
        onConfirm={(input) => void handleCreateConversation(input)}
      />

      <CreateTaskFromMessageDialog
        open={Boolean(taskSourceMsg)}
        onOpenChange={(o) => !o && setTaskSourceMsg(null)}
        taskTitle={taskTitle}
        onTaskTitleChange={setTaskTitle}
        onConfirm={() => void handleConfirmCreateTask()}
      />
    </div>
  );
}
