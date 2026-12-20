import React, { useEffect, useRef, useState } from 'react';
import type { MessageItem } from '@swhi/system-contracts';
import { Avatar, AvatarFallback, Button, IconButton, ResourcePickerDialog } from '@swhi/system-ui';
import {
  ChevronDown,
  FolderOpen,
  MessageSquare,
  PanelLeft,
  Search,
  SquarePen,
} from '@swhi/system-ui/icons';
import { searchResources } from './api';
import { CONVERSATION_KIND_LABEL, getMonogram } from './chat-format';
import { ConversationAvatar, ConversationSidebar } from './ConversationSidebar';
import { MessageComposer } from './MessageComposer';
import { CreateTaskFromMessageDialog, NewConversationDialog } from './MessageDialogs';
import {
  MessageTimeline,
  type DisplayMessageItem,
  type MessageTimelineHandle,
} from './MessageTimeline';
import type { RichMessageEditorHandle } from './RichMessageEditor';
import { RightDetailPanel, type RightPaneState } from './RightDetailPanel';
import { useMessageWorkspace } from './useMessageWorkspace';

export function App() {
  const editorRef = useRef<RichMessageEditorHandle | null>(null);
  const timelineRef = useRef<MessageTimelineHandle | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [newConvOpen, setNewConvOpen] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [rightPane, setRightPane] = useState<RightPaneState>(null);
  const [showScrollLatest, setShowScrollLatest] = useState(false);
  const [taskSourceMsg, setTaskSourceMsg] = useState<DisplayMessageItem | null>(null);
  const [taskTitle, setTaskTitle] = useState('');

  const ws = useMessageWorkspace(() => setNewConvOpen(true));
  const activeConv = ws.activeConversation;

  // Sync contenteditable DOM cleanly when switching conversations
  const loadedConvRef = useRef<string | null>(null);
  useEffect(() => {
    if (ws.bootState !== 'ready' || !ws.activeConvId) return;
    if (loadedConvRef.current !== ws.activeConvId) {
      loadedConvRef.current = ws.activeConvId;
      editorRef.current?.loadSegments(ws.activeDraft.segments);
      setShowScrollLatest(false);
    }
  }, [ws.bootState, ws.activeConvId, ws.activeDraft.segments]);

  // Global keyboard shortcuts: Cmd/Ctrl+K focuses search, Esc dismisses overlays
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setRightPane(null);
        setMobileSidebarOpen(true);
        window.requestAnimationFrame(() => searchInputRef.current?.focus());
        return;
      }
      if (e.key === 'Escape') {
        if (rightPane) setRightPane(null);
        else if (mobileSidebarOpen) setMobileSidebarOpen(false);
        else if (ws.activeConvId && ws.activeDraft.replyToMessageId) {
          ws.updateDraft(ws.activeConvId, (p) => ({ ...p, replyToMessageId: null }));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileSidebarOpen, rightPane, ws]);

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

  const replyTarget: MessageItem | null =
    ws.activeDraft.replyToMessageId
      ? (ws.activeMessages.find((m) => m.id === ws.activeDraft.replyToMessageId) ?? null)
      : null;

  const togglePane = (kind: 'members' | 'history' | 'files') => {
    setRightPane((cur) => (cur?.kind === kind ? null : { kind }));
  };

  const handleSendAndClearEditor = () => {
    if (ws.handleSend()) {
      editorRef.current?.loadSegments([]);
      editorRef.current?.focus();
    }
  };

  return (
    <div className="relative flex h-full w-full overflow-hidden bg-background text-foreground">
      {mobileSidebarOpen ? (
        <button
          type="button"
          aria-label="收起会话列表"
          onClick={() => setMobileSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-foreground/25 lg:hidden"
        />
      ) : null}

      <ConversationSidebar
        searchInputRef={searchInputRef}
        conversations={ws.conversations}
        activeConvId={ws.activeConvId}
        draftPreviewsByConv={ws.draftPreviewsByConv}
        currentUser={ws.authSession?.user ?? null}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onSelect={(id) => {
          ws.setActiveConvId(id);
          setRightPane(null);
          setMobileSidebarOpen(false);
        }}
        onCreateNew={() => setNewConvOpen(true)}
      />

      <main className="relative flex min-w-0 flex-1 flex-col bg-background">
        {rightPane ? (
          <button
            type="button"
            aria-label="收起详情面板"
            onClick={() => setRightPane(null)}
            className="fixed inset-0 z-30 bg-foreground/15 xl:hidden"
          />
        ) : null}

        {activeConv ? (
          <>
            <header className="flex h-[68px] shrink-0 items-center gap-2 border-b border-border bg-background px-4 sm:px-6 lg:px-10">
              <IconButton
                size="sm"
                variant="ghost"
                aria-label="打开会话列表"
                className="lg:hidden"
                onClick={() => {
                  setRightPane(null);
                  setMobileSidebarOpen(true);
                }}
              >
                <PanelLeft className="size-5" />
              </IconButton>

              <button
                type="button"
                onClick={() => {
                  if (activeConv.kind !== 'direct') togglePane('members');
                }}
                className="flex min-w-0 max-w-[65%] items-center gap-3 rounded-xl py-1 pr-2 text-left transition-colors hover:text-primary"
              >
                <ConversationAvatar kind={activeConv.kind} title={activeConv.title} size="sm" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2 className="truncate text-section-title font-semibold tracking-tight">
                      {activeConv.title}
                    </h2>
                    {activeConv.kind !== 'direct' ? (
                      <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
                    ) : null}
                  </div>
                  <p className="truncate text-caption text-muted-foreground">
                    {activeConv.kind === 'direct'
                      ? '单聊会话'
                      : `${activeConv.memberCount} 位成员 · ${CONVERSATION_KIND_LABEL[activeConv.kind]}${activeConv.projectId ? ` · ${activeConv.projectId}` : ''}`}
                  </p>
                </div>
              </button>

              <div className="flex-1" />

              {activeConv.kind !== 'direct' ? (
                <>
                  <button
                    type="button"
                    aria-label="查看群成员"
                    title="查看群成员"
                    onClick={() => togglePane('members')}
                    className="hidden items-center rounded-full px-1.5 py-1 transition-colors hover:bg-muted sm:inline-flex"
                  >
                    {(ws.activeMembers.length > 0
                      ? ws.activeMembers.slice(0, 3)
                      : [{ userId: '0', displayName: activeConv.title }]
                    ).map((m, idx) => (
                      <Avatar
                        key={m.userId}
                        className={idx > 0 ? '-ml-2 size-7 border-2 border-background' : 'size-7 border-2 border-background'}
                      >
                        <AvatarFallback className="bg-primary/14 text-primary text-caption font-semibold">
                          {getMonogram(m.displayName)}
                        </AvatarFallback>
                      </Avatar>
                    ))}
                  </button>
                  <span className="mx-1 hidden h-4 w-px bg-border sm:block" aria-hidden="true" />
                </>
              ) : null}

              <IconButton
                size="sm"
                variant={rightPane?.kind === 'history' ? 'secondary' : 'ghost'}
                aria-label="搜索聊天记录"
                title="搜索聊天记录"
                onClick={() => togglePane('history')}
              >
                <Search className="size-[19px]" />
              </IconButton>
              <IconButton
                size="sm"
                variant={rightPane?.kind === 'files' ? 'secondary' : 'ghost'}
                aria-label="会话文件"
                title="会话文件"
                onClick={() => togglePane('files')}
              >
                <FolderOpen className="size-[19px]" />
              </IconButton>
            </header>

            <MessageTimeline
              ref={timelineRef}
              conversationId={activeConv.id}
              conversationName={activeConv.title}
              currentUserId={ws.authSession?.user.id ?? null}
              messages={ws.activeMessages}
              hasMore={ws.activeHasMore}
              onLoadOlder={() => void ws.handleLoadOlder()}
              onReply={(msg) => {
                ws.updateDraft(activeConv.id, (prev) => ({ ...prev, replyToMessageId: msg.id }));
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
              onRetrySend={ws.handleRetrySend}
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
              replyTarget={replyTarget}
              unseenBelowCount={ws.activeUnseenBelow}
              showScrollToLatest={showScrollLatest}
              onSegmentsChange={(segments) => {
                ws.updateDraft(activeConv.id, (prev) => ({ ...prev, segments }));
              }}
              onRemoveAttachment={ws.removeAttachment}
              onPreviewAttachment={ws.previewFile}
              onCancelReply={() =>
                ws.updateDraft(activeConv.id, (prev) => ({ ...prev, replyToMessageId: null }))
              }
              onOpenResourcePicker={() => setPickerOpen(true)}
              onPickFiles={() => void ws.handlePickFiles()}
              onSend={handleSendAndClearEditor}
              onScrollToLatest={() => timelineRef.current?.scrollToBottom('smooth')}
              onInspectResource={(r) => {
                if (r.type === 'task') setRightPane({ kind: 'task', taskId: r.id });
              }}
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
            <Button size="sm" className="mt-5" onClick={() => setNewConvOpen(true)}>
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
      </main>

      {activeConv && rightPane ? (
        <RightDetailPanel
          pane={rightPane}
          conversation={activeConv}
          messages={ws.activeMessages}
          members={ws.activeMembers}
          membersLoading={ws.membersLoading}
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
    </div>
  );
}
