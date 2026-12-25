import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AiAvailability,
  AiMutationCommitResponse,
  AppId,
  SpotlightActionDescriptor,
  SpotlightAiIntentResponse,
  SpotlightAiResolvedAction,
  SpotlightAiRunResponse,
  WorkspaceContextRef,
} from '@swhi/system-contracts';
import type { SpotlightExecutionRequest } from '@swhi/system-core';
import type { PlatformApiClient } from '../services/platform-api-client';
import type { SpotlightAppCommandEntry } from './spotlight-model';

export interface ActiveSpotlightContext {
  appId: AppId;
  context: WorkspaceContextRef;
}

export type SpotlightAiApiSurface = Pick<PlatformApiClient, 'getAiAvailability'> &
  Partial<Pick<PlatformApiClient, 'resolveSpotlightAiIntent' | 'runSpotlightAi' | 'commitAiMutationPlan'>>;

export interface UseSpotlightAiIntentOptions {
  open: boolean;
  authenticated: boolean;
  query: string;
  localResultsCount: number;
  activeContext: ActiveSpotlightContext | null;
  dynamicEntries: SpotlightAppCommandEntry[];
  staticEntries: SpotlightAppCommandEntry[];
  api: SpotlightAiApiSurface;
}

export function buildSpotlightActionDescriptors(
  dynamicEntries: SpotlightAppCommandEntry[],
  staticEntries: SpotlightAppCommandEntry[],
  maxItems = 80
): SpotlightActionDescriptor[] {
  const ordered = [
    ...dynamicEntries.filter((e) => e.focused),
    ...dynamicEntries.filter((e) => !e.focused),
    ...staticEntries,
  ].slice(0, maxItems);

  return ordered.map((entry) => ({
    appId: entry.appId,
    appName: entry.appName,
    commandId: entry.commandId,
    source: entry.source,
    mode: entry.mode,
    title: entry.title,
    ...(entry.subtitle ? { subtitle: entry.subtitle } : {}),
    ...(entry.description ? { description: entry.description } : {}),
    ...(entry.route ? { route: entry.route } : {}),
    ...(entry.paramsSchema ? { paramsSchema: entry.paramsSchema } : {}),
    ...(entry.windowId ? { windowId: entry.windowId } : {}),
    ...(entry.instanceId ? { instanceId: entry.instanceId } : {}),
  }));
}

export function buildAiResolvedExecutionRequest(
  action: SpotlightAiResolvedAction,
  dynamicEntries: SpotlightAppCommandEntry[],
  staticEntries: SpotlightAppCommandEntry[]
): SpotlightExecutionRequest {
  const matchedDynamic =
    action.source === 'instance'
      ? dynamicEntries.find(
          (e) =>
            e.appId === action.appId &&
            e.commandId === action.commandId &&
            (!action.windowId || e.windowId === action.windowId)
        )
      : undefined;
  if (matchedDynamic && matchedDynamic.windowId && matchedDynamic.instanceId) {
    return {
      source: 'instance',
      appId: matchedDynamic.appId,
      instanceId: matchedDynamic.instanceId,
      windowId: matchedDynamic.windowId,
      commandId: matchedDynamic.commandId,
      mode: matchedDynamic.mode,
      lockedRoute: matchedDynamic.route,
      lockedRequiredPermission: matchedDynamic.requiredPermission,
      lockedTarget: matchedDynamic.target,
      targetPolicy: matchedDynamic.targetPolicy,
      commandEpoch: matchedDynamic.commandEpoch,
      bridgeToken: matchedDynamic.bridgeToken,
      inputText: action.inputText ?? '',
      params: action.params,
    };
  }
  const matchedStatic = staticEntries.find(
    (e) => e.appId === action.appId && e.commandId === action.commandId
  );
  if (action.source === 'instance' && !matchedStatic) {
    return {
      source: 'instance',
      appId: action.appId,
      instanceId: action.instanceId ?? 'closed-instance',
      windowId: action.windowId ?? 'closed-window',
      commandId: action.commandId,
      mode: action.mode,
      commandEpoch: -1,
      inputText: action.inputText ?? '',
      params: action.params,
    };
  }
  return {
    source: 'manifest',
    appId: matchedStatic?.appId ?? action.appId,
    commandId: matchedStatic?.commandId ?? action.commandId,
    mode: matchedStatic?.mode ?? action.mode,
    inputText: action.inputText ?? '',
    params: action.params,
  };
}

export function useSpotlightAiIntent(options: UseSpotlightAiIntentOptions) {
  const {
    open,
    authenticated,
    query,
    localResultsCount,
    activeContext,
    dynamicEntries,
    staticEntries,
    api,
  } = options;

  const [availability, setAvailability] = useState<AiAvailability | null>(null);
  const [resolving, setResolving] = useState(false);
  const [intent, setIntent] = useState<SpotlightAiIntentResponse | null>(null);
  const [runResult, setRunResult] = useState<SpotlightAiRunResponse | null>(null);
  const [intentError, setIntentError] = useState<string | null>(null);
  const [committingPlanToken, setCommittingPlanToken] = useState<string | null>(null);
  const [committedPlanTokens, setCommittedPlanTokens] = useState<Set<string>>(() => new Set());
  const abortRef = useRef<AbortController | null>(null);
  const lastResolvedQueryRef = useRef<string>('');
  const inflightCommitRef = useRef<string | null>(null);
  const committedSetRef = useRef<Set<string>>(new Set());
  const panelGenerationRef = useRef<number>(0);

  const availableActions = useMemo(
    () => buildSpotlightActionDescriptors(dynamicEntries, staticEntries),
    [dynamicEntries, staticEntries]
  );

  useEffect(() => {
    if (!open || !authenticated || typeof api?.getAiAvailability !== 'function') {
      setAvailability(null);
      return;
    }
    const controller = new AbortController();
    void api
      .getAiAvailability('system.spotlight', controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setAvailability(res);
      })
      .catch(() => {
        if (!controller.signal.aborted) setAvailability(null);
      });
    return () => controller.abort();
  }, [open, authenticated, api]);

  const hasRunCapability =
    typeof api?.runSpotlightAi === 'function' ||
    (typeof api?.resolveSpotlightAiIntent === 'function' && availableActions.length > 0);
  const aiEnabled = Boolean(
    availability?.configured && availability?.appEnabled && hasRunCapability
  );

  const clearIntent = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setResolving(false);
    panelGenerationRef.current += 1;
    inflightCommitRef.current = null;
    committedSetRef.current = new Set();
    setIntent(null);
    setRunResult(null);
    setIntentError(null);
    setCommittingPlanToken(null);
    setCommittedPlanTokens(new Set());
    lastResolvedQueryRef.current = '';
  }, []);

  useEffect(() => {
    if (!open || !query.trim()) {
      clearIntent();
      return;
    }
    if (query.trim() !== lastResolvedQueryRef.current) {
      panelGenerationRef.current += 1;
      inflightCommitRef.current = null;
      abortRef.current?.abort();
      abortRef.current = null;
      setResolving(false);
      setIntent(null);
      setRunResult(null);
      setIntentError(null);
      setCommittingPlanToken(null);
    }
  }, [open, query, clearIntent]);

  const triggerResolve = useCallback(async (): Promise<SpotlightAiResolvedAction | null> => {
    const trimmed = query.trim();
    if (!open || !authenticated || !aiEnabled || trimmed.length < 2) return null;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    lastResolvedQueryRef.current = trimmed;
    setResolving(true);
    setIntentError(null);

    const ctxPayload = activeContext
      ? { appId: activeContext.appId, context: activeContext.context }
      : null;

    try {
      if (typeof api?.runSpotlightAi === 'function') {
        const agentRes = await api.runSpotlightAi(
          {
            query: trimmed,
            activeContext: ctxPayload,
            availableActions,
            history: [],
          },
          controller.signal
        );
        if (controller.signal.aborted) return null;
        setResolving(false);
        setRunResult(agentRes);
        const mappedIntent: SpotlightAiIntentResponse = {
          matched: Boolean(agentRes.legacyAction),
          summary: agentRes.content,
          confidence: 'high',
          action: agentRes.legacyAction ?? null,
        };
        setIntent(mappedIntent);
        return agentRes.legacyAction ?? null;
      }

      if (typeof api?.resolveSpotlightAiIntent === 'function') {
        const response = await api.resolveSpotlightAiIntent(
          {
            query: trimmed,
            activeContext: ctxPayload,
            availableActions,
          },
          controller.signal
        );
        if (controller.signal.aborted) return null;
        setResolving(false);
        setRunResult(null);
        setIntent(response);
        return response.matched ? response.action : null;
      }

      setResolving(false);
      return null;
    } catch (err) {
      if (controller.signal.aborted) return null;
      setResolving(false);
      setIntentError(err instanceof Error ? err.message : 'Spotlight AI 执行暂不可用');
      return null;
    }
  }, [open, authenticated, aiEnabled, query, api, activeContext, availableActions]);

  const commitPlan = useCallback(
    async (planToken: string): Promise<AiMutationCommitResponse | null> => {
      if (
        !planToken ||
        committingPlanToken ||
        inflightCommitRef.current ||
        committedSetRef.current.has(planToken) ||
        typeof api?.commitAiMutationPlan !== 'function'
      ) {
        return null;
      }
      const capturedGen = panelGenerationRef.current;
      inflightCommitRef.current = planToken;
      setCommittingPlanToken(planToken);
      setIntentError(null);
      try {
        const res = await api.commitAiMutationPlan({ planToken });
        if (panelGenerationRef.current !== capturedGen) return null;
        if (res.ok) {
          committedSetRef.current.add(planToken);
          setCommittedPlanTokens(new Set(committedSetRef.current));
          setRunResult((prev) =>
            prev
              ? {
                  ...prev,
                  content: res.summary,
                  outputs: res.output ? [...prev.outputs, res.output] : prev.outputs,
                  clientActions: res.clientActions,
                }
              : prev
          );
        } else {
          setIntentError(res.summary);
        }
        return res;
      } catch (err) {
        if (panelGenerationRef.current === capturedGen) {
          setIntentError(err instanceof Error ? err.message : '确认执行失败，请重试');
        }
        return null;
      } finally {
        if (inflightCommitRef.current === planToken) {
          inflightCommitRef.current = null;
        }
        if (panelGenerationRef.current === capturedGen) {
          setCommittingPlanToken(null);
        }
      }
    },
    [api, committingPlanToken]
  );

  useEffect(() => {
    const trimmed = query.trim();
    if (
      !open ||
      !authenticated ||
      !aiEnabled ||
      trimmed.length < 4 ||
      localResultsCount > 0 ||
      trimmed === lastResolvedQueryRef.current
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      void triggerResolve();
    }, 500);
    return () => window.clearTimeout(timer);
  }, [open, authenticated, aiEnabled, query, localResultsCount, triggerResolve]);

  return {
    aiEnabled,
    resolving,
    intent,
    runResult,
    intentError,
    committingPlanToken,
    committedPlanTokens,
    triggerResolve,
    commitPlan,
    clearIntent,
  };
}
