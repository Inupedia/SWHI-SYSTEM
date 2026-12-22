import React from 'react';
import type { ConversationKind, UserAvatarSpec } from '@swhi/system-contracts';
import { ScrollArea, UserAvatar } from '@swhi/system-ui';
import {
  AtSign,
  CheckCheck,
  CheckSquare,
  Circle,
  Copy,
  Forward,
  ListChecks,
  MessageCircle,
  Pencil,
  Reply,
  RotateCcw,
} from '@swhi/system-ui/icons';
import type { ConversationMemberItem } from './api';
import { getAvatarToneClass, isMessageEditable } from './chat-format';
import type { DisplayMessageItem } from './MessageTimeline';
import { computeFloatingCoords, type ActiveMessagePopover } from './popover-types';
import { computeMessageReadReceipt } from './useRealtimePresence';

export interface TimelinePopoversProps {
  activePopover: ActiveMessagePopover;
  menuMsg: DisplayMessageItem | null;
  receiptMsg?: DisplayMessageItem | null;
  conversationKind?: ConversationKind;
  members?: readonly ConversationMemberItem[];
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
  receiptMsg,
  conversationKind,
  members = [],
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

  const receiptPopover = activePopover?.kind === 'readReceipts' ? activePopover : null;
  const receiptSummary =
    receiptPopover && receiptMsg
      ? computeMessageReadReceipt({
          messageSeq: receiptMsg.seq,
          senderUserId: receiptMsg.senderUserId,
          conversationKind,
          members,
        })
      : null;
  const receiptPos =
    receiptPopover && receiptSummary
      ? computeFloatingCoords(receiptPopover.anchor, 264, 268, {
          align: 'right',
          preferAbove: true,
        })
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

      {receiptPopover && receiptSummary && receiptPos ? (
        <div
          data-message-popover="readReceipts"
          role="dialog"
          aria-label="消息已读详情"
          style={{ position: 'fixed', left: receiptPos.left, top: receiptPos.top }}
          onClick={(e) => e.stopPropagation()}
          className="msg-anim-rise z-50 w-66 rounded-2xl border border-border bg-popover/95 p-2.5 shadow-float backdrop-blur-xl"
        >
          <div className="mb-2 flex items-center justify-between border-b border-border/70 px-1.5 pb-2">
            <span className="text-control font-semibold text-foreground">消息已读详情</span>
            <span className="text-caption text-muted-foreground tabular">
              {receiptSummary.readCount} / {receiptSummary.totalPeers} 已读
            </span>
          </div>

          <ScrollArea className="max-h-56 pr-1">
            <div className="space-y-2.5">
              <div>
                <p className="mb-1 flex items-center gap-1.5 px-1.5 text-caption font-medium text-primary dark:text-blue-200 tabular">
                  <CheckCheck className="size-3.5" aria-hidden="true" />
                  <span>已读 ({receiptSummary.readMembers.length})</span>
                </p>
                {receiptSummary.readMembers.length === 0 ? (
                  <p className="px-1.5 py-1 text-caption text-muted-foreground">暂无成员已读</p>
                ) : (
                  <div className="space-y-0.5">
                    {receiptSummary.readMembers.map((m) => (
                      <div
                        key={m.userId}
                        className="flex items-center gap-2 rounded-lg px-1.5 py-1 text-supporting text-foreground"
                      >
                        <UserAvatar
                          avatar={m.avatar ?? avatarByUserId?.[m.userId]}
                          displayName={m.displayName}
                          seed={m.userId}
                          size="sm"
                          toneClassName={getAvatarToneClass(m.userId)}
                          decorative
                        />
                        <span className="truncate">{m.displayName}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {receiptSummary.unreadMembers.length > 0 ? (
                <div>
                  <p className="mb-1 flex items-center gap-1.5 px-1.5 text-caption font-medium text-muted-foreground tabular">
                    <Circle className="size-3" aria-hidden="true" />
                    <span>未读 ({receiptSummary.unreadMembers.length})</span>
                  </p>
                  <div className="space-y-0.5">
                    {receiptSummary.unreadMembers.map((m) => (
                      <div
                        key={m.userId}
                        className="flex items-center gap-2 rounded-lg px-1.5 py-1 text-supporting text-muted-foreground"
                      >
                        <UserAvatar
                          avatar={m.avatar ?? avatarByUserId?.[m.userId]}
                          displayName={m.displayName}
                          seed={m.userId}
                          size="sm"
                          toneClassName={getAvatarToneClass(m.userId)}
                          decorative
                        />
                        <span className="truncate">{m.displayName}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </ScrollArea>
        </div>
      ) : null}
    </>
  );
}
