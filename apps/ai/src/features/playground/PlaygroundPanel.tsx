import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AiAgentSummary,
  AiPlaygroundMessage,
  AiPlaygroundThread,
  AiRole,
} from '@swhi/system-contracts';
import {
  AiConversation,
  AiPromptInput,
  AiPromptInputFooter,
  AiPromptInputSubmit,
  AiPromptInputTextarea,
  AppPage,
  Button,
  ContentSurface,
  IconButton,
  PageHeader,
  ScrollArea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  ToneBadge,
  notify,
  useConfirm,
  type AiPromptStreamStatus,
} from '@swhi/system-ui';
import { Plus, Trash2 } from '@swhi/system-ui/icons';
import {
  createPlaygroundThreadApi,
  deletePlaygroundThreadApi,
  describeAiError,
  fetchPlaygroundMessagesApi,
  fetchPlaygroundThreads,
  stopPlaygroundStreamApi,
  streamPlaygroundMessageApi,
} from '../../api';
import { PlaygroundTurnList, type LivePlaygroundTurn } from './PlaygroundTurnList';

export interface PlaygroundPanelProps {
  configured: boolean;
  agents: readonly AiAgentSummary[];
  initialAgentSlug?: string | null;
  draftPrompt?: string;
  onDraftConsumed?: () => void;
}

const PLAYGROUND_SUGGESTIONS: Record<string, readonly string[]> = {
  'swhi-assistant': [
    '帮我起草一份跨专业设计协同例会纪要模板',
    '梳理水利水电初设阶段常见专业接口核查要点',
    '将零散的现场踏勘记录整理成条理化问题清单',
  ],
  'hydro-review-specialist': [
    '整理溢洪道消能防冲跨专业提资所需边界参数清单',
    '按三审校审规范检查水工结构计算书必备章节',
    '列出大坝渗流稳定复核需地质与水文确认的关键指标',
  ],
  'project-pmo-copilot': [
    '把多专业并行提资节点拆解为可跟踪的周计划表格',
    '汇总项目关键里程碑风险并拟定跨专业催办话术',
    '起草设计条件变更后的上下游专业同步通知',
  ],
  __none__: [
    '用 Markdown 表格对比常规模型与深度推理模型的适用场景',
    '生成一段 TypeScript 异步并发限流器的实现示例',
    '简明解释水利枢纽工程分期导流方案比选维度',
  ],
};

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
  const [streamStatus, setStreamStatus] = useState<AiPromptStreamStatus>('ready');
  const [liveTurn, setLiveTurn] = useState<LivePlaygroundTurn | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const activeThreadIdRef = useRef<string | null>(null);
  activeThreadIdRef.current = activeThreadId;

  const loadThreads = useCallback(async () => {
    try {
      const list = await fetchPlaygroundThreads();
      setThreads(list);
      if (list.length > 0 && !activeThreadId) setActiveThreadId(list[0]!.id);
    } catch (err) {
      notify.error(describeAiError(err));
    }
  }, [activeThreadId]);

  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  useEffect(() => {
    if (initialAgentSlug) setSelectedAgent(initialAgentSlug);
  }, [initialAgentSlug]);

  useEffect(() => {
    if (draftPrompt) {
      setInput(draftPrompt);
      onDraftConsumed?.();
    }
  }, [draftPrompt, onDraftConsumed]);

  const refreshMessages = useCallback(async (tid: string) => {
    const res = await fetchPlaygroundMessagesApi(tid);
    if (activeThreadIdRef.current === tid) {
      setMessages(res.items);
    }
  }, []);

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

  useEffect(() => () => abortRef.current?.abort(), []);

  const activeThread = threads.find((t) => t.id === activeThreadId) ?? null;
  const activeAgentMeta = agents.find(
    (a) =>
      a.slug ===
      (activeThread?.agentSlug ?? (selectedAgent === '__none__' ? null : selectedAgent))
  );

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
      if (liveTurn?.threadId === threadId) abortRef.current?.abort();
      await deletePlaygroundThreadApi(threadId);
      setThreads((prev) => {
        const next = prev.filter((t) => t.id !== threadId);
        if (activeThreadId === threadId) setActiveThreadId(next[0]?.id ?? null);
        return next;
      });
    } catch (err) {
      notify.error(describeAiError(err));
    }
  };

  const handleSelectAgent = (nextSlug: string) => {
    setSelectedAgent(nextSlug);
    const matched = agents.find((a) => a.slug === nextSlug);
    if (matched) setSelectedRole(matched.role);
  };

  const handleStop = useCallback(() => {
    const streamingTid = liveTurn?.threadId;
    if (streamingTid) {
      void stopPlaygroundStreamApi(streamingTid).catch(() => {});
    }
    abortRef.current?.abort();
  }, [liveTurn?.threadId]);

  const submitPrompt = async (promptOverride?: string) => {
    const trimmed = (promptOverride ?? input).trim();
    if (!trimmed || streamStatus !== 'ready') return;
    if (!configured) {
      notify.error('尚未配置模型服务商密钥，请先在「模型连接」完成配置');
      return;
    }

    if (!promptOverride) setInput('');
    setStreamStatus('submitted');
    const controller = new AbortController();
    abortRef.current = controller;
    let targetTid = activeThreadId;
    let hasReceivedDelta = false;

    try {
      if (!targetTid) {
        const created = await createPlaygroundThreadApi({
          title: trimmed.slice(0, 28),
          agentSlug: selectedAgent === '__none__' ? null : selectedAgent,
          role: selectedRole,
        });
        setThreads((prev) => [created, ...prev]);
        setActiveThreadId(created.id);
        activeThreadIdRef.current = created.id;
        targetTid = created.id;
      }

      setLiveTurn({
        threadId: targetTid,
        userPrompt: trimmed,
        reasoningText: '',
        contentText: '',
        startedAt: Date.now(),
      });

      await streamPlaygroundMessageApi(targetTid, trimmed, {
        signal: controller.signal,
        onEvent: (ev) => {
          if (ev.type === 'reasoning.delta') {
            hasReceivedDelta = true;
            setStreamStatus('streaming');
            setLiveTurn((prev) =>
              prev ? { ...prev, reasoningText: `${prev.reasoningText}${ev.delta}` } : prev
            );
          } else if (ev.type === 'text.delta') {
            hasReceivedDelta = true;
            setStreamStatus('streaming');
            setLiveTurn((prev) => {
              if (!prev) return prev;
              const frozenSeconds =
                prev.reasoningText && prev.thinkingSeconds === undefined
                  ? Math.max(1, Math.ceil((Date.now() - prev.startedAt) / 1000))
                  : prev.thinkingSeconds;
              return {
                ...prev,
                thinkingSeconds: frozenSeconds,
                contentText: `${prev.contentText}${ev.delta}`,
              };
            });
          } else if (ev.type === 'done') {
            if (activeThreadIdRef.current === targetTid) {
              setMessages((prev) => [...prev, ev.userMessage, ev.assistantMessage]);
            }
            setLiveTurn(null);
          }
        },
      });
      void loadThreads();
    } catch (err) {
      if (controller.signal.aborted) {
        if (!hasReceivedDelta) {
          if (!promptOverride) setInput((cur) => cur || trimmed);
          setLiveTurn(null);
        } else if (targetTid) {
          await stopPlaygroundStreamApi(targetTid).catch(() => {});
          await refreshMessages(targetTid).catch(() => {});
          void loadThreads();
          setLiveTurn(null);
        } else {
          setLiveTurn(null);
        }
      } else {
        setLiveTurn(null);
        if (!promptOverride) setInput((cur) => cur || trimmed);
        notify.error(describeAiError(err));
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setStreamStatus('ready');
    }
  };

  const handleCopy = (id: string, text: string) => {
    const write = navigator.clipboard?.writeText;
    if (!write) return;
    void write
      .call(navigator.clipboard, text)
      .then(() => {
        setCopiedId(id);
        window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1600);
      })
      .catch(() => {});
  };

  const isLiveOnActive = Boolean(
    liveTurn && activeThreadId && liveTurn.threadId === activeThreadId
  );
  const subCardOwnsBeam = Boolean(isLiveOnActive && liveTurn && !liveTurn.contentText);
  const isComposerBeamActive = streamStatus !== 'ready' && !subCardOwnsBeam;
  const effectiveRole = activeThread?.role ?? selectedRole;
  const starterPrompts =
    PLAYGROUND_SUGGESTIONS[selectedAgent] ?? PLAYGROUND_SUGGESTIONS['swhi-assistant']!;

  return (
    <AppPage layout="viewport" width="full">
      <PageHeader
        size="compact"
        title="调试沙盒"
        description="私密流式验证模型回复、深度思考过程与智能体提示词，不写入即时通讯消息流。"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select value={selectedAgent} onValueChange={handleSelectAgent}>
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

      <ContentSurface
        variant="split"
        className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[252px_1fr]"
      >
        <ScrollArea className="border-b border-border/75 lg:border-r lg:border-b-0">
          <div className="space-y-1 p-2.5">
            {threads.length === 0 ? (
              <p className="p-3 text-caption text-muted-foreground">暂无私密调试会话</p>
            ) : (
              threads.map((t) => (
                <div
                  key={t.id}
                  className={`flex items-center justify-between gap-1 rounded-lg px-2.5 py-2 transition-colors ${
                    t.id === activeThreadId
                      ? 'bg-accent text-accent-foreground'
                      : 'hover:bg-muted/60'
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

        <div className="flex min-h-0 flex-col bg-background">
          <AiConversation threadKey={activeThreadId} className="min-h-0 flex-1">
            <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col gap-5 px-4 py-5 sm:px-6">
              <PlaygroundTurnList
                configured={configured}
                messages={messages}
                activeAgentMeta={activeAgentMeta}
                starterPrompts={starterPrompts}
                streamStatus={streamStatus}
                liveTurn={liveTurn}
                isLiveOnActive={isLiveOnActive}
                copiedId={copiedId}
                onCopy={handleCopy}
                onSubmitPrompt={(val) => void submitPrompt(val)}
              />
            </div>
          </AiConversation>

          <div className="border-t border-border/75 bg-background/95 px-4 py-3 sm:px-6">
            <div className="mx-auto max-w-3xl">
              <AiPromptInput
                beamActive={isComposerBeamActive}
                onSubmit={() => void submitPrompt()}
              >
                <AiPromptInputTextarea
                  data-testid="ai-playground-input"
                  value={input}
                  onValueChange={setInput}
                  onSubmit={() => void submitPrompt()}
                  disabled={streamStatus !== 'ready'}
                  placeholder="输入调试提示词…（Enter 发送，Shift + Enter 换行）"
                />
                <AiPromptInputFooter>
                  <div className="flex items-center gap-2 px-1 text-caption text-muted-foreground">
                    <ToneBadge tone="neutral">
                      {effectiveRole === 'reasoning' ? '深度推理路由' : '标准对话路由'}
                    </ToneBadge>
                    <span className="hidden sm:inline">私密沙盒 · 仅本人可见</span>
                  </div>
                  <AiPromptInputSubmit
                    status={streamStatus}
                    canSubmit={Boolean(input.trim()) && configured}
                    onStop={handleStop}
                  />
                </AiPromptInputFooter>
              </AiPromptInput>
            </div>
          </div>
        </div>
      </ContentSurface>
    </AppPage>
  );
}
