import React from 'react';
import type { ConversationSummary } from '@swhi/system-contracts';
import { Avatar, AvatarFallback, cn, IconButton } from '@swhi/system-ui';
import { ChevronDown, FolderOpen, PanelLeft, Search } from '@swhi/system-ui/icons';
import type { ConversationMemberItem } from './api';
import { CONVERSATION_KIND_LABEL, getAvatarToneClass, getMonogram } from './chat-format';
import { ConversationAvatar } from './ConversationSidebar';
import type { RightPaneState } from './RightDetailPanel';

export interface MessageHeaderProps {
  conversation: ConversationSummary;
  members: ConversationMemberItem[];
  rightPane: RightPaneState;
  onOpenMobileSidebar: () => void;
  onTogglePane: (kind: 'members' | 'history' | 'files') => void;
}

export function MessageHeader({
  conversation,
  members,
  rightPane,
  onOpenMobileSidebar,
  onTogglePane,
}: MessageHeaderProps) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background px-4 sm:px-6 lg:px-8">
      <IconButton
        size="sm"
        variant="ghost"
        aria-label="打开会话列表"
        className="lg:hidden"
        onClick={onOpenMobileSidebar}
      >
        <PanelLeft className="size-5" />
      </IconButton>

      <button
        type="button"
        onClick={() => {
          if (conversation.kind !== 'direct') onTogglePane('members');
        }}
        className="flex min-w-0 max-w-[65%] items-center gap-3 rounded-xl py-1 pr-2 text-left transition-colors hover:text-primary"
      >
        <ConversationAvatar
          kind={conversation.kind}
          title={conversation.title}
          seed={conversation.peerUserId ?? conversation.id}
          size="sm"
        />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h2 className="truncate text-section-title font-semibold tracking-tight">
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

      <div className="flex-1" />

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
              : [{ userId: conversation.id, displayName: conversation.title }]
            ).map((m, idx) => (
              <Avatar
                key={m.userId}
                className={cn('size-7 border-2 border-background', idx > 0 && '-ml-2')}
              >
                <AvatarFallback
                  className={cn(
                    'text-caption font-semibold whitespace-nowrap',
                    getAvatarToneClass(m.userId || m.displayName)
                  )}
                >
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
    </header>
  );
}
