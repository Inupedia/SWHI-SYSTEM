import React from 'react';
import { cn } from '@swhi/system-ui';
import { Check, CheckCheck } from '@swhi/system-ui/icons';
import { toAnchorBox, type AnchorBox } from './popover-types';
import type { MessageReadReceiptSummary } from './useRealtimePresence';

export interface MessageReadReceiptPillProps {
  messageId: string;
  receipt: MessageReadReceiptSummary;
  persistent: boolean;
  onOpenReadReceipts?: (msgId: string, anchor: AnchorBox) => void;
}

export function MessageReadReceiptPill({
  messageId,
  receipt,
  persistent,
  onOpenReadReceipts,
}: MessageReadReceiptPillProps) {
  const hasReaders = receipt.readCount > 0;
  const Icon = hasReaders ? CheckCheck : Check;
  const visibilityClass = persistent
    ? 'opacity-100'
    : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100';

  if (!receipt.interactive || !onOpenReadReceipts) {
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
    <button
      type="button"
      data-testid="message-read-receipt"
      aria-label={`查看已读状态：${receipt.label}`}
      onClick={(e) => {
        e.stopPropagation();
        onOpenReadReceipts(messageId, toAnchorBox(e.currentTarget.getBoundingClientRect()));
      }}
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
  );
}
