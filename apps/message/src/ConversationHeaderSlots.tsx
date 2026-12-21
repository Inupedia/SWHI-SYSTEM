import React from 'react';
import type { ConversationSummary, UserAvatarSpec } from '@swhi/system-contracts';
import { cn, IconButton, UserAvatar } from '@swhi/system-ui';
import { ChevronDown, FolderOpen, Search } from '@swhi/system-ui/icons';
import type { ConversationMemberItem } from './api';
import { CONVERSATION_KIND_LABEL, getAvatarToneClass } from './chat-format';
import { ConversationAvatar } from './ConversationSidebar';
import type { RightPaneState } from './RightDetailPanel';

export function ConversationHeaderBreadcrumb({
  conversation,
  onOpenMembers,
}: {
  conversation: ConversationSummary;
  onOpenMembers: () => void;
}) {
  return (
    <button
      type="button"
      onClick={() => {
        if (conversation.kind !== 'direct') onOpenMembers();
      }}
      className="flex min-w-0 items-center gap-2.5 rounded-xl py-0.5 pr-2 text-left transition-colors hover:text-primary"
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
  onTogglePane: (kind: 'members' | 'history' | 'files') => void;
}) {
  return (
    <>
      {conversation.kind !== 'direct' ? (
        <>
          <button
            type="button"
            aria-label="查看群成员"
            title="查看群成员"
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
          <span className="mx-0.5 hidden h-4 w-px bg-border sm:block" aria-hidden="true" />
        </>
      ) : null}
      <IconButton
        size="sm"
        variant={rightPane?.kind === 'history' ? 'secondary' : 'ghost'}
        aria-label="搜索聊天记录"
        title="搜索聊天记录"
        onClick={() => onTogglePane('history')}
      >
        <Search className="size-[19px]" />
      </IconButton>
      <IconButton
        size="sm"
        variant={rightPane?.kind === 'files' ? 'secondary' : 'ghost'}
        aria-label="会话文件"
        title="会话文件"
        onClick={() => onTogglePane('files')}
      >
        <FolderOpen className="size-[19px]" />
      </IconButton>
    </>
  );
}
