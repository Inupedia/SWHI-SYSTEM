import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import type { ConversationAssetKind, ConversationSummary } from '@swhi/system-contracts';
import type { WorkspaceClient } from '@swhi/system-sdk';
import type { MessageAgentCatalogItem } from './agent-catalog';
import type { ConversationMemberItem } from './api';
import {
  buildMessageSpotlightCommands,
  createMessageSpotlightController,
  type NewConversationDialogMode,
} from './messageSpotlight';

export function useMessageSpotlight(params: {
  sdkRef: MutableRefObject<WorkspaceClient | null>;
  sdkConnected: boolean;
  authenticated: boolean;
  conversations: readonly ConversationSummary[];
  membersByConv: Readonly<Record<string, readonly ConversationMemberItem[]>>;
  agents?: readonly MessageAgentCatalogItem[];
  onSelectConversation: (conversationId: string) => void;
  onOpenGlobalSearch: (initialQuery?: string) => void;
  onCloseGlobalSearch: () => void;
  onOpenNewConversation: (mode: NewConversationDialogMode) => void;
  onCloseNewConversation: () => void;
  onOpenAssetsHub: (tab: ConversationAssetKind) => void;
  onCloseAssetsHub: () => void;
  onOpenArchived: () => void;
  onOpenCurrentSettings: () => boolean;
  onCloseCurrentSettings: () => void;
  onOpenShortcuts: () => void;
  onCloseShortcuts: () => void;
  onOpenAgentConversation?: (slug: string) => void;
}) {
  const latestRef = useRef(params);
  latestRef.current = params;

  const controller = useMemo(
    () =>
      createMessageSpotlightController({
        isAuthenticated: () => latestRef.current.authenticated,
        getConversations: () => latestRef.current.conversations,
        onSelectConversation: (id) => latestRef.current.onSelectConversation(id),
        onOpenGlobalSearch: (q) => latestRef.current.onOpenGlobalSearch(q),
        onCloseGlobalSearch: () => latestRef.current.onCloseGlobalSearch(),
        onOpenNewConversation: (mode) => latestRef.current.onOpenNewConversation(mode),
        onCloseNewConversation: () => latestRef.current.onCloseNewConversation(),
        onOpenAssetsHub: (tab) => latestRef.current.onOpenAssetsHub(tab),
        onCloseAssetsHub: () => latestRef.current.onCloseAssetsHub(),
        onOpenArchived: () => latestRef.current.onOpenArchived(),
        onOpenCurrentSettings: () => latestRef.current.onOpenCurrentSettings(),
        onCloseCurrentSettings: () => latestRef.current.onCloseCurrentSettings(),
        onOpenShortcuts: () => latestRef.current.onOpenShortcuts(),
        onCloseShortcuts: () => latestRef.current.onCloseShortcuts(),
        onOpenAgentConversation: (slug) => latestRef.current.onOpenAgentConversation?.(slug),
      }),
    []
  );

  useEffect(() => {
    const sdk = params.sdkRef.current;
    if (!params.sdkConnected || !sdk) return;
    const unsubExec = sdk.spotlight.onExecuteCommand((invocation) =>
      controller.executeCommand(invocation)
    );
    const unsubCancel = sdk.spotlight.onCancelCommand((event) => controller.cancelCommand(event));
    return () => {
      unsubExec();
      unsubCancel();
      controller.reset();
    };
  }, [controller, params.sdkConnected, params.sdkRef]);

  useEffect(() => {
    const sdk = params.sdkRef.current;
    if (!params.sdkConnected || !sdk || !params.authenticated) return;
    const commands = buildMessageSpotlightCommands(
      params.conversations,
      params.membersByConv,
      params.agents
    );
    void sdk.spotlight.setCommands(commands).catch(() => {});
  }, [
    params.agents,
    params.authenticated,
    params.conversations,
    params.membersByConv,
    params.sdkConnected,
    params.sdkRef,
  ]);
}
