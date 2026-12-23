import React from 'react';
import type { ConversationKind, UserAvatarSpec } from '@swhi/system-contracts';
import { cn, UserAvatar, type BotAvatarInteractiveMode } from '@swhi/system-ui';
import { Building2, FolderKanban, Users } from '@swhi/system-ui/icons';
import { getAvatarToneClass } from './chat-format';

export function ConversationAvatar({
  kind,
  title,
  seed,
  avatar,
  size = 'md',
  interactive = 'static',
}: {
  kind: ConversationKind;
  title: string;
  seed?: string;
  avatar?: UserAvatarSpec | null;
  size?: 'sm' | 'md';
  interactive?: BotAvatarInteractiveMode;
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
        interactive={interactive}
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
          ? 'bg-info-soft text-info'
          : kind === 'department'
            ? 'bg-secondary text-secondary-foreground'
            : 'bg-primary/12 text-primary'
      )}
    >
      <Icon className={iconCls} />
    </div>
  );
}
