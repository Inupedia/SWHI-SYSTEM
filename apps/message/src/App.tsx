import React, { useMemo, useRef } from 'react';
import { AI_WORKSPACE_APP_ID, type MessageItem } from '@swhi/system-contracts';
import { AppShell, IconButton, useConfirm } from '@swhi/system-ui';
import { MessageSquare, SquarePen } from '@swhi/system-ui/icons';
import { buildAgentMentionResource } from './agent-catalog';
import { computeEffectiveUnreadTotal, resolveConversationPeerAvatar } from './chat-format';
import {
  ConversationAnnouncementBanner,
  ConversationHeaderActions,
  ConversationHeaderBreadcrumb,
} from './ConversationHeaderSlots';
import {
  ConversationSidebarControls,
  ConversationSidebarList,
  filterArchivedConversations,
  filterConversations,
} from './ConversationSidebar';
import { MessageComposer } from './MessageComposer';
import {
  inspectComposerResource,
  MessageBootScreen,
  MessageEmptyStage,
  submitComposerWithSlashSupport,
  useIsWideSplitScreen,
  useMessageOverlayDismissal,
  useMessageStageEffects,
} from './MessageStageChrome';
import {
  MessageTimeline,
  type DisplayMessageItem,
  type MessageTimelineHandle,
} from './MessageTimeline';
import { MessageUtilityModals } from './MessageUtilityModals';
import type { RichMessageEditorHandle } from './RichMessageEditor';
import { MessageStageDropZone } from './MessageStageDropZone';
import { ResponsiveRightDetailPanel } from './RightDetailPanel';
import { extractDraftTodoDefaults } from './slash-commands';
import { useFileMetadataCache } from './useFileMetadataCache';
import { useMessageShortcuts } from './useMessageShortcuts';
import { useMessageSpotlight } from './useMessageSpotlight';
import { useMessageUiOverlays } from './useMessageUiOverlays';
import { useMessageWorkspace } from './useMessageWorkspace';

export function App() {
  const confirm = useConfirm();
  const isWideSplit = useIsWideSplitScreen();
  const editorRef = useRef<RichMessageEditorHandle | null>(null);
  const timelineRef = useRef<MessageTimelineHandle | null>(null);
  const ui = useMessageUiOverlays();

  const openSettingsRef = useRef<() => void>(() => {});
  const ws = useMessageWorkspace({
    onOpenNewDialog: (mode = 'default') => ui.openNewConversation(mode),
    onOpenGlobalSearch: (q = '') => ui.openGlobalSearch(q),
    onOpenAssetsHub: () => ui.openAssetsHub('files'),
    onOpenArchived: ui.openArchivedList,
    onOpenSettings: () => openSettingsRef.current(),
    onOpenShortcuts: ui.openShortcuts,
    onOpenRouteTask: (taskId) => ui.setRightPane({ kind: 'task', taskId }),
    onSelectFilterTab: ui.setFilterTab,
  });

  const activeConv = ws.activeConversation;
  const currentUserId = ws.authSession?.user.id ?? null;
  const isActiveOwner = Boolean(
    activeConv &&
      activeConv.kind !== 'direct' &&
      ws.activeMembers.some((m) => m.userId === currentUserId && m.role === 'owner')
  );

  const openConversationSettings = (conversationId: string) => {
    const target = ws.conversations.find((c) => c.id === conversationId);
    if (!target) return;
    ui.openConversationSettings(conversationId);
    if (target.kind !== 'direct' && ws.membersByConv[conversationId] === undefined) {
      void ws.loadMembersForConversation(conversationId);
    }
  };
  openSettingsRef.current = () => {
    if (activeConv) openConversationSettings(activeConv.id);
  };

  const filteredConversations = useMemo(
    () => filterConversations(ws.conversations, ws.membersByConv, ui.filterTab, ui.sidebarSearch),
    [ui.filterTab, ui.sidebarSearch, ws.conversations, ws.membersByConv]
  );
  const archivedConversations = useMemo(
    () => filterArchivedConversations(ws.conversations, ws.membersByConv, ui.sidebarSearch),
    [ui.sidebarSearch, ws.conversations, ws.membersByConv]
  );
  const effectiveUnreadTotal = useMemo(() => computeEffectiveUnreadTotal(ws.conversations), [ws.conversations]);

  const selectConversation = (id: string) => {
    ws.stopComposerTyping(ws.activeConvId); ui.setActivePopover(null); ws.setActiveConvId(id); ui.setRightPane(null);
  };

  const fileMetaByKey = useFileMetadataCache(
    ws.bootState === 'ready',
    ws.activeMessages,
    ws.activeDraft.attachments
  );

  useMessageStageEffects({
    bootState: ws.bootState,
    activeConvId: ws.activeConvId,
    activeDraftSegments: ws.activeDraft.segments,
    editorSyncNonce: ws.editorSyncNonce,
    pendingJumpMsgId: ws.pendingJumpMsgId,
    activeMessages: ws.activeMessages,
    clearPendingJumpMsgId: ws.clearPendingJumpMsgId,
    effectiveUnreadTotal,
    syncWindowTitle: ws.syncWindowTitle,
    editorRef,
    timelineRef,
    setActivePopover: ui.setActivePopover,
    setShowScrollLatest: ui.setShowScrollLatest,
  });

  useMessageOverlayDismissal({
    activePopover: ui.activePopover,
    setActivePopover: ui.setActivePopover,
    editorRef,
    selectionMode: ws.selectionMode,
    exitSelectionMode: ws.exitSelectionMode,
    hasEditingMessage: Boolean(ws.editingMessage),
    cancelEditingMessage: ws.cancelEditingMessage,
    rightPane: ui.rightPane,
    setRightPane: ui.setRightPane,
    hasReplyTarget: Boolean(ws.activeConvId && ws.activeDraft.replyToMessageId),
    clearReplyTarget: () => {
      if (ws.activeConvId) {
        ws.updateDraft(ws.activeConvId, (p) => ({ ...p, replyToMessageId: null }));
      }
    },
  });

  useMessageSpotlight({
    sdkRef: ws.sdkRef,
    sdkConnected: ws.sdkConnected,
    authenticated: ws.bootState === 'ready',
    conversations: ws.conversations,
    membersByConv: ws.membersByConv,
    agents: ws.availableAgents,
    onSelectConversation: selectConversation,
    onOpenGlobalSearch: ui.openGlobalSearch,
    onCloseGlobalSearch: ui.closeGlobalSearch,
    onOpenNewConversation: ui.openNewConversation,
    onCloseNewConversation: ui.closeNewConversation,
    onOpenAssetsHub: ui.openAssetsHub,
    onCloseAssetsHub: ui.closeAssetsHub,
    onOpenArchived: ui.openArchivedList,
    onOpenCurrentSettings: () => {
      if (!activeConv) return false;
      openConversationSettings(activeConv.id);
      return true;
    },
    onCloseCurrentSettings: ui.closeConversationSettings,
    onOpenShortcuts: ui.openShortcuts, onCloseShortcuts: ui.closeShortcuts,
    onOpenAgentConversation: (slug) => void ws.openAgentConv(slug),
  });

  useMessageShortcuts({
    enabled: ws.bootState === 'ready',
    conversations: filteredConversations,
    activeConvId: ws.activeConvId,
    onSelectConversation: selectConversation,
  });

  if (ws.bootState !== 'ready') {
    return <MessageBootScreen bootState={ws.bootState} bootError={ws.bootError} onReconnect={() => void ws.bootstrapSession()} />;
  }

  const replyTarget: MessageItem | null = ws.activeDraft.replyToMessageId
    ? (ws.activeMessages.find((m) => m.id === ws.activeDraft.replyToMessageId) ?? null)
    : null;

  const handleSubmitComposer = () => {
    ui.setActivePopover(null);
    submitComposerWithSlashSupport({
      editingMessage: ws.editingMessage, draftSegments: ws.activeDraft.segments,
      submitEditMessage: ws.submitEditMessage, clearActiveDraft: ws.clearActiveDraft,
      openSlashTodoDialog: ui.openSlashTodoDialog, handleCreateTodoMessage: ws.handleCreateTodoMessage,
      handleSend: ws.handleSend, editorRef,
    });
  };

  const handleConfirmRecall = async (msg: DisplayMessageItem) => {
    const ok = await confirm({
      title: '撤回这条消息？', description: '撤回后会话内所有成员将无法继续查看原消息内容。',
      confirmLabel: '确认撤回', tone: 'danger',
    });
    if (ok) await ws.handleRecallMessage(msg);
  };

  const fillComposerPrompt = (promptText: string) => {
    if (!activeConv) return;
    const segments = [{ kind: 'text' as const, text: promptText }];
    ws.updateDraft(activeConv.id, (prev) => ({ ...prev, segments }));
    editorRef.current?.loadSegments(segments);
    editorRef.current?.focus();
  };

  const detailPanelProps = {
    pane: ui.rightPane,
    conversation: activeConv,
    messages: ws.activeConfirmed,
    members: ws.activeMembers,
    agents: ws.availableAgents,
    avatarByUserId: ws.avatarByUserId,
    membersLoading: ws.membersLoading,
    fileMetaByKey,
    currentUserId,
    onClose: () => ui.setRightPane(null),
    onJumpToMessage: (mid: string, cid?: string) => {
      ui.setRightPane(null);
      if (cid && cid !== ws.activeConvId) ws.handleJumpToConversationMessage(cid, mid);
      else timelineRef.current?.scrollToMessage(mid);
    },
    onPreviewFile: ws.previewFile,
    onReloadMembers: () => (activeConv ? ws.loadMembersForConversation(activeConv.id) : Promise.resolve()),
    onLeftGroup: (cid: string) => { ui.setRightPane(null); ws.removeLocalConversation(cid); },
    onMembersChanged: () => void ws.refreshConversations(),
    onDirectMessageUser: (u: { id: string; label: string }) => { ui.setRightPane(null); void ws.handleDirectMessageUser(u); },
    onOpenAssetsHub: (tab: Parameters<typeof ui.openAssetsHub>[0]) => { ui.setRightPane(null); ui.openAssetsHub(tab); },
    onOpenAgentConversation: (slug: string) => void ws.openAgentConv(slug),
    onMentionAgentInChat: (agent: Parameters<typeof buildAgentMentionResource>[0]) => {
      editorRef.current?.insertResource(buildAgentMentionResource(agent));
      editorRef.current?.focus();
    },
    onOpenAiCenter: () => ws.openApp(AI_WORKSPACE_APP_ID, '/playground'),
  };

  return (
    <>
      <AppShell
        testId="message-app-root"
        scrollStage={false}
        appTitle="即时通讯"
        appIcon={<MessageSquare size={18} strokeWidth={2} aria-hidden="true" />}
        sidebarWidth="wide"
        sidebarLabel="会话列表"
        sidebarToggleLabel={{ expand: '展开会话列表', collapse: '收起会话列表' }}
        sidebarContentClassName="px-2.5 py-2"
        storageKey="swhi-message-sidebar-collapsed"
        brandAction={
          <IconButton
            variant="ghost"
            size="xs"
            aria-label="发起聊天"
            tooltip="发起聊天"
            onClick={() => ui.openNewConversation('default')}
          >
            <SquarePen className="size-4" />
          </IconButton>
        }
        user={
          ws.authSession?.user
            ? {
                id: ws.authSession.user.id,
                displayName: ws.hostUser?.displayName ?? ws.authSession.user.displayName,
                login: ws.hostUser?.enterpriseLogin ?? ws.authSession.user.login,
                avatar: ws.hostUser?.avatar ?? ws.avatarByUserId[ws.authSession.user.id],
              }
            : null
        }
        renderSidebarTop={(collapsed, closeMobile) => (
          <ConversationSidebarControls
            collapsed={collapsed}
            search={ui.sidebarSearch}
            filterTab={ui.filterTab}
            unreadTotal={effectiveUnreadTotal}
            onSearchChange={ui.setSidebarSearch}
            onFilterTabChange={ui.setFilterTab}
            onCreateNew={() => {
              closeMobile?.();
              ui.openNewConversation('default');
            }}
          />
        )}
        renderNavigation={(collapsed, closeMobile) => (
          <ConversationSidebarList
            conversations={filteredConversations}
            archivedConversations={archivedConversations}
            archivedOpen={ui.archivedOpen}
            onArchivedOpenChange={ui.setArchivedOpen}
            totalCount={ws.conversations.length}
            filterTab={ui.filterTab}
            search={ui.sidebarSearch}
            activeConvId={ws.activeConvId}
            draftPreviewsByConv={ws.draftPreviewsByConv}
            avatarByUserId={ws.avatarByUserId}
            membersByConv={ws.membersByConv}
            currentUserId={currentUserId}
            collapsed={collapsed}
            onSelect={(id) => {
              selectConversation(id);
              closeMobile?.();
            }}
            onCreateNew={() => {
              closeMobile?.();
              ui.openNewConversation('default');
            }}
            onUpdateSettings={ws.handleUpdateConversationSettings}
            onOpenSettings={(cid) => {
              closeMobile?.();
              openConversationSettings(cid);
            }}
          />
        )}
        breadcrumb={
          activeConv ? (
            <ConversationHeaderBreadcrumb
              conversation={activeConv}
              peerAvatar={resolveConversationPeerAvatar(activeConv, ws.avatarByUserId, ws.membersByConv, currentUserId)}
              onOpenMembers={() => ui.togglePane('members')}
            />
          ) : (
            <span className="text-section-title font-semibold text-foreground">即时通讯</span>
          )
        }
        headerRight={
          activeConv ? (
            <ConversationHeaderActions
              conversation={activeConv}
              members={ws.activeMembers}
              avatarByUserId={ws.avatarByUserId}
              rightPane={ui.rightPane}
              onTogglePane={ui.togglePane}
            />
          ) : null
        }
      >
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          <MessageStageDropZone
            sdkRef={ws.sdkRef}
            sdkConnected={ws.sdkConnected}
            disabled={!activeConv}
            selectionMode={ws.selectionMode}
            conversationTitle={activeConv?.title}
            allowAttachments={!ws.editingMessage}
            onUploadFiles={(files) => void ws.handleUploadFiles(files)}
            onPasteFileRefs={ws.handleAttachFileRefs}
            onInsertText={(t) => { editorRef.current?.insertText(t); editorRef.current?.focus(); }}
          >
            {activeConv ? (
              <>
                {activeConv.announcement ? (
                  <ConversationAnnouncementBanner
                    announcement={activeConv.announcement}
                    isOwner={isActiveOwner}
                    onEditAnnouncement={() => openConversationSettings(activeConv.id)}
                  />
                ) : null}

                <MessageTimeline
                  ref={timelineRef}
                  conversationId={activeConv.id}
                  conversationName={activeConv.title}
                  conversationKind={activeConv.kind}
                  members={ws.activeMembers}
                  agents={ws.availableAgents}
                  currentUserId={currentUserId}
                  avatarByUserId={ws.avatarByUserId}
                  messages={ws.activeMessages}
                  hasMore={ws.activeHasMore}
                  agentStatus={ws.activeAgentStatus}
                  selectionMode={ws.selectionMode}
                  selectedMessageIds={ws.selectedMessageIds}
                  onToggleSelectMessage={ws.toggleSelectMessage}
                  onEnterSelectionMode={ws.enterSelectionMode}
                  fileMetaByKey={fileMetaByKey}
                  reactionsByMsg={ws.reactionsByMsg}
                  onToggleReaction={ws.toggleReaction}
                  onLoadOlder={() => void ws.handleLoadOlder()}
                  onReply={(msg) => {
                    ws.cancelEditingMessage();
                    ws.updateDraft(activeConv.id, (prev) => ({
                      ...prev,
                      replyToMessageId: msg.id,
                    }));
                    editorRef.current?.focus();
                  }}
                  onCopyMessage={ws.handleCopyMessage}
                  onEditMessage={ws.startEditingMessage}
                  onForwardMessage={ws.openForwardDialogForSingle}
                  onRecallMessage={(msg) => void handleConfirmRecall(msg)}
                  onConvertToTask={ui.openConvertTaskDialog}
                  onOpenTask={(taskId, sourceMessageId) =>
                    ui.setRightPane({ kind: 'task', taskId, sourceMessageId })
                  }
                  onPreviewFile={ws.previewFile}
                  onRevealFile={ws.revealFile}
                  onOpenApp={ws.openApp}
                  onRetrySend={ws.handleRetrySend}
                  onEditFailed={ws.handleEditFailedMessage}
                  onDiscardFailed={ws.handleDiscardFailedMessage}
                  onMentionUser={(u) => {
                    editorRef.current?.insertResource({ v: 1, type: 'user', id: u.id, provider: 'system.platform', label: u.label });
                    editorRef.current?.focus();
                  }}
                  onMentionResource={(r) => {
                    editorRef.current?.insertResource(r);
                    editorRef.current?.focus();
                  }}
                  onDirectMessageUser={(u) => void ws.handleDirectMessageUser(u)}
                  onSelectPromptSuggestion={fillComposerPrompt}
                  onNearBottomChange={(near) => { ui.setShowScrollLatest(!near); ws.handleNearBottomChange(near); }}
                  onReachedBottom={ws.handleReachedBottom}
                />

                <MessageComposer
                  editorRef={editorRef}
                  disabled={!ws.activeConvId}
                  canSend={ws.canSend}
                  currentUserId={currentUserId}
                  members={ws.activeMembers}
                  agents={ws.availableAgents}
                  canMentionAll={isActiveOwner}
                  typingUsers={ws.activeTypingUsers}
                  attachments={ws.activeDraft.attachments}
                  draftSegments={ws.activeDraft.segments}
                  attachmentAccessTier={ws.activeDraft.attachmentAccessTier}
                  attachmentExpiryHours={ws.activeDraft.attachmentExpiryHours}
                  onChangeAttachmentAccessTier={(tier) => ws.updateDraft(activeConv.id, (p) => ({ ...p, attachmentAccessTier: tier }))}
                  onChangeAttachmentExpiryHours={(hours) => ws.updateDraft(activeConv.id, (p) => ({ ...p, attachmentExpiryHours: hours }))}
                  fileMetaByKey={fileMetaByKey}
                  replyTarget={replyTarget}
                  editingTarget={ws.editingMessage}
                  selectionMode={ws.selectionMode}
                  selectedCount={ws.selectedMessageIds.length}
                  unseenBelowCount={ws.activeUnseenBelow}
                  showScrollToLatest={ui.showScrollLatest}
                  activePopover={ui.activePopover}
                  onSetPopover={ui.setActivePopover}
                  onSegmentsChange={(segments) => {
                    ws.updateDraft(activeConv.id, (prev) => ({ ...prev, segments }));
                    ws.notifyTypingActivity(activeConv.id, segments);
                  }}
                  onRemoveAttachment={ws.removeAttachment}
                  onPreviewAttachment={ws.previewFile}
                  onCancelReply={() => ws.updateDraft(activeConv.id, (p) => ({ ...p, replyToMessageId: null }))}
                  onCancelEdit={ws.cancelEditingMessage}
                  onForwardSelected={() => ws.openForwardDialogForSelected(ws.activeConfirmed)}
                  onExitSelectionMode={ws.exitSelectionMode}
                  onOpenResourcePicker={(initialType) => ui.openResourcePicker(initialType)}
                  onOpenTodoDialog={() => ui.openSlashTodoDialog(extractDraftTodoDefaults(ws.activeDraft.segments))}
                  onPickFiles={() => void ws.handlePickFiles()}
                  onPasteFileRefs={ws.handleAttachFileRefs}
                  onUploadFiles={(files) => void ws.handleUploadFiles(files)}
                  onSend={handleSubmitComposer}
                  onScrollToLatest={() => timelineRef.current?.scrollToBottom('smooth')}
                  onInspectResource={(resource) => inspectComposerResource({ resource, setRightPane: ui.setRightPane, openApp: ws.openApp, previewFile: ws.previewFile })}
                  isAgentGenerating={ws.isActiveAgentGenerating}
                  onStopAgent={() => void ws.stopActiveAgent()}
                  onOpenAgentConversation={(slug) => void ws.openAgentConv(slug)}
                />
              </>
            ) : (
              <MessageEmptyStage onCreateNew={() => ui.openNewConversation('default')} />
            )}
          </MessageStageDropZone>

          {isWideSplit ? <ResponsiveRightDetailPanel isWideSplit {...detailPanelProps} /> : null}
        </div>
      </AppShell>

      {!isWideSplit ? <ResponsiveRightDetailPanel isWideSplit={false} {...detailPanelProps} /> : null}

      <MessageUtilityModals
        editorRef={editorRef}
        ui={ui}
        activeConv={activeConv}
        conversations={ws.conversations}
        avatarByUserId={ws.avatarByUserId}
        membersByConv={ws.membersByConv}
        currentUserId={currentUserId}
        forwardTargets={ws.forwardTargets}
        onCloseForwardDialog={ws.closeForwardDialog}
        onConfirmForward={ws.handleConfirmForward}
        onSelectConversation={selectConversation}
        onCreateConversation={ws.handleCreateConversation}
        onUpdateConversationSettings={ws.handleUpdateConversationSettings}
        onUpdateConversationInfo={ws.handleUpdateConversationInfo}
        onConvertToTask={ws.handleConvertToTask}
        onCreateTodoMessage={ws.handleCreateTodoMessage}
        onSelectSearchHit={(hit) =>
          ws.handleJumpToConversationMessage(hit.conversationId, hit.messageId, hit.seq)
        }
        onPreviewFile={ws.previewFile}
        onOpenApp={ws.openApp}
        onJumpToMessage={ws.handleJumpToConversationMessage}
      />
    </>
  );
}
