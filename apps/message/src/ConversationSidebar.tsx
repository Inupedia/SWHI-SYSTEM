import React, { useMemo, useState } from 'react';
import type { ConversationKind, ConversationSummary } from '@swhi/system-contracts';
import {
  Avatar,
  AvatarFallback,
  cn,
  IconButton,
  ScrollArea,
  SearchInput,
} from '@swhi/system-ui';
import {
  Building2,
  FolderKanban,
  MessageSquare,
  SquarePen,
  Users,
} from '@swhi/system-ui/icons';
import { formatRelativeChatTime, getMonogram } from './chat-format';

type FilterTab = 'all' | 'unread' | 'direct' | 'group' | 'project';

const FILTER_TABS: Array<{ id: FilterTab; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'unread', label: '未读' },
  { id: 'direct', label: '私聊' },
  { id: 'project', label: '项目' },
  { id: 'group', label: '群聊' },
];

export interface ConversationSidebarProps {
  conversations: ConversationSummary[];
  activeConvId: string | null;
  currentUser: { displayName: string; login: string } | null;
  onSelect: (id: string) => void;
  onCreateNew: () => void;
}

export function ConversationAvatar({
  kind,
  title,
  size = 'md',
}: {
  kind: ConversationKind;
  title: string;
  size?: 'sm' | 'md';
}) {
  const dim = size === 'sm' ? 'size-8' : 'size-10';
  const iconCls = size === 'sm' ? 'size-4' : 'size-[18px]';
  if (kind === 'direct') {
    return (
      <Avatar className={cn(dim, 'shrink-0 rounded-full')}>
        <AvatarFallback className="bg-primary/12 text-primary text-supporting font-semibold">
          {getMonogram(title)}
        </AvatarFallback>
      </Avatar>
    );
  }
  const Icon =
    kind === 'project' ? FolderKanban : kind === 'department' ? Building2 : Users;
  return (
    <div
      className={cn(
        dim,
        'flex shrink-0 items-center justify-center rounded-xl',
        kind === 'project'
          ? 'bg-primary/12 text-primary'
          : 'bg-muted text-foreground/75'
      )}
    >
      <Icon className={iconCls} />
    </div>
  );
}

export function ConversationSidebar({
  conversations,
  activeConvId,
  currentUser,
  onSelect,
  onCreateNew,
}: ConversationSidebarProps) {
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [search, setSearch] = useState('');

  const totalUnread = useMemo(
    () => conversations.reduce((sum, c) => sum + c.unreadCount, 0),
    [conversations]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter((conv) => {
      if (filterTab === 'unread' && conv.unreadCount <= 0) return false;
      if (filterTab === 'direct' && conv.kind !== 'direct') return false;
      if (filterTab === 'group' && conv.kind !== 'group' && conv.kind !== 'department') {
        return false;
      }
      if (filterTab === 'project' && conv.kind !== 'project') return false;
      if (q) {
        return (
          conv.title.toLowerCase().includes(q) ||
          (conv.lastMessagePreview ?? '').toLowerCase().includes(q) ||
          (conv.projectId ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [conversations, filterTab, search]);

  return (
    <aside className="flex w-[304px] shrink-0 flex-col border-r border-border/80 bg-sidebar text-sidebar-foreground">
      <div className="flex h-14 items-center justify-between px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-soft">
            <MessageSquare className="size-4" />
          </div>
          <span className="text-section-title font-semibold tracking-tight">消息</span>
          {totalUnread > 0 ? (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary/12 px-1.5 text-caption font-semibold text-primary tabular">
              {totalUnread > 99 ? '99+' : totalUnread}
            </span>
          ) : null}
        </div>
        <IconButton
          variant="ghost"
          size="sm"
          aria-label="发起聊天"
          title="发起聊天"
          onClick={onCreateNew}
        >
          <SquarePen className="size-4" />
        </IconButton>
      </div>

      <div className="space-y-2.5 px-3 pb-3">
        <SearchInput
          size="sm"
          value={search}
          onChange={setSearch}
          onClear={() => setSearch('')}
          placeholder="搜索会话、成员或项目"
        />
        <div
          role="tablist"
          aria-label="会话筛选"
          className="flex items-center gap-1 rounded-lg bg-muted/60 p-0.5"
        >
          {FILTER_TABS.map((tab) => {
            const active = filterTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                className={cn(
                  'flex-1 rounded-md py-1 text-caption font-medium transition-all',
                  active
                    ? 'bg-card text-foreground shadow-soft'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <ScrollArea className="flex-1 px-2">
        <div className="space-y-0.5 pb-3">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
              <MessageSquare className="mb-2.5 size-7 text-muted-foreground/45" />
              <p className="text-supporting text-muted-foreground">
                {conversations.length === 0 ? '还没有会话' : '没有匹配的会话'}
              </p>
            </div>
          ) : (
            filtered.map((conv) => {
              const selected = conv.id === activeConvId;
              const timeLabel = formatRelativeChatTime(conv.lastMessageAt ?? conv.updatedAt);
              const previewText =
                conv.lastMessagePreview ||
                (conv.kind === 'project' && conv.projectId
                  ? `项目 ${conv.projectId}`
                  : `${conv.memberCount} 位成员`);
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => onSelect(conv.id)}
                  className={cn(
                    'group flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors',
                    selected
                      ? 'bg-primary/10 text-foreground'
                      : 'hover:bg-muted/70 text-foreground'
                  )}
                >
                  <ConversationAvatar kind={conv.kind} title={conv.title} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={cn(
                          'truncate text-control',
                          selected || conv.unreadCount > 0 ? 'font-semibold' : 'font-medium'
                        )}
                      >
                        {conv.title}
                      </span>
                      {timeLabel ? (
                        <span className="shrink-0 text-caption text-muted-foreground tabular">
                          {timeLabel}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <p className="truncate text-supporting text-muted-foreground">
                        {previewText}
                      </p>
                      {conv.unreadCount > 0 ? (
                        <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-caption font-semibold text-primary-foreground tabular">
                          {conv.unreadCount > 99 ? '99+' : conv.unreadCount}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </ScrollArea>

      {currentUser ? (
        <div className="flex items-center gap-2.5 border-t border-border/70 px-3.5 py-2.5">
          <Avatar className="size-8 shrink-0">
            <AvatarFallback className="bg-muted text-foreground text-caption font-semibold">
              {getMonogram(currentUser.displayName)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="truncate text-supporting font-medium text-foreground">
              {currentUser.displayName}
            </p>
            <p className="truncate text-caption text-muted-foreground">@{currentUser.login}</p>
          </div>
          <span
            className="size-2 shrink-0 rounded-full bg-emerald-500"
            title="在线"
            aria-label="在线"
          />
        </div>
      ) : null}
    </aside>
  );
}
