import { AttachmentButton } from './AttachmentButton';
import React from 'react';
import type {
  BusinessResourceRef,
  FileRef,
  UserAvatarSpec,
} from '@swhi/system-contracts';
import { Checkbox, cn, IconButton, ToneBadge, UserAvatar } from '@swhi/system-ui';
import {
  AlertCircle,
  Bot,
  Check,
  CheckSquare,
  Clock,
  Ellipsis,
  Forward,
  Pencil,
  Reply,
  ThumbsUp,
  Trash2,
} from '@swhi/system-ui/icons';
import {
  fileRefKey,
  formatMessageClock,
  formatMessageSummary,
  getAvatarToneClass,
} from './chat-format';
import { MessageSegmentsRenderer } from './MessageMarkdownContent';
import { MessageReadReceiptPill } from './MessageReadReceiptPill';
import type { DisplayMessageItem } from './MessageTimeline';
import { toAnchorBox, type AnchorBox } from './popover-types';
import type { FileCardMeta } from './useFileMetadataCache';
import type { MessageReadReceiptSummary } from './useRealtimePresence';
import { WorkflowCard } from './WorkflowCard';

export interface MessageBubbleRowProps {
  msg: DisplayMessageItem;
  quoted?: DisplayMessageItem;
  grouped: boolean;
  currentUserId: string | null;
  senderAvatar?: UserAvatarSpec | null;
  flashed: boolean;
  selectionMode?: boolean;
  selected?: boolean;
  onToggleSelect?: (messageId: string) => void;
  fileMetaByKey: Record<string, FileCardMeta>;
  reactions?: Record<string, number>;
  readReceipt?: MessageReadReceiptSummary | null;
  readReceiptPersistent?: boolean;
  onOpenReadReceipts?: (msgId: string, anchor: AnchorBox) => void;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onOpenMenu: (msgId: string, anchor: AnchorBox) => void;
  onOpenContact: (user: { id: string; label: string }, anchor: AnchorBox) => void;
  onJumpToMessage: (messageId: string) => void;
  onResourceClick: (ref: BusinessResourceRef, anchor: AnchorBox) => void;
  onReply: (msg: DisplayMessageItem) => void;
  onForward?: (msg: DisplayMessageItem) => void;
  onOpenTask: (taskId: string, sourceMessageId?: string) => void;
  onPreviewFile: (ref: FileRef) => void;
  onRevealFile?: (ref: FileRef) => void;
  onOpenApp?: (appId: string, route?: string) => void;
  onRetrySend: (msg: DisplayMessageItem) => void;
  onEditFailed: (msg: DisplayMessageItem) => void;
  onDiscardFailed: (msg: DisplayMessageItem) => void;
}

export function MessageBubbleRow({
  msg,
  quoted,
  grouped,
  currentUserId,
  senderAvatar,
  flashed,
  selectionMode = false,
  selected = false,
  onToggleSelect,
  fileMetaByKey,
  reactions,
  readReceipt,
  readReceiptPersistent = false,
  onOpenReadReceipts,
  onToggleReaction,
  onOpenMenu,
  onOpenContact,
  onJumpToMessage,
  onResourceClick,
  onReply,
  onForward,
  onOpenTask,
  onPreviewFile,
  onRevealFile,
  onOpenApp,
  onRetrySend,
  onEditFailed,
  onDiscardFailed,
}: MessageBubbleRowProps) {
  const isAgent = msg.senderKind === 'agent';
  const isStreaming = msg.status === 'streaming';
  const isRecalled = Boolean(msg.recalledAt);
  const isSelf = !isAgent && Boolean(currentUserId && msg.senderUserId === currentUserId);
  const hasSegments = Array.isArray(msg.segments) && msg.segments.length > 0;
  const hasBubbleContent =
    hasSegments ||
    Boolean(msg.body.trim()) ||
    Boolean(quoted) ||
    Boolean(msg.forwardedFrom) ||
    isStreaming ||
    msg.mentions.length > 0;
  const persistedReactions = msg.reactions
    ? Object.entries(msg.reactions)
        .filter(([, users]) => Array.isArray(users) && users.length > 0)
        .map(([emoji, users]): [string, number] => [emoji, users.length])
    : [];
  const reactionEntries =
    persistedReactions.length > 0
      ? persistedReactions
      : Object.entries(reactions ?? {}).filter(([, count]) => count > 0);
  const canSelectForForward = selectionMode && !isRecalled && !msg.id.startsWith('pending:');

  return (
    <article
      data-message-item={msg.id}
      onClick={
        canSelectForForward
          ? () => {
              onToggleSelect?.(msg.id);
            }
          : undefined
      }
      className={cn(
        'group relative flex items-start gap-3 rounded-xl px-1',
        grouped ? 'py-0.5' : 'pt-3 pb-0.5',
        isSelf ? 'flex-row-reverse' : 'flex-row',
        canSelectForForward && 'cursor-pointer hover:bg-muted/40',
        selected && 'bg-primary/8',
        flashed && 'msg-anim-flash',
        msg.sendState === 'sending' && 'msg-anim-rise'
      )}
    >
      {selectionMode ? (
        <div className="flex h-9 items-center pl-1">
          <Checkbox
            aria-label={`选择消息 ${msg.id}`}
            checked={selected}
            disabled={!canSelectForForward}
            onCheckedChange={() => {
              if (canSelectForForward) onToggleSelect?.(msg.id);
            }}
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      ) : null}

      {grouped ? (
        <div className="flex w-9 shrink-0 items-center justify-center pt-1.5">
          <time className="text-caption text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 tabular">
            {formatMessageClock(msg.createdAt)}
          </time>
        </div>
      ) : isAgent ? (
        <div
          aria-label={msg.senderDisplayName}
          className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary ring-1 ring-primary/25"
        >
          <Bot className="size-4" />
        </div>
      ) : (
        <button
          type="button"
          aria-label={msg.senderDisplayName}
          onClick={(e) => {
            e.stopPropagation();
            onOpenContact(
              { id: msg.senderUserId, label: msg.senderDisplayName },
              toAnchorBox(e.currentTarget.getBoundingClientRect())
            );
          }}
          className="mt-0.5 shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <UserAvatar
            avatar={senderAvatar}
            displayName={msg.senderDisplayName}
            seed={msg.senderUserId || msg.senderDisplayName}
            size="lg"
            toneClassName={
              isSelf
                ? 'bg-primary/15 text-primary dark:text-blue-200'
                : getAvatarToneClass(msg.senderUserId || msg.senderDisplayName)
            }
            decorative
          />
        </button>
      )}

      <div
        className={cn(
          'relative flex min-w-0 max-w-[min(78%,640px)] flex-col gap-1.5',
          isSelf ? 'items-end' : 'items-start'
        )}
      >
        {!grouped ? (
          <div
            className={cn(
              'flex items-center gap-2 px-0.5',
              isSelf ? 'flex-row-reverse text-muted-foreground' : 'text-foreground'
            )}
          >
            <span className="text-supporting font-medium">
              {isSelf ? '我' : msg.senderDisplayName}
            </span>
            {isAgent ? <ToneBadge tone="brand">智能体</ToneBadge> : null}
            <time className="text-caption text-muted-foreground tabular">
              {formatMessageClock(msg.createdAt)}
            </time>
          </div>
        ) : null}

        {msg.card ? (
          <WorkflowCard
            card={msg.card}
            onOpenApp={(appId, route) => onOpenApp?.(appId, route)}
            onPreviewFile={onPreviewFile}
            onRevealFile={(r) => onRevealFile?.(r)}
          />
        ) : hasBubbleContent ? (
          <div
            className={cn(
              'max-w-full whitespace-pre-wrap [overflow-wrap:anywhere] px-3.5 py-2.5 text-body leading-relaxed',
              isRecalled
                ? 'rounded-2xl bg-muted/45 italic text-muted-foreground'
                : isSelf
                  ? grouped
                    ? 'rounded-[16px_12px_16px_16px] bg-primary/12 text-foreground dark:bg-primary/24'
                    : 'rounded-[16px_5px_16px_16px] bg-primary/12 text-foreground dark:bg-primary/24'
                  : grouped
                    ? 'rounded-[12px_16px_16px_16px] bg-muted/80 text-foreground'
                    : 'rounded-[5px_16px_16px_16px] bg-muted/80 text-foreground'
            )}
          >
            {msg.forwardedFrom && !isRecalled ? (
              <div className="mb-1.5 flex items-center gap-1 border-b border-border/60 pb-1 text-caption text-muted-foreground">
                <Forward className="size-3 shrink-0" />
                <span className="truncate">
                  转发自{' '}
                  {msg.forwardedFrom.conversationTitle
                    ? `${msg.forwardedFrom.conversationTitle} · `
                    : ''}
                  {msg.forwardedFrom.senderDisplayName}
                </span>
              </div>
            ) : null}

            {quoted && !isRecalled ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onJumpToMessage(quoted.id);
                }}
                className="mb-1.5 block max-w-full border-l-2 border-primary pl-2.5 text-left text-supporting text-muted-foreground hover:text-foreground"
              >
                {quoted.senderDisplayName}：{formatMessageSummary(quoted).slice(0, 60)}
              </button>
            ) : null}

            {isRecalled ? (
              <span>{msg.body}</span>
            ) : (
              <MessageSegmentsRenderer
                segments={msg.segments}
                body={msg.body}
                mentions={msg.mentions}
                currentUserId={currentUserId}
                isSelf={isSelf}
                onResourceClick={(r, el) =>
                  onResourceClick(r, toAnchorBox(el.getBoundingClientRect()))
                }
              />
            )}

            {isStreaming && !isRecalled ? (
              <span
                data-testid="agent-streaming-indicator"
                className="ml-1.5 inline-flex items-center gap-1 align-baseline text-caption text-primary"
              >
                <span className="inline-block size-1.5 animate-pulse rounded-full bg-primary" />
                <span>生成中...</span>
              </span>
            ) : null}

            {msg.editedAt && !isRecalled ? (
              <span className="ml-1.5 select-none text-caption text-muted-foreground">
                (已编辑)
              </span>
            ) : null}
          </div>
        ) : null}

        {msg.attachments.length > 0 && !isRecalled ? (
          <div className="flex w-full flex-col gap-2">
            {msg.attachments.map((att) => {
              const key = fileRefKey(att);
              return (
                <AttachmentButton
                  key={key}
                  file={att}
                  meta={fileMetaByKey[key]}
                  onPreview={onPreviewFile}
                  onReveal={onRevealFile}
                />
              );
            })}
          </div>
        ) : null}

        {msg.linkedTaskId ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenTask(msg.linkedTaskId!, msg.id);
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/70 px-3 py-1 text-caption font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary"
          >
            <CheckSquare className="size-3.5 text-violet-600 dark:text-violet-300" />
            <span>已转任务 · 查看任务</span>
          </button>
        ) : null}

        {reactionEntries.length > 0 && !isRecalled ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {reactionEntries.map(([emoji, count]) => (
              <button
                key={emoji}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleReaction(msg.id, emoji);
                }}
                className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-caption font-medium text-primary dark:text-blue-200 transition-colors hover:bg-primary/18 tabular"
              >
                <span>{emoji}</span>
                <span>{count}</span>
              </button>
            ))}
          </div>
        ) : null}

        {isSelf && !isRecalled && !isStreaming && !msg.sendState && readReceipt ? (
          <MessageReadReceiptPill
            messageId={msg.id}
            receipt={readReceipt}
            persistent={readReceiptPersistent}
            onOpenReadReceipts={onOpenReadReceipts}
          />
        ) : null}

        {msg.sendState ? (
          <div
            className={cn(
              'flex flex-wrap items-center gap-2 text-caption',
              msg.sendState === 'failed' ? 'text-destructive' : 'text-muted-foreground'
            )}
          >
            {msg.sendState === 'failed' ? (
              <>
                <span className="inline-flex items-center gap-1">
                  <AlertCircle className="size-3.5" />
                  <span>{msg.sendError || '发送失败'}</span>
                </span>
                <button
                  type="button"
                  onClick={() => onRetrySend(msg)}
                  className="font-medium text-primary dark:text-blue-200 hover:underline"
                >
                  重试
                </button>
                <button
                  type="button"
                  onClick={() => onEditFailed(msg)}
                  className="inline-flex items-center gap-0.5 font-medium text-foreground hover:text-primary hover:underline"
                >
                  <Pencil className="size-3" />
                  编辑修改
                </button>
                <button
                  type="button"
                  onClick={() => onDiscardFailed(msg)}
                  className="inline-flex items-center gap-0.5 text-muted-foreground hover:text-destructive"
                  aria-label="删除失败消息"
                >
                  <Trash2 className="size-3" />
                </button>
              </>
            ) : msg.sendState === 'sending' ? (
              <>
                <Clock className="size-3.5" />
                <span>发送中</span>
              </>
            ) : (
              <>
                <Check className="size-3.5" />
                <span>已发送</span>
              </>
            )}
          </div>
        ) : null}

        {!selectionMode && !isRecalled && (!msg.sendState || msg.sendState === 'sent') ? (
          <div
            className={cn(
              'absolute bottom-full -mb-1 z-10 flex items-center gap-0.5 rounded-xl border border-border bg-popover/95 p-0.5 shadow-soft backdrop-blur-md transition-opacity',
              'pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100',
              isSelf ? 'left-0' : 'right-0'
            )}
          >
            <IconButton
              size="xs"
              variant="ghost"
              aria-label="点赞"
              title="点赞 👍"
              onClick={(e) => {
                e.stopPropagation();
                onToggleReaction(msg.id, '👍');
              }}
            >
              <ThumbsUp className="size-3.5" />
            </IconButton>
            <IconButton
              size="xs"
              variant="ghost"
              aria-label="回复"
              title="回复"
              onClick={(e) => {
                e.stopPropagation();
                onReply(msg);
              }}
            >
              <Reply className="size-3.5" />
            </IconButton>
            {onForward ? (
              <IconButton
                size="xs"
                variant="ghost"
                aria-label="转发"
                title="转发"
                onClick={(e) => {
                  e.stopPropagation();
                  onForward(msg);
                }}
              >
                <Forward className="size-3.5" />
              </IconButton>
            ) : null}
            <IconButton
              size="xs"
              variant="ghost"
              aria-label="更多消息操作"
              title="更多消息操作"
              onClick={(e) => {
                e.stopPropagation();
                onOpenMenu(msg.id, toAnchorBox(e.currentTarget.getBoundingClientRect()));
              }}
            >
              <Ellipsis className="size-3.5" />
            </IconButton>
          </div>
        ) : null}
      </div>
    </article>
  );
}
