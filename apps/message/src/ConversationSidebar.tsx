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
  PanelLeftClose,
  PanelLeftOpen,
  SquarePen,
  Users,
  X,
} from '@swhi/system-ui/icons';
import type { ConversationMemberItem } from './api';
import {
  formatRelativeChatTime,
  getAvatarToneClass,
  getMonogram,
  matchesPinyinQuery,
} from './chat-format';

type FilterTab = 'all' | 'unread' | 'mention' | 'project';

const FILTER_TABS: Array<{ id: FilterTab; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'unread', label: '未读' },
  { id: 'mention', label: '@我' },
  { id: 'project', label: '项目' },
];

export interface ConversationSidebarProps {
  conversations: ConversationSummary[];
  membersByConv: Record<string, ConversationMemberItem[]>;
  activeConvId: string | null;
  draftPreviewsByConv: Record<string, string>;
  currentUser: { displayName: string; login: string } | null;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  onSelect: (id: string) => void;
  onCreateNew: () => void;
}

export function ConversationAvatar({
  kind,
  title,
  seed,
  size = 'md',
}: {
  kind: ConversationKind;
  title: string;
  seed?: string;
  size?: 'sm' | 'md';
}) {
  const dim = size === 'sm' ? 'size-9' : 'size-10';
  const iconCls = size === 'sm' ? 'size-4' : 'size-[19px]';
  if (kind === 'direct') {
    return (
      <Avatar className={cn(dim, 'shrink-0 rounded-full')}>
        <AvatarFallback
          className={cn(
            'text-supporting font-semibold whitespace-nowrap',
            getAvatarToneClass(seed || title)
          )}
        >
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
  conversations,
  membersByConv,
  activeConvId,
  draftPreviewsByConv,
  currentUser,
  collapsed = false,
  onToggleCollapsed,
  mobileOpen = false,
  onCloseMobile,
  onSelect,
  onCreateNew,
}: ConversationSidebarProps) {
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim();
    return conversations.filter((conv) => {
      if (filterTab === 'unread' && conv.unreadCount <= 0) return false;
      if (filterTab === 'mention' && !conv.hasUnreadMentionMe) return false;
      if (filterTab === 'project' && conv.kind !== 'project') return false;
      if (q) {
        const members = membersByConv[conv.id] ?? [];
        const memberBlob = members.map((m) => `${m.displayName} ${m.subtitle ?? ''}`).join(' ');
        const searchable = `${conv.title} ${conv.lastMessagePreview ?? ''} ${conv.projectId ?? ''} ${memberBlob}`;
        return matchesPinyinQuery(searchable, q);
      }
      return true;
    });
  }, [conversations, filterTab, membersByConv, search]);

  return (
    <aside
      aria-label="会话列表"
      data-collapsed={collapsed ? 'true' : 'false'}
      className={cn(
        'flex shrink-0 flex-col border-r border-border bg-sidebar text-sidebar-foreground transition-[width,transform] duration-200',
        collapsed ? 'lg:w-[68px]' : 'lg:w-[292px]',
        'max-lg:fixed max-lg:inset-y-0 max-lg:left-0 max-lg:z-40 max-lg:w-[min(312px,88vw)] max-lg:shadow-float',
        !mobileOpen && 'max-lg:-translate-x-full max-lg:pointer-events-none'
      )}
    >
      <header
        className={cn(
          'flex h-14 shrink-0 items-center border-b border-sidebar-border/60',
          collapsed ? 'justify-center px-2 lg:px-2' : 'justify-between px-4'
        )}
      >
        {!collapsed ? (
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground shadow-soft">
              <MessageSquare className="size-4" />
            </span>
            <h1 className="truncate text-section-title font-semibold tracking-tight text-foreground">
              即时通讯
            </h1>
          </div>
        ) : null}
        <div className="flex items-center gap-1">
          {!collapsed ? (
            <IconButton
              variant="ghost"
              size="sm"
              aria-label="发起聊天"
              title="发起聊天"
              onClick={onCreateNew}
            >
              <SquarePen className="size-[18px]" />
            </IconButton>
          ) : null}
          {onToggleCollapsed ? (
            <IconButton
              variant="ghost"
              size="sm"
              aria-label={collapsed ? '展开侧边栏' : '折叠侧边栏'}
              title={collapsed ? '展开侧边栏' : '折叠侧边栏'}
              className="hidden lg:inline-flex"
              onClick={onToggleCollapsed}
            >
              {collapsed ? (
                <PanelLeftOpen className="size-[18px]" />
              ) : (
                <PanelLeftClose className="size-[18px]" />
              )}
            </IconButton>
          ) : null}
          {onCloseMobile ? (
            <IconButton
              variant="ghost"
              size="sm"
              aria-label="收起会话列表"
              className="lg:hidden"
              onClick={onCloseMobile}
            >
              <X className="size-[18px]" />
            </IconButton>
          ) : null}
        </div>
      </header>

      {collapsed ? (
        <div className="hidden flex-col items-center gap-2 px-2 py-2.5 lg:flex">
          <IconButton
            variant="secondary"
            size="sm"
            aria-label="发起聊天"
            title="发起聊天"
            onClick={onCreateNew}
          >
            <SquarePen className="size-4" />
          </IconButton>
        </div>
      ) : (
        <>
          <div className="px-3.5 pb-2 pt-3">
            <SearchInput
              size="sm"
              value={search}
              onChange={setSearch}
              onClear={() => setSearch('')}
              placeholder="搜索会话、成员、拼音"
              aria-label="搜索会话或成员"
            />
          </div>

          <nav aria-label="会话筛选" className="flex items-center gap-1 px-3.5 pb-2 pt-0.5">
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
        </>
      )}

      <ScrollArea className={cn('flex-1', collapsed ? 'px-1.5' : 'px-2.5')}>
        <div className="space-y-0.5 pb-4">
          {filtered.length === 0 ? (
            collapsed ? null : (
              <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
                <MessageSquare className="mb-2 size-7 text-muted-foreground/45" />
                <p className="text-supporting text-muted-foreground">
                  {search.trim()
                    ? '没有匹配的会话或成员'
                    : conversations.length === 0
                      ? '暂无会话，点击右上角发起聊天'
                      : '暂无符合条件的会话'}
                </p>
              </div>
            )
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

              if (collapsed) {
                return (
                  <button
                    key={conv.id}
                    type="button"
                    aria-current={selected ? 'true' : undefined}
                    title={conv.title}
                    onClick={() => onSelect(conv.id)}
                    className={cn(
                      'relative mx-auto flex size-12 items-center justify-center rounded-xl transition-colors',
                      selected
                        ? 'bg-primary/14 ring-1 ring-primary/35 dark:bg-primary/24'
                        : 'hover:bg-muted/75'
                    )}
                  >
                    <ConversationAvatar
                      kind={conv.kind}
                      title={conv.title}
                      seed={conv.peerUserId ?? conv.id}
                      size="sm"
                    />
                    {conv.unreadCount > 0 ? (
                      <span className="absolute right-1 top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-caption font-semibold text-primary-foreground tabular">
                        {conv.unreadCount > 99 ? '99' : conv.unreadCount}
                      </span>
                    ) : null}
                  </button>
                );
              }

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
                  <ConversationAvatar
                    kind={conv.kind}
                    title={conv.title}
                    seed={conv.peerUserId ?? conv.id}
                  />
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
        <footer
          className={cn(
            'flex items-center border-t border-sidebar-border p-2.5',
            collapsed ? 'justify-center' : 'gap-2.5 px-3.5 py-2.5'
          )}
          title={`${currentUser.displayName} (@${currentUser.login})`}
        >
          <Avatar className="size-9 shrink-0">
            <AvatarFallback className="bg-accent text-control font-semibold text-accent-foreground whitespace-nowrap">
              {getMonogram(currentUser.displayName)}
            </AvatarFallback>
          </Avatar>
          {!collapsed ? (
            <>
              <div className="min-w-0 flex-1">
                <p className="truncate text-control font-semibold text-foreground">
                  {currentUser.displayName}
                </p>
                <p className="truncate text-caption text-muted-foreground">
                  {currentUser.login} · 系统统一授权
                </p>
              </div>
              <span className="size-2 shrink-0 rounded-full bg-emerald-500" title="在线" />
            </>
          ) : null}
        </footer>
      ) : null}
    </aside>
  );
}
