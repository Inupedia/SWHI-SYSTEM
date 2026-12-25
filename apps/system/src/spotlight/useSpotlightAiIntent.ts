import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AiAvailability,
  AppId,
  SpotlightActionDescriptor,
  SpotlightAiIntentResponse,
  SpotlightAiResolvedAction,
  WorkspaceContextRef,
} from '@swhi/system-contracts';
import type { SpotlightExecutionRequest } from '@swhi/system-core';
import type { PlatformApiClient } from '../services/platform-api-client';
import type { SpotlightAppCommandEntry } from './spotlight-model';

export interface ActiveSpotlightContext {
  appId: AppId;
  context: WorkspaceContextRef;
}

export interface UseSpotlightAiIntentOptions {
  open: boolean;
  authenticated: boolean;
  query: string;
  localResultsCount: number;
  activeContext: ActiveSpotlightContext | null;
  dynamicEntries: SpotlightAppCommandEntry[];
  staticEntries: SpotlightAppCommandEntry[];
  api: Pick<PlatformApiClient, 'getAiAvailability' | 'resolveSpotlightAiIntent'>;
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
  const [intentError, setIntentError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lastResolvedQueryRef = useRef<string>('');

  const availableActions = useMemo(
    () => buildSpotlightActionDescriptors(dynamicEntries, staticEntries),
    [dynamicEntries, staticEntries]
  );

  // Check `system.spotlight` AI policy availability once whenever Spotlight opens.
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

  const aiEnabled = Boolean(
    availability?.configured && availability?.appEnabled && availableActions.length > 0
  );

  const clearIntent = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setResolving(false);
    setIntent(null);
    setIntentError(null);
    lastResolvedQueryRef.current = '';
  }, []);

  // Reset resolved intent card when query changes or Spotlight closes.
  useEffect(() => {
    if (!open || !query.trim()) {
      clearIntent();
      return;
    }
    if (query.trim() !== lastResolvedQueryRef.current) {
      abortRef.current?.abort();
      abortRef.current = null;
      setResolving(false);
      setIntent(null);
      setIntentError(null);
    }
  }, [open, query, clearIntent]);

  const triggerResolve = useCallback(async (): Promise<SpotlightAiResolvedAction | null> => {
    const trimmed = query.trim();
    if (!open || !authenticated || !aiEnabled || trimmed.length < 2) return null;
    if (typeof api?.resolveSpotlightAiIntent !== 'function') return null;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    lastResolvedQueryRef.current = trimmed;
    setResolving(true);
    setIntentError(null);

    try {
      const response = await api.resolveSpotlightAiIntent(
        {
          query: trimmed,
          activeContext: activeContext
            ? { appId: activeContext.appId, context: activeContext.context }
            : null,
          availableActions,
        },
        controller.signal
      );
      if (controller.signal.aborted) return null;
      setResolving(false);
      setIntent(response);
      return response.matched ? response.action : null;
    } catch (err) {
      if (controller.signal.aborted) return null;
      setResolving(false);
      setIntentError(err instanceof Error ? err.message : 'AI 意图解析暂不可用');
      return null;
    }
  }, [open, authenticated, aiEnabled, query, api, activeContext, availableActions]);

  // Dual-speed tier 2: auto-trigger with 500ms debounce ONLY when local keyword search returns 0 matches.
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
    intentError,
    triggerResolve,
    clearIntent,
  };
}
