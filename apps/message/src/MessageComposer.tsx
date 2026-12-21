import React from 'react';
import type {
  BusinessResourceRef,
  FileRef,
  MessageItem,
  MessageSegment,
} from '@swhi/system-contracts';
import { Button, cn, IconButton } from '@swhi/system-ui';
import {
  ArrowDown,
  AtSign,
  Paperclip,
  PlusCircle,
  Reply,
  Send,
  Smile,
  X,
} from '@swhi/system-ui/icons';
import type { ConversationMemberItem } from './api';
import { fileRefKey, formatFileSize, formatMessageSummary, getDocBadgeMeta } from './chat-format';
import {
  computeFloatingCoords,
  toAnchorBox,
  type ActiveMessagePopover,
  type AnchorBox,
} from './popover-types';
import { RichMessageEditor, type RichMessageEditorHandle } from './RichMessageEditor';
import type { FileCardMeta } from './useFileMetadataCache';

const QUICK_EMOJIS = [
  '👍', '👌', '👏', '🙌', '🤝', '🙏',
  '😊', '😄', '😁', '🤔', '😅', '🥳',
  '💡', '📌', '✅', '💪', '☕', '🎉',
];

export interface MessageComposerProps {
  editorRef: React.RefObject<RichMessageEditorHandle | null>;
  disabled: boolean;
  canSend: boolean;
  currentUserId: string | null;
  members: ConversationMemberItem[];
  attachments: FileRef[];
  fileMetaByKey: Record<string, FileCardMeta>;
  replyTarget: MessageItem | null;
  unseenBelowCount: number;
  showScrollToLatest: boolean;
  activePopover: ActiveMessagePopover;
  onSetPopover: (next: ActiveMessagePopover) => void;
  onSegmentsChange: (segments: MessageSegment[]) => void;
  onRemoveAttachment: (ref: FileRef) => void;
  onPreviewAttachment: (ref: FileRef) => void;
  onCancelReply: () => void;
  onOpenResourcePicker: () => void;
  onPickFiles: () => void;
  onSend: () => void;
  onScrollToLatest: () => void;
  onInspectResource?: (resource: BusinessResourceRef, anchor: AnchorBox) => void;
}

export function MessageComposer({
  editorRef,
  disabled,
  canSend,
  currentUserId,
  members,
  attachments,
  fileMetaByKey,
  replyTarget,
  unseenBelowCount,
  showScrollToLatest,
  activePopover,
  onSetPopover,
  onSegmentsChange,
  onRemoveAttachment,
  onPreviewAttachment,
  onCancelReply,
  onOpenResourcePicker,
  onPickFiles,
  onSend,
  onScrollToLatest,
  onInspectResource,
}: MessageComposerProps) {
  const emojiOpen = activePopover?.kind === 'emoji';
  const emojiPos = emojiOpen
    ? computeFloatingCoords(activePopover.anchor, 256, 148, { preferAbove: true })
    : null;

  return (
    <section className="relative mx-auto w-full max-w-[1020px] shrink-0 px-4 pb-5 pt-2.5 sm:px-6 lg:px-10">
      {showScrollToLatest || unseenBelowCount > 0 ? (
        <button
          type="button"
          onClick={onScrollToLatest}
          className="msg-anim-rise absolute -top-10 left-1/2 z-20 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-border bg-popover/95 px-3.5 py-1.5 text-supporting font-medium text-primary shadow-float backdrop-blur-md transition-colors hover:bg-accent"
        >
          <ArrowDown className="size-3.5" />
          <span>{unseenBelowCount > 0 ? `${unseenBelowCount} 条新消息` : '回到最新'}</span>
        </button>
      ) : null}

      <div
        className={cn(
          'relative rounded-[19px] border border-border bg-card shadow-soft transition-all',
          'focus-within:border-primary/55 focus-within:ring-2 focus-within:ring-primary/10',
          disabled && 'opacity-60'
        )}
      >
        {replyTarget ? (
          <div className="mx-3 mt-2.5 flex items-center gap-2 rounded-lg bg-muted/75 px-3 py-1.5 text-supporting text-muted-foreground">
            <Reply className="size-3.5 shrink-0 text-primary" />
            <span className="flex-1 truncate">
              <strong className="font-medium text-foreground">
                {replyTarget.senderDisplayName}
              </strong>
              ：{formatMessageSummary(replyTarget)}
            </span>
            <IconButton
              size="xs"
              variant="ghost"
              aria-label="取消回复"
              onClick={onCancelReply}
            >
              <X className="size-3.5" />
            </IconButton>
          </div>
        ) : null}

        {attachments.length > 0 ? (
          <div className="flex gap-2 overflow-x-auto px-3 pt-2.5">
            {attachments.map((att) => {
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
                    ? `V${meta.version} · 跟随最新`
                    : '跟随最新';
              const subLine = [sizeStr, verLabel].filter(Boolean).join(' · ');
              return (
                <div
                  key={key}
                  className="flex w-64 shrink-0 items-center gap-2.5 rounded-xl bg-muted/70 px-2.5 py-2"
                >
                  <button
                    type="button"
                    onClick={() => onPreviewAttachment(att)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <span className={cn('msg-doc-badge shrink-0 text-caption', doc.toneClass)}>
                      {doc.ext}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-supporting font-medium text-foreground">
                        {displayName}
                      </span>
                      <span className="block truncate text-caption text-muted-foreground tabular">
                        {subLine}
                      </span>
                    </span>
                  </button>
                  <IconButton
                    size="xs"
                    variant="ghost"
                    aria-label="移除附件"
                    onClick={() => onRemoveAttachment(att)}
                  >
                    <X className="size-3.5" />
                  </IconButton>
                </div>
              );
            })}
          </div>
        ) : null}

        <RichMessageEditor
          ref={editorRef}
          disabled={disabled}
          placeholder={disabled ? '请先选择左侧会话' : '输入消息，@ 提及成员'}
          currentUserId={currentUserId}
          members={members}
          activePopover={activePopover}
          onSetPopover={onSetPopover}
          onSegmentsChange={onSegmentsChange}
          onSubmit={() => {
            if (canSend) onSend();
          }}
          onInspectResource={onInspectResource}
        />

        <div className="relative flex items-center gap-1 px-2.5 pb-2.5 pt-1">
          {emojiOpen && emojiPos ? (
            <div
              data-message-popover="emoji"
              role="dialog"
              aria-label="选择表情"
              style={{ position: 'fixed', left: emojiPos.left, top: emojiPos.top }}
              className="msg-anim-rise z-50 grid w-64 grid-cols-6 gap-1 rounded-2xl border border-border bg-popover/95 p-2 shadow-float backdrop-blur-xl"
            >
              {QUICK_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    editorRef.current?.insertText(em);
                    onSetPopover(null);
                  }}
                  className="flex h-9 items-center justify-center rounded-lg text-section-title transition-colors hover:bg-muted"
                >
                  {em}
                </button>
              ))}
            </div>
          ) : null}

          <IconButton
            type="button"
            size="sm"
            variant={emojiOpen ? 'secondary' : 'ghost'}
            aria-label="表情"
            title="表情"
            disabled={disabled}
            onClick={(e) => {
              e.stopPropagation();
              if (emojiOpen) {
                onSetPopover(null);
              } else {
                onSetPopover({
                  kind: 'emoji',
                  anchor: toAnchorBox(e.currentTarget.getBoundingClientRect()),
                });
              }
            }}
          >
            <Smile className="size-[19px]" />
          </IconButton>
          <IconButton
            type="button"
            size="sm"
            variant="ghost"
            aria-label="提及成员"
            title="提及成员 (@)"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (activePopover && activePopover.kind !== 'mention') onSetPopover(null);
              editorRef.current?.triggerAtMention();
            }}
          >
            <AtSign className="size-[19px]" />
          </IconButton>
          <IconButton
            type="button"
            size="sm"
            variant="ghost"
            aria-label="添加附件"
            title="添加附件"
            disabled={disabled}
            onClick={() => {
              onSetPopover(null);
              onPickFiles();
            }}
          >
            <Paperclip className="size-[19px]" />
          </IconButton>

          <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />

          <IconButton
            type="button"
            size="sm"
            variant="ghost"
            aria-label="插入任务或项目"
            title="插入任务、项目或资源"
            disabled={disabled}
            onClick={() => {
              onSetPopover(null);
              onOpenResourcePicker();
            }}
          >
            <PlusCircle className="size-[19px]" />
          </IconButton>

          <div className="flex-1" />

          <span className="mr-2 hidden text-caption text-muted-foreground sm:inline">
            Enter 发送
          </span>
          <Button
            type="button"
            size="sm"
            onClick={onSend}
            disabled={!canSend}
            className="rounded-xl px-4"
          >
            发送
            <Send className="ml-1.5 size-3.5" />
          </Button>
        </div>
      </div>
    </section>
  );
}
