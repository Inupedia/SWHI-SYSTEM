import React from 'react';
import { MENTION_ALL_USER_ID, type BusinessResourceRef } from '@swhi/system-contracts';
import { cn } from '@swhi/system-ui';
import {
  AppWindow,
  ArrowUpRight,
  Bot,
  Briefcase,
  CheckSquare,
  FileText,
  Layers,
  MessageSquare,
  Users,
} from '@swhi/system-ui/icons';
import { formatResourceLabel, getAvatarToneClass, getMonogram } from './chat-format';
import {
  getResourceIconWellClass,
  getResourceTokenClassName,
  resolveResourceVisualKind,
} from './resource-token-styles';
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
  const kind = resolveResourceVisualKind(resource, currentUserId);
  const label = formatResourceLabel(resource);
  const iconWell = getResourceIconWellClass(kind);

  const chip = (
    <button
      type="button"
      data-ui-surface="custom-trigger"
      data-resource-kind={kind}
      onClick={(e) => {
        e.stopPropagation();
        if (!isAll) onClick?.(resource, e.currentTarget);
      }}
      className={cn(
        'mx-0.5 inline-flex max-w-full items-center gap-1 align-baseline text-control font-medium leading-snug transition-[box-shadow,background-color]',
        !isAll &&
          'hover:ring-1 hover:ring-current/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        getResourceTokenClassName(kind, { inOwnBubble })
      )}
    >
      {isAll ? (
        <Users className="size-3.5 shrink-0" />
      ) : isUser ? (
        <span
          className={cn(
            'inline-flex size-4 shrink-0 items-center justify-center rounded-full text-caption font-semibold leading-none whitespace-nowrap',
            kind === 'mention-self'
              ? 'bg-amber-500/25 text-amber-900 dark:text-amber-100'
              : getAvatarToneClass(resource.id || resource.label || '')
          )}
        >
          {getMonogram(resource.label || resource.id)}
        </span>
      ) : kind === 'mention-agent' ? (
        <span className={iconWell} aria-hidden="true">
          <Bot className="size-2.5" />
        </span>
      ) : kind === 'task' ? (
        <CheckSquare className={cn('size-3.5 shrink-0', iconWell)} />
      ) : kind === 'project' ? (
        <span className={iconWell} aria-hidden="true">
          <Briefcase className="size-2.5" />
        </span>
      ) : kind === 'app' ? (
        <span className={iconWell} aria-hidden="true">
          <AppWindow className="size-2.5" />
        </span>
      ) : kind === 'file' ? (
        <FileText className={cn('size-3.5 shrink-0', iconWell)} />
      ) : kind === 'message' ? (
        <MessageSquare className={cn('size-3.5 shrink-0', iconWell)} />
      ) : (
        <Layers className={cn('size-3.5 shrink-0', iconWell)} />
      )}
      <span className="truncate">{label}</span>
      {kind === 'app' && <ArrowUpRight className="size-3 shrink-0 opacity-55" aria-hidden="true" />}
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
