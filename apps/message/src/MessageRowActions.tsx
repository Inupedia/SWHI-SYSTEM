import React, { useState } from 'react';
import {
  Button,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconButton,
} from '@swhi/system-ui';
import { ThemedEmoji } from '@swhi/system-ui/themed-emoji';
import {
  CheckSquare,
  Copy,
  Ellipsis,
  Forward,
  ListChecks,
  Pencil,
  Reply,
  RotateCcw,
  ThumbsUpAnimatedIcon,
} from '@swhi/system-ui/icons';
import { isMessageEditable } from './chat-format';
import type { DisplayMessageItem } from './MessageTimeline';

const QUICK_REACTION_EMOJIS = ['👍', '👌', '✅', '🎉'] as const;

export interface MessageRowActionsProps {
  msg: DisplayMessageItem;
  isSelf: boolean;
  grouped: boolean;
  currentUserId: string | null;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onReply: (msg: DisplayMessageItem) => void;
  onCopyMessage?: (msg: DisplayMessageItem) => void;
  onEditMessage?: (msg: DisplayMessageItem) => void;
  onForwardMessage?: (msg: DisplayMessageItem) => void;
  onEnterSelectionMode?: (initialMsgId: string) => void;
  onConvertToTask: (msg: DisplayMessageItem) => void;
  onOpenTask: (taskId: string, sourceMessageId?: string) => void;
  onRecallMessage?: (msg: DisplayMessageItem) => void;
}

export function MessageRowActions({
  msg,
  isSelf,
  grouped,
  currentUserId,
  onToggleReaction,
  onReply,
  onCopyMessage,
  onEditMessage,
  onForwardMessage,
  onEnterSelectionMode,
  onConvertToTask,
  onOpenTask,
  onRecallMessage,
}: MessageRowActionsProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const canEdit = Boolean(onEditMessage && isMessageEditable(msg, currentUserId));
  const canRecall = Boolean(
    onRecallMessage &&
      currentUserId &&
      msg.senderUserId === currentUserId &&
      !msg.recalledAt &&
      (msg.senderKind ?? 'user') === 'user'
  );
  const canForward = !msg.recalledAt;

  return (
    <div
      data-testid={`message-row-actions-${msg.id}`}
      onClick={(e) => e.stopPropagation()}
      className={cn(
        'absolute z-10 flex items-center gap-0.5 rounded-lg border border-border bg-popover/95 p-0.5 shadow-soft backdrop-blur-md transition-opacity',
        grouped ? 'top-0' : 'top-0.5',
        isSelf ? 'left-0' : 'right-0',
        menuOpen
          ? 'pointer-events-auto opacity-100'
          : 'pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100'
      )}
    >
      <IconButton
        size="md"
        variant="ghost"
        aria-label="点赞"
        tooltip="点赞 👍"
        onClick={() => onToggleReaction(msg.id, '👍')}
      >
        <ThumbsUpAnimatedIcon className="size-3.5" />
      </IconButton>
      <IconButton
        size="md"
        variant="ghost"
        aria-label="回复"
        tooltip="回复"
        onClick={() => onReply(msg)}
      >
        <Reply className="size-3.5" />
      </IconButton>
      {onForwardMessage ? (
        <IconButton
          size="md"
          variant="ghost"
          aria-label="转发"
          tooltip="转发"
          onClick={() => onForwardMessage(msg)}
        >
          <Forward className="size-3.5" />
        </IconButton>
      ) : null}

      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger asChild>
          <IconButton
            size="md"
            variant={menuOpen ? 'secondary' : 'ghost'}
            aria-label="更多消息操作"
            tooltip="更多消息操作"
          >
            <Ellipsis className="size-3.5" />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align={isSelf ? 'start' : 'end'}
          sideOffset={6}
          data-message-popover="messageMenu"
          className="w-48"
        >
          <div className="flex items-center justify-around px-1 py-0.5">
            {QUICK_REACTION_EMOJIS.map((em) => (
              <Button
                key={em}
                type="button"
                size="md"
                variant="ghost"
                aria-label={`回应 ${em}`}
                onClick={() => {
                  onToggleReaction(msg.id, em);
                  setMenuOpen(false);
                }}
                className="px-1.5 text-body"
              >
                <ThemedEmoji emoji={em} size={20} />
              </Button>
            ))}
          </div>
          <DropdownMenuSeparator />

          <DropdownMenuItem onSelect={() => onReply(msg)}>
            <Reply className="size-4 text-muted-foreground" />
            <span>回复消息</span>
          </DropdownMenuItem>

          {onCopyMessage && !msg.recalledAt ? (
            <DropdownMenuItem onSelect={() => onCopyMessage(msg)}>
              <Copy className="size-4 text-muted-foreground" />
              <span>复制内容</span>
            </DropdownMenuItem>
          ) : null}

          {canEdit ? (
            <DropdownMenuItem onSelect={() => onEditMessage?.(msg)}>
              <Pencil className="size-4 text-muted-foreground" />
              <span>编辑消息</span>
            </DropdownMenuItem>
          ) : null}

          {canForward && onForwardMessage ? (
            <DropdownMenuItem onSelect={() => onForwardMessage(msg)}>
              <Forward className="size-4 text-muted-foreground" />
              <span>转发消息</span>
            </DropdownMenuItem>
          ) : null}

          {canForward && onEnterSelectionMode ? (
            <DropdownMenuItem onSelect={() => onEnterSelectionMode(msg.id)}>
              <ListChecks className="size-4 text-muted-foreground" />
              <span>多选转发</span>
            </DropdownMenuItem>
          ) : null}

          {msg.linkedTaskId ? (
            <DropdownMenuItem onSelect={() => onOpenTask(msg.linkedTaskId!, msg.id)}>
              <CheckSquare className="size-4 text-primary" />
              <span>查看任务</span>
            </DropdownMenuItem>
          ) : !msg.recalledAt ? (
            <DropdownMenuItem onSelect={() => onConvertToTask(msg)}>
              <CheckSquare className="size-4 text-muted-foreground" />
              <span>转为任务</span>
            </DropdownMenuItem>
          ) : null}

          {canRecall ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onSelect={() => onRecallMessage?.(msg)}
              >
                <RotateCcw className="size-4" />
                <span>撤回消息</span>
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
