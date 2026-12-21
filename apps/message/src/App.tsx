import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { BusinessResourceRef, FileRef, MessageItem } from '@swhi/system-contracts';
import { AppShell, Button, IconButton, ResourcePickerDialog } from '@swhi/system-ui';
import { MessageSquare, SquarePen } from '@swhi/system-ui/icons';
import { searchResources } from './api';
import {
  ConversationHeaderActions,
  ConversationHeaderBreadcrumb,
} from './ConversationHeaderSlots';
import {
  ConversationSidebarControls,
  ConversationSidebarList,
  filterConversations,
  type ConversationFilterTab,
} from './ConversationSidebar';
import { MessageComposer } from './MessageComposer';
import { CreateTaskFromMessageDialog, NewConversationDialog } from './MessageDialogs';
import {
  MessageTimeline,
  type DisplayMessageItem,
  type MessageTimelineHandle,
} from './MessageTimeline';
import type { ActiveMessagePopover, AnchorBox } from './popover-types';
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
    (taskId) => setRightPane({ kind: 'task', taskId })
  );
  const activeConv = ws.activeConversation;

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

  const fileMetaByKey = useFileMetadataCache(
    ws.bootState === 'ready',
    ws.activeMessages,
    ws.activeDraft.attachments
  );

  // P1 fix: reset loadedConvRef whenever bootState leaves 'ready' (e.g. lock screen),
  // and reload editor DOM on conversation switch, unlock reconnect, or draft restoration.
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

  // Unified popover dismissal: outside click, window resize, and Escape (with focus restore)
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (!activePopover) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-message-popover]')) return;
      setActivePopover(null);
    };
    const onResize = () => {
      if (activePopover) setActivePopover(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (activePopover) {
        e.preventDefault();
        const shouldRestoreEditor =
          activePopover.kind === 'mention' ||
          activePopover.kind === 'emoji' ||
          activePopover.kind === 'tokenMenu';
        setActivePopover(null);
        if (shouldRestoreEditor) editorRef.current?.focus();
        return;
      }
      if (rightPane) setRightPane(null);
      else if (ws.activeConvId && ws.activeDraft.replyToMessageId) {
        ws.updateDraft(ws.activeConvId, (p) => ({ ...p, replyToMessageId: null }));
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [activePopover, rightPane, ws]);

  if (ws.bootState !== 'ready') {
    const statusLabel =
      ws.bootState === 'loading'
        ? '正在建立安全会话...'
        : ws.bootState === 'locked'
          ? '桌面已锁屏，请解锁后继续使用'
          : ws.bootError || '无法连接即时通讯服务';
    return (
      <div className="flex h-full w-full items-center justify-center bg-background p-6 text-foreground">
        <div className="max-w-sm space-y-3 text-center">
          <div className="mx-auto flex size-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <MessageSquare className="size-5" />
          </div>
          <p className="text-control font-medium">{statusLabel}</p>
          {ws.bootState !== 'loading' ? (
            <Button size="sm" onClick={() => void ws.bootstrapSession()}>
              重新连接
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  const replyTarget: MessageItem | null = ws.activeDraft.replyToMessageId
    ? (ws.activeMessages.find((m) => m.id === ws.activeDraft.replyToMessageId) ?? null)
    : null;

  const togglePane = (kind: 'members' | 'history' | 'files') => {
    setActivePopover(null);
    setRightPane((cur) => (cur?.kind === kind ? null : { kind }));
  };

  const handleSendAndClearEditor = () => {
    setActivePopover(null);
    if (ws.handleSend()) {
      editorRef.current?.loadSegments([]);
      editorRef.current?.focus();
    }
  };

  const handleInspectEditorResource = (r: BusinessResourceRef, anchor: AnchorBox) => {
    if (r.type === 'user') {
      const member = ws.activeMembers.find((m) => m.userId === r.id);
      setActivePopover({
        kind: 'contactCard',
        anchor,
        user: {
          id: r.id,
          label: member?.displayName || r.label || r.id,
          subtitle: member?.subtitle,
        },
      });
      return;
    }
    if (r.type === 'task') {
      if (r.provider === 'production.management') {
        ws.openApp('production.management', r.route || '/projects');
        return;
      }
      setRightPane({ kind: 'task', taskId: r.id });
      return;
    }
    if (r.type === 'project' || r.type === 'department') {
      ws.openApp(
        'production.management',
        r.route || `/projects/${encodeURIComponent(r.projectId ?? r.id)}`
      );
      return;
    }
    if (r.type === 'file' || r.type === 'drawing' || r.type === 'submission') {
      const fRef: FileRef = r.versionId
        ? { v: 1, resourceId: r.id, revision: { mode: 'pinned', versionId: r.versionId } }
        : { v: 1, resourceId: r.id, revision: { mode: 'latest' } };
      ws.previewFile(fRef);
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
                <MessageTimeline
                  ref={timelineRef}
                  conversationId={activeConv.id}
                  conversationName={activeConv.title}
                  currentUserId={ws.authSession?.user.id ?? null}
                  avatarByUserId={ws.avatarByUserId}
                  messages={ws.activeMessages}
                  hasMore={ws.activeHasMore}
                  fileMetaByKey={fileMetaByKey}
                  reactionsByMsg={ws.reactionsByMsg}
                  activePopover={activePopover}
                  onSetPopover={setActivePopover}
                  onToggleReaction={ws.toggleReaction}
                  onLoadOlder={() => void ws.handleLoadOlder()}
                  onReply={(msg) => {
                    ws.updateDraft(activeConv.id, (prev) => ({
                      ...prev,
                      replyToMessageId: msg.id,
                    }));
                    editorRef.current?.focus();
                  }}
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
                  currentUserId={ws.authSession?.user.id ?? null}
                  members={ws.activeMembers}
                  attachments={ws.activeDraft.attachments}
                  fileMetaByKey={fileMetaByKey}
                  replyTarget={replyTarget}
                  unseenBelowCount={ws.activeUnseenBelow}
                  showScrollToLatest={showScrollLatest}
                  activePopover={activePopover}
                  onSetPopover={setActivePopover}
                  onSegmentsChange={(segments) => {
                    ws.updateDraft(activeConv.id, (prev) => ({ ...prev, segments }));
                  }}
                  onRemoveAttachment={ws.removeAttachment}
                  onPreviewAttachment={ws.previewFile}
                  onCancelReply={() =>
                    ws.updateDraft(activeConv.id, (prev) => ({ ...prev, replyToMessageId: null }))
                  }
                  onOpenResourcePicker={() => {
                    setActivePopover(null);
                    setPickerOpen(true);
                  }}
                  onPickFiles={() => void ws.handlePickFiles()}
                  onUploadFiles={(files) => void ws.handleUploadFiles(files)}
                  onSend={handleSendAndClearEditor}
                  onScrollToLatest={() => timelineRef.current?.scrollToBottom('smooth')}
                  onInspectResource={handleInspectEditorResource}
                />
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
                <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-muted/80 text-muted-foreground">
                  <MessageSquare className="size-7" />
                </div>
                <h2 className="text-section-title font-semibold text-foreground">开始即时协作</h2>
                <p className="mt-1.5 max-w-xs text-supporting text-muted-foreground">
                  从左侧选择已有会话，或发起新的私聊、项目群与部门群
                </p>
                <Button size="sm" className="mt-5" onClick={openNewConversation}>
                  <SquarePen className="mr-1.5 size-4" />
                  发起聊天
                </Button>
              </div>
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
              currentUserId={ws.authSession?.user.id ?? null}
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
        currentUserId={ws.authSession?.user.id ?? null}
        onConfirm={async (input) => {
          const ok = await ws.handleCreateConversation(input);
          if (ok) {
            setRightPane(null);
            setNewConvOpen(false);
          }
          return ok;
        }}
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
