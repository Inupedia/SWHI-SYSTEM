import { AttachmentButton } from './AttachmentButton';
import React, { useEffect, useMemo, useState } from 'react';
import type {
  ConversationAssetKind,
  ConversationSummary,
  FileRef,
  MessageItem,
  UserAvatarSpec,
} from '@swhi/system-contracts';
import {
  Button,
  cn,
  IconButton,
  ScrollArea,
  SearchInput,
  Sheet,
  SheetContent,
  SheetTitle,
  ToneBadge,
} from '@swhi/system-ui';
import { renderTextWithThemedEmojis } from '@swhi/system-ui/themed-emoji';
import {
  ArrowUpRight,
  Bot,
  MessageSquarePlus,
  Sparkles,
  X,
} from '@swhi/system-ui/icons';
import {
  FALLBACK_MESSAGE_AGENT_CATALOG,
  type MessageAgentCatalogItem,
} from './agent-catalog';
import type { ConversationMemberItem } from './api';
import {
  fileRefKey,
  formatMessageClock,
  formatMessageSummary,
} from './chat-format';
import { GroupMembersContent } from './GroupMembersDrawer';
import { TaskDetailPane } from './TaskDetailPane';
import type { FileCardMeta } from './useFileMetadataCache';

export type RightPaneState =
  | null
  | { kind: 'members' }
  | { kind: 'history' }
  | { kind: 'files' }
  | { kind: 'agents' }
  | { kind: 'task'; taskId: string; sourceMessageId?: string };

export interface RightDetailPanelProps {
  pane: RightPaneState;
  conversation: ConversationSummary | null;
  messages: MessageItem[];
  members: ConversationMemberItem[];
  agents?: readonly MessageAgentCatalogItem[];
  avatarByUserId?: Record<string, UserAvatarSpec | null>;
  membersLoading: boolean;
  fileMetaByKey: Record<string, FileCardMeta>;
  currentUserId: string | null;
  inSheet?: boolean;
  onClose: () => void;
  onJumpToMessage: (messageId: string, conversationId?: string) => void;
  onPreviewFile: (ref: FileRef) => void;
  onReloadMembers: () => Promise<void>;
  onLeftGroup: (conversationId: string) => void;
  onMembersChanged: () => void;
  onDirectMessageUser: (user: { id: string; label: string }) => void;
  onOpenAssetsHub?: (tab: ConversationAssetKind) => void;
  onOpenAgentConversation?: (slug: string) => void;
  onMentionAgentInChat?: (agent: MessageAgentCatalogItem) => void;
  onOpenAiCenter?: () => void;
}

function AgentCompanionPanelContent({
  agents,
  onOpenAgentConversation,
  onMentionAgentInChat,
  onOpenAiCenter,
}: {
  agents: readonly MessageAgentCatalogItem[];
  onOpenAgentConversation?: (slug: string) => void;
  onMentionAgentInChat?: (agent: MessageAgentCatalogItem) => void;
  onOpenAiCenter?: () => void;
}) {
  return (
    <ScrollArea className="flex-1 px-4 py-4">
      <div className="space-y-3">
        <div className="surface-frame flex items-start gap-3 p-3.5">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary">
            <Bot className="size-5" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-control font-semibold text-foreground">会话智能体协同</span>
              <ToneBadge tone="brand">实时流式</ToneBadge>
            </div>
            <p className="text-caption text-muted-foreground">
              可在输入框直接输入 @智能体名称 自动补全唤起协同回答（严格遵循入群可见范围），或开启独立 1v1 专窗深度对话。
            </p>
          </div>
        </div>

        <div className="space-y-2">
          {agents.length === 0 ? (
            <p className="py-6 text-center text-caption text-muted-foreground">
              当前暂无已授权即时通讯调用的启用智能体
            </p>
          ) : (
            agents.map((agent) => (
              <div
                key={agent.slug}
                className="rounded-lg border border-border/80 bg-card p-3 shadow-soft"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-control font-semibold text-foreground">
                    <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
                    <span>{agent.name}</span>
                  </span>
                  <ToneBadge tone="neutral">{agent.roleLabel}</ToneBadge>
                </div>
                <p className="mt-1 text-caption text-muted-foreground">{agent.description}</p>
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  {onMentionAgentInChat ? (
                    <Button
                      type="button"
                      size="xs"
                      variant="secondary"
                      onClick={() => onMentionAgentInChat(agent)}
                    >
                      <MessageSquarePlus className="mr-1 size-3.5" aria-hidden="true" />
                      在当前会话 @提问
                    </Button>
                  ) : null}
                  {onOpenAgentConversation ? (
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => onOpenAgentConversation(agent.slug)}
                    >
                      开启专窗
                      <ArrowUpRight className="ml-0.5 size-3.5" aria-hidden="true" />
                    </Button>
                  ) : null}
                </div>
              </div>
            ))
          )}
        </div>

        {onOpenAiCenter ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onOpenAiCenter}
            className="w-full justify-between"
          >
            <span>前往 AI 中心调试沙盒与策略管理</span>
            <ArrowUpRight className="size-4 text-muted-foreground" aria-hidden="true" />
          </Button>
        ) : null}
      </div>
    </ScrollArea>
  );
}

export function RightDetailPanel({
  pane,
  conversation,
  messages,
  members,
  agents = FALLBACK_MESSAGE_AGENT_CATALOG,
  avatarByUserId,
  membersLoading,
  fileMetaByKey,
  currentUserId,
  inSheet = false,
  onClose,
  onJumpToMessage,
  onPreviewFile,
  onReloadMembers,
  onLeftGroup,
  onMembersChanged,
  onDirectMessageUser,
  onOpenAssetsHub,
  onOpenAgentConversation,
  onMentionAgentInChat,
  onOpenAiCenter,
}: RightDetailPanelProps) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    setQuery('');
  }, [pane?.kind, conversation?.id]);

  const sharedFiles = useMemo(() => {
    const map = new Map<string, { ref: FileRef; sender: string; createdAt: string }>();
    for (const msg of [...messages].reverse()) {
      for (const att of msg.attachments) {
        const k = fileRefKey(att);
        if (!map.has(k)) {
          map.set(k, { ref: att, sender: msg.senderDisplayName, createdAt: msg.createdAt });
        }
      }
    }
    return Array.from(map.values());
  }, [messages]);

  if (!pane) return null;

  const title =
    pane.kind === 'members'
      ? `群成员 · ${members.length || (conversation?.memberCount ?? 0)}`
      : pane.kind === 'history'
        ? '聊天记录'
        : pane.kind === 'files'
          ? '会话文件'
          : pane.kind === 'agents'
            ? '智能体'
            : '任务详情';

  const qLower = query.trim().toLowerCase();
  const matchedMessages =
    pane.kind === 'history'
      ? [...messages].reverse().filter((m) => {
          if (!qLower) return true;
          return `${m.senderDisplayName} ${formatMessageSummary(m)}`.toLowerCase().includes(qLower);
        })
      : [];
  const matchedFiles =
    pane.kind === 'files'
      ? sharedFiles.filter((f) => {
          if (!qLower) return true;
          const meta = fileMetaByKey[fileRefKey(f.ref)];
          return `${meta?.name ?? ''} ${f.ref.resourceId} ${f.sender}`
            .toLowerCase()
            .includes(qLower);
        })
      : [];

  return (
    <aside
      aria-label="会话详情"
      className={cn(
        'flex shrink-0 flex-col bg-background text-foreground',
        inSheet ? 'h-full w-full' : 'msg-anim-rise w-[320px] border-l border-border'
      )}
    >
      <header
        className={cn(
          'flex h-14 shrink-0 items-center justify-between border-b border-border px-4 pl-5',
          inSheet && 'pr-12'
        )}
      >
        <h2 className="text-section-title font-semibold text-foreground">{title}</h2>
        {!inSheet ? (
          <IconButton
            size="xs"
            variant="ghost"
            aria-label="关闭面板"
            tooltip="关闭面板"
            onClick={onClose}
          >
            <X className="size-4" />
          </IconButton>
        ) : null}
      </header>

      {pane.kind === 'members' ? (
        conversation ? (
          <GroupMembersContent
            conversation={conversation}
            members={members}
            avatarByUserId={avatarByUserId}
            loading={membersLoading}
            currentUserId={currentUserId}
            onReloadMembers={onReloadMembers}
            onLeftGroup={onLeftGroup}
            onMembersChanged={onMembersChanged}
            onDirectMessageUser={onDirectMessageUser}
          />
        ) : null
      ) : pane.kind === 'agents' ? (
        <AgentCompanionPanelContent
          agents={agents}
          onOpenAgentConversation={(slug) => {
            onClose();
            onOpenAgentConversation?.(slug);
          }}
          onMentionAgentInChat={(agent) => {
            onClose();
            onMentionAgentInChat?.(agent);
          }}
          onOpenAiCenter={() => {
            onClose();
            onOpenAiCenter?.();
          }}
        />
      ) : pane.kind === 'history' ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="border-b border-border p-3.5">
            <SearchInput
              size="xs"
              value={query}
              onChange={setQuery}
              onClear={() => setQuery('')}
              placeholder="搜索消息或发言人"
            />
          </div>
          <ScrollArea className="flex-1 px-3 py-2">
            {matchedMessages.length === 0 ? (
              <p className="py-10 text-center text-supporting text-muted-foreground">
                {qLower ? '没有搜索结果' : '本会话还没有消息'}
              </p>
            ) : (
              <div className="divide-y divide-border">
                {matchedMessages.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    data-ui-surface="custom-trigger"
                    onClick={() => onJumpToMessage(m.id)}
                    className="flex w-full flex-col items-start gap-1 rounded-md px-2 py-2.5 text-left transition-colors hover:bg-muted/70"
                  >
                    <span className="text-caption text-muted-foreground tabular">
                      {m.senderDisplayName} · {formatMessageClock(m.createdAt)}
                    </span>
                    <span className="line-clamp-2 text-supporting text-foreground">
                      {renderTextWithThemedEmojis(formatMessageSummary(m), {
                        keyPrefix: `hist-${m.id}`,
                        size: 16,
                      })}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </ScrollArea>
        </div>
      ) : pane.kind === 'files' ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="space-y-2 border-b border-border p-3.5">
            <SearchInput
              size="xs"
              value={query}
              onChange={setQuery}
              onClear={() => setQuery('')}
              placeholder="搜索会话文件"
            />
            {onOpenAssetsHub ? (
              <Button
                size="xs"
                variant="outline"
                onClick={() => onOpenAssetsHub('files')}
                className="w-full"
              >
                查看跨会话文件 · 链接 · 任务
              </Button>
            ) : null}
          </div>
          <ScrollArea className="flex-1 px-3 py-2">
            {matchedFiles.length === 0 ? (
              <p className="py-10 text-center text-supporting text-muted-foreground">
                {qLower ? '没有匹配的文件' : '已加载的消息中没有文件'}
              </p>
            ) : (
              <div className="space-y-1.5">
                {matchedFiles.map((item) => {
                  const key = fileRefKey(item.ref);
                  return (
                    <AttachmentButton
                      key={key}
                      file={item.ref}
                      sender={item.sender}
                      meta={fileMetaByKey[key]}
                      onPreview={onPreviewFile}
                    />
                  );
                })}
              </div>
            )}
          </ScrollArea>
        </div>
      ) : (
        <TaskDetailPane
          taskId={pane.taskId}
          sourceMessageId={pane.sourceMessageId}
          onJumpToMessage={onJumpToMessage}
        />
      )}
    </aside>
  );
}

export function ResponsiveRightDetailPanel({
  isWideSplit,
  conversation,
  pane,
  ...props
}: Omit<RightDetailPanelProps, 'conversation' | 'inSheet'> & {
  isWideSplit: boolean;
  conversation: ConversationSummary | null;
}) {
  if (!pane) return null;
  if (!conversation && pane.kind !== 'task') return null;
  if (isWideSplit) {
    return <RightDetailPanel {...props} conversation={conversation} pane={pane} inSheet={false} />;
  }
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <SheetContent side="right" className="w-[320px] gap-0 p-0 sm:max-w-[320px]">
        <SheetTitle className="sr-only">会话详情</SheetTitle>
        <RightDetailPanel {...props} conversation={conversation} pane={pane} inSheet />
      </SheetContent>
    </Sheet>
  );
}
