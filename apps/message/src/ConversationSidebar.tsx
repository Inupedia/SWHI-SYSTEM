import React from 'react';
import type { ConversationKind, ConversationSummary, UserAvatarSpec } from '@swhi/system-contracts';
import {
  AppShellCollapsibleSection,
  cn,
  IconButton,
  SearchInput,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  UserAvatar,
} from '@swhi/system-ui';
import { renderTextWithThemedEmojis } from '@swhi/system-ui/themed-emoji';
import {
  Archive,
  BellOff,
  Building2,
  FolderKanban,
  Keyboard,
  Layers,
  MessageSquare,
  Pin,
  Search,
  SquarePen,
  Users,
} from '@swhi/system-ui/icons';
import type { ConversationMemberItem } from './api';
import {
  formatRelativeChatTime,
  getAvatarToneClass,
  matchesPinyinQuery,
  sortConversationsPinnedFirst,
} from './chat-format';

export type ConversationFilterTab = 'all' | 'unread' | 'mention' | 'project' | 'archived';

const FILTER_TABS: Array<{ id: ConversationFilterTab; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'unread', label: '未读' },
  { id: 'mention', label: '@我' },
  { id: 'project', label: '项目' },
  { id: 'archived', label: '已归档' },
];

export function isConversationMuted(conv: Pick<ConversationSummary, 'notifyLevel'>): boolean {
  return conv.notifyLevel === 'none' || conv.notifyLevel === 'mentions';
}

export function filterConversations(
  conversations: readonly ConversationSummary[],
  membersByConv: Record<string, ConversationMemberItem[]>,
  filterTab: ConversationFilterTab,
  search: string
): ConversationSummary[] {
  const q = search.trim();
  const filtered = conversations.filter((conv) => {
    const isArchived = Boolean(conv.archivedAt);
    if (filterTab === 'archived') {
      if (!isArchived) return false;
    } else if (!q && isArchived) {
      return false;
    }

    if (filterTab === 'unread') {
      if (conv.unreadCount <= 0) return false;
      const level = conv.notifyLevel ?? 'all';
      if (level === 'none') return false;
      if (level === 'mentions' && !conv.hasUnreadMentionMe) return false;
    }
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

  return sortConversationsPinnedFirst(filtered);
}

export function ConversationAvatar({
  kind,
  title,
  seed,
  avatar,
  size = 'md',
}: {
  kind: ConversationKind;
  title: string;
  seed?: string;
  avatar?: UserAvatarSpec | null;
  size?: 'sm' | 'md';
}) {
  const dim = size === 'sm' ? 'size-8' : 'size-9';
  const iconCls = size === 'sm' ? 'size-4' : 'size-[18px]';
  if (kind === 'direct') {
    return (
      <UserAvatar
        avatar={avatar}
        displayName={title}
        seed={seed || title}
        size={size === 'sm' ? 'md' : 'lg'}
        toneClassName={getAvatarToneClass(seed || title)}
        decorative
      />
    );
  }
  const Icon =
    kind === 'project' ? FolderKanban : kind === 'department' ? Building2 : Users;
  return (
    <div
      className={cn(
        dim,
        'flex shrink-0 items-center justify-center rounded-lg',
        kind === 'project'
          ? 'bg-sky-100 text-sky-800 dark:bg-sky-900 dark:text-sky-200'
          : kind === 'department'
            ? 'bg-teal-100 text-teal-800 dark:bg-teal-900 dark:text-teal-200'
            : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900 dark:text-indigo-200'
      )}
    >
      <Icon className={iconCls} />
    </div>
  );
}

export interface ConversationSidebarControlsProps {
  collapsed: boolean;
  search: string;
  filterTab: ConversationFilterTab;
  unreadTotal?: number;
  onSearchChange: (val: string) => void;
  onFilterTabChange: (tab: ConversationFilterTab) => void;
  onCreateNew: () => void;
  onOpenGlobalSearch?: () => void;
  onOpenAssetsHub?: () => void;
  onOpenShortcuts?: () => void;
}

export function ConversationSidebarControls({
  collapsed,
  search,
  filterTab,
  unreadTotal = 0,
  onSearchChange,
  onFilterTabChange,
  onCreateNew,
  onOpenGlobalSearch,
  onOpenAssetsHub,
  onOpenShortcuts,
}: ConversationSidebarControlsProps) {
  return (
    <>
      <AppShellCollapsibleSection collapsed={collapsed}>
        <div className="flex items-center gap-1 px-3 pb-1.5 pt-2.5">
          <div className="min-w-0 flex-1">
            <SearchInput
              size="sm"
              value={search}
              onChange={onSearchChange}
              onClear={() => onSearchChange('')}
              placeholder="搜索会话或成员"
              aria-label="搜索会话或成员"
            />
          </div>
          {onOpenGlobalSearch ? (
            <IconButton
              size="xs"
              variant="ghost"
              aria-label="全局消息搜索 (⌘K)"
              tooltip="全局消息搜索 (⌘K)"
              onClick={onOpenGlobalSearch}
            >
              <Search className="size-4" />
            </IconButton>
          ) : null}
          {onOpenAssetsHub ? (
            <IconButton
              size="xs"
              variant="ghost"
              aria-label="文件、链接与任务聚合 (⌘⇧A)"
              tooltip="文件、链接与任务聚合 (⌘⇧A)"
              onClick={onOpenAssetsHub}
            >
              <Layers className="size-4" />
            </IconButton>
          ) : null}
          {onOpenShortcuts ? (
            <IconButton
              size="xs"
              variant="ghost"
              aria-label="快捷键速查 (⌘/)"
              tooltip="快捷键速查 (⌘/)"
              onClick={onOpenShortcuts}
            >
              <Keyboard className="size-4" />
            </IconButton>
          ) : null}
        </div>
        <nav aria-label="会话筛选" className="flex items-center gap-0.5 px-3 pb-2 pt-0.5">
          {FILTER_TABS.map((tab) => {
            const active = filterTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-ui-surface="custom-trigger"
                aria-pressed={active}
                onClick={() => onFilterTabChange(tab.id)}
                className={cn(
                  'flex-1 rounded-md py-1.5 text-caption font-medium transition-colors',
                  active
                    ? 'bg-background font-semibold text-primary dark:text-blue-200 shadow-soft'
                    : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'
                )}
              >
                {tab.id === 'unread' && unreadTotal > 0
                  ? `${tab.label} ${unreadTotal > 99 ? '99+' : unreadTotal}`
                  : tab.label}
              </button>
            );
          })}
        </nav>
      </AppShellCollapsibleSection>

      {collapsed ? (
        <div className="px-2.5 pt-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                data-ui-surface="custom-trigger"
                aria-label="发起聊天"
                onClick={onCreateNew}
                className="flex w-full items-center rounded-lg py-1.5 pl-1 pr-2 text-sidebar-foreground transition-colors hover:bg-muted"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted/80 text-foreground">
                  <SquarePen className="size-4" />
                </span>
              </button>
            </TooltipTrigger>
            <TooltipContent side="right">发起聊天</TooltipContent>
          </Tooltip>
        </div>
      ) : null}
    </>
  );
}

export interface ConversationSidebarListProps {
  conversations: ConversationSummary[];
  totalCount: number;
  search: string;
  activeConvId: string | null;
  draftPreviewsByConv: Record<string, string>;
  collapsed: boolean;
  onSelect: (id: string) => void;
}

export function ConversationSidebarList({
  conversations,
  totalCount,
  search,
  activeConvId,
  draftPreviewsByConv,
  collapsed,
  onSelect,
}: ConversationSidebarListProps) {
  if (conversations.length === 0) {
    if (collapsed) return null;
    return (
      <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
        <MessageSquare className="mb-2 size-7 text-muted-foreground/45" />
        <p className="text-supporting text-muted-foreground">
          {search.trim()
            ? '没有匹配的会话或成员'
            : totalCount === 0
              ? '暂无会话，点击右上角发起聊天'
              : '暂无符合条件的会话'}
        </p>
      </div>
    );
  }

  const pinnedList = conversations.filter((c) => Boolean(c.pinnedAt));
  const regularList = conversations.filter((c) => !c.pinnedAt);
  const showPartitionHeaders = !collapsed && pinnedList.length > 0 && regularList.length > 0;

  const renderRow = (conv: ConversationSummary) => {
    const selected = conv.id === activeConvId;
    const muted = isConversationMuted(conv);
    const quietBadge = muted && !conv.hasUnreadMentionMe;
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
      (conv.kind === 'project' && conv.projectId ? `项目 ${conv.projectId}` : '还没有消息');
    const unreadText = conv.unreadCount > 99 ? '99+' : String(conv.unreadCount);

    const row = (
      <button
        key={conv.id}
        type="button"
        data-ui-surface="custom-trigger"
        aria-current={selected ? 'true' : undefined}
        aria-label={
          collapsed
            ? conv.unreadCount > 0
              ? `${conv.title}（${conv.unreadCount} 条未读）`
              : conv.title
            : undefined
        }
        onClick={() => onSelect(conv.id)}
        className={cn(
          'relative flex w-full items-center overflow-hidden rounded-lg py-2 pl-1 pr-2 text-left transition-colors',
          selected
            ? 'bg-primary/12 text-foreground dark:bg-primary/22'
            : conv.pinnedAt
              ? 'bg-muted/35 text-foreground hover:bg-muted/75'
              : 'text-foreground hover:bg-muted/75'
        )}
      >
        <span className="relative shrink-0">
          <ConversationAvatar
            kind={conv.kind}
            title={conv.title}
            seed={conv.peerUserId ?? conv.id}
            avatar={conv.peerAvatar}
          />
          {collapsed && conv.unreadCount > 0 ? (
            <span
              aria-hidden="true"
              className={cn(
                'tabular pointer-events-none absolute -right-1 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-caption font-semibold leading-none ring-2 ring-sidebar',
                quietBadge
                  ? 'bg-muted-foreground/35 text-foreground'
                  : 'bg-primary text-primary-foreground'
              )}
            >
              {unreadText}
            </span>
          ) : null}
        </span>

        <span
          data-motion-opacity-confirm=""
          aria-hidden={collapsed || undefined}
          className={cn(
            'min-w-0 overflow-hidden transition-[opacity,max-width,transform] duration-(--motion-collapse-label) ease-(--motion-ease-label)',
            collapsed
              ? 'pointer-events-none max-w-0 -translate-x-1 opacity-0 delay-0'
              : 'max-w-[214px] flex-1 translate-x-0 pl-2.5 opacity-100 delay-[90ms]'
          )}
        >
          <span className="flex items-center justify-between gap-1.5">
            <span className="flex min-w-0 items-center gap-1">
              <span className="truncate text-control font-semibold">{conv.title}</span>
              {conv.pinnedAt ? (
                <Pin
                  aria-label="已置顶"
                  className="size-3 shrink-0 text-primary"
                />
              ) : null}
              {muted ? (
                <BellOff
                  aria-label="免打扰"
                  className="size-3 shrink-0 text-muted-foreground"
                />
              ) : null}
              {conv.archivedAt ? (
                <Archive
                  aria-label="已归档"
                  className="size-3 shrink-0 text-muted-foreground"
                />
              ) : null}
            </span>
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
          </span>
          <span className="mt-0.5 flex items-center justify-between gap-2">
            <span className="truncate text-supporting text-muted-foreground">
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
              {renderTextWithThemedEmojis(previewText, {
                keyPrefix: `conv-preview-${conv.id}`,
                size: 15,
              })}
            </span>
            {conv.unreadCount > 0 ? (
              <span
                className={cn(
                  'inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full px-1.5 text-caption font-semibold tabular',
                  quietBadge
                    ? 'bg-muted text-muted-foreground'
                    : 'bg-primary text-primary-foreground'
                )}
              >
                {unreadText}
              </span>
            ) : null}
          </span>
        </span>
      </button>
    );

    if (!collapsed) return row;
    return (
      <Tooltip key={conv.id}>
        <TooltipTrigger asChild>{row}</TooltipTrigger>
        <TooltipContent side="right" className="flex items-center gap-1.5">
          <span>{conv.title}</span>
          {conv.unreadCount > 0 ? (
            <span className="tabular rounded-full bg-accent px-1.5 py-0.5 text-caption font-medium leading-none text-accent-foreground">
              {unreadText}
            </span>
          ) : null}
        </TooltipContent>
      </Tooltip>
    );
  };

  if (!showPartitionHeaders) {
    return <div className="space-y-0.5">{conversations.map(renderRow)}</div>;
  }

  return (
    <div className="space-y-2">
      <div className="space-y-0.5">
        <div className="px-2 py-0.5 text-caption font-medium text-muted-foreground">置顶</div>
        {pinnedList.map(renderRow)}
      </div>
      <div className="space-y-0.5">
        <div className="px-2 py-0.5 text-caption font-medium text-muted-foreground">会话</div>
        {regularList.map(renderRow)}
      </div>
    </div>
  );
}
