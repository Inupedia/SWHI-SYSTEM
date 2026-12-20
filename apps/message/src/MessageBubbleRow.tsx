import React from 'react';
import {
  buildBusinessResourceKey,
  type BusinessResourceRef,
  type FileRef,
} from '@swhi/system-contracts';
import { Avatar, AvatarFallback, cn, IconButton } from '@swhi/system-ui';
import {
  AlertCircle,
  AtSign,
  Check,
  CheckSquare,
  Clock,
  Ellipsis,
  Expand,
  MessageCircle,
  Reply,
} from '@swhi/system-ui/icons';
import {
  fileRefKey,
  formatMessageClock,
  formatMessageSummary,
  getDocBadgeMeta,
  getMonogram,
} from './chat-format';
import { InlineResourceToken } from './InlineResourceToken';
import type { DisplayMessageItem } from './MessageTimeline';

export interface MessageBubbleRowProps {
  msg: DisplayMessageItem;
  quoted?: DisplayMessageItem;
  currentUserId: string | null;
  flashed: boolean;
  menuOpen: boolean;
  contactCard: { id: string; label: string } | null;
  onToggleMenu: () => void;
  onOpenContact: (user: { id: string; label: string }) => void;
  onCloseContact: () => void;
  onJumpToMessage: (messageId: string) => void;
  onResourceClick: (ref: BusinessResourceRef) => void;
  onReply: (msg: DisplayMessageItem) => void;
  onConvertToTask: (msg: DisplayMessageItem) => void;
  onOpenTask: (taskId: string, sourceMessageId?: string) => void;
  onPreviewFile: (ref: FileRef) => void;
  onRetrySend: (msg: DisplayMessageItem) => void;
  onMentionUser: (user: { id: string; label: string }) => void;
  onDirectMessageUser: (user: { id: string; label: string }) => void;
}

export function MessageBubbleRow({
  msg,
  quoted,
  currentUserId,
  flashed,
  menuOpen,
  contactCard,
  onToggleMenu,
  onOpenContact,
  onCloseContact,
  onJumpToMessage,
  onResourceClick,
  onReply,
  onConvertToTask,
  onOpenTask,
  onPreviewFile,
  onRetrySend,
  onMentionUser,
  onDirectMessageUser,
}: MessageBubbleRowProps) {
  const isSelf = Boolean(currentUserId && msg.senderUserId === currentUserId);
  const hasSegments = Array.isArray(msg.segments) && msg.segments.length > 0;
  const hasBubbleContent =
    hasSegments || Boolean(msg.body.trim()) || Boolean(quoted) || msg.mentions.length > 0;

  return (
    <article
      data-message-item={msg.id}
      className={cn(
        'group relative flex items-start gap-3 px-1 py-0.5',
        isSelf ? 'flex-row-reverse' : 'flex-row',
        flashed && 'msg-anim-flash',
        msg.sendState === 'sending' && 'msg-anim-rise'
      )}
    >
      <button
        type="button"
        aria-label={msg.senderDisplayName}
        onClick={(e) => {
          e.stopPropagation();
          onOpenContact({ id: msg.senderUserId, label: msg.senderDisplayName });
        }}
        className="mt-0.5 shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <Avatar className="size-9">
          <AvatarFallback
            className={cn(
              'text-caption font-semibold',
              isSelf ? 'bg-primary/15 text-primary' : 'bg-muted text-foreground/80'
            )}
          >
            {getMonogram(msg.senderDisplayName)}
          </AvatarFallback>
        </Avatar>
      </button>

      <div
        className={cn(
          'relative flex min-w-0 max-w-[min(78%,640px)] flex-col gap-1.5',
          isSelf ? 'items-end' : 'items-start'
        )}
      >
        <div
          className={cn(
            'flex items-baseline gap-2.5 px-0.5',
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

        {hasBubbleContent ? (
          <div
            className={cn(
              'max-w-full whitespace-pre-wrap break-words px-3.5 py-2.5 text-body leading-relaxed text-foreground',
              isSelf
                ? 'rounded-[16px_5px_16px_16px] bg-primary/12 dark:bg-primary/24'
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
                      onClick={onResourceClick}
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
                        onClick={onResourceClick}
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
              const doc = getDocBadgeMeta(att.resourceId);
              const verLabel =
                att.revision.mode === 'pinned'
                  ? `固定版本 ${att.revision.versionId.slice(0, 6)}`
                  : '跟随最新';
              return (
                <button
                  key={fileRefKey(att)}
                  type="button"
                  onClick={() => onPreviewFile(att)}
                  className="flex w-full max-w-[340px] items-center gap-3 rounded-2xl border border-border bg-card px-3.5 py-2.5 text-left shadow-soft transition-colors hover:border-primary/50"
                >
                  <span className={cn('msg-doc-badge shrink-0 text-caption', doc.toneClass)}>
                    {doc.ext}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-control font-medium text-foreground">
                      文件 {att.resourceId.slice(0, 8)}
                    </span>
                    <span className="block truncate text-caption text-muted-foreground">
                      {verLabel}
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

        {msg.sendState ? (
          <div
            className={cn(
              'flex items-center gap-1.5 text-caption',
              msg.sendState === 'failed' ? 'text-destructive' : 'text-muted-foreground'
            )}
          >
            {msg.sendState === 'failed' ? (
              <>
                <AlertCircle className="size-3.5" />
                <span>{msg.sendError || '发送失败'}</span>
                <button
                  type="button"
                  onClick={() => onRetrySend(msg)}
                  className="ml-1 font-medium text-primary hover:underline"
                >
                  重试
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
                onToggleMenu();
              }}
            >
              <Ellipsis className="size-3.5" />
            </IconButton>
          </div>
        ) : null}

        {menuOpen ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className={cn(
              'msg-anim-rise absolute top-6 z-20 w-44 rounded-2xl border border-border bg-popover/95 p-1.5 shadow-float backdrop-blur-xl',
              isSelf ? 'left-0' : 'right-0'
            )}
          >
            <button
              type="button"
              onClick={() => {
                onToggleMenu();
                onReply(msg);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-supporting text-foreground hover:bg-muted"
            >
              <Reply className="size-4 text-muted-foreground" />
              <span>回复消息</span>
            </button>
            <div className="my-1 h-px bg-border" />
            {msg.linkedTaskId ? (
              <button
                type="button"
                onClick={() => {
                  onToggleMenu();
                  onOpenTask(msg.linkedTaskId!, msg.id);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-supporting text-foreground hover:bg-muted"
              >
                <CheckSquare className="size-4 text-violet-600 dark:text-violet-300" />
                <span>查看任务</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onToggleMenu();
                  onConvertToTask(msg);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-supporting text-foreground hover:bg-muted"
              >
                <CheckSquare className="size-4 text-muted-foreground" />
                <span>转为任务</span>
              </button>
            )}
          </div>
        ) : null}

        {contactCard ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className={cn(
              'msg-anim-rise absolute top-8 z-20 w-60 rounded-2xl border border-border bg-popover/95 p-2 shadow-float backdrop-blur-xl',
              isSelf ? 'right-0' : 'left-0'
            )}
          >
            <div className="flex items-center gap-3 px-2 py-2">
              <Avatar className="size-10 shrink-0">
                <AvatarFallback className="bg-primary/14 text-primary text-supporting font-semibold">
                  {getMonogram(contactCard.label)}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="truncate text-control font-semibold text-foreground">
                  {contactCard.label}
                </p>
                <p className="truncate text-caption text-muted-foreground">
                  {contactCard.id === currentUserId ? '当前登录账号' : '会话协作成员'}
                </p>
              </div>
            </div>
            {contactCard.id !== currentUserId ? (
              <>
                <div className="my-1 h-px bg-border" />
                <button
                  type="button"
                  onClick={() => {
                    onDirectMessageUser(contactCard);
                    onCloseContact();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-supporting text-foreground hover:bg-muted"
                >
                  <MessageCircle className="size-4 text-muted-foreground" />
                  <span>发消息</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onMentionUser(contactCard);
                    onCloseContact();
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
      </div>
    </article>
  );
}
