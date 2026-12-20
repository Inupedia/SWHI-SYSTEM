import React from 'react';
import {
  buildBusinessResourceKey,
  type BusinessResourceRef,
  type FileRef,
} from '@swhi/system-contracts';
import { Button, ResourceMentionChip, Textarea } from '@swhi/system-ui';
import { AtSign, Paperclip, Send } from '@swhi/system-ui/icons';

export interface MessageComposerProps {
  disabled: boolean;
  canSend: boolean;
  draft: string;
  mentions: BusinessResourceRef[];
  attachments: FileRef[];
  onDraftChange: (next: string) => void;
  onRemoveMention: (ref: BusinessResourceRef) => void;
  onOpenPicker: () => void;
  onPickFiles: () => void;
  onSend: () => void;
}

export function MessageComposer({
  disabled,
  canSend,
  draft,
  mentions,
  attachments,
  onDraftChange,
  onRemoveMention,
  onOpenPicker,
  onPickFiles,
  onSend,
}: MessageComposerProps) {
  return (
    <footer className="border-t border-border bg-card p-4 space-y-2.5">
      {mentions.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {mentions.map((ref) => (
            <ResourceMentionChip
              key={buildBusinessResourceKey(ref)}
              resource={ref}
              onRemove={onRemoveMention}
            />
          ))}
        </div>
      ) : null}

      <div className="flex items-center gap-2">
        <Button type="button" size="sm" variant="outline" onClick={onOpenPicker} disabled={disabled}>
          <AtSign className="size-3.5 mr-1" />
          引用资源 (@)
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onPickFiles} disabled={disabled}>
          <Paperclip className="size-3.5 mr-1" />
          附加文件 {attachments.length > 0 ? `(${attachments.length})` : ''}
        </Button>
      </div>

      <div className="flex gap-2">
        <Textarea
          value={draft}
          onChange={(e) => {
            const next = e.target.value;
            onDraftChange(next);
            if (next.endsWith('@')) onOpenPicker();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              onSend();
            }
          }}
          placeholder="输入消息，输入 @ 引用资源（支持仅发送附件，Cmd/Ctrl + Enter 发送）"
          rows={2}
          disabled={disabled}
          className="resize-none"
        />
        <Button type="button" onClick={onSend} disabled={!canSend} className="self-end">
          <Send className="size-4 mr-1" />
          发送
        </Button>
      </div>
    </footer>
  );
}
