import { useCallback, useEffect, useState } from 'react';
import type {
  AiActiveWorkspaceContext,
  ConversationSummary,
  SdkActiveBusinessContext,
} from '@swhi/system-contracts';
import {
  getActiveMessageWorkspaceSdk,
  subscribeMessageWorkspaceSdk,
} from './agent-actions-client';

let currentBusinessContext: SdkActiveBusinessContext = null;
let dismissedContextKey: string | null = null;
const contextPillListeners = new Set<() => void>();

function makeContextKey(ctx: SdkActiveBusinessContext): string | null {
  if (!ctx) return null;
  return `${ctx.appId}:${ctx.context.type}:${ctx.context.id}:${ctx.publishedAt}`;
}

function notifyContextPillListeners(): void {
  for (const fn of contextPillListeners) fn();
}

export function getEffectiveBusinessContextForAgentChat(
  activeConversation: ConversationSummary | null | undefined
): AiActiveWorkspaceContext | null {
  const isDirectAgent =
    activeConversation?.kind === 'direct' &&
    Boolean(
      (activeConversation as { directAgentSlug?: string | null }).directAgentSlug ||
        activeConversation.title.includes('助手') ||
        activeConversation.title.includes('助理')
    );
  if (!isDirectAgent && activeConversation?.kind !== 'direct') return null;
  if (!currentBusinessContext) return null;
  if (makeContextKey(currentBusinessContext) === dismissedContextKey) return null;
  return {
    appId: currentBusinessContext.appId,
    context: currentBusinessContext.context,
  };
}

export function useActiveBusinessContextPill(enabled: boolean): {
  context: SdkActiveBusinessContext;
  dismiss: () => void;
} {
  const [, setVersion] = useState(0);

  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    contextPillListeners.add(bump);
    return () => {
      contextPillListeners.delete(bump);
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let unsubContext: (() => void) | null = null;

    const attachToSdk = () => {
      unsubContext?.();
      unsubContext = null;
      const sdk = getActiveMessageWorkspaceSdk();
      if (!sdk) return;
      void sdk.context
        .getActiveBusiness()
        .then((ctx) => {
          currentBusinessContext = ctx;
          notifyContextPillListeners();
        })
        .catch(() => {});
      unsubContext = sdk.context.subscribeActiveBusiness((ctx) => {
        currentBusinessContext = ctx;
        notifyContextPillListeners();
      });
    };

    attachToSdk();
    const unsubSdk = subscribeMessageWorkspaceSdk(() => attachToSdk());
    return () => {
      unsubSdk();
      unsubContext?.();
    };
  }, [enabled]);

  const dismiss = useCallback(() => {
    dismissedContextKey = makeContextKey(currentBusinessContext);
    notifyContextPillListeners();
  }, []);

  const visible =
    enabled &&
    currentBusinessContext &&
    makeContextKey(currentBusinessContext) !== dismissedContextKey
      ? currentBusinessContext
      : null;

  return { context: visible, dismiss };
}
