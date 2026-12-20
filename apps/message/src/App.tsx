import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildBusinessResourceKey,
  fileRefToBusinessResourceRef,
  type BusinessResourceRef,
  type ConversationSummary,
  type FileRef,
  type MessageItem,
  type ResolvedBusinessResource,
} from '@swhi/system-contracts';
import { createWorkspaceClient, type WorkspaceClient } from '@swhi/system-sdk';
import { bindWorkspaceTheme, shadcnAdapter } from '@swhi/system-theme-adapters';
import {
  Badge,
  Button,
  ResourceMentionChip,
  ResourcePickerDialog,
  ScrollArea,
  Textarea,
} from '@swhi/system-ui';
import {
  CreateTaskFromMessageDialog,
  NewConversationDialog,
} from './MessageDialogs';
import {
  AtSign,
  CheckSquare,
  FileText,
  Paperclip,
  Send,
} from '@swhi/system-ui/icons';
import { ConversationSidebar } from './ConversationSidebar';
import {
  createConversation,
  createTaskFromMessage,
  linkTaskToMessage,
  listConversations,
  listMessages,
  searchResources,
  sendMessage,
} from './api';

export function App() {
  const sdkRef = useRef<WorkspaceClient | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [draft, setDraft] = useState('');
  const [mentions, setMentions] = useState<BusinessResourceRef[]>([]);
  const [attachments, setAttachments] = useState<FileRef[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [newConvOpen, setNewConvOpen] = useState(false);
  const [newConvTitle, setNewConvTitle] = useState('');
  const [newConvProjectId, setNewConvProjectId] = useState('');
  const [taskSourceMsg, setTaskSourceMsg] = useState<MessageItem | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const activeConversation = conversations.find((c) => c.id === activeConvId) ?? null;

  const refreshConversations = useCallback(async () => {
    try {
      const list = await listConversations();
      setConversations(list);
      setActiveConvId((prev) => prev ?? list[0]?.id ?? null);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : '加载会话列表失败');
    }
  }, []);

  useEffect(() => {
    void refreshConversations();
  }, [refreshConversations]);

  useEffect(() => {
    if (!activeConvId) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    void listMessages(activeConvId)
      .then((list) => {
        if (!cancelled) setMessages(list);
      })
      .catch((err: unknown) => {
        if (!cancelled) setErrorText(err instanceof Error ? err.message : '加载消息失败');
      });
    return () => {
      cancelled = true;
    };
  }, [activeConvId]);

  // Connect to Host SDK when embedded in SWHI Desktop
  useEffect(() => {
    if (window.parent === window) return;
    let disposed = false;
    let unsubTheme: (() => void) | null = null;
    void createWorkspaceClient()
      .then(async (client) => {
        if (disposed) {
          client.dispose();
          return;
        }
        sdkRef.current = client;
        unsubTheme = bindWorkspaceTheme(client, { adapter: shadcnAdapter() });
        await client.spotlight
          .setCommands([
            {
              id: 'message.new-conversation',
              title: '新建协作会话',
              subtitle: '在消息协作中发起项目群或专业沟通',
              mode: 'navigate',
              route: '/new',
              keywords: ['消息', '会话', '群聊', 'message'],
            },
          ])
          .catch(() => {});
      })
      .catch(() => {});

    return () => {
      disposed = true;
      unsubTheme?.();
      sdkRef.current?.dispose();
      sdkRef.current = null;
    };
  }, []);

  // Subscribe to real-time SSE stream
  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    const es = new EventSource('/api/v1/stream', { withCredentials: true });
    es.addEventListener('message.created', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as {
          conversationId: string;
          message?: MessageItem;
        };
        if (data.message && data.conversationId === activeConvId) {
          setMessages((prev) =>
            prev.some((m) => m.id === data.message!.id) ? prev : [...prev, data.message!]
          );
        }
        void refreshConversations();
      } catch {
        // ignore malformed SSE payload
      }
    });
    return () => es.close();
  }, [activeConvId, refreshConversations]);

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

  const handleSend = async () => {
    if (!activeConvId || !draft.trim() || sending) return;
    setSending(true);
    setErrorText(null);
    try {
      const sent = await sendMessage(activeConvId, {
        body: draft.trim(),
        mentions,
        attachments,
        clientMessageId: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      });
      setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
      setDraft('');
      setMentions([]);
      setAttachments([]);
      void refreshConversations();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : '发送消息失败');
    } finally {
      setSending(false);
    }
  };

  const handleCreateConversation = async () => {
    if (!newConvTitle.trim()) return;
    try {
      const conv = await createConversation({
        kind: newConvProjectId.trim() ? 'project' : 'group',
        title: newConvTitle.trim(),
        ...(newConvProjectId.trim() ? { projectId: newConvProjectId.trim() } : {}),
        memberUserIds: [],
      });
      setConversations((prev) => [conv, ...prev]);
      setActiveConvId(conv.id);
      setNewConvTitle('');
      setNewConvProjectId('');
      setNewConvOpen(false);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : '创建会话失败');
    }
  };

  const handleConfirmCreateTask = async () => {
    if (!taskSourceMsg || !taskTitle.trim()) return;
    try {
      const task = await createTaskFromMessage({
        title: taskTitle.trim(),
        description: taskSourceMsg.body,
        priority: 'normal',
        ...(activeConversation?.projectId ? { projectId: activeConversation.projectId } : {}),
        sourceRef: {
          v: 1,
          type: 'message',
          id: taskSourceMsg.id,
          provider: 'system.message',
          ...(activeConversation?.projectId ? { projectId: activeConversation.projectId } : {}),
          label: taskSourceMsg.body.slice(0, 80),
        },
        linkedResources: taskSourceMsg.mentions,
      });
      const updated = await linkTaskToMessage(taskSourceMsg.id, task.id);
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      setTaskSourceMsg(null);
      setTaskTitle('');
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : '转为协作任务失败');
    }
  };

  const handleOpenResource = (ref: BusinessResourceRef) => {
    const sdk = sdkRef.current;
    if (!sdk) return;
    if (ref.type === 'file') {
      const fileRef: FileRef = ref.versionId
        ? { v: 1, resourceId: ref.id, revision: { mode: 'pinned', versionId: ref.versionId } }
        : { v: 1, resourceId: ref.id, revision: { mode: 'latest' } };
      void sdk.files.preview({ ref: fileRef }).catch(() => {});
    }
  };

  return (
    <div className="flex h-full w-full bg-background text-foreground">
      <ConversationSidebar
        conversations={conversations}
        activeConvId={activeConvId}
        onSelect={setActiveConvId}
        onCreateNew={() => setNewConvOpen(true)}
      />

      {/* Main Message Timeline & Composer */}
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-border px-5 py-3">
          <div>
            <h1 className="text-sm font-semibold">
              {activeConversation?.title ?? '请选择或新建协作会话'}
            </h1>
            {activeConversation?.projectId ? (
              <p className="text-xs text-muted-foreground">关联项目：{activeConversation.projectId}</p>
            ) : null}
          </div>
          {errorText ? (
            <span className="text-xs text-destructive">{errorText}</span>
          ) : null}
        </header>

        <ScrollArea className="flex-1 px-5 py-4">
          <div className="space-y-4">
            {messages.map((msg) => (
              <div key={msg.id} className="rounded-xl border border-border bg-card p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{msg.senderDisplayName}</span>
                    <span className="text-xs text-muted-foreground">
                      {new Date(msg.createdAt).toLocaleString('zh-CN')}
                    </span>
                  </div>
                  {msg.linkedTaskId ? (
                    <Badge variant="secondary" className="text-xs">
                      <CheckSquare className="size-3 mr-1" />
                      已转任务
                    </Badge>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs"
                      onClick={() => {
                        setTaskSourceMsg(msg);
                        setTaskTitle(msg.body.slice(0, 60));
                      }}
                    >
                      <CheckSquare className="size-3.5 mr-1" />
                      转为任务
                    </Button>
                  )}
                </div>

                <p className="whitespace-pre-wrap text-sm leading-relaxed">{msg.body}</p>

                {msg.mentions.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {msg.mentions.map((ref) => (
                      <ResourceMentionChip
                        key={buildBusinessResourceKey(ref)}
                        resource={ref}
                        onClick={handleOpenResource}
                      />
                    ))}
                  </div>
                ) : null}

                {msg.attachments.length > 0 ? (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {msg.attachments.map((att) => (
                      <Button
                        key={`${att.resourceId}:${att.revision.mode}`}
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => void sdkRef.current?.files.preview({ ref: att })}
                      >
                        <FileText className="size-3.5 mr-1" />
                        预览附件 {att.resourceId.slice(0, 8)}
                      </Button>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </ScrollArea>

        {/* Composer */}
        <footer className="border-t border-border bg-card p-4 space-y-2.5">
          {mentions.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {mentions.map((ref) => (
                <ResourceMentionChip
                  key={buildBusinessResourceKey(ref)}
                  resource={ref}
                  onRemove={(r) =>
                    setMentions((prev) =>
                      prev.filter((x) => buildBusinessResourceKey(x) !== buildBusinessResourceKey(r))
                    )
                  }
                />
              ))}
            </div>
          ) : null}

          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setPickerOpen(true)}
              disabled={!activeConvId}
            >
              <AtSign className="size-3.5 mr-1" />
              引用资源 (@)
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void handlePickFiles()}
              disabled={!activeConvId}
            >
              <Paperclip className="size-3.5 mr-1" />
              附加文件 {attachments.length > 0 ? `(${attachments.length})` : ''}
            </Button>
          </div>

          <div className="flex gap-2">
            <Textarea
              value={draft}
              onChange={(e) => {
                const next = e.target.value;
                setDraft(next);
                if (next.endsWith('@')) setPickerOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder="输入消息，输入 @ 引用人员/文件/项目/任务/应用（Cmd/Ctrl + Enter 发送）"
              rows={2}
              disabled={!activeConvId}
              className="resize-none"
            />
            <Button
              type="button"
              onClick={() => void handleSend()}
              disabled={!activeConvId || !draft.trim() || sending}
              className="self-end"
            >
              <Send className="size-4 mr-1" />
              发送
            </Button>
          </div>
        </footer>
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
        title={newConvTitle}
        projectId={newConvProjectId}
        onTitleChange={setNewConvTitle}
        onProjectIdChange={setNewConvProjectId}
        onConfirm={() => void handleCreateConversation()}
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
