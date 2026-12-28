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
  FileAccessTier,
  FileRef,
  MessageItem,
  UserAvatarSpec,
} from '@swhi/system-contracts';
import {
  AiConversationEmptyState,
  AiShimmer,
  AiSuggestion,
  AiSuggestions,
  AnimatedList,
  AnimatedListItem,
  Button,
} from '@swhi/system-ui';
import { Bot, History } from '@swhi/system-ui/icons';
import {
  resolveConversationAgentProfile,
  type MessageAgentCatalogItem,
} from './agent-catalog';
import type { ConversationMemberItem } from './api';
import {
  formatDateDivider,
  isSameCalendarDay,
  shouldGroupWithPrevious,
} from './chat-format';
import { MessageBubbleRow } from './MessageBubbleRow';
import type { FileCardMeta } from './useFileMetadataCache';
import { computeMessageReadReceipt } from './useRealtimePresence';
import { buildMemberLookupMap } from './user-profile-meta';

export interface DisplayMessageItem extends MessageItem {
  sendState?: 'sending' | 'sent' | 'failed';
  sendError?: string;
  attachmentAccessTier?: FileAccessTier;
  attachmentExpiresAt?: string;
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
  agents?: readonly MessageAgentCatalogItem[];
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
  onMentionResource?: (resource: BusinessResourceRef) => void;
  onDirectMessageUser: (user: { id: string; label: string }) => void;
  onSelectPromptSuggestion?: (promptText: string) => void;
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
      agents,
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
      onMentionResource,
      onDirectMessageUser,
      onSelectPromptSuggestion,
      onNearBottomChange,
      onReachedBottom,
    },
    ref
  ) {
    const scrollerRef = useRef<HTMLDivElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);
    const lastConvIdRef = useRef<string | null>(null);
    const lastFirstIdRef = useRef<string | null>(null);
    const lastNewestIdRef = useRef<string | null>(null);
    const prependSnapshotRef = useRef<{ scrollHeight: number; scrollTop: number } | null>(null);
    const nearBottomRef = useRef(true);
    const liveWatermarkRef = useRef<{ convId: string; maxSeq: number; hydrated: boolean }>({
      convId: '',
      maxSeq: 0,
      hydrated: false,
    });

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

      const confirmedMaxSeq = messages.reduce(
        (max, m) => (!m.sendState && m.seq > max ? m.seq : max),
        0
      );
      if (liveWatermarkRef.current.convId !== conversationId) {
        liveWatermarkRef.current = {
          convId: conversationId,
          maxSeq: confirmedMaxSeq,
          hydrated: messages.length > 0,
        };
      } else {
        liveWatermarkRef.current = {
          convId: conversationId,
          maxSeq: Math.max(liveWatermarkRef.current.maxSeq, confirmedMaxSeq),
          hydrated: true,
        };
      }
    }, [conversationId, currentUserId, messages, scrollToBottom]);

    const hasStreamingMessage = messages.some((m) => m.status === 'streaming');
    const isAgentStreamingActive =
      hasStreamingMessage || Boolean(agentStatus && agentStatus.phase !== 'idle');

    useEffect(() => {
      const inner = contentRef.current;
      if (!inner || !isAgentStreamingActive || typeof ResizeObserver === 'undefined') {
        return undefined;
      }
      const ro = new ResizeObserver(() => {
        if (nearBottomRef.current && scrollerRef.current) {
          scrollerRef.current.scrollTop = scrollerRef.current.scrollHeight;
        }
      });
      ro.observe(inner);
      return () => ro.disconnect();
    }, [isAgentStreamingActive]);

    const agentProfile = React.useMemo(
      () =>
        conversationKind === 'direct' || members.some((m) => m.memberKind === 'agent')
          ? resolveConversationAgentProfile(conversationName, members, agents)
          : null,
      [agents, conversationKind, conversationName, members]
    );
    const membersById = React.useMemo(
      () => buildMemberLookupMap(members, avatarByUserId),
      [avatarByUserId, members]
    );
    const msgById = new Map(messages.map((m) => [m.id, m]));
    const selectedSet = new Set(selectedMessageIds);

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

    const handleResourceClick = (refItem: BusinessResourceRef, msgId: string) => {
      if (refItem.type === 'user') return;
      if (refItem.type === 'agent') {
        onMentionResource?.(refItem);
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

    return (
      <div
        ref={scrollerRef}
        role="log"
        aria-label="聊天记录"
        tabIndex={0}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto overscroll-contain bg-background"
      >
        <div
          ref={contentRef}
          className="mx-auto flex min-h-full w-full max-w-[1020px] flex-col gap-1 px-4 py-3 sm:px-6 lg:px-8"
        >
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
            agentProfile ? (
              <AiConversationEmptyState
                title={agentProfile.name}
                description={agentProfile.description}
              >
                {onSelectPromptSuggestion ? (
                  <AiSuggestions>
                    {agentProfile.suggestions.map((prompt) => (
                      <AiSuggestion
                        key={prompt}
                        suggestion={prompt}
                        onSelect={onSelectPromptSuggestion}
                      />
                    ))}
                  </AiSuggestions>
                ) : null}
              </AiConversationEmptyState>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center py-16 text-center">
                <p className="text-control font-medium text-muted-foreground">
                  和 {conversationName} 打个招呼吧
                </p>
              </div>
            )
          ) : null}

          <AnimatedList key={conversationId} presence={false} className="flex flex-col gap-1">
            {messages.map((msg, idx) => {
              const prev = idx > 0 ? messages[idx - 1] : null;
              const showDate = !prev || !isSameCalendarDay(prev.createdAt, msg.createdAt);
              const grouped = Boolean(prev && !showDate && shouldGroupWithPrevious(prev, msg));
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
              const wm = liveWatermarkRef.current;
              const animateEnter =
                wm.convId === conversationId &&
                wm.hydrated &&
                (msg.sendState === 'sending' || (!msg.sendState && msg.seq > wm.maxSeq));
              const origin =
                msg.senderKind === 'system'
                  ? 'bottom-center'
                  : msg.senderKind !== 'agent' && currentUserId && msg.senderUserId === currentUserId
                    ? 'bottom-end'
                    : 'bottom-start';
              return (
                <AnimatedListItem
                  key={msg.clientMessageId || msg.id}
                  animateEnter={animateEnter}
                  animateExit={false}
                  origin={origin}
                >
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
                    membersById={membersById}
                    flashed={flashedId === msg.id}
                    selectionMode={selectionMode}
                    selected={selectedSet.has(msg.id)}
                    onToggleSelect={onToggleSelectMessage}
                    fileMetaByKey={fileMetaByKey}
                    reactions={reactionsByMsg[msg.id]}
                    readReceipt={readReceipt}
                    avatarByUserId={avatarByUserId}
                    onToggleReaction={onToggleReaction}
                    onJumpToMessage={scrollToMessage}
                    onResourceClick={(r) => handleResourceClick(r, msg.id)}
                    onReply={onReply}
                    onCopyMessage={onCopyMessage}
                    onEditMessage={onEditMessage}
                    onForward={onForwardMessage}
                    onEnterSelectionMode={onEnterSelectionMode}
                    onConvertToTask={onConvertToTask}
                    onOpenTask={onOpenTask}
                    onRecallMessage={onRecallMessage}
                    onPreviewFile={onPreviewFile}
                    onRevealFile={onRevealFile}
                    onOpenApp={onOpenApp}
                    onRetrySend={onRetrySend}
                    onEditFailed={onEditFailed}
                    onDiscardFailed={onDiscardFailed}
                    onDirectMessageUser={onDirectMessageUser}
                    onMentionUser={onMentionUser}
                    onReaskPrompt={onSelectPromptSuggestion}
                  />
                </AnimatedListItem>
              );
            })}
          </AnimatedList>

          {agentStatus &&
          agentStatus.phase !== 'idle' &&
          (!hasStreamingMessage || agentStatus.phase === 'calling_tool') ? (
            <div
              data-testid="agent-status-indicator"
              className="mt-2 inline-flex items-center gap-2 self-start rounded-full border border-primary/25 bg-primary/8 px-3 py-1 text-caption text-primary"
            >
              <Bot className="size-3.5 animate-pulse" />
              <span className="font-medium">{agentStatus.agentDisplayName}</span>
              <AiShimmer>{agentStatus.detail || AGENT_PHASE_LABEL[agentStatus.phase]}</AiShimmer>
            </div>
          ) : null}
        </div>
      </div>
    );
  }
);
