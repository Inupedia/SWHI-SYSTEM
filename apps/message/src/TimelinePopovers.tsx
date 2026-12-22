import React from 'react';
import type { UserAvatarSpec } from '@swhi/system-contracts';
import { UserAvatar } from '@swhi/system-ui';
import {
  AtSign,
  CheckSquare,
  Copy,
  Forward,
  ListChecks,
  MessageCircle,
  Pencil,
  Reply,
  RotateCcw,
} from '@swhi/system-ui/icons';
import { getAvatarToneClass, isMessageEditable } from './chat-format';
import type { DisplayMessageItem } from './MessageTimeline';
import { computeFloatingCoords, type ActiveMessagePopover } from './popover-types';

export interface TimelinePopoversProps {
  activePopover: ActiveMessagePopover;
  menuMsg: DisplayMessageItem | null;
  currentUserId: string | null;
  avatarByUserId?: Record<string, UserAvatarSpec | null>;
  onSetPopover: (next: ActiveMessagePopover) => void;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onReply: (msg: DisplayMessageItem) => void;
  onCopyMessage?: (msg: DisplayMessageItem) => void;
  onEditMessage?: (msg: DisplayMessageItem) => void;
  onForwardMessage?: (msg: DisplayMessageItem) => void;
  onEnterSelectionMode?: (initialMsgId: string) => void;
  onConvertToTask: (msg: DisplayMessageItem) => void;
  onOpenTask: (taskId: string, sourceMessageId?: string) => void;
  onRecallMessage?: (msg: DisplayMessageItem) => void;
  onDirectMessageUser: (user: { id: string; label: string }) => void;
  onMentionUser: (user: { id: string; label: string }) => void;
}

export function TimelinePopovers({
  activePopover,
  menuMsg,
  currentUserId,
  avatarByUserId,
  onSetPopover,
  onToggleReaction,
  onReply,
  onCopyMessage,
  onEditMessage,
  onForwardMessage,
  onEnterSelectionMode,
  onConvertToTask,
  onOpenTask,
  onRecallMessage,
  onDirectMessageUser,
  onMentionUser,
}: TimelinePopoversProps) {
  const menuPopover = activePopover?.kind === 'messageMenu' ? activePopover : null;
  const canEdit = Boolean(menuMsg && onEditMessage && isMessageEditable(menuMsg, currentUserId));
  const canRecall = Boolean(
    menuMsg &&
      onRecallMessage &&
      currentUserId &&
      menuMsg.senderUserId === currentUserId &&
      !menuMsg.recalledAt &&
      (menuMsg.senderKind ?? 'user') === 'user'
  );
  const canForward = Boolean(menuMsg && !menuMsg.recalledAt);

  const estimatedMenuHeight =
    180 + (canEdit ? 36 : 0) + (canRecall ? 36 : 0) + (canForward ? 72 : 0);
  const menuPos =
    menuPopover && menuMsg
      ? computeFloatingCoords(menuPopover.anchor, 188, estimatedMenuHeight, { align: 'right' })
      : null;

  const contactPopover = activePopover?.kind === 'contactCard' ? activePopover : null;
  const contactPos = contactPopover
    ? computeFloatingCoords(
        contactPopover.anchor,
        248,
        contactPopover.user.id === currentUserId ? 88 : 176,
        { align: 'left' }
      )
    : null;

  return (
    <>
      {menuPopover && menuMsg && menuPos ? (
        <div
          data-message-popover="messageMenu"
          role="menu"
          style={{ position: 'fixed', left: menuPos.left, top: menuPos.top }}
          onClick={(e) => e.stopPropagation()}
          className="msg-anim-rise z-50 w-47 rounded-2xl border border-border bg-popover/95 p-1.5 shadow-float backdrop-blur-xl"
        >
          <div className="flex items-center justify-around px-1 pb-1">
            {['👍', '👌', '✅', '🎉'].map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => {
                  onToggleReaction(menuMsg.id, em);
                  onSetPopover(null);
                }}
                className="flex size-8 items-center justify-center rounded-lg text-body transition-colors hover:bg-muted"
              >
                {em}
              </button>
            ))}
          </div>
          <div className="my-1 h-px bg-border" />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onSetPopover(null);
              onReply(menuMsg);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-supporting text-foreground hover:bg-muted"
          >
            <Reply className="size-4 text-muted-foreground" />
            <span>回复消息</span>
          </button>

          {onCopyMessage && !menuMsg.recalledAt ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onSetPopover(null);
                onCopyMessage(menuMsg);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-supporting text-foreground hover:bg-muted"
            >
              <Copy className="size-4 text-muted-foreground" />
              <span>复制内容</span>
            </button>
          ) : null}

          {canEdit ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onSetPopover(null);
                onEditMessage?.(menuMsg);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-supporting text-foreground hover:bg-muted"
            >
              <Pencil className="size-4 text-muted-foreground" />
              <span>编辑消息</span>
            </button>
          ) : null}

          {canForward && onForwardMessage ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onSetPopover(null);
                onForwardMessage(menuMsg);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-supporting text-foreground hover:bg-muted"
            >
              <Forward className="size-4 text-muted-foreground" />
              <span>转发消息</span>
            </button>
          ) : null}

          {canForward && onEnterSelectionMode ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onSetPopover(null);
                onEnterSelectionMode(menuMsg.id);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-supporting text-foreground hover:bg-muted"
            >
              <ListChecks className="size-4 text-muted-foreground" />
              <span>多选转发</span>
            </button>
          ) : null}

          {menuMsg.linkedTaskId ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onSetPopover(null);
                onOpenTask(menuMsg.linkedTaskId!, menuMsg.id);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-supporting text-foreground hover:bg-muted"
            >
              <CheckSquare className="size-4 text-violet-600 dark:text-violet-300" />
              <span>查看任务</span>
            </button>
          ) : !menuMsg.recalledAt ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onSetPopover(null);
                onConvertToTask(menuMsg);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-supporting text-foreground hover:bg-muted"
            >
              <CheckSquare className="size-4 text-muted-foreground" />
              <span>转为任务</span>
            </button>
          ) : null}

          {canRecall ? (
            <>
              <div className="my-1 h-px bg-border" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onSetPopover(null);
                  onRecallMessage?.(menuMsg);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-supporting text-destructive hover:bg-muted"
              >
                <RotateCcw className="size-4" />
                <span>撤回消息</span>
              </button>
            </>
          ) : null}
        </div>
      ) : null}

      {contactPopover && contactPos ? (
        <div
          data-message-popover="contactCard"
          role="dialog"
          aria-label={contactPopover.user.label}
          style={{ position: 'fixed', left: contactPos.left, top: contactPos.top }}
          onClick={(e) => e.stopPropagation()}
          className="msg-anim-rise z-50 w-62 rounded-2xl border border-border bg-popover/95 p-2 shadow-float backdrop-blur-xl"
        >
          <div className="flex items-center gap-3 px-2 py-2">
            <UserAvatar
              avatar={avatarByUserId?.[contactPopover.user.id]}
              displayName={contactPopover.user.label}
              seed={contactPopover.user.id || contactPopover.user.label}
              size="lg"
              toneClassName={getAvatarToneClass(contactPopover.user.id || contactPopover.user.label)}
              className="size-10"
              decorative
            />
            <div className="min-w-0">
              <p className="truncate text-control font-semibold text-foreground">
                {contactPopover.user.label}
              </p>
              <p className="truncate text-caption text-muted-foreground">
                {contactPopover.user.subtitle ||
                  (contactPopover.user.id === currentUserId ? '当前登录账号' : '会话协作成员')}
              </p>
            </div>
          </div>
          {contactPopover.user.id !== currentUserId ? (
            <>
              <div className="my-1 h-px bg-border" />
              <button
                type="button"
                onClick={() => {
                  onDirectMessageUser(contactPopover.user);
                  onSetPopover(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-supporting text-foreground hover:bg-muted"
              >
                <MessageCircle className="size-4 text-muted-foreground" />
                <span>发消息</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onMentionUser(contactPopover.user);
                  onSetPopover(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-supporting text-foreground hover:bg-muted"
              >
                <AtSign className="size-4 text-muted-foreground" />
                <span>在此提及</span>
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
