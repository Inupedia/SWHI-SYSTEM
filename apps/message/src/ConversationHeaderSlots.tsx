import React, { useState } from 'react';
import type { ConversationSummary, UserAvatarSpec } from '@swhi/system-contracts';
import {
  Button,
  cn,
  IconButton,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  UserAvatar,
} from '@swhi/system-ui';
import {
  BellOff,
  Bot,
  ChevronDown,
  FolderOpen,
  Megaphone,
  Pin,
  Search,
  SlidersHorizontal,
} from '@swhi/system-ui/icons';
import type { ConversationMemberItem } from './api';
import { CONVERSATION_KIND_LABEL, getAvatarToneClass } from './chat-format';
import { ConversationAvatar, isConversationMuted } from './ConversationSidebar';
import type { RightPaneState } from './RightDetailPanel';

export function ConversationHeaderBreadcrumb({
  conversation,
  onOpenMembers,
}: {
  conversation: ConversationSummary;
  onOpenMembers: () => void;
}) {
  const muted = isConversationMuted(conversation);

  return (
    <button
      type="button"
      data-ui-surface="custom-trigger"
      onClick={() => {
        if (conversation.kind !== 'direct') onOpenMembers();
      }}
      className="flex min-w-0 items-center gap-2.5 rounded-lg py-0.5 pr-2 text-left transition-colors hover:text-primary"
    >
      <ConversationAvatar
        kind={conversation.kind}
        title={conversation.title}
        seed={conversation.peerUserId ?? conversation.id}
        avatar={conversation.peerAvatar}
        size="sm"
      />
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <h2 className="truncate text-section-title font-semibold tracking-tight text-foreground">
            {conversation.title}
          </h2>
          {conversation.pinnedAt ? (
            <Pin className="size-3.5 shrink-0 text-primary" aria-label="已置顶" />
          ) : null}
          {muted ? (
            <BellOff className="size-3.5 shrink-0 text-muted-foreground" aria-label="免打扰" />
          ) : null}
          {conversation.kind !== 'direct' ? (
            <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
          ) : null}
        </div>
        <p className="truncate text-caption text-muted-foreground">
          {conversation.kind === 'direct'
            ? '单聊会话'
            : `${conversation.memberCount} 位成员 · ${CONVERSATION_KIND_LABEL[conversation.kind]}${conversation.projectId ? ` · ${conversation.projectId}` : ''}`}
        </p>
      </div>
    </button>
  );
}

export function ConversationHeaderActions({
  conversation,
  members,
  avatarByUserId,
  rightPane,
  onTogglePane,
}: {
  conversation: ConversationSummary;
  members: ConversationMemberItem[];
  avatarByUserId?: Record<string, UserAvatarSpec | null>;
  rightPane: RightPaneState;
  onTogglePane: (kind: 'members' | 'history' | 'files' | 'settings' | 'agents') => void;
}) {
  return (
    <>
      {conversation.kind !== 'direct' ? (
        <>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                data-ui-surface="custom-trigger"
                aria-label="查看群成员"
                onClick={() => onTogglePane('members')}
                className="hidden items-center rounded-full px-1.5 py-1 transition-colors hover:bg-muted sm:inline-flex"
              >
                {(members.length > 0
                  ? members.slice(0, 3)
                  : [{ userId: conversation.id, displayName: conversation.title, avatar: undefined }]
                ).map((m, idx) => (
                  <UserAvatar
                    key={m.userId}
                    avatar={avatarByUserId?.[m.userId] ?? m.avatar}
                    displayName={m.displayName}
                    seed={m.userId || m.displayName}
                    size="sm"
                    toneClassName={getAvatarToneClass(m.userId || m.displayName)}
                    decorative
                    className={cn('ring-2 ring-background', idx > 0 && '-ml-2')}
                  />
                ))}
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom">查看群成员</TooltipContent>
          </Tooltip>
          <span className="mx-0.5 hidden h-4 w-px bg-border sm:block" aria-hidden="true" />
        </>
      ) : null}
      <IconButton
        size="sm"
        variant={rightPane?.kind === 'history' ? 'secondary' : 'ghost'}
        aria-label="搜索聊天记录"
        tooltip="搜索聊天记录"
        onClick={() => onTogglePane('history')}
      >
        <Search className="size-[19px]" />
      </IconButton>
      <IconButton
        size="sm"
        variant={rightPane?.kind === 'files' ? 'secondary' : 'ghost'}
        aria-label="会话文件"
        tooltip="会话文件"
        onClick={() => onTogglePane('files')}
      >
        <FolderOpen className="size-[19px]" />
      </IconButton>
      <IconButton
        size="sm"
        variant={rightPane?.kind === 'agents' ? 'secondary' : 'ghost'}
        aria-label="智能体面板"
        tooltip="智能体（即将开放）"
        onClick={() => onTogglePane('agents')}
      >
        <Bot className="size-[19px]" />
      </IconButton>
      <IconButton
        size="sm"
        variant={rightPane?.kind === 'settings' ? 'secondary' : 'ghost'}
        aria-label="会话设置"
        tooltip="会话设置"
        onClick={() => onTogglePane('settings')}
      >
        <SlidersHorizontal className="size-[19px]" />
      </IconButton>
    </>
  );
}

export function ConversationAnnouncementBanner({
  announcement,
  isOwner,
  onEditAnnouncement,
}: {
  announcement: string;
  isOwner: boolean;
  onEditAnnouncement: () => void;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      data-testid="conversation-announcement-banner"
      className="border-b border-border/80 bg-muted/45 px-4 py-2 sm:px-6 lg:px-8"
    >
      <div className="mx-auto flex max-w-[1020px] items-start justify-between gap-3">
        <button
          type="button"
          data-ui-surface="custom-trigger"
          onClick={() => setExpanded((v) => !v)}
          className="flex min-w-0 flex-1 items-start gap-2 text-left"
        >
          <Megaphone className="mt-0.5 size-4 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <span className="mr-1.5 text-caption font-semibold text-primary">群公告</span>
            <span
              className={cn(
                'text-supporting text-foreground [overflow-wrap:anywhere]',
                !expanded && 'line-clamp-1'
              )}
            >
              {announcement}
            </span>
          </div>
        </button>
        {isOwner ? (
          <Button size="xs" variant="ghost" onClick={onEditAnnouncement} className="shrink-0">
            管理
          </Button>
        ) : null}
      </div>
    </div>
  );
}
