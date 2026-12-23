import React from 'react';
import type { UserAvatarSpec } from '@swhi/system-contracts';
import {
  Badge,
  Button,
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
  UserAvatar,
} from '@swhi/system-ui';
import { AtSign, Building2, Crown, MessageCircle } from '@swhi/system-ui/icons';
import { getAvatarToneClass } from './chat-format';
import { parseMemberProfileMeta } from './user-profile-meta';

export interface UserProfileHoverCardProps {
  userId: string;
  displayName: string;
  avatar?: UserAvatarSpec | null;
  subtitle?: string | null;
  departmentName?: string | null;
  departmentPath?: string | null;
  username?: string | null;
  role?: 'owner' | 'member';
  isCurrentUser?: boolean;
  /** Read-only mode for @ candidate rows: displays full profile without focus-stealing buttons. */
  readOnly?: boolean;
  side?: 'top' | 'right' | 'bottom' | 'left';
  align?: 'start' | 'center' | 'end';
  open?: boolean;
  onDirectMessage?: (user: { id: string; label: string }) => void;
  onMention?: (user: { id: string; label: string }) => void;
  children: React.ReactElement;
}

export function UserProfileHoverCard({
  userId,
  displayName,
  avatar,
  subtitle,
  departmentName,
  departmentPath,
  username,
  role,
  isCurrentUser = false,
  readOnly = false,
  side = 'top',
  align = 'start',
  open,
  onDirectMessage,
  onMention,
  children,
}: UserProfileHoverCardProps) {
  const { fullDeptPath, username: resolvedUsername } = parseMemberProfileMeta({
    subtitle,
    departmentName,
    departmentPath,
    username,
  });

  const showActions = !readOnly && !isCurrentUser && Boolean(onDirectMessage || onMention);

  return (
    <HoverCard openDelay={250} closeDelay={120} {...(open !== undefined ? { open } : {})}>
      <HoverCardTrigger asChild>{children}</HoverCardTrigger>
      <HoverCardContent
        side={side}
        align={align}
        sideOffset={8}
        data-bot-zone=""
        data-testid={`user-profile-hover-card-${userId}`}
        onMouseDown={readOnly ? (e) => e.preventDefault() : undefined}
        className="w-68 p-3.5"
      >
        <div className="flex items-start gap-3">
          <UserAvatar
            avatar={avatar}
            displayName={displayName}
            seed={userId || displayName}
            size="xl"
            interactive="hover"
            toneClassName={getAvatarToneClass(userId || displayName)}
            className="shrink-0"
            decorative
          />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="text-control font-semibold text-foreground [overflow-wrap:anywhere]">
                {displayName}
              </p>
              {isCurrentUser ? (
                <Badge variant="outline" className="shrink-0 px-1.5 py-0 text-caption">
                  我
                </Badge>
              ) : null}
              {role === 'owner' ? (
                <Badge variant="secondary" className="shrink-0 gap-0.5 px-1.5 py-0 text-caption">
                  <Crown className="size-3 text-amber-500" />
                  群主
                </Badge>
              ) : null}
            </div>
            {resolvedUsername ? (
              <p className="font-mono text-caption text-muted-foreground [overflow-wrap:anywhere]">
                @{resolvedUsername}
              </p>
            ) : null}
          </div>
        </div>

        <div className="mt-2.5 flex items-start gap-2 rounded-md bg-muted/55 px-2.5 py-2 text-supporting text-muted-foreground">
          <Building2 className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
          <span className="text-foreground/90 [overflow-wrap:anywhere]">
            {fullDeptPath || (isCurrentUser ? '当前登录账号' : '会话协作成员')}
          </span>
        </div>

        {showActions ? (
          <div className="mt-3 flex items-center gap-2 border-t border-border/70 pt-2.5">
            {onDirectMessage ? (
              <Button
                type="button"
                size="xs"
                variant="secondary"
                className="flex-1"
                onClick={(e) => {
                  e.stopPropagation();
                  onDirectMessage({ id: userId, label: displayName });
                }}
              >
                <MessageCircle className="mr-1 size-3.5" />
                发私信
              </Button>
            ) : null}
            {onMention ? (
              <Button
                type="button"
                size="xs"
                variant="outline"
                className="flex-1"
                onClick={(e) => {
                  e.stopPropagation();
                  onMention({ id: userId, label: displayName });
                }}
              >
                <AtSign className="mr-1 size-3.5" />
                @TA
              </Button>
            ) : null}
          </div>
        ) : null}
      </HoverCardContent>
    </HoverCard>
  );
}
