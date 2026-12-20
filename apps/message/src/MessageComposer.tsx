import React from 'react';
import {
  buildBusinessResourceKey,
  type BusinessResourceRef,
  type FileRef,
} from '@swhi/system-contracts';
import { Button, cn, ResourceMentionChip, Textarea } from '@swhi/system-ui';
import { AtSign, FileText, Paperclip, Send, X } from '@swhi/system-ui/icons';

export interface MessageComposerProps {
  disabled: boolean;
  canSend: boolean;
  sending?: boolean;
  draft: string;
  mentions: BusinessResourceRef[];
  attachments: FileRef[];
  onDraftChange: (next: string) => void;
  onRemoveMention: (ref: BusinessResourceRef) => void;
  onRemoveAttachment: (ref: FileRef) => void;
  onOpenPicker: () => void;
  onPickFiles: () => void;
  onSend: () => void;
}

export function MessageComposer({
  disabled,
  canSend,
  sending = false,
  draft,
  mentions,
  attachments,
  onDraftChange,
  onRemoveMention,
  onRemoveAttachment,
  onOpenPicker,
  onPickFiles,
  onSend,
}: MessageComposerProps) {
  const hasTray = mentions.length > 0 || attachments.length > 0;

  return (
    <footer className="bg-background px-6 pb-4 pt-2">
      <div
        className={cn(
          'mx-auto w-full max-w-4xl rounded-2xl border border-input bg-card shadow-soft transition-all',
          'focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/15',
          disabled && 'opacity-60'
        )}
      >
        {hasTray ? (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-border/60 px-3.5 py-2">
            {mentions.map((ref) => (
              <ResourceMentionChip
                key={buildBusinessResourceKey(ref)}
                resource={ref}
                onRemove={onRemoveMention}
              />
            ))}
            {attachments.map((att) => (
              <span
                key={`${att.resourceId}:${att.revision.mode}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border/80 bg-muted/60 px-2.5 py-1 text-caption font-medium text-foreground"
              >
                <FileText className="size-3.5 text-primary" />
                <span>附件 {att.resourceId.slice(0, 8)}</span>
                <button
                  type="button"
                  aria-label="移除附件"
                  onClick={() => onRemoveAttachment(att)}
                  className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-3" />
                </button>
              </span>
            ))}
          </div>
        ) : null}

        <div className="px-3.5 pt-2.5">
          <Textarea
            value={draft}
            onChange={(e) => {
              const next = e.target.value;
              onDraftChange(next);
              if (next.endsWith('@')) onOpenPicker();
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter' && (!e.shiftKey || e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                if (canSend) onSend();
              }
            }}
            placeholder={
              disabled
                ? '请先选择左侧会话'
                : '输入消息，输入 @ 引用人员、任务或文件...'
            }
            rows={2}
            disabled={disabled}
            className="min-h-[52px] resize-none border-0 bg-transparent p-0 text-body leading-relaxed shadow-none focus-visible:ring-0"
          />
        </div>

        <div className="flex items-center justify-between px-2.5 pb-2 pt-1">
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onClick={onOpenPicker}
              disabled={disabled}
              className="text-muted-foreground hover:text-foreground"
            >
              <AtSign className="mr-1 size-3.5" />
              引用
            </Button>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onClick={onPickFiles}
              disabled={disabled}
              className="text-muted-foreground hover:text-foreground"
            >
              <Paperclip className="mr-1 size-3.5" />
              附件{attachments.length > 0 ? ` (${attachments.length})` : ''}
            </Button>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden text-caption text-muted-foreground sm:inline">
              Enter 发送 · Shift+Enter 换行
            </span>
            <Button
              type="button"
              size="xs"
              onClick={onSend}
              disabled={!canSend}
              className="rounded-lg px-3.5"
            >
              <Send className="mr-1.5 size-3.5" />
              {sending ? '发送中' : '发送'}
            </Button>
          </div>
        </div>
      </div>
    </footer>
  );
}
