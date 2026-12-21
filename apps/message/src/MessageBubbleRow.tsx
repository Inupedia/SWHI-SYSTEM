import React from 'react';
import {
  buildBusinessResourceKey,
  type BusinessResourceRef,
  type FileRef,
} from '@swhi/system-contracts';
import { Avatar, AvatarFallback, cn, IconButton } from '@swhi/system-ui';
import {
  AlertCircle,
  Check,
  CheckSquare,
  Clock,
  Ellipsis,
  Expand,
  Pencil,
  Reply,
  ThumbsUp,
  Trash2,
} from '@swhi/system-ui/icons';
import {
  fileRefKey,
  formatFileSize,
  formatMessageClock,
  formatMessageSummary,
  getAvatarToneClass,
  getDocBadgeMeta,
  getMonogram,
} from './chat-format';
import { InlineResourceToken } from './InlineResourceToken';
import type { DisplayMessageItem } from './MessageTimeline';
import { toAnchorBox, type AnchorBox } from './popover-types';
import type { FileCardMeta } from './useFileMetadataCache';

export interface MessageBubbleRowProps {
  msg: DisplayMessageItem;
  quoted?: DisplayMessageItem;
  grouped: boolean;
  currentUserId: string | null;
  flashed: boolean;
  fileMetaByKey: Record<string, FileCardMeta>;
  reactions?: Record<string, number>;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onOpenMenu: (msgId: string, anchor: AnchorBox) => void;
  onOpenContact: (user: { id: string; label: string }, anchor: AnchorBox) => void;
  onJumpToMessage: (messageId: string) => void;
  onResourceClick: (ref: BusinessResourceRef, anchor: AnchorBox) => void;
  onReply: (msg: DisplayMessageItem) => void;
  onOpenTask: (taskId: string, sourceMessageId?: string) => void;
  onPreviewFile: (ref: FileRef) => void;
  onRetrySend: (msg: DisplayMessageItem) => void;
  onEditFailed: (msg: DisplayMessageItem) => void;
  onDiscardFailed: (msg: DisplayMessageItem) => void;
}

export function MessageBubbleRow({
  msg,
  quoted,
  grouped,
  currentUserId,
  flashed,
  fileMetaByKey,
  reactions,
  onToggleReaction,
  onOpenMenu,
  onOpenContact,
  onJumpToMessage,
  onResourceClick,
  onReply,
  onOpenTask,
  onPreviewFile,
  onRetrySend,
  onEditFailed,
  onDiscardFailed,
}: MessageBubbleRowProps) {
  const isSelf = Boolean(currentUserId && msg.senderUserId === currentUserId);
  const hasSegments = Array.isArray(msg.segments) && msg.segments.length > 0;
  const hasBubbleContent =
    hasSegments || Boolean(msg.body.trim()) || Boolean(quoted) || msg.mentions.length > 0;
  const reactionEntries = Object.entries(reactions ?? {}).filter(([, count]) => count > 0);

  return (
    <article
      data-message-item={msg.id}
      className={cn(
        'group relative flex items-start gap-3 px-1',
        grouped ? 'py-0.5' : 'pt-3 pb-0.5',
        isSelf ? 'flex-row-reverse' : 'flex-row',
        flashed && 'msg-anim-flash',
        msg.sendState === 'sending' && 'msg-anim-rise'
      )}
    >
      {grouped ? (
        <div className="flex w-9 shrink-0 items-center justify-center pt-1.5">
          <time className="text-caption text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 tabular">
            {formatMessageClock(msg.createdAt)}
          </time>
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
          <Avatar className="size-9">
            <AvatarFallback
              className={cn(
                'text-supporting font-semibold whitespace-nowrap',
                isSelf
                  ? 'bg-primary/15 text-primary'
                  : getAvatarToneClass(msg.senderUserId || msg.senderDisplayName)
              )}
            >
              {getMonogram(msg.senderDisplayName)}
            </AvatarFallback>
          </Avatar>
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
              'flex items-baseline gap-2 px-0.5',
              isSelf ? 'flex-row-reverse text-muted-foreground' : 'text-foreground'
            )}
          >
            <span className="text-supporting font-medium">
              {isSelf ? '我' : msg.senderDisplayName}
            </span>
            <time className="text-caption text-muted-foreground tabular">
              {formatMessageClock(msg.createdAt)}
            </time>
          </div>
        ) : null}

        {hasBubbleContent ? (
          <div
            className={cn(
              'max-w-full whitespace-pre-wrap break-words px-3.5 py-2.5 text-body leading-relaxed text-foreground',
              isSelf
                ? grouped
                  ? 'rounded-[16px_12px_16px_16px] bg-primary/12 dark:bg-primary/24'
                  : 'rounded-[16px_5px_16px_16px] bg-primary/12 dark:bg-primary/24'
                : grouped
                  ? 'rounded-[12px_16px_16px_16px] bg-muted/80'
                  : 'rounded-[5px_16px_16px_16px] bg-muted/80'
            )}
          >
            {quoted ? (
              <button
                type="button"
                onClick={() => onJumpToMessage(quoted.id)}
                className="mb-1.5 block max-w-full border-l-2 border-primary pl-2.5 text-left text-supporting text-muted-foreground hover:text-foreground"
              >
                {quoted.senderDisplayName}：{formatMessageSummary(quoted).slice(0, 60)}
              </button>
            ) : null}

            {hasSegments ? (
              <span>
                {msg.segments!.map((seg, segIdx) =>
                  seg.kind === 'text' ? (
                    <React.Fragment key={segIdx}>{seg.text}</React.Fragment>
                  ) : (
                    <InlineResourceToken
                      key={`${segIdx}:${buildBusinessResourceKey(seg.resource)}`}
                      resource={seg.resource}
                      currentUserId={currentUserId}
                      inOwnBubble={isSelf}
                      onClick={(r, el) =>
                        onResourceClick(r, toAnchorBox(el.getBoundingClientRect()))
                      }
                    />
                  )
                )}
              </span>
            ) : (
              <>
                {msg.body ? <span>{msg.body}</span> : null}
                {msg.mentions.length > 0 ? (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {msg.mentions.map((r) => (
                      <InlineResourceToken
                        key={buildBusinessResourceKey(r)}
                        resource={r}
                        currentUserId={currentUserId}
                        inOwnBubble={isSelf}
                        onClick={(res, el) =>
                          onResourceClick(res, toAnchorBox(el.getBoundingClientRect()))
                        }
                      />
                    ))}
                  </div>
                ) : null}
              </>
            )}
          </div>
        ) : null}

        {msg.attachments.length > 0 ? (
          <div className="flex w-full flex-col gap-2">
            {msg.attachments.map((att) => {
              const key = fileRefKey(att);
              const meta = fileMetaByKey[key];
              const displayName = meta?.name || `文件 ${att.resourceId.slice(0, 8)}`;
              const doc = getDocBadgeMeta(meta?.extension || displayName);
              const sizeStr = formatFileSize(meta?.sizeBytes);
              const verLabel =
                att.revision.mode === 'pinned'
                  ? meta?.version
                    ? `固定 V${meta.version}`
                    : `固定版本 ${att.revision.versionId.slice(0, 6)}`
                  : meta?.version
                    ? `最新版 V${meta.version}`
                    : '跟随最新';
              const unavailable = meta && meta.status !== 'available';
              const subLine = unavailable
                ? meta.status === 'forbidden'
                  ? '暂无访问权限'
                  : '文件或版本已不可用'
                : [sizeStr, verLabel].filter(Boolean).join(' · ');

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onPreviewFile(att)}
                  className={cn(
                    'flex w-full max-w-[356px] items-center gap-3 rounded-2xl border bg-card px-3.5 py-2.5 text-left shadow-soft transition-colors',
                    unavailable
                      ? 'border-destructive/35 opacity-80 hover:border-destructive/60'
                      : 'border-border hover:border-primary/50'
                  )}
                >
                  <span className={cn('msg-doc-badge shrink-0 text-caption', doc.toneClass)}>
                    {doc.ext}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-control font-medium text-foreground">
                      {displayName}
                    </span>
                    <span
                      className={cn(
                        'block truncate text-caption tabular',
                        unavailable ? 'text-destructive' : 'text-muted-foreground'
                      )}
                    >
                      {subLine}
                    </span>
                  </span>
                  <Expand className="size-4 shrink-0 text-muted-foreground" />
                </button>
              );
            })}
          </div>
        ) : null}

        {msg.linkedTaskId ? (
          <button
            type="button"
            onClick={() => onOpenTask(msg.linkedTaskId!, msg.id)}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/70 px-3 py-1 text-caption font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary"
          >
            <CheckSquare className="size-3.5 text-violet-600 dark:text-violet-300" />
            <span>已转任务 · 查看任务</span>
          </button>
        ) : null}

        {reactionEntries.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {reactionEntries.map(([emoji, count]) => (
              <button
                key={emoji}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleReaction(msg.id, emoji);
                }}
                className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-caption font-medium text-primary transition-colors hover:bg-primary/18 tabular"
              >
                <span>{emoji}</span>
                <span>{count}</span>
              </button>
            ))}
          </div>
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
                  className="font-medium text-primary hover:underline"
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

        {!msg.sendState || msg.sendState === 'sent' ? (
          <div
            className={cn(
              'absolute -top-2 z-10 flex items-center gap-0.5 rounded-xl border border-border bg-popover/95 p-0.5 shadow-soft backdrop-blur-md transition-opacity',
              'opacity-0 group-hover:opacity-100 focus-within:opacity-100',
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
