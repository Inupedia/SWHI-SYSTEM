import React, { useState } from 'react';
import { buildBusinessResourceKey, type MessageItem } from '@swhi/system-contracts';
import { Badge, Button, ResourcePickerDialog } from '@swhi/system-ui';
import { FolderKanban, MessageSquare, SquarePen, Users } from '@swhi/system-ui/icons';
import { searchResources } from './api';
import { CONVERSATION_KIND_LABEL } from './chat-format';
import { ConversationAvatar, ConversationSidebar } from './ConversationSidebar';
import { GroupMembersDrawer } from './GroupMembersDrawer';
import { MessageComposer } from './MessageComposer';
import { CreateTaskFromMessageDialog, NewConversationDialog } from './MessageDialogs';
import { MessageTimeline } from './MessageTimeline';
import { useMessageWorkspace } from './useMessageWorkspace';

export function App() {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [newConvOpen, setNewConvOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [taskSourceMsg, setTaskSourceMsg] = useState<MessageItem | null>(null);
  const [taskTitle, setTaskTitle] = useState('');

  const ws = useMessageWorkspace(() => setNewConvOpen(true));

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

  const activeConv = ws.activeConversation;

  return (
    <div className="flex h-full w-full bg-background text-foreground">
      <ConversationSidebar
        conversations={ws.conversations}
        activeConvId={ws.activeConvId}
        currentUser={ws.authSession?.user ?? null}
        onSelect={(id) => {
          ws.setActiveConvId(id);
          setMembersOpen(false);
          ws.setErrorText(null);
        }}
        onCreateNew={() => setNewConvOpen(true)}
      />

      <main className="flex min-w-0 flex-1 flex-col bg-background">
        {activeConv ? (
          <>
            <header className="flex h-14 shrink-0 items-center justify-between border-b border-border/70 px-5">
              <div className="flex min-w-0 items-center gap-3">
                <ConversationAvatar kind={activeConv.kind} title={activeConv.title} size="sm" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h1 className="truncate text-section-title font-semibold">
                      {activeConv.title}
                    </h1>
                    {activeConv.kind !== 'direct' ? (
                      <Badge variant="secondary" className="text-caption font-normal">
                        {CONVERSATION_KIND_LABEL[activeConv.kind]}
                      </Badge>
                    ) : null}
                  </div>
                  {activeConv.projectId ? (
                    <p className="flex items-center gap-1 truncate text-caption text-muted-foreground">
                      <FolderKanban className="size-3" />
                      <span>项目 {activeConv.projectId}</span>
                    </p>
                  ) : null}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {ws.errorText ? (
                  <span className="max-w-xs truncate text-caption text-destructive">
                    {ws.errorText}
                  </span>
                ) : null}
                {activeConv.kind !== 'direct' ? (
                  <Button
                    size="xs"
                    variant={membersOpen ? 'secondary' : 'outline'}
                    onClick={() => setMembersOpen((v) => !v)}
                  >
                    <Users className="mr-1.5 size-3.5" />
                    <span className="tabular">{activeConv.memberCount}</span>
                  </Button>
                ) : null}
              </div>
            </header>

            <MessageTimeline
              conversationId={activeConv.id}
              currentUserId={ws.authSession?.user.id ?? null}
              messages={ws.activeMessages}
              hasMore={ws.activeHasMore}
              onLoadOlder={() => void ws.handleLoadOlder()}
              onConvertToTask={(msg) => {
                setTaskSourceMsg(msg);
                setTaskTitle((msg.body || '消息跟进任务').slice(0, 60));
              }}
              onPreviewFile={ws.previewFile}
            />

            <MessageComposer
              disabled={!ws.activeConvId}
              canSend={ws.canSend}
              sending={ws.sending}
              draft={ws.activeDraft.text}
              mentions={ws.activeDraft.mentions}
              attachments={ws.activeDraft.attachments}
              onDraftChange={(text) => {
                if (ws.activeConvId) ws.updateDraft(ws.activeConvId, (prev) => ({ ...prev, text }));
              }}
              onRemoveMention={(r) => {
                if (!ws.activeConvId) return;
                ws.updateDraft(ws.activeConvId, (prev) => ({
                  ...prev,
                  mentions: prev.mentions.filter(
                    (x) => buildBusinessResourceKey(x) !== buildBusinessResourceKey(r)
                  ),
                }));
              }}
              onRemoveAttachment={(att) => {
                if (!ws.activeConvId) return;
                ws.updateDraft(ws.activeConvId, (prev) => ({
                  ...prev,
                  attachments: prev.attachments.filter(
                    (x) => x.resourceId !== att.resourceId || x.revision.mode !== att.revision.mode
                  ),
                }));
              }}
              onOpenPicker={() => setPickerOpen(true)}
              onPickFiles={() => void ws.handlePickFiles()}
              onSend={() => void ws.handleSend()}
            />
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-muted/80 text-muted-foreground">
              <MessageSquare className="size-7" />
            </div>
            <h1 className="text-section-title font-semibold text-foreground">开始即时协作</h1>
            <p className="mt-1.5 max-w-xs text-supporting text-muted-foreground">
              从左侧选择已有会话，或发起新的私聊、项目群与部门群
            </p>
            <Button size="sm" className="mt-5" onClick={() => setNewConvOpen(true)}>
              <SquarePen className="mr-1.5 size-4" />
              发起聊天
            </Button>
          </div>
        )}
      </main>

      {activeConv && activeConv.kind !== 'direct' ? (
        <GroupMembersDrawer
          open={membersOpen}
          conversation={activeConv}
          currentUserId={ws.authSession?.user.id ?? null}
          onClose={() => setMembersOpen(false)}
          onLeftGroup={(cid) => {
            setMembersOpen(false);
            ws.removeLocalConversation(cid);
          }}
          onMembersChanged={() => void ws.refreshConversations()}
        />
      ) : null}

      <ResourcePickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        projectId={activeConv?.projectId ?? undefined}
        onSearch={searchResources}
        onSelect={ws.handleSelectResource}
      />
      <NewConversationDialog
        open={newConvOpen}
        onOpenChange={setNewConvOpen}
        currentUserId={ws.authSession?.user.id ?? null}
        onConfirm={(input) => {
          void ws.handleCreateConversation(input).then((ok) => {
            if (ok) {
              setMembersOpen(false);
              setNewConvOpen(false);
            }
          });
        }}
      />
      <CreateTaskFromMessageDialog
        open={Boolean(taskSourceMsg)}
        onOpenChange={(o) => !o && setTaskSourceMsg(null)}
        taskTitle={taskTitle}
        onTaskTitleChange={setTaskTitle}
        onConfirm={() => {
          if (!taskSourceMsg || !taskTitle.trim()) return;
          void ws.handleConvertToTask(taskSourceMsg, taskTitle).then((ok) => {
            if (ok) {
              setTaskSourceMsg(null);
              setTaskTitle('');
            }
          });
        }}
      />
    </div>
  );
}
