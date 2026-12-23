import { AttachmentButton } from './AttachmentButton';
import React, { useEffect, useMemo, useState } from 'react';
import type {
  ConversationAssetKind,
  ConversationSummary,
  FileRef,
  MessageItem,
  ResolvedBusinessResource,
  UserAvatarSpec,
} from '@swhi/system-contracts';
import {
  Button,
  cn,
  IconButton,
  ScrollArea,
  SearchInput,
  SettingsGroup,
  SettingsRow,
  Sheet,
  SheetContent,
  SheetTitle,
  Switch,
  ToneBadge,
} from '@swhi/system-ui';
import { renderTextWithThemedEmojis } from '@swhi/system-ui/themed-emoji';
import {
  Bot,
  CheckSquare,
  Clock,
  MessageSquare,
  ShieldAlert,
  Terminal,
  X,
} from '@swhi/system-ui/icons';
import { resolveResources, type ConversationMemberItem } from './api';
import {
  fileRefKey,
  formatMessageClock,
  formatMessageSummary,
} from './chat-format';
import { GroupMembersContent } from './GroupMembersDrawer';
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
  avatarByUserId?: Record<string, UserAvatarSpec | null>;
  membersLoading: boolean;
  fileMetaByKey: Record<string, FileCardMeta>;
  currentUserId: string | null;
  inSheet?: boolean;
  onClose: () => void;
  onJumpToMessage: (messageId: string) => void;
  onPreviewFile: (ref: FileRef) => void;
  onReloadMembers: () => Promise<void>;
  onLeftGroup: (conversationId: string) => void;
  onMembersChanged: () => void;
  onDirectMessageUser: (user: { id: string; label: string }) => void;
  onOpenAssetsHub?: (tab: ConversationAssetKind) => void;
}

function AgentReservedPanelContent() {
  return (
    <ScrollArea className="flex-1 px-4 py-4">
      <div className="space-y-4">
        <div className="surface-frame flex items-start gap-3 p-4">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary">
            <Bot className="size-5" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-control font-semibold text-foreground">会话智能体协同</span>
              <ToneBadge tone="neutral">即将开放</ToneBadge>
            </div>
            <p className="text-supporting text-muted-foreground">
              当前会话已预留智能体成员、流式消息与工具审批协议，待独立智能体服务启用后开放接入。
            </p>
          </div>
        </div>

        <SettingsGroup title="预留协同槽位">
          <SettingsRow
            label="@智能体 入群响应"
            hint="作为受控成员参与群聊上下文"
            control={<Switch aria-label="智能体入群响应" checked={false} disabled />}
          />
          <SettingsRow
            label="工具调用卡片"
            hint="展示检索与工程资源查询记录"
            control={
              <span className="inline-flex items-center gap-1 text-caption text-muted-foreground">
                <Terminal className="size-3.5" />
                已就绪
              </span>
            }
          />
          <SettingsRow
            label="人工审批门禁"
            hint="关键写操作须经成员确认执行"
            control={
              <span className="inline-flex items-center gap-1 text-caption text-muted-foreground">
                <ShieldAlert className="size-3.5" />
                已就绪
              </span>
            }
          />
        </SettingsGroup>
      </div>
    </ScrollArea>
  );
}

export function RightDetailPanel({
  pane,
  conversation,
  messages,
  members,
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
}: RightDetailPanelProps) {
  const [query, setQuery] = useState('');
  const [resolvedTask, setResolvedTask] = useState<ResolvedBusinessResource | null>(null);
  const [taskLoading, setTaskLoading] = useState(false);

  useEffect(() => {
    setQuery('');
  }, [pane?.kind, conversation?.id]);

  useEffect(() => {
    if (pane?.kind !== 'task') {
      setResolvedTask(null);
      return;
    }
    let cancelled = false;
    setTaskLoading(true);
    void resolveResources([
      { v: 1, type: 'task', id: pane.taskId, provider: 'system.collaboration' },
    ])
      .then((items) => {
        if (!cancelled) setResolvedTask(items[0] ?? null);
      })
      .catch(() => {
        if (!cancelled) setResolvedTask(null);
      })
      .finally(() => {
        if (!cancelled) setTaskLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pane]);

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
        <AgentReservedPanelContent />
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
        <div className="flex flex-1 flex-col gap-4 p-5">
          {taskLoading ? (
            <p className="py-8 text-center text-supporting text-muted-foreground">
              加载任务详情...
            </p>
          ) : resolvedTask && resolvedTask.status === 'available' ? (
            <>
              <div className="flex items-center justify-between text-supporting text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                  <CheckSquare className="size-4 text-violet-600 dark:text-violet-300" />
                  协作任务
                </span>
                <Clock className="size-4" />
              </div>
              <h3 className="text-body font-semibold leading-relaxed text-foreground">
                {resolvedTask.title}
              </h3>
              {resolvedTask.subtitle ? (
                <p className="text-supporting text-muted-foreground">{resolvedTask.subtitle}</p>
              ) : null}
              <div className="h-px bg-border" />
              {pane.sourceMessageId ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onJumpToMessage(pane.sourceMessageId!)}
                  className="justify-start"
                >
                  <MessageSquare className="mr-2 size-4 text-muted-foreground" />
                  回到原消息
                </Button>
              ) : null}
            </>
          ) : (
            <div className="space-y-2 py-8 text-center">
              <p className="text-control font-medium text-foreground">无权访问或任务不存在</p>
              <p className="text-supporting text-muted-foreground">
                任务 ID：{pane.taskId.slice(0, 8)}
              </p>
            </div>
          )}
        </div>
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
