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
  BusinessResourceRef,
  FileRef,
  MessageItem,
  UserAvatarSpec,
} from '@swhi/system-contracts';
import { Button, UserAvatar } from '@swhi/system-ui';
import {
  AtSign,
  CheckSquare,
  History,
  MessageCircle,
  Reply,
} from '@swhi/system-ui/icons';
import {
  formatDateDivider,
  getAvatarToneClass,
  isSameCalendarDay,
  shouldGroupWithPrevious,
} from './chat-format';
import { MessageBubbleRow } from './MessageBubbleRow';
import {
  computeFloatingCoords,
  type ActiveMessagePopover,
  type AnchorBox,
} from './popover-types';
import type { FileCardMeta } from './useFileMetadataCache';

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
  avatarByUserId?: Record<string, UserAvatarSpec | null>;
  messages: DisplayMessageItem[];
  hasMore: boolean;
  fileMetaByKey: Record<string, FileCardMeta>;
  reactionsByMsg: Record<string, Record<string, number>>;
  activePopover: ActiveMessagePopover;
  onSetPopover: (next: ActiveMessagePopover) => void;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onLoadOlder: () => void;
  onReply: (msg: DisplayMessageItem) => void;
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
      currentUserId,
      avatarByUserId,
      messages,
      hasMore,
      fileMetaByKey,
      reactionsByMsg,
      activePopover,
      onSetPopover,
      onToggleReaction,
      onLoadOlder,
      onReply,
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

    // P2 fix: distinguish prepending older history from appending newer messages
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
        // Older messages were prepended: preserve exact viewport scroll offset
        const delta = el.scrollHeight - prependSnapshotRef.current.scrollHeight;
        el.scrollTop = prependSnapshotRef.current.scrollTop + Math.max(0, delta);
        prependSnapshotRef.current = null;
      } else if (newestId && newestId !== lastNewestIdRef.current) {
        // Genuine new message appended at the bottom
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
      if (kind === 'messageMenu' || kind === 'contactCard') {
        onSetPopoverRef.current(null);
      }
    }, [conversationId]);

    const msgById = new Map(messages.map((m) => [m.id, m]));

    const handleScroll = () => {
      if (activePopover?.kind === 'messageMenu' || activePopover?.kind === 'contactCard') {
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

    const menuPopover = activePopover?.kind === 'messageMenu' ? activePopover : null;
    const menuMsg = menuPopover ? msgById.get(menuPopover.msgId) ?? null : null;
    const menuPos =
      menuPopover && menuMsg
        ? computeFloatingCoords(menuPopover.anchor, 176, 128, { align: 'right' })
        : null;

    const contactPopover = activePopover?.kind === 'contactCard' ? activePopover : null;
    const contactPos = contactPopover
      ? computeFloatingCoords(
          contactPopover.anchor,
          248,
          contactPopover.user.id === currentUserId ? 88 : 176,
          { align: 'left' }
        )
      : null;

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
            const showDate = !prev || !isSameCalendarDay(prev.createdAt, msg.createdAt);
            const grouped = Boolean(prev && !showDate && shouldGroupWithPrevious(prev, msg));
            const quoted = msg.replyToMessageId ? msgById.get(msg.replyToMessageId) : undefined;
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
                  fileMetaByKey={fileMetaByKey}
                  reactions={reactionsByMsg[msg.id]}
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
        </div>

        {menuPopover && menuMsg && menuPos ? (
          <div
            data-message-popover="messageMenu"
            role="menu"
            style={{ position: 'fixed', left: menuPos.left, top: menuPos.top }}
            onClick={(e) => e.stopPropagation()}
            className="msg-anim-rise z-50 w-44 rounded-2xl border border-border bg-popover/95 p-1.5 shadow-float backdrop-blur-xl"
          >
            <div className="flex items-center justify-around px-1 pb-1">
              {['👍', '👌', '✅'].map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    onToggleReaction(menuMsg.id, em);
                    onSetPopover(null);
                  }}
                  className="flex size-8 items-center justify-center rounded-lg text-body transition-colors hover:bg-muted"
                >
                  {em}
                </button>
              ))}
            </div>
            <div className="my-1 h-px bg-border" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onSetPopover(null);
                onReply(menuMsg);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-supporting text-foreground hover:bg-muted"
            >
              <Reply className="size-4 text-muted-foreground" />
              <span>回复消息</span>
            </button>
            {menuMsg.linkedTaskId ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onSetPopover(null);
                  onOpenTask(menuMsg.linkedTaskId!, menuMsg.id);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-supporting text-foreground hover:bg-muted"
              >
                <CheckSquare className="size-4 text-violet-600 dark:text-violet-300" />
                <span>查看任务</span>
              </button>
            ) : (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onSetPopover(null);
                  onConvertToTask(menuMsg);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-supporting text-foreground hover:bg-muted"
              >
                <CheckSquare className="size-4 text-muted-foreground" />
                <span>转为任务</span>
              </button>
            )}
          </div>
        ) : null}

        {contactPopover && contactPos ? (
          <div
            data-message-popover="contactCard"
            role="dialog"
            aria-label={contactPopover.user.label}
            style={{ position: 'fixed', left: contactPos.left, top: contactPos.top }}
            onClick={(e) => e.stopPropagation()}
            className="msg-anim-rise z-50 w-62 rounded-2xl border border-border bg-popover/95 p-2 shadow-float backdrop-blur-xl"
          >
            <div className="flex items-center gap-3 px-2 py-2">
              <UserAvatar
                avatar={avatarByUserId?.[contactPopover.user.id]}
                displayName={contactPopover.user.label}
                seed={contactPopover.user.id || contactPopover.user.label}
                size="lg"
                toneClassName={getAvatarToneClass(contactPopover.user.id || contactPopover.user.label)}
                className="size-10"
                decorative
              />
              <div className="min-w-0">
                <p className="truncate text-control font-semibold text-foreground">
                  {contactPopover.user.label}
                </p>
                <p className="truncate text-caption text-muted-foreground">
                  {contactPopover.user.subtitle ||
                    (contactPopover.user.id === currentUserId ? '当前登录账号' : '会话协作成员')}
                </p>
              </div>
            </div>
            {contactPopover.user.id !== currentUserId ? (
              <>
                <div className="my-1 h-px bg-border" />
                <button
                  type="button"
                  onClick={() => {
                    onDirectMessageUser(contactPopover.user);
                    onSetPopover(null);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-supporting text-foreground hover:bg-muted"
                >
                  <MessageCircle className="size-4 text-muted-foreground" />
                  <span>发消息</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onMentionUser(contactPopover.user);
                    onSetPopover(null);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-supporting text-foreground hover:bg-muted"
                >
                  <AtSign className="size-4 text-muted-foreground" />
                  <span>在此提及</span>
                </button>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }
);
