import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type {
  AgentStatusEvent,
  BusinessResourceRef,
  ConversationKind,
  FileRef,
  MessageItem,
  UserAvatarSpec,
} from '@swhi/system-contracts';
import { Button } from '@swhi/system-ui';
import { Bot, History } from '@swhi/system-ui/icons';
import type { ConversationMemberItem } from './api';
import {
  formatDateDivider,
  isSameCalendarDay,
  shouldGroupWithPrevious,
} from './chat-format';
import { MessageBubbleRow } from './MessageBubbleRow';
import type { ActiveMessagePopover, AnchorBox } from './popover-types';
import { TimelinePopovers } from './TimelinePopovers';
import type { FileCardMeta } from './useFileMetadataCache';
import { computeMessageReadReceipt } from './useRealtimePresence';

export interface DisplayMessageItem extends MessageItem {
  sendState?: 'sending' | 'sent' | 'failed';
  sendError?: string;
}

export interface MessageTimelineHandle {
  scrollToBottom: (behavior?: ScrollBehavior) => void;
  scrollToMessage: (messageId: string) => void;
  isNearBottom: () => boolean;
}

const AGENT_PHASE_LABEL: Record<AgentStatusEvent['phase'], string> = {
  idle: '',
  thinking: '正在思考...',
  calling_tool: '正在调用工具...',
  responding: '正在组织回复...',
};

export interface MessageTimelineProps {
  conversationId: string;
  conversationName: string;
  conversationKind?: ConversationKind;
  members?: readonly ConversationMemberItem[];
  currentUserId: string | null;
  avatarByUserId?: Record<string, UserAvatarSpec | null>;
  messages: DisplayMessageItem[];
  hasMore: boolean;
  agentStatus?: AgentStatusEvent | null;
  selectionMode?: boolean;
  selectedMessageIds?: readonly string[];
  onToggleSelectMessage?: (messageId: string) => void;
  onEnterSelectionMode?: (initialMsgId: string) => void;
  fileMetaByKey: Record<string, FileCardMeta>;
  reactionsByMsg: Record<string, Record<string, number>>;
  activePopover: ActiveMessagePopover;
  onSetPopover: (next: ActiveMessagePopover) => void;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onLoadOlder: () => void;
  onReply: (msg: DisplayMessageItem) => void;
  onCopyMessage?: (msg: DisplayMessageItem) => void;
  onEditMessage?: (msg: DisplayMessageItem) => void;
  onForwardMessage?: (msg: DisplayMessageItem) => void;
  onRecallMessage?: (msg: DisplayMessageItem) => void;
  onConvertToTask: (msg: DisplayMessageItem) => void;
  onOpenTask: (taskId: string, sourceMessageId?: string) => void;
  onPreviewFile: (ref: FileRef) => void;
  onRevealFile?: (ref: FileRef) => void;
  onOpenApp?: (appId: string, route?: string) => void;
  onRetrySend: (msg: DisplayMessageItem) => void;
  onEditFailed: (msg: DisplayMessageItem) => void;
  onDiscardFailed: (msg: DisplayMessageItem) => void;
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
      conversationKind,
      members = [],
      currentUserId,
      avatarByUserId,
      messages,
      hasMore,
      agentStatus,
      selectionMode = false,
      selectedMessageIds = [],
      onToggleSelectMessage,
      onEnterSelectionMode,
      fileMetaByKey,
      reactionsByMsg,
      activePopover,
      onSetPopover,
      onToggleReaction,
      onLoadOlder,
      onReply,
      onCopyMessage,
      onEditMessage,
      onForwardMessage,
      onRecallMessage,
      onConvertToTask,
      onOpenTask,
      onPreviewFile,
      onRevealFile,
      onOpenApp,
      onRetrySend,
      onEditFailed,
      onDiscardFailed,
      onMentionUser,
      onDirectMessageUser,
      onNearBottomChange,
      onReachedBottom,
    },
    ref
  ) {
    const scrollerRef = useRef<HTMLDivElement>(null);
    const lastConvIdRef = useRef<string | null>(null);
    const lastFirstIdRef = useRef<string | null>(null);
    const lastNewestIdRef = useRef<string | null>(null);
    const prependSnapshotRef = useRef<{ scrollHeight: number; scrollTop: number } | null>(null);
    const nearBottomRef = useRef(true);

    const [flashedId, setFlashedId] = useState<string | null>(null);

    const checkNearBottom = useCallback(() => {
      const el = scrollerRef.current;
      if (!el) return true;
      return el.scrollHeight - el.scrollTop - el.clientHeight < 48;
    }, []);

    const scrollToBottom = useCallback(
      (behavior: ScrollBehavior = 'auto') => {
        const el = scrollerRef.current;
        if (!el) return;
        if (typeof el.scrollTo === 'function') {
          el.scrollTo({ top: el.scrollHeight, behavior });
        } else {
          el.scrollTop = el.scrollHeight;
        }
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

    useLayoutEffect(() => {
      const el = scrollerRef.current;
      const switched = lastConvIdRef.current !== conversationId;
      const firstId = messages[0]?.id ?? null;
      const newestMsg = messages[messages.length - 1] ?? null;
      const newestId = newestMsg?.id ?? null;

      if (switched) {
        prependSnapshotRef.current = null;
        window.requestAnimationFrame(() => scrollToBottom('auto'));
      } else if (
        firstId !== lastFirstIdRef.current &&
        newestId === lastNewestIdRef.current &&
        el &&
        prependSnapshotRef.current
      ) {
        const delta = el.scrollHeight - prependSnapshotRef.current.scrollHeight;
        el.scrollTop = prependSnapshotRef.current.scrollTop + Math.max(0, delta);
        prependSnapshotRef.current = null;
      } else if (newestId && newestId !== lastNewestIdRef.current) {
        const sentByMe = Boolean(
          newestMsg && currentUserId && newestMsg.senderUserId === currentUserId
        );
        if (nearBottomRef.current || sentByMe) {
          window.requestAnimationFrame(() => scrollToBottom('smooth'));
        }
      }

      lastConvIdRef.current = conversationId;
      lastFirstIdRef.current = firstId;
      lastNewestIdRef.current = newestId;
    }, [conversationId, currentUserId, messages, scrollToBottom]);

    const activePopoverRef = useRef(activePopover);
    activePopoverRef.current = activePopover;
    const onSetPopoverRef = useRef(onSetPopover);
    onSetPopoverRef.current = onSetPopover;

    useEffect(() => {
      const kind = activePopoverRef.current?.kind;
      if (kind === 'messageMenu' || kind === 'contactCard' || kind === 'readReceipts') {
        onSetPopoverRef.current(null);
      }
    }, [conversationId]);

    const msgById = new Map(messages.map((m) => [m.id, m]));
    const selectedSet = new Set(selectedMessageIds);

    const handleScroll = () => {
      if (
        activePopover?.kind === 'messageMenu' ||
        activePopover?.kind === 'contactCard' ||
        activePopover?.kind === 'readReceipts'
      ) {
        onSetPopover(null);
      }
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

    const handleLoadOlderClick = () => {
      const el = scrollerRef.current;
      if (el) {
        prependSnapshotRef.current = {
          scrollHeight: el.scrollHeight,
          scrollTop: el.scrollTop,
        };
      }
      onLoadOlder();
    };

    const handleResourceClick = (refItem: BusinessResourceRef, msgId: string, anchor: AnchorBox) => {
      if (refItem.type === 'user') {
        onSetPopover({
          kind: 'contactCard',
          anchor,
          user: { id: refItem.id, label: refItem.label || refItem.id },
        });
        return;
      }
      if (refItem.type === 'task') {
        if (refItem.provider === 'production.management') {
          onOpenApp?.('production.management', refItem.route || '/projects');
          return;
        }
        onOpenTask(refItem.id, msgId);
        return;
      }
      if (refItem.type === 'project' || refItem.type === 'department') {
        onOpenApp?.(
          'production.management',
          refItem.route || `/projects/${encodeURIComponent(refItem.projectId ?? refItem.id)}`
        );
        return;
      }
      if (refItem.type === 'submission' && refItem.provider === 'production.management') {
        onOpenApp?.('production.management', refItem.route || '/projects');
        return;
      }
      if (refItem.type === 'file' || refItem.type === 'drawing' || refItem.type === 'submission') {
        const fRef: FileRef = refItem.versionId
          ? { v: 1, resourceId: refItem.id, revision: { mode: 'pinned', versionId: refItem.versionId } }
          : { v: 1, resourceId: refItem.id, revision: { mode: 'latest' } };
        onPreviewFile(fRef);
      }
    };

    const menuMsg =
      activePopover?.kind === 'messageMenu' ? (msgById.get(activePopover.msgId) ?? null) : null;
    const receiptMsg =
      activePopover?.kind === 'readReceipts' ? (msgById.get(activePopover.msgId) ?? null) : null;
    const latestOwnConfirmedId =
      [...messages]
        .reverse()
        .find(
          (m) =>
            Boolean(currentUserId && m.senderUserId === currentUserId) &&
            (m.senderKind ?? 'user') === 'user' &&
            !m.recalledAt &&
            !m.sendState
        )?.id ?? null;

    return (
      <div
        ref={scrollerRef}
        role="log"
        aria-label="聊天记录"
        tabIndex={0}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto overscroll-contain bg-background"
      >
        <div className="mx-auto flex min-h-full w-full max-w-[1020px] flex-col gap-1 px-4 py-3 sm:px-6 lg:px-8">
          {hasMore ? (
            <div className="mb-3 flex justify-center">
              <Button
                size="xs"
                variant="ghost"
                onClick={handleLoadOlderClick}
                className="text-muted-foreground"
              >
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
            const next = idx < messages.length - 1 ? messages[idx + 1] : null;
            const showDate = !prev || !isSameCalendarDay(prev.createdAt, msg.createdAt);
            const grouped = Boolean(prev && !showDate && shouldGroupWithPrevious(prev, msg));
            const nextGrouped = Boolean(
              next && isSameCalendarDay(msg.createdAt, next.createdAt) && shouldGroupWithPrevious(msg, next)
            );
            const quoted = msg.replyToMessageId ? msgById.get(msg.replyToMessageId) : undefined;
            const isOwnConfirmed =
              Boolean(currentUserId && msg.senderUserId === currentUserId) &&
              (msg.senderKind ?? 'user') === 'user' &&
              !msg.recalledAt &&
              !msg.sendState;
            const readReceipt =
              isOwnConfirmed && members.length > 0
                ? computeMessageReadReceipt({
                    messageSeq: msg.seq,
                    senderUserId: msg.senderUserId,
                    conversationKind,
                    members,
                  })
                : null;
            const readReceiptPersistent =
              msg.id === latestOwnConfirmedId ||
              !nextGrouped ||
              (activePopover?.kind === 'readReceipts' && activePopover.msgId === msg.id);
            return (
              <React.Fragment key={msg.id}>
                {showDate ? (
                  <div className="my-1 flex items-center justify-center gap-4 text-caption text-muted-foreground">
                    <span className="h-px max-w-16 flex-1 bg-border" />
                    <span className="tabular">{formatDateDivider(msg.createdAt)}</span>
                    <span className="h-px max-w-16 flex-1 bg-border" />
                  </div>
                ) : null}

                <MessageBubbleRow
                  msg={msg}
                  quoted={quoted}
                  grouped={grouped}
                  currentUserId={currentUserId}
                  senderAvatar={avatarByUserId?.[msg.senderUserId]}
                  flashed={flashedId === msg.id}
                  selectionMode={selectionMode}
                  selected={selectedSet.has(msg.id)}
                  onToggleSelect={onToggleSelectMessage}
                  fileMetaByKey={fileMetaByKey}
                  reactions={reactionsByMsg[msg.id]}
                  readReceipt={readReceipt}
                  readReceiptPersistent={readReceiptPersistent}
                  onOpenReadReceipts={(msgId, anchor) => {
                    if (activePopover?.kind === 'readReceipts' && activePopover.msgId === msgId) {
                      onSetPopover(null);
                    } else {
                      onSetPopover({ kind: 'readReceipts', msgId, anchor });
                    }
                  }}
                  onToggleReaction={onToggleReaction}
                  onOpenMenu={(msgId, anchor) => {
                    if (activePopover?.kind === 'messageMenu' && activePopover.msgId === msgId) {
                      onSetPopover(null);
                    } else {
                      onSetPopover({ kind: 'messageMenu', msgId, anchor });
                    }
                  }}
                  onOpenContact={(user, anchor) =>
                    onSetPopover({ kind: 'contactCard', user, anchor })
                  }
                  onJumpToMessage={scrollToMessage}
                  onResourceClick={(r, anchor) => handleResourceClick(r, msg.id, anchor)}
                  onReply={onReply}
                  onForward={onForwardMessage}
                  onOpenTask={onOpenTask}
                  onPreviewFile={onPreviewFile}
                  onRevealFile={onRevealFile}
                  onOpenApp={onOpenApp}
                  onRetrySend={onRetrySend}
                  onEditFailed={onEditFailed}
                  onDiscardFailed={onDiscardFailed}
                />
              </React.Fragment>
            );
          })}

          {agentStatus && agentStatus.phase !== 'idle' ? (
            <div
              data-testid="agent-status-indicator"
              className="mt-2 inline-flex items-center gap-2 self-start rounded-full border border-primary/25 bg-primary/8 px-3 py-1 text-caption text-primary"
            >
              <Bot className="size-3.5 animate-pulse" />
              <span className="font-medium">{agentStatus.agentDisplayName}</span>
              <span>{agentStatus.detail || AGENT_PHASE_LABEL[agentStatus.phase]}</span>
            </div>
          ) : null}
        </div>

        <TimelinePopovers
          activePopover={activePopover}
          menuMsg={menuMsg}
          receiptMsg={receiptMsg}
          conversationKind={conversationKind}
          members={members}
          currentUserId={currentUserId}
          avatarByUserId={avatarByUserId}
          onSetPopover={onSetPopover}
          onToggleReaction={onToggleReaction}
          onReply={onReply}
          onCopyMessage={onCopyMessage}
          onEditMessage={onEditMessage}
          onForwardMessage={onForwardMessage}
          onEnterSelectionMode={onEnterSelectionMode}
          onConvertToTask={onConvertToTask}
          onOpenTask={onOpenTask}
          onRecallMessage={onRecallMessage}
          onDirectMessageUser={onDirectMessageUser}
          onMentionUser={onMentionUser}
        />
      </div>
    );
  }
);
