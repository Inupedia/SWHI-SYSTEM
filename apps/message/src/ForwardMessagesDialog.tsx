import React, { useEffect, useMemo, useState } from 'react';
import type {
  ConversationSummary,
  FileAccessTier,
  MessageItem,
  UserAvatarSpec,
} from '@swhi/system-contracts';
import {
  Button,
  cn,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  ScrollArea,
  SearchInput,
} from '@swhi/system-ui';
import { renderTextWithThemedEmojis } from '@swhi/system-ui/themed-emoji';
import { Check, Forward } from '@swhi/system-ui/icons';
import type { ConversationMemberItem } from './api';
import {
  CONVERSATION_KIND_LABEL,
  formatMessageSummary,
  matchesPinyinQuery,
  resolveConversationPeerAvatar,
} from './chat-format';
import { ConversationAvatar } from './ConversationAvatar';
import {
  buildAttachmentGrantFields,
  DEFAULT_CHAT_FILE_ACCESS_TIER,
  DEFAULT_CHAT_FILE_EXPIRY_HOURS,
  draftHasFileRefs,
  FileSharePermissionBar,
  type ChatFileExpiryPreset,
} from './FileSharePermissionBar';

export interface ForwardMessagesDialogProps {
  open: boolean;
  messages: MessageItem[];
  conversations: ConversationSummary[];
  avatarByUserId?: Readonly<Record<string, UserAvatarSpec | null>>;
  membersByConv?: Readonly<Record<string, readonly ConversationMemberItem[]>>;
  currentUserId?: string | null;
  onClose: () => void;
  onConfirm: (
    targetConversationIds: string[],
    comment?: string,
    grantOptions?: { attachmentAccessTier?: FileAccessTier; attachmentExpiresAt?: string }
  ) => Promise<boolean>;
}

export function ForwardMessagesDialog({
  open,
  messages,
  conversations,
  avatarByUserId,
  membersByConv,
  currentUserId,
  onClose,
  onConfirm,
}: ForwardMessagesDialogProps) {
  const [query, setQuery] = useState('');
  const [selectedConvIds, setSelectedConvIds] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [accessTier, setAccessTier] = useState<FileAccessTier>(DEFAULT_CHAT_FILE_ACCESS_TIER);
  const [expiryHours, setExpiryHours] = useState<ChatFileExpiryPreset>(DEFAULT_CHAT_FILE_EXPIRY_HOURS);
  const [submitting, setSubmitting] = useState(false);

  const hasFiles = useMemo(
    () => messages.some((m) => draftHasFileRefs(m.attachments, m.segments)),
    [messages]
  );

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedConvIds([]);
      setComment('');
      setAccessTier(DEFAULT_CHAT_FILE_ACCESS_TIER);
      setExpiryHours(DEFAULT_CHAT_FILE_EXPIRY_HOURS);
    }
  }, [open]);

  const candidates = useMemo(
    () =>
      conversations.filter((c) => matchesPinyinQuery(`${c.title} ${c.projectId ?? ''}`, query)),
    [conversations, query]
  );

  const toggleConv = (id: string) => {
    setSelectedConvIds((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length >= 10
          ? prev
          : [...prev, id]
    );
  };

  const handleConfirm = async () => {
    if (selectedConvIds.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      const grantOptions = hasFiles ? buildAttachmentGrantFields(accessTier, expiryHours) : undefined;
      await onConfirm(selectedConvIds, comment, grantOptions);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent scrollable={false} className="max-w-lg gap-0 p-0 sm:p-0">
        <DialogHeader className="px-5 pb-3 pt-5">
          <DialogTitle>转发消息</DialogTitle>
          <DialogDescription>
            {messages.length === 1 ? (
              <>
                {`「${messages[0]!.senderDisplayName}：`}
                {renderTextWithThemedEmojis(
                  Array.from(formatMessageSummary(messages[0]!)).slice(0, 36).join(''),
                  { keyPrefix: `fwd-${messages[0]!.id}`, size: 16 }
                )}
                {'」'}
              </>
            ) : (
              `已选 ${messages.length} 条消息`
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="px-5 pb-3.5">
          <SearchInput
            autoFocus
            size="default"
            value={query}
            onChange={setQuery}
            onClear={() => setQuery('')}
            placeholder="搜索目标会话…"
          />
        </div>

        <ScrollArea className="h-[280px] max-h-[45dvh] border-t border-border/75">
          <div className="space-y-0.5 p-2">
            {candidates.length === 0 ? (
              <div className="py-12 text-center text-supporting text-muted-foreground">
                没有匹配的会话
              </div>
            ) : (
              candidates.map((conv) => {
                const picked = selectedConvIds.includes(conv.id);
                return (
                  <button
                    key={conv.id}
                    type="button"
                    data-ui-surface="custom-trigger"
                    onClick={() => toggleConv(conv.id)}
                    className={cn(
                      'flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors',
                      picked ? 'bg-primary/10 text-foreground' : 'hover:bg-muted/70'
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <ConversationAvatar
                        kind={conv.kind}
                        title={conv.title}
                        seed={conv.peerUserId ?? conv.id}
                        avatar={resolveConversationPeerAvatar(
                          conv,
                          avatarByUserId,
                          membersByConv,
                          currentUserId
                        )}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-control font-medium">{conv.title}</p>
                        <p className="truncate text-caption text-muted-foreground">
                          {CONVERSATION_KIND_LABEL[conv.kind]}
                          {conv.projectId ? ` · ${conv.projectId}` : ''}
                        </p>
                      </div>
                    </div>
                    <span
                      aria-hidden="true"
                      className={cn(
                        'flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors',
                        picked
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-transparent'
                      )}
                    >
                      {picked ? <Check className="size-3" strokeWidth={2.5} /> : null}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </ScrollArea>

        <div className="space-y-3 border-t border-border/75 bg-card px-5 py-3.5">
          {hasFiles ? (
            <FileSharePermissionBar
              compact
              accessTier={accessTier}
              expiryHours={expiryHours}
              disabled={submitting}
              onChangeAccessTier={setAccessTier}
              onChangeExpiryHours={setExpiryHours}
            />
          ) : null}
          <Input
            size="sm"
            value={comment}
            maxLength={1000}
            onChange={(e) => setComment(e.target.value)}
            placeholder="附加留言（选填）"
          />
          <div className="flex items-center justify-end gap-2">
            <Button size="sm" variant="outline" onClick={onClose}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={selectedConvIds.length === 0 || submitting}
              onClick={() => void handleConfirm()}
            >
              <Forward className="mr-1.5 size-3.5" />
              {submitting
                ? '转发中…'
                : selectedConvIds.length > 0
                  ? `转发 (${selectedConvIds.length})`
                  : '转发'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
