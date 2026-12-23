import React from 'react';
import { cn } from '@swhi/system-ui';
import { CheckSquare } from '@swhi/system-ui/icons';
import { formatMessageClock } from './chat-format';
import type { DisplayMessageItem } from './MessageTimeline';

export interface SystemMessageNoticeProps {
  msg: DisplayMessageItem;
  flashed: boolean;
  onOpenTask: (taskId: string, sourceMessageId?: string) => void;
}

export function SystemMessageNotice({ msg, flashed, onOpenTask }: SystemMessageNoticeProps) {
  return (
    <article
      data-message-item={msg.id}
      data-message-system="true"
      className={cn('flex items-center justify-center py-1.5', flashed && 'msg-anim-flash')}
    >
      <div className="inline-flex max-w-[85%] flex-wrap items-center justify-center gap-2 rounded-full border border-border/75 bg-surface-secondary/75 px-3 py-1 text-caption text-muted-foreground">
        <CheckSquare className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
        <span className="text-foreground/90">{msg.body}</span>
        {msg.linkedTaskId ? (
          <button
            type="button"
            data-ui-surface="custom-trigger"
            onClick={() => onOpenTask(msg.linkedTaskId!, msg.replyToMessageId ?? msg.id)}
            className="font-medium text-primary hover:underline"
          >
            查看详情
          </button>
        ) : null}
        <time className="tabular text-muted-foreground/80">
          {formatMessageClock(msg.createdAt)}
        </time>
      </div>
    </article>
  );
}
