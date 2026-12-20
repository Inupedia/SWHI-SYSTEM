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
  X,
} from '@swhi/system-ui/icons';
import { formatRelativeChatTime, getMonogram } from './chat-format';

type FilterTab = 'all' | 'unread' | 'mention' | 'project';

const FILTER_TABS: Array<{ id: FilterTab; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'unread', label: '未读' },
  { id: 'mention', label: '@我' },
  { id: 'project', label: '项目' },
];

export interface ConversationSidebarProps {
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  conversations: ConversationSummary[];
  activeConvId: string | null;
  draftPreviewsByConv: Record<string, string>;
  currentUser: { displayName: string; login: string } | null;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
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
  const dim = size === 'sm' ? 'size-9' : 'size-10';
  const iconCls = size === 'sm' ? 'size-4' : 'size-[19px]';
  if (kind === 'direct') {
    return (
      <Avatar className={cn(dim, 'shrink-0 rounded-full')}>
        <AvatarFallback className="bg-primary/14 text-primary text-supporting font-semibold">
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
        'flex shrink-0 items-center justify-center rounded-[12px] text-white shadow-soft',
        kind === 'project'
          ? 'bg-gradient-to-br from-sky-500 to-blue-600'
          : kind === 'department'
            ? 'bg-gradient-to-br from-teal-500 to-cyan-700'
            : 'bg-gradient-to-br from-indigo-400 to-violet-600'
      )}
    >
      <Icon className={iconCls} />
    </div>
  );
}

export function ConversationSidebar({
  searchInputRef,
  conversations,
  activeConvId,
  draftPreviewsByConv,
  currentUser,
  mobileOpen = false,
  onCloseMobile,
  onSelect,
  onCreateNew,
}: ConversationSidebarProps) {
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter((conv) => {
      if (filterTab === 'unread' && conv.unreadCount <= 0) return false;
      if (filterTab === 'mention' && !conv.hasUnreadMentionMe) return false;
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
    <aside
      aria-label="会话列表"
      className={cn(
        'flex w-[300px] shrink-0 flex-col border-r border-border bg-sidebar text-sidebar-foreground transition-transform duration-200',
        'max-lg:fixed max-lg:inset-y-0 max-lg:left-0 max-lg:z-40 max-lg:w-[min(316px,88vw)] max-lg:shadow-float',
        !mobileOpen && 'max-lg:-translate-x-full max-lg:pointer-events-none'
      )}
    >
      <header className="flex h-16 shrink-0 items-center justify-between px-4 pl-5">
        <h1 className="text-detail-title font-semibold tracking-tight text-foreground">消息</h1>
        <div className="flex items-center gap-1">
          <IconButton
            variant="ghost"
            size="sm"
            aria-label="发起聊天"
            title="发起聊天"
            onClick={onCreateNew}
          >
            <SquarePen className="size-[19px]" />
          </IconButton>
          {onCloseMobile ? (
            <IconButton
              variant="ghost"
              size="sm"
              aria-label="收起会话列表"
              className="lg:hidden"
              onClick={onCloseMobile}
            >
              <X className="size-[19px]" />
            </IconButton>
          ) : null}
        </div>
      </header>

      <div className="px-4 pb-2">
        <SearchInput
          ref={searchInputRef}
          size="sm"
          value={search}
          onChange={setSearch}
          onClear={() => setSearch('')}
          placeholder="搜索会话、成员"
          shortcut="⌘K"
        />
      </div>

      <nav aria-label="会话筛选" className="flex items-center gap-1 px-4 pb-2 pt-1">
        {FILTER_TABS.map((tab) => {
          const active = filterTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={active}
              onClick={() => setFilterTab(tab.id)}
              className={cn(
                'flex-1 rounded-lg py-1.5 text-supporting font-medium transition-all',
                active
                  ? 'bg-background font-semibold text-primary shadow-soft'
                  : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      <ScrollArea className="flex-1 px-2.5">
        <div className="space-y-0.5 pb-4">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
              <MessageSquare className="mb-2 size-7 text-muted-foreground/45" />
              <p className="text-supporting text-muted-foreground">
                {search.trim()
                  ? '没有匹配的会话'
                  : conversations.length === 0
                    ? '暂无会话，点击右上角发起聊天'
                    : '暂无符合条件的会话'}
              </p>
            </div>
          ) : (
            filtered.map((conv) => {
              const selected = conv.id === activeConvId;
              const timeLabel = formatRelativeChatTime(conv.lastMessageAt ?? conv.updatedAt);
              const draftText = !selected ? (draftPreviewsByConv[conv.id] ?? '') : '';
              const flag = draftText
                ? '[草稿]'
                : conv.hasUnreadMentionMe
                  ? '[有人@我]'
                  : '';
              const previewText =
                draftText ||
                conv.lastMessagePreview ||
                (conv.kind === 'project' && conv.projectId
                  ? `项目 ${conv.projectId}`
                  : '还没有消息');

              return (
                <button
                  key={conv.id}
                  type="button"
                  aria-current={selected ? 'true' : undefined}
                  onClick={() => onSelect(conv.id)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-[13px] px-2.5 py-2.5 text-left transition-colors',
                    selected
                      ? 'bg-primary/12 text-foreground dark:bg-primary/22'
                      : 'text-foreground hover:bg-muted/75'
                  )}
                >
                  <ConversationAvatar kind={conv.kind} title={conv.title} />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-control font-semibold">{conv.title}</span>
                      {timeLabel ? (
                        <span
                          className={cn(
                            'shrink-0 text-caption tabular',
                            selected ? 'text-primary' : 'text-muted-foreground'
                          )}
                        >
                          {timeLabel}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-supporting text-muted-foreground">
                        {flag ? (
                          <span
                            className={cn(
                              'mr-1 font-medium',
                              draftText ? 'text-destructive' : 'text-primary'
                            )}
                          >
                            {flag}
                          </span>
                        ) : null}
                        {previewText}
                      </p>
                      {conv.unreadCount > 0 ? (
                        <span className="inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-caption font-semibold text-primary-foreground tabular">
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
        <footer className="flex items-center gap-2.5 border-t border-border px-4 py-3">
          <Avatar className="size-8 shrink-0">
            <AvatarFallback className="bg-muted text-caption font-semibold text-foreground">
              {getMonogram(currentUser.displayName)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="truncate text-control font-semibold text-foreground">
              {currentUser.displayName}
            </p>
            <p className="truncate text-caption text-muted-foreground">@{currentUser.login}</p>
          </div>
          <span className="size-2 shrink-0 rounded-full bg-emerald-500" title="在线" />
        </footer>
      ) : null}
    </aside>
  );
}
