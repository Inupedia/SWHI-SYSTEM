import React, { useState } from 'react';
import type { UserAvatarSpec } from '@swhi/system-contracts';
import {
  cn,
  Popover,
  PopoverContent,
  PopoverTrigger,
  ScrollArea,
  UserAvatar,
} from '@swhi/system-ui';
import { Check, CheckCheck, Circle } from '@swhi/system-ui/icons';
import { getAvatarToneClass } from './chat-format';
import type { MessageReadReceiptSummary } from './useRealtimePresence';

export interface MessageReadReceiptPillProps {
  receipt: MessageReadReceiptSummary;
  persistent: boolean;
  avatarByUserId?: Record<string, UserAvatarSpec | null>;
}

export function MessageReadReceiptPill({
  receipt,
  persistent,
  avatarByUserId,
}: MessageReadReceiptPillProps) {
  const [open, setOpen] = useState(false);
  const hasReaders = receipt.readCount > 0;
  const Icon = hasReaders ? CheckCheck : Check;
  const visibilityClass =
    persistent || open
      ? 'opacity-100'
      : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100';

  if (!receipt.interactive) {
    return (
      <span
        data-testid="message-read-receipt"
        className={cn(
          'inline-flex select-none items-center gap-1 px-1 text-caption transition-opacity tabular',
          receipt.allRead ? 'text-primary dark:text-blue-200' : 'text-muted-foreground',
          visibilityClass
        )}
      >
        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
        <span>{receipt.label}</span>
      </span>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-ui-surface="custom-trigger"
          data-testid="message-read-receipt"
          aria-label={`查看已读状态：${receipt.label}`}
          onClick={(e) => e.stopPropagation()}
          className={cn(
            'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-caption transition-all hover:bg-muted focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary tabular',
            receipt.allRead
              ? 'font-medium text-primary dark:text-blue-200'
              : hasReaders
                ? 'text-foreground/80'
                : 'text-muted-foreground',
            visibilityClass
          )}
        >
          <Icon className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{receipt.label}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        sideOffset={6}
        data-message-popover="readReceipts"
        aria-label="消息已读详情"
        onClick={(e) => e.stopPropagation()}
        className="w-64 rounded-lg p-2.5"
      >
        <div className="mb-2 flex items-center justify-between border-b border-border/70 px-1.5 pb-2">
          <span className="text-control font-semibold text-foreground">消息已读详情</span>
          <span className="text-caption text-muted-foreground tabular">
            {receipt.readCount} / {receipt.totalPeers} 已读
          </span>
        </div>

        <ScrollArea className="max-h-56 pr-1">
          <div className="space-y-2.5">
            <div>
              <p className="mb-1 flex items-center gap-1.5 px-1.5 text-caption font-medium text-primary dark:text-blue-200 tabular">
                <CheckCheck className="size-3.5" aria-hidden="true" />
                <span>已读 ({receipt.readMembers.length})</span>
              </p>
              {receipt.readMembers.length === 0 ? (
                <p className="px-1.5 py-1 text-caption text-muted-foreground">暂无成员已读</p>
              ) : (
                <div className="space-y-0.5">
                  {receipt.readMembers.map((m) => (
                    <div
                      key={m.userId}
                      className="flex items-center gap-2 rounded-md px-1.5 py-1 text-supporting text-foreground"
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

            {receipt.unreadMembers.length > 0 ? (
              <div>
                <p className="mb-1 flex items-center gap-1.5 px-1.5 text-caption font-medium text-muted-foreground tabular">
                  <Circle className="size-3" aria-hidden="true" />
                  <span>未读 ({receipt.unreadMembers.length})</span>
                </p>
                <div className="space-y-0.5">
                  {receipt.unreadMembers.map((m) => (
                    <div
                      key={m.userId}
                      className="flex items-center gap-2 rounded-md px-1.5 py-1 text-supporting text-muted-foreground"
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
      </PopoverContent>
    </Popover>
  );
}
