import React from 'react';
import { MENTION_ALL_USER_ID, type BusinessResourceRef } from '@swhi/system-contracts';
import { cn } from '@swhi/system-ui';
import { CheckSquare, FileText, FolderKanban, MessageSquare, Users } from '@swhi/system-ui/icons';
import { formatResourceLabel, getAvatarToneClass, getMonogram } from './chat-format';
import { UserProfileHoverCard } from './UserProfileHoverCard';
import type { UserProfileLookupItem } from './user-profile-meta';

export interface InlineResourceTokenProps {
  resource: BusinessResourceRef;
  currentUserId: string | null;
  inOwnBubble?: boolean;
  userMeta?: UserProfileLookupItem;
  onDirectMessageUser?: (user: { id: string; label: string }) => void;
  onMentionUser?: (user: { id: string; label: string }) => void;
  onClick?: (resource: BusinessResourceRef, anchorEl: HTMLElement) => void;
}

export function InlineResourceToken({
  resource,
  currentUserId,
  inOwnBubble = false,
  userMeta,
  onDirectMessageUser,
  onMentionUser,
  onClick,
}: InlineResourceTokenProps) {
  const isUser = resource.type === 'user';
  const isAll = isUser && resource.id === MENTION_ALL_USER_ID;
  const isMe = isUser && (isAll || Boolean(currentUserId && resource.id === currentUserId));
  const isTask = resource.type === 'task';
  const isFile =
    resource.type === 'file' || resource.type === 'drawing' || resource.type === 'submission';
  const isMessage = resource.type === 'message' || resource.type === 'conversation';
  const label = formatResourceLabel(resource);

  const toneClass = isMe
    ? 'bg-amber-500/18 text-amber-800 dark:bg-amber-500/25 dark:text-amber-200'
    : isTask
      ? 'bg-violet-500/14 text-violet-700 dark:bg-violet-500/25 dark:text-violet-200'
      : inOwnBubble
        ? 'bg-background text-primary dark:text-blue-200 shadow-soft'
        : 'bg-primary/12 text-primary dark:text-blue-200 dark:bg-primary/25';

  const chip = (
    <button
      type="button"
      data-ui-surface="custom-trigger"
      onClick={(e) => {
        e.stopPropagation();
        if (!isAll) onClick?.(resource, e.currentTarget);
      }}
      className={cn(
        'mx-0.5 inline-flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 align-baseline text-control font-medium leading-snug transition-shadow',
        !isAll &&
          'hover:ring-1 hover:ring-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        toneClass
      )}
    >
      {isAll ? (
        <Users className="size-3.5 shrink-0" />
      ) : isUser ? (
        <span
          className={cn(
            'inline-flex size-4 shrink-0 items-center justify-center rounded-full text-caption font-semibold leading-none whitespace-nowrap',
            isMe
              ? 'bg-amber-500/25 text-amber-900 dark:text-amber-100'
              : getAvatarToneClass(resource.id || resource.label || '')
          )}
        >
          {getMonogram(resource.label || resource.id)}
        </span>
      ) : isTask ? (
        <CheckSquare className="size-3.5 shrink-0" />
      ) : isFile ? (
        <FileText className="size-3.5 shrink-0" />
      ) : isMessage ? (
        <MessageSquare className="size-3.5 shrink-0" />
      ) : (
        <FolderKanban className="size-3.5 shrink-0" />
      )}
      <span className="truncate">{label}</span>
    </button>
  );

  if (isUser && !isAll) {
    const displayName = userMeta?.displayName || resource.label || resource.id;
    return (
      <UserProfileHoverCard
        userId={resource.id}
        displayName={displayName}
        avatar={userMeta?.avatar}
        subtitle={userMeta?.subtitle}
        departmentName={userMeta?.departmentName}
        departmentPath={userMeta?.departmentPath}
        username={userMeta?.username}
        role={userMeta?.role}
        isCurrentUser={Boolean(currentUserId && resource.id === currentUserId)}
        onDirectMessage={onDirectMessageUser}
        onMention={onMentionUser}
      >
        {chip}
      </UserProfileHoverCard>
    );
  }

  return chip;
}
