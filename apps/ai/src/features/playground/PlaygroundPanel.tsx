import { useCallback, useEffect, useState } from 'react';
import type {
  AiAgentSummary,
  AiPlaygroundMessage,
  AiPlaygroundThread,
  AiRole,
} from '@swhi/system-contracts';
import {
  AppPage,
  Button,
  ContentSurface,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyState,
  EmptyTitle,
  IconButton,
  PageHeader,
  ScrollArea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
  Textarea,
  ToneBadge,
  notify,
  useConfirm,
} from '@swhi/system-ui';
import { FlaskConical, Plus, Send, Trash2 } from '@swhi/system-ui/icons';
import {
  createPlaygroundThreadApi,
  deletePlaygroundThreadApi,
  describeAiError,
  fetchPlaygroundMessagesApi,
  fetchPlaygroundThreads,
  sendPlaygroundMessageApi,
} from '../../api';

export interface PlaygroundPanelProps {
  configured: boolean;
  agents: readonly AiAgentSummary[];
  initialAgentSlug?: string | null;
  draftPrompt?: string;
  onDraftConsumed?: () => void;
}

export function PlaygroundPanel({
  configured,
  agents,
  initialAgentSlug,
  draftPrompt,
  onDraftConsumed,
}: PlaygroundPanelProps) {
  const confirm = useConfirm();
  const [threads, setThreads] = useState<AiPlaygroundThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiPlaygroundMessage[]>([]);
  const [selectedAgent, setSelectedAgent] = useState<string>(initialAgentSlug || 'swhi-assistant');
  const [selectedRole, setSelectedRole] = useState<AiRole>('chat');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  const loadThreads = useCallback(async () => {
    try {
      const list = await fetchPlaygroundThreads();
      setThreads(list);
      if (list.length > 0 && !activeThreadId) {
        setActiveThreadId(list[0]!.id);
      }
    } catch (err) {
      notify.error(describeAiError(err));
    }
  }, [activeThreadId]);

  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  useEffect(() => {
    if (initialAgentSlug) {
      setSelectedAgent(initialAgentSlug);
    }
  }, [initialAgentSlug]);

  useEffect(() => {
    if (draftPrompt) {
      setInput(draftPrompt);
      onDraftConsumed?.();
    }
  }, [draftPrompt, onDraftConsumed]);

  useEffect(() => {
    if (!activeThreadId) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    void fetchPlaygroundMessagesApi(activeThreadId)
      .then((res) => {
        if (!cancelled) setMessages(res.items);
      })
      .catch(() => {
        if (!cancelled) setMessages([]);
      });
    return () => {
      cancelled = true;
    };
  }, [activeThreadId]);

  const handleCreateThread = async () => {
    try {
      const agent = agents.find((a) => a.slug === selectedAgent);
      const created = await createPlaygroundThreadApi({
        title: agent ? `${agent.name} · 调试` : '新建调试会话',
        agentSlug: selectedAgent === '__none__' ? null : selectedAgent,
        role: selectedRole,
      });
      setThreads((prev) => [created, ...prev]);
      setActiveThreadId(created.id);
      setMessages([]);
    } catch (err) {
      notify.error(describeAiError(err));
    }
  };

  const handleDeleteThread = async (threadId: string) => {
    const target = threads.find((t) => t.id === threadId);
    const ok = await confirm({
      title: target ? `删除调试会话「${target.title}」？` : '删除这个调试会话？',
      description: '删除后该私密调试会话的历史消息将永久移除，无法恢复。',
      confirmLabel: '确认删除',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await deletePlaygroundThreadApi(threadId);
      setThreads((prev) => {
        const next = prev.filter((t) => t.id !== threadId);
        if (activeThreadId === threadId) {
          setActiveThreadId(next[0]?.id ?? null);
        }
        return next;
      });
    } catch (err) {
      notify.error(describeAiError(err));
    }
  };

  const handleSend = async () => {
    const trimmed = input.trim();
    if (!trimmed || sending) return;
    if (!configured) {
      notify.error('尚未配置模型服务商密钥，请先在「模型连接」完成配置');
      return;
    }

    setSending(true);
    try {
      let tid = activeThreadId;
      if (!tid) {
        const agent = agents.find((a) => a.slug === selectedAgent);
        const created = await createPlaygroundThreadApi({
          title: trimmed.slice(0, 28),
          agentSlug: selectedAgent === '__none__' ? null : selectedAgent,
          role: agent?.role ?? selectedRole,
        });
        setThreads((prev) => [created, ...prev]);
        setActiveThreadId(created.id);
        tid = created.id;
      }

      const { userMessage, assistantMessage } = await sendPlaygroundMessageApi(tid, trimmed);
      setMessages((prev) => [...prev, userMessage, assistantMessage]);
      setInput('');
      void loadThreads();
    } catch (err) {
      notify.error(describeAiError(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <AppPage layout="viewport" width="full">
      <PageHeader
        size="compact"
        title="调试沙盒"
        description="私密验证模型回复与智能体提示词，不写入即时通讯消息流。"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select value={selectedAgent} onValueChange={setSelectedAgent}>
              <SelectTrigger className="w-48" aria-label="选择调试智能体">
                <SelectValue placeholder="选择智能体" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">无系统角色（裸模型）</SelectItem>
                {agents.map((a) => (
                  <SelectItem key={a.slug} value={a.slug}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={selectedRole} onValueChange={(v) => setSelectedRole(v as AiRole)}>
              <SelectTrigger className="w-32" aria-label="选择模型角色">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="chat">标准对话</SelectItem>
                <SelectItem value="reasoning">深度推理</SelectItem>
              </SelectContent>
            </Select>

            <Button onClick={() => void handleCreateThread()}>
              <Plus className="size-4" aria-hidden="true" />
              新建调试
            </Button>
          </div>
        }
      />

      <ContentSurface variant="split" className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[240px_1fr]">
        {/* Left Thread List */}
        <ScrollArea className="border-b border-border/75 lg:border-r lg:border-b-0">
          <div className="space-y-1 p-2.5">
            {threads.length === 0 ? (
              <p className="p-3 text-caption text-muted-foreground">暂无私密调试会话</p>
            ) : (
              threads.map((t) => (
                <div
                  key={t.id}
                  className={`flex items-center justify-between gap-1 rounded-md px-2.5 py-2 ${
                    t.id === activeThreadId ? 'bg-accent text-accent-foreground' : 'hover:bg-muted/60'
                  }`}
                >
                  <button
                    type="button"
                    data-ui-surface="custom-trigger"
                    className="min-w-0 flex-1 text-left"
                    onClick={() => setActiveThreadId(t.id)}
                  >
                    <div className="truncate text-control font-medium">{t.title}</div>
                    <div className="tabular text-caption text-muted-foreground">
                      {t.messageCount} 条 · {t.totalTokens.toLocaleString()} Tokens
                    </div>
                  </button>
                  <IconButton
                    size="xs"
                    variant="ghost"
                    aria-label={`删除会话 ${t.title}`}
                    tooltip="删除调试会话"
                    onClick={() => void handleDeleteThread(t.id)}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </IconButton>
                </div>
              ))
            )}
          </div>
        </ScrollArea>

        {/* Right Chat Stage */}
        <div className="flex min-h-0 flex-col">
          <ScrollArea className="min-h-0 flex-1" contentClassName="space-y-3 p-4">
            {messages.length === 0 ? (
              <div className="flex h-full min-h-[240px] items-center justify-center">
                <EmptyState>
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <FlaskConical className="size-6" aria-hidden="true" />
                    </EmptyMedia>
                    <EmptyTitle>开始模型调试</EmptyTitle>
                    <EmptyDescription>
                      {configured
                        ? '在下方输入测试问题或工程提示词（支持 ⌘/Ctrl + Enter 发送）。'
                        : '当前尚未配置模型连接，请先由管理员完成模型服务商配置。'}
                    </EmptyDescription>
                  </EmptyHeader>
                </EmptyState>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-lg border p-3.5 ${
                    m.sender === 'user'
                      ? 'ml-auto max-w-2xl border-primary/25 bg-primary/5'
                      : 'mr-auto max-w-3xl border-border/80 bg-card'
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="text-caption font-semibold text-muted-foreground">
                      {m.sender === 'user' ? '调试输入' : '模型输出'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {m.model ? <ToneBadge tone="neutral">{m.model}</ToneBadge> : null}
                      {m.totalTokens > 0 ? (
                        <span className="tabular text-caption text-muted-foreground">
                          {m.totalTokens} Tokens
                        </span>
                      ) : null}
                    </div>
                  </div>
                  {m.reasoningContent ? (
                    <div className="mb-2 rounded-md bg-muted/60 p-2.5 text-caption text-muted-foreground whitespace-pre-wrap">
                      {m.reasoningContent}
                    </div>
                  ) : null}
                  <div className="text-body leading-relaxed text-foreground whitespace-pre-wrap">
                    {m.content}
                  </div>
                </div>
              ))
            )}
          </ScrollArea>

          <div className="border-t border-border/75 bg-card p-3">
            <div className="flex items-end gap-2">
              <Textarea
                data-testid="ai-playground-input"
                value={input}
                disabled={sending}
                rows={3}
                placeholder="输入调试提示词…（⌘/Ctrl + Enter 发送）"
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
              />
              <Button
                data-testid="ai-playground-send"
                disabled={sending || !input.trim()}
                onClick={() => void handleSend()}
              >
                {sending ? (
                  <Spinner className="size-4" aria-hidden="true" />
                ) : (
                  <Send className="size-4" aria-hidden="true" />
                )}
                发送
              </Button>
            </div>
          </div>
        </div>
      </ContentSurface>
    </AppPage>
  );
}
