import React, { useEffect, useMemo, useState } from 'react';
import type { ConversationSummary, MessageItem } from '@swhi/system-contracts';
import {
  Button,
  cn,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  ScrollArea,
  SearchInput,
} from '@swhi/system-ui';
import { renderTextWithThemedEmojis } from '@swhi/system-ui/themed-emoji';
import { Check, Forward } from '@swhi/system-ui/icons';
import {
  CONVERSATION_KIND_LABEL,
  formatMessageSummary,
  matchesPinyinQuery,
} from './chat-format';
import { ConversationAvatar } from './ConversationSidebar';

export interface ForwardMessagesDialogProps {
  open: boolean;
  messages: MessageItem[];
  conversations: ConversationSummary[];
  onClose: () => void;
  onConfirm: (targetConversationIds: string[], comment?: string) => Promise<boolean>;
}

export function ForwardMessagesDialog({
  open,
  messages,
  conversations,
  onClose,
  onConfirm,
}: ForwardMessagesDialogProps) {
  const [query, setQuery] = useState('');
  const [selectedConvIds, setSelectedConvIds] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedConvIds([]);
      setComment('');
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
      await onConfirm(selectedConvIds, comment);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>转发消息</DialogTitle>
          <DialogDescription>
            {messages.length === 1 ? (
              <>
                {`转发「${messages[0]!.senderDisplayName}：`}
                {renderTextWithThemedEmojis(
                  Array.from(formatMessageSummary(messages[0]!)).slice(0, 36).join(''),
                  { keyPrefix: `fwd-${messages[0]!.id}`, size: 16 }
                )}
                {'」'}
              </>
            ) : (
              `已选 ${messages.length} 条消息，可同时转发至多个会话`
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-1">
          <SearchInput
            size="sm"
            value={query}
            onChange={setQuery}
            onClear={() => setQuery('')}
            placeholder="搜索目标会话"
          />

          <ScrollArea className="h-52 rounded-lg border border-border/80 bg-card">
            <div className="space-y-0.5 p-1.5">
              {candidates.length === 0 ? (
                <div className="py-10 text-center text-supporting text-muted-foreground">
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
                        'flex w-full items-center justify-between gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors',
                        picked ? 'bg-primary/10 text-foreground' : 'hover:bg-muted/70'
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <ConversationAvatar
                          kind={conv.kind}
                          title={conv.title}
                          seed={conv.peerUserId ?? conv.id}
                          avatar={conv.peerAvatar}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-supporting font-medium">{conv.title}</p>
                          <p className="truncate text-caption text-muted-foreground">
                            {CONVERSATION_KIND_LABEL[conv.kind]}
                            {conv.projectId ? ` · ${conv.projectId}` : ''}
                          </p>
                        </div>
                      </div>
                      {picked ? <Check className="size-4 shrink-0 text-primary" /> : null}
                    </button>
                  );
                })
              )}
            </div>
          </ScrollArea>

          <Input
            size="sm"
            value={comment}
            maxLength={1000}
            onChange={(e) => setComment(e.target.value)}
            placeholder="附加留言（选填）"
          />
        </div>

        <DialogFooter>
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
              ? '转发中...'
              : selectedConvIds.length > 0
                ? `转发 (${selectedConvIds.length})`
                : '转发'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
