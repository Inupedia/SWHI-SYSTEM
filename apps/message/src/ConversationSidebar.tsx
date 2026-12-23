import React from 'react';
import type {
  ConversationSummary,
  UpdateConversationMemberSettingsInput,
  UserAvatarSpec,
} from '@swhi/system-contracts';
import {
  AnimatedList,
  AnimatedListItem,
  AppShellCollapsibleSection,
  Button,
  cn,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Empty,
  SearchInput,
  SegmentedControl,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@swhi/system-ui';
import { renderTextWithThemedEmojis } from '@swhi/system-ui/themed-emoji';
import {
  Archive,
  BellOff,
  ChevronRight,
  Pin,
  SquarePen,
} from '@swhi/system-ui/icons';
import type { ConversationMemberItem } from './api';
import {
  formatRelativeChatTime,
  matchesPinyinQuery,
  resolveConversationPeerAvatar,
  sortConversationsPinnedFirst,
} from './chat-format';
import { ConversationAvatar } from './ConversationAvatar';
import { ConversationContextMenu } from './ConversationSettingsDialog';

export type ConversationFilterTab = 'all' | 'unread';

export function isConversationMuted(conv: Pick<ConversationSummary, 'notifyLevel'>): boolean {
  return conv.notifyLevel === 'none' || conv.notifyLevel === 'mentions';
}

function matchesConversationSearch(
  conv: ConversationSummary,
  membersByConv: Record<string, ConversationMemberItem[]>,
  q: string
): boolean {
  if (!q) return true;
  const members = membersByConv[conv.id] ?? [];
  const memberBlob = members.map((m) => `${m.displayName} ${m.subtitle ?? ''}`).join(' ');
  const searchable = `${conv.title} ${conv.lastMessagePreview ?? ''} ${conv.projectId ?? ''} ${memberBlob}`;
  return matchesPinyinQuery(searchable, q);
}

export function filterConversations(
  conversations: readonly ConversationSummary[],
  membersByConv: Record<string, ConversationMemberItem[]>,
  filterTab: ConversationFilterTab,
  search: string
): ConversationSummary[] {
  const q = search.trim();
  const filtered = conversations.filter((conv) => {
    if (conv.archivedAt) return false;
    if (filterTab === 'unread') {
      if (conv.unreadCount <= 0) return false;
      const level = conv.notifyLevel ?? 'all';
      if (level === 'none') return false;
      if (level === 'mentions' && !conv.hasUnreadMentionMe) return false;
    }
    return matchesConversationSearch(conv, membersByConv, q);
  });

  return sortConversationsPinnedFirst(filtered);
}

export function filterArchivedConversations(
  conversations: readonly ConversationSummary[],
  membersByConv: Record<string, ConversationMemberItem[]>,
  search: string
): ConversationSummary[] {
  const q = search.trim();
  const filtered = conversations.filter(
    (conv) => Boolean(conv.archivedAt) && matchesConversationSearch(conv, membersByConv, q)
  );
  return sortConversationsPinnedFirst(filtered);
}

export interface ConversationSidebarControlsProps {
  collapsed: boolean;
  search: string;
  filterTab: ConversationFilterTab;
  unreadTotal?: number;
  onSearchChange: (val: string) => void;
  onFilterTabChange: (tab: ConversationFilterTab) => void;
  onCreateNew: () => void;
}

export function ConversationSidebarControls({
  collapsed,
  search,
  filterTab,
  unreadTotal = 0,
  onSearchChange,
  onFilterTabChange,
  onCreateNew,
}: ConversationSidebarControlsProps) {
  const unreadLabel =
    unreadTotal > 0 ? `未读 (${unreadTotal > 99 ? '99+' : unreadTotal})` : '未读';

  return (
    <>
      <AppShellCollapsibleSection collapsed={collapsed}>
        <div className="space-y-2 px-3 pb-2 pt-2.5">
          <SearchInput
            size="sm"
            value={search}
            onChange={onSearchChange}
            onClear={() => onSearchChange('')}
            placeholder="搜索会话或成员"
            aria-label="搜索会话或成员"
          />
          <SegmentedControl<ConversationFilterTab>
            size="xs"
            fullWidth
            ariaLabel="会话筛选"
            value={filterTab}
            onValueChange={onFilterTabChange}
            options={[
              { value: 'all', label: '全部' },
              { value: 'unread', label: unreadLabel },
            ]}
          />
        </div>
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
  archivedConversations?: ConversationSummary[];
  archivedOpen?: boolean;
  onArchivedOpenChange?: (open: boolean) => void;
  totalCount: number;
  filterTab?: ConversationFilterTab;
  search: string;
  activeConvId: string | null;
  draftPreviewsByConv: Record<string, string>;
  avatarByUserId?: Readonly<Record<string, UserAvatarSpec | null>>;
  membersByConv?: Readonly<Record<string, readonly ConversationMemberItem[]>>;
  currentUserId?: string | null;
  collapsed: boolean;
  onSelect: (id: string) => void;
  onCreateNew?: () => void;
  onUpdateSettings?: (
    conversationId: string,
    patch: UpdateConversationMemberSettingsInput
  ) => Promise<void> | void;
  onOpenSettings?: (conversationId: string) => void;
}

export function ConversationSidebarList({
  conversations,
  archivedConversations = [],
  archivedOpen = false,
  onArchivedOpenChange,
  totalCount,
  filterTab = 'all',
  search,
  activeConvId,
  draftPreviewsByConv,
  avatarByUserId,
  membersByConv,
  currentUserId,
  collapsed,
  onSelect,
  onCreateNew,
  onUpdateSettings,
  onOpenSettings,
}: ConversationSidebarListProps) {
  const hydratedRef = React.useRef(false);
  React.useEffect(() => {
    if (conversations.length > 0) hydratedRef.current = true;
  }, [conversations.length]);

  const hasSearch = search.trim().length > 0;
  const showArchivedSection =
    !collapsed && filterTab === 'all' && archivedConversations.length > 0;
  const effectiveArchivedOpen = hasSearch ? true : archivedOpen;

  if (conversations.length === 0 && !showArchivedSection) {
    if (collapsed) return null;
    if (hasSearch) {
      return (
        <Empty
          className="px-3 py-10"
          title="没有匹配的会话"
          detail="试试其他名称或成员拼音首字母"
        />
      );
    }
    if (totalCount === 0) {
      return (
        <Empty
          className="px-3 py-10"
          title="还没有会话"
          detail="发起私聊或群聊，按 ⌘K 可快速检索"
          action={
            onCreateNew ? (
              <Button size="xs" onClick={onCreateNew}>
                <SquarePen className="mr-1.5 size-3.5" />
                发起聊天
              </Button>
            ) : undefined
          }
        />
      );
    }
    return (
      <Empty
        className="px-3 py-10"
        title={filterTab === 'unread' ? '没有未读消息' : '暂无会话'}
        detail={filterTab === 'unread' ? '所有会话均已读完' : undefined}
      />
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
            : 'text-foreground hover:bg-muted/75'
        )}
      >
        <span className="relative shrink-0">
          <ConversationAvatar
            kind={conv.kind}
            title={conv.title}
            seed={conv.peerUserId ?? conv.id}
            avatar={resolveConversationPeerAvatar(
              conv,
              avatarByUserId,
              membersByConv,
              currentUserId
            )}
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
              {conv.pinnedAt && !showPartitionHeaders ? (
                <Pin aria-label="已置顶" className="size-3 shrink-0 text-primary" />
              ) : null}
              {muted ? (
                <BellOff
                  aria-label="免打扰"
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
                    draftText ? 'text-warning' : 'text-primary'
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
                  'inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-caption font-semibold leading-none tabular',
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

    if (!collapsed) {
      return (
        <AnimatedListItem
          key={conv.id}
          layout="position"
          origin="top-center"
          animateEnter={hydratedRef.current}
          animateExit={false}
        >
          <ConversationContextMenu
            conversation={conv}
            onUpdateSettings={onUpdateSettings}
            onOpenSettings={onOpenSettings}
          >
            {row}
          </ConversationContextMenu>
        </AnimatedListItem>
      );
    }
    return (
      <AnimatedListItem
        key={conv.id}
        layout={false}
        origin="top-center"
        animateEnter={hydratedRef.current}
        animateExit={false}
      >
        <Tooltip>
          <ConversationContextMenu
            conversation={conv}
            onUpdateSettings={onUpdateSettings}
            onOpenSettings={onOpenSettings}
          >
            <TooltipTrigger asChild>{row}</TooltipTrigger>
          </ConversationContextMenu>
          <TooltipContent side="right" className="flex items-center gap-1.5">
            <span>{conv.title}</span>
            {conv.unreadCount > 0 ? (
              <span className="tabular rounded-full bg-accent px-1.5 py-0.5 text-caption font-medium leading-none text-accent-foreground">
                {unreadText}
              </span>
            ) : null}
          </TooltipContent>
        </Tooltip>
      </AnimatedListItem>
    );
  };

  const mainSection = showPartitionHeaders ? (
    <div className="space-y-2.5">
      <div className="space-y-0.5">
        <div className="px-2 py-0.5 text-caption font-medium text-muted-foreground">置顶</div>
        <AnimatedList presence={false} className="space-y-0.5">{pinnedList.map(renderRow)}</AnimatedList>
      </div>
      <div className="space-y-0.5">
        <div className="px-2 py-0.5 text-caption font-medium text-muted-foreground">最近</div>
        <AnimatedList presence={false} className="space-y-0.5">{regularList.map(renderRow)}</AnimatedList>
      </div>
    </div>
  ) : (
    <AnimatedList presence={false} className="space-y-0.5">{conversations.map(renderRow)}</AnimatedList>
  );

  return (
    <div className="space-y-3">
      {conversations.length > 0 ? mainSection : null}
      {showArchivedSection ? (
        <Collapsible open={effectiveArchivedOpen} onOpenChange={onArchivedOpenChange}>
          <CollapsibleTrigger asChild>
            <button
              type="button"
              data-ui-surface="custom-trigger"
              data-testid="archived-conversations-toggle"
              className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-caption font-medium text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
            >
              <span className="inline-flex items-center gap-1.5">
                <Archive className="size-3.5" aria-hidden="true" />
                <span>已归档</span>
                <span className="tabular opacity-75">({archivedConversations.length})</span>
              </span>
              <ChevronRight
                aria-hidden="true"
                className={cn(
                  'size-3.5 transition-transform',
                  effectiveArchivedOpen && 'rotate-90'
                )}
              />
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-0.5 space-y-0.5">
            {archivedConversations.map(renderRow)}
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </div>
  );
}
