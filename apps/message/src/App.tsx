import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { MessageItem } from '@swhi/system-contracts';
import { AppShell, IconButton, ResourcePickerDialog } from '@swhi/system-ui';
import { MessageSquare, SquarePen } from '@swhi/system-ui/icons';
import { searchResources } from './api';
import { computeEffectiveUnreadTotal } from './chat-format';
import {
  ConversationAnnouncementBanner,
  ConversationHeaderActions,
  ConversationHeaderBreadcrumb,
} from './ConversationHeaderSlots';
import {
  ConversationSidebarControls,
  ConversationSidebarList,
  filterConversations,
  type ConversationFilterTab,
} from './ConversationSidebar';
import { ForwardMessagesDialog } from './ForwardMessagesDialog';
import { MessageComposer } from './MessageComposer';
import { CreateTaskFromMessageDialog, NewConversationDialog } from './MessageDialogs';
import {
  inspectComposerResource,
  MessageBootScreen,
  MessageEmptyStage,
  useMessageOverlayDismissal,
} from './MessageStageChrome';
import {
  MessageTimeline,
  type DisplayMessageItem,
  type MessageTimelineHandle,
} from './MessageTimeline';
import type { ActiveMessagePopover } from './popover-types';
import type { RichMessageEditorHandle } from './RichMessageEditor';
import { RightDetailPanel, type RightPaneState } from './RightDetailPanel';
import { useFileMetadataCache } from './useFileMetadataCache';
import { useMessageWorkspace } from './useMessageWorkspace';

export function App() {
  const editorRef = useRef<RichMessageEditorHandle | null>(null);
  const timelineRef = useRef<MessageTimelineHandle | null>(null);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [newConvOpen, setNewConvOpen] = useState(false);
  const [sidebarSearch, setSidebarSearch] = useState('');
  const [filterTab, setFilterTab] = useState<ConversationFilterTab>('all');
  const [rightPane, setRightPane] = useState<RightPaneState>(null);
  const [showScrollLatest, setShowScrollLatest] = useState(false);
  const [taskSourceMsg, setTaskSourceMsg] = useState<DisplayMessageItem | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [activePopover, setActivePopover] = useState<ActiveMessagePopover>(null);

  const ws = useMessageWorkspace(
    () => setNewConvOpen(true),
    (taskId) => setRightPane({ kind: 'task', taskId }),
    (tab) => setFilterTab(tab)
  );
  const activeConv = ws.activeConversation;
  const currentUserId = ws.authSession?.user.id ?? null;
  const isActiveOwner = Boolean(
    activeConv &&
      activeConv.kind !== 'direct' &&
      ws.activeMembers.some((m) => m.userId === currentUserId && m.role === 'owner')
  );

  useEffect(() => {
    if (!ws.pendingJumpMsgId || ws.activeMessages.length === 0) return;
    if (ws.activeMessages.some((m) => m.id === ws.pendingJumpMsgId)) {
      const targetId = ws.pendingJumpMsgId;
      ws.clearPendingJumpMsgId();
      window.requestAnimationFrame(() => timelineRef.current?.scrollToMessage(targetId));
    }
  }, [ws]);

  const filteredConversations = useMemo(
    () => filterConversations(ws.conversations, ws.membersByConv, filterTab, sidebarSearch),
    [filterTab, sidebarSearch, ws.conversations, ws.membersByConv]
  );
  const effectiveUnreadTotal = useMemo(
    () => computeEffectiveUnreadTotal(ws.conversations),
    [ws.conversations]
  );
  useEffect(() => {
    document.title = effectiveUnreadTotal > 0 ? `(${effectiveUnreadTotal}) 即时通讯` : '即时通讯';
    ws.syncWindowTitle(effectiveUnreadTotal);
  }, [effectiveUnreadTotal, ws]);

  const fileMetaByKey = useFileMetadataCache(
    ws.bootState === 'ready',
    ws.activeMessages,
    ws.activeDraft.attachments
  );

  const loadedConvRef = useRef<string | null>(null);
  const lastSyncNonceRef = useRef<number>(0);
  useEffect(() => {
    if (ws.bootState !== 'ready') {
      loadedConvRef.current = null;
      setActivePopover(null);
      return;
    }
    if (!ws.activeConvId) return;
    const convChanged = loadedConvRef.current !== ws.activeConvId;
    const nonceChanged = lastSyncNonceRef.current !== ws.editorSyncNonce;
    if (convChanged || nonceChanged) {
      loadedConvRef.current = ws.activeConvId;
      lastSyncNonceRef.current = ws.editorSyncNonce;
      editorRef.current?.loadSegments(ws.activeDraft.segments);
      if (convChanged) setShowScrollLatest(false);
      if (nonceChanged) editorRef.current?.focus();
    }
  }, [ws.bootState, ws.activeConvId, ws.activeDraft.segments, ws.editorSyncNonce]);

  useMessageOverlayDismissal({
    activePopover,
    setActivePopover,
    editorRef,
    selectionMode: ws.selectionMode,
    exitSelectionMode: ws.exitSelectionMode,
    hasEditingMessage: Boolean(ws.editingMessage),
    cancelEditingMessage: ws.cancelEditingMessage,
    rightPane,
    setRightPane,
    hasReplyTarget: Boolean(ws.activeConvId && ws.activeDraft.replyToMessageId),
    clearReplyTarget: () => {
      if (ws.activeConvId) {
        ws.updateDraft(ws.activeConvId, (p) => ({ ...p, replyToMessageId: null }));
      }
    },
  });

  if (ws.bootState !== 'ready') {
    return (
      <MessageBootScreen
        bootState={ws.bootState}
        bootError={ws.bootError}
        onReconnect={() => void ws.bootstrapSession()}
      />
    );
  }

  const replyTarget: MessageItem | null = ws.activeDraft.replyToMessageId
    ? (ws.activeMessages.find((m) => m.id === ws.activeDraft.replyToMessageId) ?? null)
    : null;

  const togglePane = (kind: 'members' | 'history' | 'files' | 'settings' | 'agents') => {
    setActivePopover(null);
    setRightPane((cur) => (cur?.kind === kind ? null : { kind }));
  };

  const handleSubmitComposer = () => {
    setActivePopover(null);
    if (ws.editingMessage) {
      void ws.submitEditMessage();
      return;
    }
    if (ws.handleSend()) {
      editorRef.current?.loadSegments([]);
      editorRef.current?.focus();
    }
  };

  const openNewConversation = () => {
    setActivePopover(null);
    setNewConvOpen(true);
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
            title="发起聊天"
            onClick={openNewConversation}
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
            search={sidebarSearch}
            filterTab={filterTab}
            unreadTotal={effectiveUnreadTotal}
            onSearchChange={setSidebarSearch}
            onFilterTabChange={setFilterTab}
            onCreateNew={() => {
              closeMobile?.();
              openNewConversation();
            }}
          />
        )}
        renderNavigation={(collapsed, closeMobile) => (
          <ConversationSidebarList
            conversations={filteredConversations}
            totalCount={ws.conversations.length}
            search={sidebarSearch}
            activeConvId={ws.activeConvId}
            draftPreviewsByConv={ws.draftPreviewsByConv}
            collapsed={collapsed}
            onSelect={(id) => {
              ws.stopComposerTyping(ws.activeConvId);
              setActivePopover(null);
              ws.setActiveConvId(id);
              setRightPane(null);
              closeMobile?.();
            }}
          />
        )}
        breadcrumb={
          activeConv ? (
            <ConversationHeaderBreadcrumb
              conversation={activeConv}
              onOpenMembers={() => togglePane('members')}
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
              rightPane={rightPane}
              onTogglePane={togglePane}
            />
          ) : null
        }
      >
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          {rightPane ? (
            <button
              type="button"
              aria-label="收起详情面板"
              onClick={() => setRightPane(null)}
              className="fixed inset-0 z-30 bg-foreground/15 xl:hidden"
            />
          ) : null}

          <div className="relative flex min-w-0 flex-1 flex-col">
            {activeConv ? (
              <>
                {activeConv.announcement ? (
                  <ConversationAnnouncementBanner
                    announcement={activeConv.announcement}
                    isOwner={isActiveOwner}
                    onEditAnnouncement={() => setRightPane({ kind: 'settings' })}
                  />
                ) : null}

                <MessageTimeline
                  ref={timelineRef}
                  conversationId={activeConv.id}
                  conversationName={activeConv.title}
                  conversationKind={activeConv.kind}
                  members={ws.activeMembers}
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
                  activePopover={activePopover}
                  onSetPopover={setActivePopover}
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
                  onRecallMessage={(msg) => void ws.handleRecallMessage(msg)}
                  onConvertToTask={(msg) => {
                    setTaskSourceMsg(msg);
                    setTaskTitle((msg.body || '消息跟进任务').slice(0, 60));
                  }}
                  onOpenTask={(taskId, sourceMessageId) =>
                    setRightPane({ kind: 'task', taskId, sourceMessageId })
                  }
                  onPreviewFile={ws.previewFile}
                  onRevealFile={ws.revealFile}
                  onOpenApp={ws.openApp}
                  onRetrySend={ws.handleRetrySend}
                  onEditFailed={ws.handleEditFailedMessage}
                  onDiscardFailed={ws.handleDiscardFailedMessage}
                  onMentionUser={(u) => {
                    editorRef.current?.insertResource({
                      v: 1,
                      type: 'user',
                      id: u.id,
                      provider: 'system.platform',
                      label: u.label,
                    });
                    editorRef.current?.focus();
                  }}
                  onDirectMessageUser={(u) => void ws.handleDirectMessageUser(u)}
                  onNearBottomChange={(near) => {
                    setShowScrollLatest(!near);
                    ws.handleNearBottomChange(near);
                  }}
                  onReachedBottom={ws.handleReachedBottom}
                />

                <MessageComposer
                  editorRef={editorRef}
                  disabled={!ws.activeConvId}
                  canSend={ws.canSend}
                  currentUserId={currentUserId}
                  members={ws.activeMembers}
                  canMentionAll={isActiveOwner}
                  typingUsers={ws.activeTypingUsers}
                  attachments={ws.activeDraft.attachments}
                  fileMetaByKey={fileMetaByKey}
                  replyTarget={replyTarget}
                  editingTarget={ws.editingMessage}
                  selectionMode={ws.selectionMode}
                  selectedCount={ws.selectedMessageIds.length}
                  unseenBelowCount={ws.activeUnseenBelow}
                  showScrollToLatest={showScrollLatest}
                  activePopover={activePopover}
                  onSetPopover={setActivePopover}
                  onSegmentsChange={(segments) => {
                    ws.updateDraft(activeConv.id, (prev) => ({ ...prev, segments }));
                    ws.notifyTypingActivity(activeConv.id, segments);
                  }}
                  onRemoveAttachment={ws.removeAttachment}
                  onPreviewAttachment={ws.previewFile}
                  onCancelReply={() =>
                    ws.updateDraft(activeConv.id, (prev) => ({ ...prev, replyToMessageId: null }))
                  }
                  onCancelEdit={ws.cancelEditingMessage}
                  onForwardSelected={() => ws.openForwardDialogForSelected(ws.activeConfirmed)}
                  onExitSelectionMode={ws.exitSelectionMode}
                  onOpenResourcePicker={() => {
                    setActivePopover(null);
                    setPickerOpen(true);
                  }}
                  onPickFiles={() => void ws.handlePickFiles()}
                  onUploadFiles={(files) => void ws.handleUploadFiles(files)}
                  onSend={handleSubmitComposer}
                  onScrollToLatest={() => timelineRef.current?.scrollToBottom('smooth')}
                  onInspectResource={(resource, anchor) =>
                    inspectComposerResource({
                      resource,
                      anchor,
                      activeMembers: ws.activeMembers,
                      setActivePopover,
                      setRightPane,
                      openApp: ws.openApp,
                      previewFile: ws.previewFile,
                    })
                  }
                />
              </>
            ) : (
              <MessageEmptyStage onCreateNew={openNewConversation} />
            )}

            {ws.statusNotice ? (
              <div
                role="status"
                className="msg-anim-rise pointer-events-none fixed left-1/2 top-4 z-50 -translate-x-1/2 rounded-xl bg-foreground px-4 py-2 text-supporting text-background shadow-float"
              >
                {ws.statusNotice}
              </div>
            ) : null}
          </div>

          {activeConv && rightPane ? (
            <RightDetailPanel
              pane={rightPane}
              conversation={activeConv}
              messages={ws.activeConfirmed}
              members={ws.activeMembers}
              avatarByUserId={ws.avatarByUserId}
              membersLoading={ws.membersLoading}
              fileMetaByKey={fileMetaByKey}
              currentUserId={currentUserId}
              onClose={() => setRightPane(null)}
              onJumpToMessage={(mid) => {
                setRightPane(null);
                timelineRef.current?.scrollToMessage(mid);
              }}
              onPreviewFile={ws.previewFile}
              onReloadMembers={() => ws.loadMembersForConversation(activeConv.id)}
              onLeftGroup={(cid) => {
                setRightPane(null);
                ws.removeLocalConversation(cid);
              }}
              onMembersChanged={() => void ws.refreshConversations()}
              onDirectMessageUser={(u) => {
                setRightPane(null);
                void ws.handleDirectMessageUser(u);
              }}
              onUpdateSettings={(patch) => ws.handleUpdateConversationSettings(activeConv.id, patch)}
              onUpdateInfo={(patch) => ws.handleUpdateConversationInfo(activeConv.id, patch)}
            />
          ) : null}
        </div>
      </AppShell>

      <ResourcePickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        projectId={activeConv?.projectId ?? undefined}
        onSearch={searchResources}
        onSelect={(item) => {
          editorRef.current?.insertResource(item.ref);
          editorRef.current?.focus();
        }}
      />
      <NewConversationDialog
        open={newConvOpen}
        onOpenChange={setNewConvOpen}
        currentUserId={currentUserId}
        onConfirm={async (input) => {
          const ok = await ws.handleCreateConversation(input);
          if (ok) {
            setRightPane(null);
            setNewConvOpen(false);
          }
          return ok;
        }}
      />
      <ForwardMessagesDialog
        open={ws.forwardTargets.length > 0}
        messages={ws.forwardTargets}
        conversations={ws.conversations}
        onClose={ws.closeForwardDialog}
        onConfirm={ws.handleConfirmForward}
      />
      <CreateTaskFromMessageDialog
        open={Boolean(taskSourceMsg)}
        onOpenChange={(o) => !o && setTaskSourceMsg(null)}
        taskTitle={taskTitle}
        onTaskTitleChange={setTaskTitle}
        onConfirm={() => {
          if (!taskSourceMsg || !taskTitle.trim()) return;
          void ws.handleConvertToTask(taskSourceMsg, taskTitle).then((taskId) => {
            if (taskId) {
              const srcId = taskSourceMsg.id;
              setTaskSourceMsg(null);
              setTaskTitle('');
              setRightPane({ kind: 'task', taskId, sourceMessageId: srcId });
            }
          });
        }}
      />
    </>
  );
}
