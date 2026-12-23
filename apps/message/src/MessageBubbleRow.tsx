import { AttachmentButton } from './AttachmentButton';
import React from 'react';
import type {
  BusinessResourceRef,
  FileRef,
  UserAvatarSpec,
} from '@swhi/system-contracts';
import { Button, Checkbox, cn, IconButton, ToneBadge, UserAvatar } from '@swhi/system-ui';
import { renderTextWithThemedEmojis, ThemedEmoji } from '@swhi/system-ui/themed-emoji';
import {
  AlertCircle,
  Bot,
  Check,
  CheckSquare,
  Clock,
  Forward,
  Pencil,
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
import { MessageRowActions } from './MessageRowActions';
import { SystemMessageNotice } from './SystemMessageNotice';
import type { DisplayMessageItem } from './MessageTimeline';
import type { FileCardMeta } from './useFileMetadataCache';
import type { MessageReadReceiptSummary } from './useRealtimePresence';
import { UserProfileHoverCard } from './UserProfileHoverCard';
import type { UserProfileLookupItem } from './user-profile-meta';
import { WorkflowCard } from './WorkflowCard';

export interface MessageBubbleRowProps {
  msg: DisplayMessageItem;
  quoted?: DisplayMessageItem;
  grouped: boolean;
  currentUserId: string | null;
  senderAvatar?: UserAvatarSpec | null;
  membersById?: Record<string, UserProfileLookupItem>;
  flashed: boolean;
  selectionMode?: boolean;
  selected?: boolean;
  onToggleSelect?: (messageId: string) => void;
  fileMetaByKey: Record<string, FileCardMeta>;
  reactions?: Record<string, number>;
  readReceipt?: MessageReadReceiptSummary | null;
  avatarByUserId?: Record<string, UserAvatarSpec | null>;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onJumpToMessage: (messageId: string) => void;
  onResourceClick: (ref: BusinessResourceRef) => void;
  onReply: (msg: DisplayMessageItem) => void;
  onCopyMessage?: (msg: DisplayMessageItem) => void;
  onEditMessage?: (msg: DisplayMessageItem) => void;
  onForward?: (msg: DisplayMessageItem) => void;
  onEnterSelectionMode?: (initialMsgId: string) => void;
  onConvertToTask: (msg: DisplayMessageItem) => void;
  onOpenTask: (taskId: string, sourceMessageId?: string) => void;
  onRecallMessage?: (msg: DisplayMessageItem) => void;
  onPreviewFile: (ref: FileRef) => void;
  onRevealFile?: (ref: FileRef) => void;
  onOpenApp?: (appId: string, route?: string) => void;
  onRetrySend: (msg: DisplayMessageItem) => void;
  onEditFailed: (msg: DisplayMessageItem) => void;
  onDiscardFailed: (msg: DisplayMessageItem) => void;
  onDirectMessageUser: (user: { id: string; label: string }) => void;
  onMentionUser: (user: { id: string; label: string }) => void;
}

export function MessageBubbleRow({
  msg,
  quoted,
  grouped,
  currentUserId,
  senderAvatar,
  membersById,
  flashed,
  selectionMode = false,
  selected = false,
  onToggleSelect,
  fileMetaByKey,
  reactions,
  readReceipt,
  avatarByUserId,
  onToggleReaction,
  onJumpToMessage,
  onResourceClick,
  onReply,
  onCopyMessage,
  onEditMessage,
  onForward,
  onEnterSelectionMode,
  onConvertToTask,
  onOpenTask,
  onRecallMessage,
  onPreviewFile,
  onRevealFile,
  onOpenApp,
  onRetrySend,
  onEditFailed,
  onDiscardFailed,
  onDirectMessageUser,
  onMentionUser,
}: MessageBubbleRowProps) {
  const isSystem = msg.senderKind === 'system';
  const isAgent = msg.senderKind === 'agent';
  const isStreaming = msg.status === 'streaming';
  const isRecalled = Boolean(msg.recalledAt);
  const isSelf = !isAgent && !isSystem && Boolean(currentUserId && msg.senderUserId === currentUserId);

  if (isSystem) {
    return <SystemMessageNotice msg={msg} flashed={flashed} onOpenTask={onOpenTask} />;
  }
  const senderProfile = membersById?.[msg.senderUserId];
  const resolvedAvatar = senderAvatar ?? senderProfile?.avatar;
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
        'group relative flex items-start gap-3 rounded-lg px-1',
        grouped ? 'py-1' : 'pt-3 pb-0.5',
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
        <UserProfileHoverCard
          userId={msg.senderUserId}
          displayName={msg.senderDisplayName}
          avatar={resolvedAvatar}
          subtitle={senderProfile?.subtitle}
          departmentName={senderProfile?.departmentName}
          departmentPath={senderProfile?.departmentPath}
          username={senderProfile?.username}
          role={senderProfile?.role}
          isCurrentUser={isSelf}
          side={isSelf ? 'left' : 'right'}
          align="start"
          onDirectMessage={onDirectMessageUser}
          onMention={onMentionUser}
        >
          <button
            type="button"
            data-ui-surface="custom-trigger"
            aria-label={msg.senderDisplayName}
            onClick={(e) => e.stopPropagation()}
            className="mt-0.5 shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <UserAvatar
              avatar={resolvedAvatar}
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
        </UserProfileHoverCard>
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
            {isSelf || isAgent ? (
              <span className="text-supporting font-medium">
                {isSelf ? '我' : msg.senderDisplayName}
              </span>
            ) : (
              <UserProfileHoverCard
                userId={msg.senderUserId}
                displayName={msg.senderDisplayName}
                avatar={resolvedAvatar}
                subtitle={senderProfile?.subtitle}
                departmentName={senderProfile?.departmentName}
                departmentPath={senderProfile?.departmentPath}
                username={senderProfile?.username}
                role={senderProfile?.role}
                isCurrentUser={false}
                side="top"
                align="start"
                onDirectMessage={onDirectMessageUser}
                onMention={onMentionUser}
              >
                <button
                  type="button"
                  data-ui-surface="custom-trigger"
                  onClick={(e) => e.stopPropagation()}
                  className="rounded-xs text-supporting font-medium hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {msg.senderDisplayName}
                </button>
              </UserProfileHoverCard>
            )}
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
                ? 'rounded-lg bg-muted/45 italic text-muted-foreground'
                : isSelf
                  ? grouped
                    ? 'msg-bubble-self-grouped bg-primary/12 text-foreground dark:bg-primary/24'
                    : 'msg-bubble-self bg-primary/12 text-foreground dark:bg-primary/24'
                  : grouped
                    ? 'msg-bubble-peer-grouped bg-muted/80 text-foreground'
                    : 'msg-bubble-peer bg-muted/80 text-foreground'
            )}
          >
            {msg.forwardedFrom && !isRecalled ? (
              <div className="mb-1.5 flex min-w-0 items-center gap-1 border-b border-border/60 pb-1 text-caption text-muted-foreground">
                <Forward className="size-3 shrink-0" />
                <span className="min-w-0 truncate">
                  {'转发自 '}
                  {msg.forwardedFrom.conversationTitle || msg.forwardedFrom.senderDisplayName}
                </span>
                {msg.forwardedFrom.conversationTitle ? (
                  <span className="shrink-0">{` · ${msg.forwardedFrom.senderDisplayName}`}</span>
                ) : null}
              </div>
            ) : null}

            {quoted && !isRecalled ? (
              <button
                type="button"
                data-ui-surface="custom-trigger"
                onClick={(e) => {
                  e.stopPropagation();
                  onJumpToMessage(quoted.id);
                }}
                className="mb-1.5 block max-w-full border-l-2 border-primary pl-2.5 text-left text-supporting text-muted-foreground hover:text-foreground"
              >
                {quoted.senderDisplayName}：
                {renderTextWithThemedEmojis(Array.from(formatMessageSummary(quoted)).slice(0, 60).join(''), { keyPrefix: `quoted-${msg.id}`, size: 16 })}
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
                membersById={membersById}
                onDirectMessageUser={onDirectMessageUser}
                onMentionUser={onMentionUser}
                onResourceClick={(r) => onResourceClick(r)}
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
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={(e) => {
              e.stopPropagation();
              onOpenTask(msg.linkedTaskId!, msg.id);
            }}
            className="rounded-full bg-muted/70 text-caption"
          >
            <CheckSquare className="mr-1.5 size-3.5 text-primary" />
            <span>已转任务 · 查看任务</span>
          </Button>
        ) : null}

        {reactionEntries.length > 0 && !isRecalled ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {reactionEntries.map(([emoji, count]) => (
              <button
                key={emoji}
                type="button"
                data-ui-surface="custom-trigger"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleReaction(msg.id, emoji);
                }}
                className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-caption font-medium text-primary dark:text-blue-200 transition-colors hover:bg-primary/18 tabular"
              >
                <ThemedEmoji emoji={emoji} size={18} />
                <span>{count}</span>
              </button>
            ))}
          </div>
        ) : null}

        {isSelf && !isRecalled && !isStreaming && !msg.sendState && readReceipt ? (
          <MessageReadReceiptPill
            receipt={readReceipt}
            avatarByUserId={avatarByUserId}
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
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  onClick={() => onRetrySend(msg)}
                  className="text-primary dark:text-blue-200"
                >
                  重试
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  onClick={() => onEditFailed(msg)}
                  className="gap-1 text-foreground"
                >
                  <Pencil className="size-3" />
                  编辑修改
                </Button>
                <IconButton
                  type="button"
                  size="xs"
                  variant="ghost"
                  tooltip="删除失败消息"
                  aria-label="删除失败消息"
                  onClick={() => onDiscardFailed(msg)}
                  className="ml-1 text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-3.5" />
                </IconButton>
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
          <MessageRowActions
            msg={msg}
            isSelf={isSelf}
            grouped={grouped}
            currentUserId={currentUserId}
            onToggleReaction={onToggleReaction}
            onReply={onReply}
            onCopyMessage={onCopyMessage}
            onEditMessage={onEditMessage}
            onForwardMessage={onForward}
            onEnterSelectionMode={onEnterSelectionMode}
            onConvertToTask={onConvertToTask}
            onOpenTask={onOpenTask}
            onRecallMessage={onRecallMessage}
          />
        ) : null}
      </div>
    </article>
  );
}
