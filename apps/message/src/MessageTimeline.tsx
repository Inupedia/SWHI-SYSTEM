import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import type { BusinessResourceRef, FileRef, MessageItem } from '@swhi/system-contracts';
import { Button } from '@swhi/system-ui';
import { History } from '@swhi/system-ui/icons';
import { formatDateDivider, isSameCalendarDay } from './chat-format';
import { MessageBubbleRow } from './MessageBubbleRow';

export interface DisplayMessageItem extends MessageItem {
  sendState?: 'sending' | 'sent' | 'failed';
  sendError?: string;
}

export interface MessageTimelineHandle {
  scrollToBottom: (behavior?: ScrollBehavior) => void;
  scrollToMessage: (messageId: string) => void;
  isNearBottom: () => boolean;
}

export interface MessageTimelineProps {
  conversationId: string;
  conversationName: string;
  currentUserId: string | null;
  messages: DisplayMessageItem[];
  hasMore: boolean;
  onLoadOlder: () => void;
  onReply: (msg: DisplayMessageItem) => void;
  onConvertToTask: (msg: DisplayMessageItem) => void;
  onOpenTask: (taskId: string, sourceMessageId?: string) => void;
  onPreviewFile: (ref: FileRef) => void;
  onRetrySend: (msg: DisplayMessageItem) => void;
  onMentionUser: (user: { id: string; label: string }) => void;
  onDirectMessageUser: (user: { id: string; label: string }) => void;
  onNearBottomChange: (nearBottom: boolean) => void;
  onReachedBottom: (latestSeq: number) => void;
}

export const MessageTimeline = forwardRef<MessageTimelineHandle, MessageTimelineProps>(
  function MessageTimeline(
    {
      conversationId,
      conversationName,
      currentUserId,
      messages,
      hasMore,
      onLoadOlder,
      onReply,
      onConvertToTask,
      onOpenTask,
      onPreviewFile,
      onRetrySend,
      onMentionUser,
      onDirectMessageUser,
      onNearBottomChange,
      onReachedBottom,
    },
    ref
  ) {
    const scrollerRef = useRef<HTMLDivElement>(null);
    const lastConvIdRef = useRef<string | null>(null);
    const lastCountRef = useRef(0);
    const nearBottomRef = useRef(true);

    const [openMenuId, setOpenMenuId] = useState<string | null>(null);
    const [flashedId, setFlashedId] = useState<string | null>(null);
    const [contactCard, setContactCard] = useState<{
      id: string;
      label: string;
      msgId: string;
    } | null>(null);

    const checkNearBottom = useCallback(() => {
      const el = scrollerRef.current;
      if (!el) return true;
      return el.scrollHeight - el.scrollTop - el.clientHeight < 48;
    }, []);

    const scrollToBottom = useCallback(
      (behavior: ScrollBehavior = 'auto') => {
        const el = scrollerRef.current;
        if (!el) return;
        el.scrollTo({ top: el.scrollHeight, behavior });
        nearBottomRef.current = true;
        onNearBottomChange(true);
      },
      [onNearBottomChange]
    );

    const scrollToMessage = useCallback((messageId: string) => {
      const el = scrollerRef.current?.querySelector<HTMLElement>(
        `[data-message-item="${CSS.escape(messageId)}"]`
      );
      if (!el) return;
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      setFlashedId(null);
      window.requestAnimationFrame(() => setFlashedId(messageId));
      window.setTimeout(() => setFlashedId((cur) => (cur === messageId ? null : cur)), 1300);
    }, []);

    useImperativeHandle(
      ref,
      () => ({ scrollToBottom, scrollToMessage, isNearBottom: checkNearBottom }),
      [checkNearBottom, scrollToBottom, scrollToMessage]
    );

    useEffect(() => {
      const switched = lastConvIdRef.current !== conversationId;
      const grew = messages.length > lastCountRef.current;
      const lastMsg = messages[messages.length - 1];
      const sentByMe = Boolean(lastMsg && currentUserId && lastMsg.senderUserId === currentUserId);
      if (switched) {
        setOpenMenuId(null);
        setContactCard(null);
        window.requestAnimationFrame(() => scrollToBottom('auto'));
      } else if (grew && (nearBottomRef.current || sentByMe)) {
        window.requestAnimationFrame(() => scrollToBottom('smooth'));
      }
      lastConvIdRef.current = conversationId;
      lastCountRef.current = messages.length;
    }, [conversationId, currentUserId, messages, scrollToBottom]);

    const msgById = new Map(messages.map((m) => [m.id, m]));

    const handleScroll = () => {
      const near = checkNearBottom();
      if (near !== nearBottomRef.current) {
        nearBottomRef.current = near;
        onNearBottomChange(near);
      }
      if (near) {
        const lastConfirmed = [...messages]
          .reverse()
          .find((m) => !m.sendState || m.sendState === 'sent');
        if (lastConfirmed) onReachedBottom(lastConfirmed.seq);
      }
    };

    const handleResourceClick = (refItem: BusinessResourceRef, msgId: string) => {
      if (refItem.type === 'user') {
        setContactCard({ id: refItem.id, label: refItem.label || refItem.id, msgId });
        return;
      }
      if (refItem.type === 'task') {
        onOpenTask(refItem.id, msgId);
        return;
      }
      if (refItem.type === 'file' || refItem.type === 'drawing' || refItem.type === 'submission') {
        const fRef: FileRef = refItem.versionId
          ? { v: 1, resourceId: refItem.id, revision: { mode: 'pinned', versionId: refItem.versionId } }
          : { v: 1, resourceId: refItem.id, revision: { mode: 'latest' } };
        onPreviewFile(fRef);
      }
    };

    return (
      <div
        ref={scrollerRef}
        role="log"
        aria-label="聊天记录"
        tabIndex={0}
        onScroll={handleScroll}
        onClick={() => {
          if (openMenuId) setOpenMenuId(null);
          if (contactCard) setContactCard(null);
        }}
        className="flex-1 overflow-y-auto overscroll-contain bg-background"
      >
        <div className="mx-auto flex min-h-full w-full max-w-[1020px] flex-col gap-5 px-4 py-5 sm:px-6 lg:px-10">
          {hasMore ? (
            <div className="flex justify-center">
              <Button size="xs" variant="ghost" onClick={onLoadOlder} className="text-muted-foreground">
                <History className="mr-1.5 size-3.5" />
                加载更早消息
              </Button>
            </div>
          ) : null}

          {messages.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center py-16 text-center">
              <p className="text-control font-medium text-muted-foreground">
                和 {conversationName} 打个招呼吧
              </p>
            </div>
          ) : null}

          {messages.map((msg, idx) => {
            const prev = idx > 0 ? messages[idx - 1] : null;
            const showDate = !prev || !isSameCalendarDay(prev.createdAt, msg.createdAt);
            const quoted = msg.replyToMessageId ? msgById.get(msg.replyToMessageId) : undefined;
            return (
              <React.Fragment key={msg.id}>
                {showDate ? (
                  <div className="flex items-center justify-center gap-4 text-caption text-muted-foreground">
                    <span className="h-px max-w-16 flex-1 bg-border" />
                    <span className="tabular">{formatDateDivider(msg.createdAt)}</span>
                    <span className="h-px max-w-16 flex-1 bg-border" />
                  </div>
                ) : null}

                <MessageBubbleRow
                  msg={msg}
                  quoted={quoted}
                  currentUserId={currentUserId}
                  flashed={flashedId === msg.id}
                  menuOpen={openMenuId === msg.id}
                  contactCard={contactCard?.msgId === msg.id ? contactCard : null}
                  onToggleMenu={() => setOpenMenuId((cur) => (cur === msg.id ? null : msg.id))}
                  onOpenContact={(u) => setContactCard({ ...u, msgId: msg.id })}
                  onCloseContact={() => setContactCard(null)}
                  onJumpToMessage={scrollToMessage}
                  onResourceClick={(r) => handleResourceClick(r, msg.id)}
                  onReply={onReply}
                  onConvertToTask={onConvertToTask}
                  onOpenTask={onOpenTask}
                  onPreviewFile={onPreviewFile}
                  onRetrySend={onRetrySend}
                  onMentionUser={onMentionUser}
                  onDirectMessageUser={onDirectMessageUser}
                />
              </React.Fragment>
            );
          })}
        </div>
      </div>
    );
  }
);
