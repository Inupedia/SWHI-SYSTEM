import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AiAgentSummary,
  AiPlaygroundMessage,
  AiPlaygroundThread,
  SdkActiveBusinessContext,
} from '@swhi/system-contracts';
import type { WorkspaceClient } from '@swhi/system-sdk';
import {
  notify,
  useConfirm,
  type AiPromptStreamStatus,
} from '@swhi/system-ui';
import {
  commitPlaygroundPlanApi,
  createPlaygroundThreadApi,
  deletePlaygroundThreadApi,
  describeAiError,
  fetchPlaygroundMessagesApi,
  fetchPlaygroundThreads,
  stopPlaygroundStreamApi,
  streamPlaygroundMessageApi,
} from '../../api';
import { buildPromptWithFileRefs } from '../shared/ai-labels';
import type { LivePlaygroundTurn } from './PlaygroundTurnList';
import { usePlaygroundSdkActions } from './usePlaygroundSdkActions';

export interface UsePlaygroundControllerParams {
  enabled: boolean;
  configured: boolean;
  agents: readonly AiAgentSummary[];
  workspaceClient: WorkspaceClient | null;
  sdkCapabilities: readonly string[];
  activeBusinessContext: SdkActiveBusinessContext | null;
  initialAgentSlug?: string | null;
  draftPrompt?: string;
  onDraftConsumed?: () => void;
}

export function usePlaygroundController({
  enabled,
  configured,
  agents,
  workspaceClient,
  sdkCapabilities,
  activeBusinessContext,
  initialAgentSlug,
  draftPrompt,
  onDraftConsumed,
}: UsePlaygroundControllerParams) {
  const confirm = useConfirm();
  const [threads, setThreads] = useState<AiPlaygroundThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiPlaygroundMessage[]>([]);
  const [selectedAgent, setSelectedAgent] = useState<string>(initialAgentSlug || 'swhi-assistant');
  const [input, setInput] = useState('');
  const [streamStatus, setStreamStatus] = useState<AiPromptStreamStatus>('ready');
  const [liveTurn, setLiveTurn] = useState<LivePlaygroundTurn | null>(null);
  const [committingPlanToken, setCommittingPlanToken] = useState<string | null>(null);
  const [detachedContextKey, setDetachedContextKey] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const activeThreadIdRef = useRef<string | null>(null);
  activeThreadIdRef.current = activeThreadId;

  const contextKey = activeBusinessContext
    ? `${activeBusinessContext.appId}:${activeBusinessContext.context.type}:${activeBusinessContext.context.id}`
    : null;
  const isContextAttached = Boolean(activeBusinessContext && contextKey !== detachedContextKey);
  const effectiveBusinessContext = isContextAttached ? activeBusinessContext : null;

  const activeThread = threads.find((t) => t.id === activeThreadId) ?? null;
  const activeAgentMeta = useMemo(() => {
    const slug = activeThread
      ? activeThread.agentSlug
      : selectedAgent === '__none__'
        ? null
        : selectedAgent;
    return slug ? agents.find((a) => a.slug === slug) : undefined;
  }, [activeThread, agents, selectedAgent]);

  const sdkActions = usePlaygroundSdkActions({
    workspaceClient,
    sdkCapabilities,
    effectiveBusinessContext,
    activeAgentName: activeAgentMeta?.name,
  });

  const workbenchAgents = useMemo(
    () =>
      agents.filter(
        (a) => a.allowedAppIds.length === 0 || a.allowedAppIds.includes('ai.workspace')
      ),
    [agents]
  );

  const loadThreads = useCallback(async () => {
    if (!enabled) return;
    try {
      const list = await fetchPlaygroundThreads();
      setThreads(list);
    } catch (err) {
      notify.error(describeAiError(err));
    }
  }, [enabled]);

  useEffect(() => {
    if (enabled) {
      void loadThreads();
    } else {
      setThreads([]);
      setActiveThreadId(null);
      setMessages([]);
      sdkActions.setAttachedFiles([]);
    }
  }, [enabled, loadThreads, sdkActions.setAttachedFiles]);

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
    if (!enabled || !activeThreadId) {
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
  }, [activeThreadId, enabled]);

  useEffect(() => () => abortRef.current?.abort(), []);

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

  const handleCreateThread = useCallback(() => {
    setActiveThreadId(null);
    setMessages([]);
    sdkActions.setAttachedFiles([]);
  }, [sdkActions.setAttachedFiles]);

  const handleDeleteThread = useCallback(
    async (threadId: string) => {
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
    },
    [activeThreadId, confirm, liveTurn?.threadId, threads]
  );

  const handleStop = useCallback(() => {
    const streamingTid = liveTurn?.threadId;
    if (streamingTid) {
      void stopPlaygroundStreamApi(streamingTid).catch(() => {});
    }
    abortRef.current?.abort();
  }, [liveTurn?.threadId]);

  const submitPrompt = async (promptOverride?: string) => {
    const rawText = (promptOverride ?? input).trim();
    const filesForTurn = promptOverride ? [] : sdkActions.attachedFiles;
    if ((!rawText && filesForTurn.length === 0) || streamStatus !== 'ready') return;
    if (!configured) {
      notify.error('当前尚未启用模型服务，请联系管理员在「模型连接」完成配置');
      return;
    }

    const composedPrompt = buildPromptWithFileRefs(rawText, filesForTurn);
    const titleSeed = rawText || `文件分析（${filesForTurn.length} 份资料）`;

    if (!promptOverride) {
      setInput('');
      sdkActions.setAttachedFiles([]);
    }
    setStreamStatus('submitted');
    const controller = new AbortController();
    abortRef.current = controller;
    let targetTid = activeThreadId;
    let hasReceivedDelta = false;

    try {
      if (!targetTid) {
        const created = await createPlaygroundThreadApi({
          title: titleSeed.slice(0, 28),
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
        userPrompt: composedPrompt,
        reasoningText: '',
        contentText: '',
        steps: [],
        outputs: [],
        clientActions: [],
        startedAt: Date.now(),
      });

      const pinnedFiles = filesForTurn.map((f) => f.ref);
      const turnActiveContext = effectiveBusinessContext
        ? {
            appId: effectiveBusinessContext.appId,
            context: effectiveBusinessContext.context,
            ...(pinnedFiles.length > 0 ? { pinnedFiles } : {}),
          }
        : pinnedFiles.length > 0
          ? {
              appId: 'files.workspace' as const,
              context: {
                type: 'file_selection',
                id: pinnedFiles[0]!.resourceId,
                label: `已选 ${pinnedFiles.length} 份文件`,
                selectionIds: pinnedFiles.map((r) => r.resourceId),
              },
              pinnedFiles,
            }
          : null;

      await streamPlaygroundMessageApi(targetTid, composedPrompt, {
        activeContext: turnActiveContext,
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
          if (!promptOverride) {
            setInput((cur) => cur || rawText);
            if (filesForTurn.length > 0) sdkActions.setAttachedFiles(filesForTurn);
          }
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
        if (!promptOverride) {
          setInput((cur) => cur || rawText);
          if (filesForTurn.length > 0) sdkActions.setAttachedFiles(filesForTurn);
        }
        notify.error(describeAiError(err));
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setStreamStatus('ready');
    }
  };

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

  return {
    workbenchAgents,
    threads,
    activeThread,
    activeThreadId,
    handleSelectThread,
    messages,
    selectedAgent,
    handleSelectAgent,
    input,
    setInput,
    streamStatus,
    liveTurn,
    committingPlanToken,
    activeAgentMeta,
    activeBusinessContext,
    isContextAttached,
    detachContext: () => setDetachedContextKey(contextKey),
    reattachContext: () => setDetachedContextKey(null),
    isLiveOnActive: Boolean(liveTurn && activeThreadId && liveTurn.threadId === activeThreadId),
    handleCreateThread,
    handleDeleteThread,
    handleStop,
    submitPrompt,
    handleConfirmPlan,
    ...sdkActions,
  };
}

export type PlaygroundController = ReturnType<typeof usePlaygroundController>;
