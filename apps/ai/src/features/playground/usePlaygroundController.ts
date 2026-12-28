import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AiAgentSummary,
  AiClientAction,
  AiPlaygroundMessage,
  AiPlaygroundThread,
  AppId,
  FileRef,
  SdkActiveBusinessContext,
} from '@swhi/system-contracts';
import type { WorkspaceClient } from '@swhi/system-sdk';
import {
  copyTextToClipboard,
  notify,
  useConfirm,
  type AiPromptStreamStatus,
} from '@swhi/system-ui';
import {
  commitPlaygroundPlanApi,
  createPlaygroundThreadApi,
  deletePlaygroundThreadApi,
  describeAiError,
  fetchAiTaskContextApi,
  fetchPlaygroundMessagesApi,
  fetchPlaygroundThreads,
  stopPlaygroundStreamApi,
  streamPlaygroundMessageApi,
} from '../../api';
import type { LivePlaygroundTurn } from './PlaygroundTurnList';

export interface UsePlaygroundControllerParams {
  configured: boolean;
  agents: readonly AiAgentSummary[];
  workspaceClient: WorkspaceClient | null;
  sdkCapabilities: readonly string[];
  activeBusinessContext: SdkActiveBusinessContext | null;
  initialAgentSlug?: string | null;
  draftPrompt?: string;
  onDraftConsumed?: () => void;
  handoffTaskId?: string | null;
  onHandoffTaskConsumed?: () => void;
}

export function usePlaygroundController({
  configured,
  agents,
  workspaceClient,
  sdkCapabilities,
  activeBusinessContext,
  initialAgentSlug,
  draftPrompt,
  onDraftConsumed,
  handoffTaskId,
  onHandoffTaskConsumed,
}: UsePlaygroundControllerParams) {
  const confirm = useConfirm();
  const [threads, setThreads] = useState<AiPlaygroundThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiPlaygroundMessage[]>([]);
  const [selectedAgent, setSelectedAgent] = useState<string>(initialAgentSlug || 'swhi-assistant');
  const [input, setInput] = useState('');
  const [streamStatus, setStreamStatus] = useState<AiPromptStreamStatus>('ready');
  const [liveTurn, setLiveTurn] = useState<LivePlaygroundTurn | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [committingPlanToken, setCommittingPlanToken] = useState<string | null>(null);
  const [dismissedContextKey, setDismissedContextKey] = useState<string | null>(null);
  const [linkedTaskId, setLinkedTaskId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const activeThreadIdRef = useRef<string | null>(null);
  activeThreadIdRef.current = activeThreadId;

  const contextKey = activeBusinessContext
    ? `${activeBusinessContext.appId}:${activeBusinessContext.context.type}:${activeBusinessContext.context.id}`
    : null;
  const visibleBusinessContext =
    activeBusinessContext && contextKey !== dismissedContextKey ? activeBusinessContext : null;

  const workbenchAgents = useMemo(
    () =>
      agents.filter(
        (a) => a.allowedAppIds.length === 0 || a.allowedAppIds.includes('ai.workspace')
      ),
    [agents]
  );

  const loadThreads = useCallback(async () => {
    try {
      const list = await fetchPlaygroundThreads();
      setThreads(list);
    } catch (err) {
      notify.error(describeAiError(err));
    }
  }, []);

  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  useEffect(() => {
    if (
      workbenchAgents.length > 0 &&
      selectedAgent !== '__none__' &&
      !workbenchAgents.some((a) => a.slug === selectedAgent)
    ) {
      setSelectedAgent(workbenchAgents[0]!.slug);
    }
  }, [selectedAgent, workbenchAgents]);

  useEffect(() => {
    if (initialAgentSlug) {
      setSelectedAgent(initialAgentSlug);
      setActiveThreadId(null);
      setMessages([]);
    }
  }, [initialAgentSlug]);

  useEffect(() => {
    if (!handoffTaskId) return;
    const tid = handoffTaskId;
    onHandoffTaskConsumed?.();
    setLinkedTaskId(tid);
    setActiveThreadId(null);
    setMessages([]);
    void fetchAiTaskContextApi(tid)
      .then((ctx) => {
        if (ctx.agentSlug) setSelectedAgent(ctx.agentSlug);
        const objLines = ctx.referencedObjects
          .slice(0, 10)
          .map((o, i) => `  #${i + 1} [${o.type}] id=${o.id}${o.versionId ? ` | versionId=${o.versionId}` : ''}${o.label ? ` | ${o.label}` : ''}`)
          .join('\n');
        const hydrated = [ctx.query, objLines ? `[关联对象引用]\n${objLines}` : ''].filter(Boolean).join('\n\n');
        if (hydrated) setInput(hydrated);
      })
      .catch((err) => notify.error(describeAiError(err)));
  }, [handoffTaskId, onHandoffTaskConsumed]);
  useEffect(() => {
    if (draftPrompt) {
      setActiveThreadId(null);
      setMessages([]);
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
  const activeAgentMeta = useMemo(() => {
    const slug = activeThread
      ? activeThread.agentSlug
      : selectedAgent === '__none__'
        ? null
        : selectedAgent;
    return slug ? agents.find((a) => a.slug === slug) : undefined;
  }, [activeThread, agents, selectedAgent]);

  const resolveRoleForAgent = (slug: string) =>
    agents.find((a) => a.slug === slug)?.role ?? 'chat';

  const handleSelectThread = useCallback(
    (threadId: string) => {
      const matched = threads.find((t) => t.id === threadId);
      setActiveThreadId(threadId);
      if (matched) {
        setSelectedAgent(matched.agentSlug ?? '__none__');
      }
    },
    [threads]
  );

  const handleSelectAgent = useCallback(
    (nextSlug: string) => {
      setSelectedAgent(nextSlug);
      if (activeThread && (activeThread.agentSlug ?? '__none__') !== nextSlug) {
        setActiveThreadId(null);
        setMessages([]);
      }
    },
    [activeThread]
  );

  const handleCreateThread = () => {
    setActiveThreadId(null);
    setMessages([]);
  };

  const handleDeleteThread = async (threadId: string) => {
    const target = threads.find((t) => t.id === threadId);
    const ok = await confirm({
      title: target ? `删除工作台任务「${target.title}」？` : '删除这个工作台任务？',
      description: '删除后该任务的历史对话与工具卡片将永久移除，无法恢复。',
      confirmLabel: '确认删除',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      if (liveTurn?.threadId === threadId) abortRef.current?.abort();
      await deletePlaygroundThreadApi(threadId);
      setThreads((prev) => prev.filter((t) => t.id !== threadId));
      if (activeThreadId === threadId) {
        setActiveThreadId(null);
        setMessages([]);
      }
    } catch (err) {
      notify.error(describeAiError(err));
    }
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
      notify.error('当前尚未启用模型服务，请联系管理员在「模型连接」完成配置');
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
          role: resolveRoleForAgent(selectedAgent),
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
        steps: [],
        outputs: [],
        clientActions: [],
        startedAt: Date.now(),
      });

      await streamPlaygroundMessageApi(targetTid, trimmed, {
        activeContext: visibleBusinessContext
          ? { appId: visibleBusinessContext.appId, context: visibleBusinessContext.context }
          : null,
        taskId: linkedTaskId,
        signal: controller.signal,
        onEvent: (ev) => {
          if (ev.type === 'reasoning.delta') {
            hasReceivedDelta = true;
            setStreamStatus('streaming');
            setLiveTurn((prev) =>
              prev ? { ...prev, reasoningText: `${prev.reasoningText}${ev.delta}` } : prev
            );
          } else if (ev.type === 'tool.start') {
            hasReceivedDelta = true;
            setStreamStatus('streaming');
            setLiveTurn((prev) =>
              prev
                ? {
                    ...prev,
                    steps: [...prev.steps.filter((s) => s.callId !== ev.step.callId), ev.step],
                  }
                : prev
            );
          } else if (ev.type === 'tool.result') {
            hasReceivedDelta = true;
            setStreamStatus('streaming');
            setLiveTurn((prev) =>
              prev
                ? {
                    ...prev,
                    steps: prev.steps.some((s) => s.callId === ev.step.callId)
                      ? prev.steps.map((s) => (s.callId === ev.step.callId ? ev.step : s))
                      : [...prev.steps, ev.step],
                    outputs: ev.output ? [...prev.outputs, ev.output] : prev.outputs,
                    clientActions: ev.clientActions
                      ? [...prev.clientActions, ...ev.clientActions]
                      : prev.clientActions,
                  }
                : prev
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

  const handlePreviewFile = useCallback(
    (ref: FileRef) => {
      if (!workspaceClient || !sdkCapabilities.includes('files:preview')) return;
      void workspaceClient.files.preview({ ref }).catch((err) => notify.error(describeAiError(err)));
    },
    [sdkCapabilities, workspaceClient]
  );

  const handleRevealFile = useCallback(
    (ref: FileRef) => {
      if (!workspaceClient || !sdkCapabilities.includes('files:reveal')) return;
      void workspaceClient.files.reveal({ ref }).catch((err) => notify.error(describeAiError(err)));
    },
    [sdkCapabilities, workspaceClient]
  );

  const handleOpenApp = useCallback(
    (targetAppId: string, route?: string) => {
      if (!workspaceClient || !sdkCapabilities.includes('navigation:open-app')) return;
      void workspaceClient.navigation
        .openApp({ appId: targetAppId as AppId, ...(route ? { route } : {}) })
        .catch((err) => notify.error(describeAiError(err)));
    },
    [sdkCapabilities, workspaceClient]
  );

  const handleOpenDirectory = useCallback(
    (locationId: string, folderId?: string | null) => {
      const route = folderId
        ? `/location/${encodeURIComponent(locationId)}/folder/${encodeURIComponent(folderId)}`
        : `/location/${encodeURIComponent(locationId)}`;
      handleOpenApp('files.workspace', route);
    },
    [handleOpenApp]
  );

  const handleRunClientAction = useCallback(
    (action: AiClientAction) => {
      if (action.type === 'files.preview' && action.fileRef) handlePreviewFile(action.fileRef);
      else if (action.type === 'files.reveal' && action.fileRef) handleRevealFile(action.fileRef);
      else if (action.type === 'files.open_directory' && action.locationId)
        handleOpenDirectory(action.locationId, action.folderId);
      else if (action.type === 'app.open' && action.appId)
        handleOpenApp(action.appId, action.route);
    },
    [handleOpenApp, handleOpenDirectory, handlePreviewFile, handleRevealFile]
  );

  const handleConfirmPlan = useCallback(
    async (messageId: string, planToken: string) => {
      if (!activeThreadId || committingPlanToken) return;
      setCommittingPlanToken(planToken);
      try {
        const res = await commitPlaygroundPlanApi(activeThreadId, messageId, planToken);
        setMessages((prev) => prev.map((m) => (m.id === res.message.id ? res.message : m)));
        if (res.commit.ok) {
          notify.success(res.commit.summary || '已确认执行方案');
        } else {
          notify.error(res.commit.summary || '方案执行未成功，请核对条件后重试');
        }
      } catch (err) {
        const errMsg = describeAiError(err);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId
              ? {
                  ...m,
                  planStates: {
                    ...m.planStates,
                    [planToken]: {
                      status: 'failed',
                      summary: errMsg,
                      updatedAt: new Date().toISOString(),
                    },
                  },
                }
              : m
          )
        );
        void refreshMessages(activeThreadId).catch(() => {});
        notify.error(errMsg);
      } finally {
        setCommittingPlanToken(null);
      }
    },
    [activeThreadId, committingPlanToken, refreshMessages]
  );

  const handleCopy = (id: string, text: string) => {
    void copyTextToClipboard(text).then((ok) => {
      if (!ok) return;
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1600);
    });
  };

  return {
    workbenchAgents,
    threads,
    activeThreadId,
    handleSelectThread,
    messages,
    selectedAgent,
    handleSelectAgent,
    input,
    setInput,
    streamStatus,
    liveTurn,
    copiedId,
    committingPlanToken,
    activeAgentMeta,
    visibleBusinessContext,
    dismissContext: () => setDismissedContextKey(contextKey),
    isLiveOnActive: Boolean(liveTurn && activeThreadId && liveTurn.threadId === activeThreadId),
    handleCreateThread,
    handleDeleteThread,
    handleStop,
    submitPrompt,
    handleCopy,
    handlePreviewFile,
    handleRevealFile,
    handleOpenDirectory,
    handleOpenApp,
    handleRunClientAction,
    handleConfirmPlan,
  };
}
