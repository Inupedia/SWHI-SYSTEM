import { AttachmentButton } from './AttachmentButton';
import React from 'react';
import type {
  BusinessResourceRef,
  BusinessResourceType,
  FileAccessTier,
  FileRef,
  MessageItem,
  MessageSegment,
} from '@swhi/system-contracts';
import {
  AiBorderBeam,
  Button,
  cn,
  IconButton,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@swhi/system-ui';
import { renderTextWithThemedEmojis, ThemedEmoji } from '@swhi/system-ui/themed-emoji';
import {
  ArrowDown,
  AtSignAnimatedIcon,
  CheckSquareAnimatedIcon,
  Code2,
  Forward,
  PaperclipAnimatedIcon,
  Pencil,
  Reply,
  SendAnimatedIcon,
  SmileAnimatedIcon,
  Square,
  X,
} from '@swhi/system-ui/icons';
import { AgentMentionToolbarMenu } from './agent-catalog';
import { ResourceInsertMenu } from './ResourceInsertMenu';
import type { ConversationMemberItem } from './api';
import { fileRefKey, formatMessageSummary } from './chat-format';
import {
  toAnchorBox,
  type ActiveMessagePopover,
  type AnchorBox,
} from './popover-types';
import { RichMessageEditor, type RichMessageEditorHandle } from './RichMessageEditor';
import { dispatchComposerClipboardPaste } from './rich-editor-handlers';
import {
  DEFAULT_CHAT_FILE_ACCESS_TIER,
  DEFAULT_CHAT_FILE_EXPIRY_HOURS,
  draftHasFileRefs,
  FileSharePermissionBar,
  type ChatFileExpiryPreset,
} from './FileSharePermissionBar';
import type { FileCardMeta } from './useFileMetadataCache';
import { formatTypingSummary, type TypingPeer } from './useRealtimePresence';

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
  canMentionAll?: boolean;
  typingUsers?: readonly Pick<TypingPeer, 'userId' | 'displayName'>[];
  attachments: FileRef[];
  draftSegments?: readonly MessageSegment[];
  attachmentAccessTier?: FileAccessTier;
  attachmentExpiryHours?: ChatFileExpiryPreset;
  onChangeAttachmentAccessTier?: (tier: FileAccessTier) => void;
  onChangeAttachmentExpiryHours?: (hours: ChatFileExpiryPreset) => void;
  fileMetaByKey: Record<string, FileCardMeta>;
  replyTarget: MessageItem | null;
  editingTarget?: MessageItem | null;
  selectionMode?: boolean;
  selectedCount?: number;
  unseenBelowCount: number;
  showScrollToLatest: boolean;
  activePopover: ActiveMessagePopover;
  onSetPopover: (next: ActiveMessagePopover) => void;
  onSegmentsChange: (segments: MessageSegment[]) => void;
  onRemoveAttachment: (ref: FileRef) => void;
  onPreviewAttachment: (ref: FileRef) => void;
  onCancelReply: () => void;
  onCancelEdit?: () => void;
  onForwardSelected?: () => void;
  onExitSelectionMode?: () => void;
  onOpenResourcePicker: (initialType?: BusinessResourceType | 'all') => void;
  onOpenTodoDialog?: () => void;
  onPickFiles: () => void;
  onPasteFileRefs?: (refs: FileRef[], names: string[]) => void;
  onUploadFiles?: (files: File[]) => void;
  onSend: () => void;
  onScrollToLatest: () => void;
  onInspectResource?: (resource: BusinessResourceRef, anchor: AnchorBox) => void;
  isAgentGenerating?: boolean;
  isComposerBeamActive?: boolean;
  onStopAgent?: () => void;
  onOpenAgentConversation?: (slug: string) => void;
}

export function MessageComposer({
  editorRef,
  disabled,
  canSend,
  currentUserId,
  members,
  canMentionAll = false,
  typingUsers = [],
  attachments,
  draftSegments,
  attachmentAccessTier = DEFAULT_CHAT_FILE_ACCESS_TIER,
  attachmentExpiryHours = DEFAULT_CHAT_FILE_EXPIRY_HOURS,
  onChangeAttachmentAccessTier,
  onChangeAttachmentExpiryHours,
  fileMetaByKey,
  replyTarget,
  editingTarget = null,
  selectionMode = false,
  selectedCount = 0,
  unseenBelowCount,
  showScrollToLatest,
  activePopover,
  onSetPopover,
  onSegmentsChange,
  onRemoveAttachment,
  onPreviewAttachment,
  onCancelReply,
  onCancelEdit,
  onForwardSelected,
  onExitSelectionMode,
  onOpenResourcePicker,
  onOpenTodoDialog,
  onPickFiles,
  onPasteFileRefs,
  onUploadFiles,
  onSend,
  onScrollToLatest,
  onInspectResource,
  isAgentGenerating = false,
  isComposerBeamActive,
  onStopAgent,
  onOpenAgentConversation,
}: MessageComposerProps) {
  const emojiOpen = activePopover?.kind === 'emoji';
  const emojiTriggerRef = React.useRef<HTMLButtonElement>(null);
  const beamActive = (isComposerBeamActive ?? isAgentGenerating) && !editingTarget && !disabled;

  if (selectionMode) {
    return (
      <section className="relative mx-auto w-full max-w-[1020px] shrink-0 px-4 pb-5 pt-2.5 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 shadow-soft">
          <span className="text-control font-medium text-foreground tabular">
            已选择 {selectedCount} 条消息
          </span>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={onExitSelectionMode}>取消</Button>
            <Button size="sm" disabled={selectedCount === 0} onClick={onForwardSelected}>
              <Forward className="mr-1.5 size-3.5" />批量转发
            </Button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="relative mx-auto w-full max-w-[1020px] shrink-0 px-4 pb-5 pt-2.5 sm:px-6 lg:px-8">
      {showScrollToLatest || unseenBelowCount > 0 ? (
        <Button
          type="button"
          size="xs"
          variant="outline"
          onClick={onScrollToLatest}
          className="msg-anim-rise absolute -top-10 left-1/2 z-20 -translate-x-1/2 rounded-full bg-popover/95 px-3.5 text-primary shadow-float backdrop-blur-md"
        >
          <ArrowDown className="mr-1.5 size-3.5" />
          <span>{unseenBelowCount > 0 ? `${unseenBelowCount} 条新消息` : '回到最新'}</span>
        </Button>
      ) : null}

      {typingUsers.length > 0 ? (
        <div
          data-testid="typing-indicator"
          aria-live="polite"
          className="mb-1.5 flex items-center gap-1.5 px-1 text-caption text-muted-foreground"
        >
          <span className="inline-flex items-center gap-0.5" aria-hidden="true">
            <span className="size-1 animate-pulse rounded-full bg-primary" />
            <span className="size-1 animate-pulse rounded-full bg-primary/70" />
            <span className="size-1 animate-pulse rounded-full bg-primary/40" />
          </span>
          <span className="truncate">{formatTypingSummary(typingUsers)}</span>
        </div>
      ) : null}

      <div
        onPaste={(e) => {
          dispatchComposerClipboardPaste(e, {
            disabled: disabled || Boolean(editingTarget),
            onUploadFiles,
            onPasteFileRefs,
          });
        }}
        onDragOver={(e) => {
          if (!disabled && onUploadFiles && !editingTarget) e.preventDefault();
        }}
        onDrop={(e) => {
          if (disabled || !onUploadFiles || editingTarget) return;
          const files = Array.from(e.dataTransfer?.files ?? []);
          if (files.length > 0) {
            e.preventDefault();
            onUploadFiles(files);
          }
        }}
        className={cn(
          'relative overflow-hidden rounded-lg border border-border bg-card transition-colors',
          'focus-within:border-primary/55 focus-within:ring-2 focus-within:ring-primary/10',
          editingTarget && 'border-primary/60',
          disabled && 'opacity-60'
        )}
      >
        <AiBorderBeam active={beamActive} preset="composer" testId="message-composer-beam" />
        {editingTarget ? (
          <div className="mx-3 mt-2.5 flex items-center gap-2 rounded-md bg-primary/10 px-3 py-1.5 text-supporting text-foreground">
            <Pencil className="size-3.5 shrink-0 text-primary" />
            <span className="flex-1 truncate">
              <strong className="font-medium text-primary">正在编辑消息</strong>
              ：{renderTextWithThemedEmojis(formatMessageSummary(editingTarget), {
                keyPrefix: `edit-${editingTarget.id}`,
                size: 16,
              })}
            </span>
            <IconButton
              size="xs"
              variant="ghost"
              aria-label="取消编辑"
              tooltip="取消编辑"
              onClick={onCancelEdit}
            >
              <X className="size-3.5" />
            </IconButton>
          </div>
        ) : replyTarget ? (
          <div className="mx-3 mt-2.5 flex items-center gap-2 rounded-md bg-muted/75 px-3 py-1.5 text-supporting text-muted-foreground">
            <Reply className="size-3.5 shrink-0 text-primary" />
            <span className="flex-1 truncate">
              <strong className="font-medium text-foreground">
                {replyTarget.senderDisplayName}
              </strong>
              ：{renderTextWithThemedEmojis(formatMessageSummary(replyTarget), {
                keyPrefix: `reply-${replyTarget.id}`,
                size: 16,
              })}
            </span>
            <IconButton
              size="xs"
              variant="ghost"
              aria-label="取消回复"
              tooltip="取消回复"
              onClick={onCancelReply}
            >
              <X className="size-3.5" />
            </IconButton>
          </div>
        ) : null}

        {attachments.length > 0 && !editingTarget ? (
          <div className="flex gap-2 overflow-x-auto px-3 pt-2.5">
            {attachments.map((att) => {
              const key = fileRefKey(att);
              return (
                <div key={key} className="flex w-64 shrink-0 items-center gap-1 rounded-lg bg-muted/70 pr-2">
                  <AttachmentButton draft file={att} meta={fileMetaByKey[key]} onPreview={onPreviewAttachment} />
                  <IconButton
                    size="xs"
                    variant="ghost"
                    aria-label="移除附件"
                    tooltip="移除附件"
                    onClick={() => onRemoveAttachment(att)}
                  >
                    <X className="size-3.5" />
                  </IconButton>
                </div>
              );
            })}
          </div>
        ) : null}

        {draftHasFileRefs(attachments, draftSegments) &&
        onChangeAttachmentAccessTier &&
        onChangeAttachmentExpiryHours ? (
          <FileSharePermissionBar
            accessTier={attachmentAccessTier}
            expiryHours={attachmentExpiryHours}
            disabled={disabled}
            onChangeAccessTier={onChangeAttachmentAccessTier}
            onChangeExpiryHours={onChangeAttachmentExpiryHours}
          />
        ) : null}

        <RichMessageEditor
          ref={editorRef}
          disabled={disabled}
          placeholder={disabled ? '请先选择左侧会话' : '输入消息，@ 提及成员，/ 插入代码块、文件、任务、应用或待办'}
          currentUserId={currentUserId}
          members={members}
          canMentionAll={canMentionAll}
          disableSlashCommands={Boolean(editingTarget)}
          activePopover={activePopover}
          onSetPopover={onSetPopover}
          onSegmentsChange={onSegmentsChange}
          onSubmit={() => {
            if (canSend) onSend();
          }}
          onOpenSlashTodoDialog={onOpenTodoDialog}
          onPickFiles={onPickFiles}
          onOpenResourcePicker={onOpenResourcePicker}
          onPasteFileRefs={onPasteFileRefs}
          onUploadFiles={onUploadFiles}
          onInspectResource={onInspectResource}
        />

        <div className="relative flex items-center gap-1 px-2.5 pb-2.5 pt-1">
          <Popover
            open={emojiOpen}
            onOpenChange={(next) => {
              if (!next) {
                if (emojiOpen) onSetPopover(null);
              } else {
                const rect = emojiTriggerRef.current?.getBoundingClientRect();
                onSetPopover({
                  kind: 'emoji',
                  anchor: rect
                    ? toAnchorBox(rect)
                    : { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 },
                });
              }
            }}
          >
            <PopoverTrigger asChild>
              <IconButton
                ref={emojiTriggerRef}
                type="button"
                size="sm"
                variant={emojiOpen ? 'secondary' : 'ghost'}
                aria-label="表情"
                tooltip="表情"
                disabled={disabled}
              >
                <SmileAnimatedIcon className="size-[19px]" />
              </IconButton>
            </PopoverTrigger>
            <PopoverContent
              side="top"
              align="start"
              sideOffset={8}
              data-message-popover="emoji"
              aria-label="选择表情"
              onOpenAutoFocus={(e) => e.preventDefault()}
              className="grid w-72 grid-cols-6 gap-1 p-2"
            >
              {QUICK_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  data-ui-surface="custom-trigger"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    editorRef.current?.insertText(em);
                    onSetPopover(null);
                  }}
                  aria-label={`表情 ${em}`}
                  className="flex h-11 items-center justify-center rounded-md text-section-title transition-colors hover:bg-muted"
                >
                  <ThemedEmoji emoji={em} size={26} />
                </button>
              ))}
            </PopoverContent>
          </Popover>

          <IconButton
            type="button"
            size="sm"
            variant="ghost"
            aria-label="提及成员"
            tooltip="提及成员 (@)"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (activePopover && activePopover.kind !== 'mention') onSetPopover(null);
              editorRef.current?.triggerAtMention();
            }}
          >
            <AtSignAnimatedIcon className="size-[19px]" />
          </IconButton>
          <IconButton
            type="button"
            size="sm"
            variant="ghost"
            aria-label="插入代码块"
            tooltip="插入代码块 (/code)"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onSetPopover(null);
              editorRef.current?.insertCodeBlock();
            }}
          >
            <Code2 className="size-[19px]" />
          </IconButton>
          {!editingTarget ? (
            <IconButton
              type="button"
              size="sm"
              variant="ghost"
              aria-label="添加附件"
              tooltip="添加附件"
              disabled={disabled}
              onClick={() => {
                onSetPopover(null);
                onPickFiles();
              }}
            >
              <PaperclipAnimatedIcon className="size-[19px]" />
            </IconButton>
          ) : null}

          <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />

          <ResourceInsertMenu
            disabled={disabled}
            onBeforeOpen={() => onSetPopover(null)}
            onSelect={onOpenResourcePicker}
          />
          {!editingTarget && onOpenTodoDialog ? (
            <IconButton
              type="button"
              size="sm"
              variant="ghost"
              aria-label="新建待办任务"
              tooltip="新建待办任务 (/todo)"
              disabled={disabled}
              onClick={() => {
                onSetPopover(null);
                onOpenTodoDialog();
              }}
            >
              <CheckSquareAnimatedIcon className="size-[19px]" />
            </IconButton>
          ) : null}
          {!editingTarget ? (
            <AgentMentionToolbarMenu
              disabled={disabled}
              onBeforeOpen={() => onSetPopover(null)}
              onInsertMention={(prefix) => {
                editorRef.current?.insertText(prefix);
                editorRef.current?.focus();
              }}
              onOpenAgentConversation={onOpenAgentConversation}
            />
          ) : null}

          <div className="flex-1" />

          <span className="mr-2 hidden text-caption text-muted-foreground sm:inline">
            Shift + Enter 换行
          </span>
          {isAgentGenerating && onStopAgent && !editingTarget ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              data-testid="message-stop-agent"
              tooltip="停止当前智能体流式生成"
              onClick={onStopAgent}
              className="gap-1.5 border border-border/80 px-3"
            >
              <Square className="size-3 fill-current text-destructive" aria-hidden="true" />
              <span>停止</span>
            </Button>
          ) : null}
          <Button type="button" size="sm" onClick={onSend} disabled={!canSend} className="px-4">
            {editingTarget ? '保存' : '发送'}
            <SendAnimatedIcon className="ml-1.5 size-3.5" />
          </Button>
        </div>
      </div>
    </section>
  );
}
