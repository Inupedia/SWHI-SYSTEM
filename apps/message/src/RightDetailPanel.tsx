import React, { useEffect, useMemo, useState } from 'react';
import type {
  ConversationSummary,
  FileRef,
  MessageItem,
  ResolvedBusinessResource,
} from '@swhi/system-contracts';
import { Button, cn, IconButton, ScrollArea, SearchInput } from '@swhi/system-ui';
import {
  CheckSquare,
  Clock,
  Expand,
  MessageSquare,
  X,
} from '@swhi/system-ui/icons';
import { resolveResources, type ConversationMemberItem } from './api';
import {
  fileRefKey,
  formatFileSize,
  formatMessageClock,
  formatMessageSummary,
  getDocBadgeMeta,
} from './chat-format';
import { GroupMembersContent } from './GroupMembersDrawer';
import type { FileCardMeta } from './useFileMetadataCache';

export type RightPaneState =
  | null
  | { kind: 'members' }
  | { kind: 'history' }
  | { kind: 'files' }
  | { kind: 'task'; taskId: string; sourceMessageId?: string };

export interface RightDetailPanelProps {
  pane: RightPaneState;
  conversation: ConversationSummary;
  messages: MessageItem[];
  members: ConversationMemberItem[];
  membersLoading: boolean;
  fileMetaByKey: Record<string, FileCardMeta>;
  currentUserId: string | null;
  onClose: () => void;
  onJumpToMessage: (messageId: string) => void;
  onPreviewFile: (ref: FileRef) => void;
  onReloadMembers: () => Promise<void>;
  onLeftGroup: (conversationId: string) => void;
  onMembersChanged: () => void;
  onDirectMessageUser: (user: { id: string; label: string }) => void;
}

export function RightDetailPanel({
  pane,
  conversation,
  messages,
  members,
  membersLoading,
  fileMetaByKey,
  currentUserId,
  onClose,
  onJumpToMessage,
  onPreviewFile,
  onReloadMembers,
  onLeftGroup,
  onMembersChanged,
  onDirectMessageUser,
}: RightDetailPanelProps) {
  const [query, setQuery] = useState('');
  const [resolvedTask, setResolvedTask] = useState<ResolvedBusinessResource | null>(null);
  const [taskLoading, setTaskLoading] = useState(false);

  useEffect(() => {
    setQuery('');
  }, [pane?.kind, conversation.id]);

  useEffect(() => {
    if (pane?.kind !== 'task') {
      setResolvedTask(null);
      return;
    }
    let cancelled = false;
    setTaskLoading(true);
    void resolveResources([
      { v: 1, type: 'task', id: pane.taskId, provider: 'system.collaboration' },
    ])
      .then((items) => {
        if (!cancelled) setResolvedTask(items[0] ?? null);
      })
      .catch(() => {
        if (!cancelled) setResolvedTask(null);
      })
      .finally(() => {
        if (!cancelled) setTaskLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pane]);

  // Only confirmed messages are passed here, so failed optimistic attachments never leak
  const sharedFiles = useMemo(() => {
    const map = new Map<string, { ref: FileRef; sender: string; createdAt: string }>();
    for (const msg of [...messages].reverse()) {
      for (const att of msg.attachments) {
        const k = fileRefKey(att);
        if (!map.has(k)) {
          map.set(k, { ref: att, sender: msg.senderDisplayName, createdAt: msg.createdAt });
        }
      }
    }
    return Array.from(map.values());
  }, [messages]);

  if (!pane) return null;

  const title =
    pane.kind === 'members'
      ? `群成员 · ${members.length || conversation.memberCount}`
      : pane.kind === 'history'
        ? '聊天记录'
        : pane.kind === 'files'
          ? '会话文件'
          : '任务详情';

  const qLower = query.trim().toLowerCase();
  const matchedMessages =
    pane.kind === 'history'
      ? [...messages].reverse().filter((m) => {
          if (!qLower) return true;
          return `${m.senderDisplayName} ${formatMessageSummary(m)}`.toLowerCase().includes(qLower);
        })
      : [];
  const matchedFiles =
    pane.kind === 'files'
      ? sharedFiles.filter((f) => {
          if (!qLower) return true;
          const meta = fileMetaByKey[fileRefKey(f.ref)];
          return `${meta?.name ?? ''} ${f.ref.resourceId} ${f.sender}`
            .toLowerCase()
            .includes(qLower);
        })
      : [];

  return (
    <aside
      aria-label="会话详情"
      className={cn(
        'msg-anim-rise flex w-[304px] shrink-0 flex-col border-l border-border bg-background text-foreground',
        'max-xl:fixed max-xl:inset-y-0 max-xl:right-0 max-xl:z-40 max-xl:shadow-float'
      )}
    >
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-border px-4 pl-5">
        <h2 className="text-section-title font-semibold text-foreground">{title}</h2>
        <IconButton size="xs" variant="ghost" aria-label="关闭面板" onClick={onClose}>
          <X className="size-4" />
        </IconButton>
      </header>

      {pane.kind === 'members' ? (
        <GroupMembersContent
          conversation={conversation}
          members={members}
          loading={membersLoading}
          currentUserId={currentUserId}
          onReloadMembers={onReloadMembers}
          onLeftGroup={onLeftGroup}
          onMembersChanged={onMembersChanged}
          onDirectMessageUser={onDirectMessageUser}
        />
      ) : pane.kind === 'history' ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="border-b border-border p-3.5">
            <SearchInput
              size="xs"
              value={query}
              onChange={setQuery}
              onClear={() => setQuery('')}
              placeholder="搜索消息或发言人"
            />
          </div>
          <ScrollArea className="flex-1 px-3 py-2">
            {matchedMessages.length === 0 ? (
              <p className="py-10 text-center text-supporting text-muted-foreground">
                {qLower ? '没有搜索结果' : '本会话还没有消息'}
              </p>
            ) : (
              <div className="divide-y divide-border">
                {matchedMessages.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onJumpToMessage(m.id)}
                    className="flex w-full flex-col items-start gap-1 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-muted/70"
                  >
                    <span className="text-caption text-muted-foreground tabular">
                      {m.senderDisplayName} · {formatMessageClock(m.createdAt)}
                    </span>
                    <span className="line-clamp-2 text-supporting text-foreground">
                      {formatMessageSummary(m)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </ScrollArea>
        </div>
      ) : pane.kind === 'files' ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="border-b border-border p-3.5">
            <SearchInput
              size="xs"
              value={query}
              onChange={setQuery}
              onClear={() => setQuery('')}
              placeholder="搜索会话文件"
            />
          </div>
          <ScrollArea className="flex-1 px-3 py-2">
            {matchedFiles.length === 0 ? (
              <p className="py-10 text-center text-supporting text-muted-foreground">
                {qLower ? '没有匹配的文件' : '本会话还没有文件'}
              </p>
            ) : (
              <div className="space-y-1.5">
                {matchedFiles.map((item) => {
                  const key = fileRefKey(item.ref);
                  const meta = fileMetaByKey[key];
                  const displayName = meta?.name || `文件 ${item.ref.resourceId.slice(0, 8)}`;
                  const doc = getDocBadgeMeta(meta?.extension || displayName);
                  const sizeStr = formatFileSize(meta?.sizeBytes);
                  const verStr =
                    item.ref.revision.mode === 'pinned'
                      ? meta?.version
                        ? `固定 V${meta.version}`
                        : '固定版本'
                      : meta?.version
                        ? `V${meta.version}`
                        : '跟随最新';
                  const sub = [item.sender, sizeStr, verStr].filter(Boolean).join(' · ');

                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onPreviewFile(item.ref)}
                      className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-muted/70"
                    >
                      <span className={cn('msg-doc-badge shrink-0 text-caption', doc.toneClass)}>
                        {doc.ext}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-supporting font-medium text-foreground">
                          {displayName}
                        </span>
                        <span className="block truncate text-caption text-muted-foreground tabular">
                          {sub}
                        </span>
                      </span>
                      <Expand className="size-4 shrink-0 text-muted-foreground" />
                    </button>
                  );
                })}
              </div>
            )}
          </ScrollArea>
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-4 p-5">
          {taskLoading ? (
            <p className="py-8 text-center text-supporting text-muted-foreground">
              加载任务详情...
            </p>
          ) : resolvedTask && resolvedTask.status === 'available' ? (
            <>
              <div className="flex items-center justify-between text-supporting text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                  <CheckSquare className="size-4 text-violet-600 dark:text-violet-300" />
                  协作任务
                </span>
                <Clock className="size-4" />
              </div>
              <h3 className="text-body font-semibold leading-relaxed text-foreground">
                {resolvedTask.title}
              </h3>
              {resolvedTask.subtitle ? (
                <p className="text-supporting text-muted-foreground">{resolvedTask.subtitle}</p>
              ) : null}
              <div className="h-px bg-border" />
              {pane.sourceMessageId ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onJumpToMessage(pane.sourceMessageId!)}
                  className="justify-start"
                >
                  <MessageSquare className="mr-2 size-4 text-muted-foreground" />
                  回到原消息
                </Button>
              ) : null}
            </>
          ) : (
            <div className="space-y-2 py-8 text-center">
              <p className="text-control font-medium text-foreground">无权访问或任务不存在</p>
              <p className="text-supporting text-muted-foreground">
                任务 ID：{pane.taskId.slice(0, 8)}
              </p>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
