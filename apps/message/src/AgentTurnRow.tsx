import React, { useState } from 'react';
import type { FileRef } from '@swhi/system-contracts';
import {
  AiAssistantAvatar,
  AiMarkdownResponse,
  AiMessage,
  AiMessageAction,
  AiMessageActions,
  AiMessageContent,
  AiMessageHeader,
  AiReasoning,
  AiReasoningContent,
  AiReasoningTrigger,
  AiShimmer,
  AiTool,
  Button,
  Checkbox,
  cn,
  copyTextToClipboard,
  ToneBadge,
} from '@swhi/system-ui';
import {
  AlertCircle,
  Check,
  CheckSquare,
  Copy,
  ListTodo,
  Reply,
  RotateCcw,
} from '@swhi/system-ui/icons';
import { renderTextWithThemedEmojis, ThemedEmoji } from '@swhi/system-ui/themed-emoji';
import {
  AgentTurnToolOutputsSection,
  AgentTurnToolStepsBar,
  useAgentTurnToolExecution,
} from './AgentTurnToolPanel';
import { AttachmentButton } from './AttachmentButton';
import {
  fileRefKey,
  formatMessageClock,
  formatMessageSummary,
} from './chat-format';
import type { DisplayMessageItem } from './MessageTimeline';
import type { FileCardMeta } from './useFileMetadataCache';
import { WorkflowCard } from './WorkflowCard';

export interface AgentTurnRowProps {
  msg: DisplayMessageItem;
  quoted?: DisplayMessageItem;
  flashed: boolean;
  selectionMode?: boolean;
  selected?: boolean;
  onToggleSelect?: (messageId: string) => void;
  fileMetaByKey: Record<string, FileCardMeta>;
  reactions?: Record<string, number>;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onJumpToMessage: (messageId: string) => void;
  onReply: (msg: DisplayMessageItem) => void;
  onCopyMessage?: (msg: DisplayMessageItem) => void;
  onConvertToTask: (msg: DisplayMessageItem) => void;
  onOpenTask: (taskId: string, sourceMessageId?: string) => void;
  onPreviewFile: (ref: FileRef) => void;
  onRevealFile?: (ref: FileRef) => void;
  onOpenApp?: (appId: string, route?: string) => void;
  onReaskPrompt?: (promptText: string) => void;
}

export function AgentTurnRow({
  msg,
  quoted,
  flashed,
  selectionMode = false,
  selected = false,
  onToggleSelect,
  fileMetaByKey,
  reactions,
  onToggleReaction,
  onJumpToMessage,
  onReply,
  onCopyMessage,
  onConvertToTask,
  onOpenTask,
  onPreviewFile,
  onRevealFile,
  onOpenApp,
  onReaskPrompt,
}: AgentTurnRowProps) {
  const [copied, setCopied] = useState(false);
  const isStreaming = msg.status === 'streaming';
  const isFailed = msg.status === 'failed';
  const isRecalled = Boolean(msg.recalledAt);
  const canSelectForForward = selectionMode && !isRecalled && !msg.id.startsWith('pending:');

  const toolExec = useAgentTurnToolExecution({
    msg,
    isRecalled,
    onPreviewFile,
    onRevealFile,
    onOpenApp,
  });

  const meta = (msg.metadata ?? null) as Record<string, unknown> | null;
  const reasoningContent =
    typeof meta?.reasoningContent === 'string' && meta.reasoningContent.trim().length > 0
      ? meta.reasoningContent
      : '';
  const modelName = typeof meta?.model === 'string' && meta.model ? meta.model : null;
  const totalTokens =
    typeof meta?.totalTokens === 'number' && meta.totalTokens > 0 ? meta.totalTokens : null;
  const thinkingSeconds =
    typeof meta?.thinkingSeconds === 'number' && meta.thinkingSeconds > 0
      ? meta.thinkingSeconds
      : undefined;
  const stoppedByUser = meta?.stoppedByUser === true;

  const showReasoning =
    !isRecalled && (Boolean(reasoningContent) || (isStreaming && !msg.body && !msg.card));
  const isReasoningStreaming = isStreaming && !msg.body;

  const persistedReactions = msg.reactions
    ? Object.entries(msg.reactions)
        .filter(([, users]) => Array.isArray(users) && users.length > 0)
        .map(([emoji, users]): [string, number] => [emoji, users.length])
    : [];
  const reactionEntries =
    persistedReactions.length > 0
      ? persistedReactions
      : Object.entries(reactions ?? {}).filter(([, count]) => count > 0);

  const handleCopy = () => {
    if (onCopyMessage) {
      onCopyMessage(msg);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
      return;
    }
    void copyTextToClipboard(msg.body).then((ok) => {
      if (!ok) return;
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  };

  return (
    <AiMessage
      from="assistant"
      data-message-item={msg.id}
      onClick={
        canSelectForForward
          ? () => {
              onToggleSelect?.(msg.id);
            }
          : undefined
      }
      className={cn(
        'rounded-lg px-1 pt-3 pb-1.5',
        canSelectForForward && 'cursor-pointer hover:bg-muted/40',
        selected && 'bg-primary/8',
        flashed && 'msg-anim-flash'
      )}
    >
      {selectionMode ? (
        <div className="flex h-8 items-center pl-1">
          <Checkbox
            aria-label={`选择消息 ${msg.id}`}
            checked={selected}
            disabled={!canSelectForForward}
            onCheckedChange={() => {
              if (canSelectForForward) onToggleSelect?.(msg.id);
            }}
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      ) : null}

      <AiAssistantAvatar streaming={isStreaming} aria-label={msg.senderDisplayName} />

      <AiMessageContent from="assistant" className="gap-2">
        <AiMessageHeader
          name={msg.senderDisplayName}
          badge="智能体"
          timestamp={formatMessageClock(msg.createdAt)}
        >
          {isStreaming ? (
            <span
              data-testid="agent-streaming-indicator"
              className="inline-flex items-center gap-1.5 text-caption text-primary"
            >
              <span className="size-1.5 animate-pulse rounded-full bg-primary" />
              <AiShimmer>流式生成中</AiShimmer>
            </span>
          ) : null}
          {stoppedByUser ? <ToneBadge tone="neutral">已停止生成</ToneBadge> : null}
        </AiMessageHeader>

        {quoted && !isRecalled ? (
          <button
            type="button"
            data-ui-surface="custom-trigger"
            onClick={(e) => {
              e.stopPropagation();
              onJumpToMessage(quoted.id);
            }}
            className="block max-w-full rounded-r-md border-l-2 border-primary/55 bg-muted/35 py-1 pr-3 pl-2.5 text-left text-supporting text-muted-foreground transition-colors hover:text-foreground"
          >
            {quoted.senderDisplayName}：
            {renderTextWithThemedEmojis(
              Array.from(formatMessageSummary(quoted)).slice(0, 64).join(''),
              { keyPrefix: `agent-quoted-${msg.id}`, size: 16 }
            )}
          </button>
        ) : null}

        {showReasoning ? (
          <AiReasoning
            isStreaming={isReasoningStreaming}
            durationSeconds={thinkingSeconds}
            defaultOpen={isReasoningStreaming}
          >
            <AiReasoningTrigger />
            <AiReasoningContent>
              {reasoningContent || '正在理解上下文并规划回答要点…'}
            </AiReasoningContent>
          </AiReasoning>
        ) : null}

        {!isRecalled ? <AgentTurnToolStepsBar steps={toolExec.toolSteps} /> : null}

        {msg.card && !(msg.card.kind === 'approval_request' && toolExec.hasRichMutationPlanCard) ? (
          msg.card.kind === 'tool_call' && (!msg.card.actions || msg.card.actions.length === 0) ? (
            <AiTool
              title={msg.card.title}
              subtitle={msg.card.subtitle}
              state={
                msg.card.statusTone === 'danger'
                  ? 'error'
                  : msg.card.statusTone === 'warning'
                    ? 'approval-requested'
                    : isStreaming
                      ? 'running'
                      : 'completed'
              }
              defaultOpen={Boolean(msg.card.fields && msg.card.fields.length > 0)}
            >
              {msg.card.fields && msg.card.fields.length > 0 ? (
                <dl className="space-y-1 text-caption">
                  {msg.card.fields.map((f, idx) => (
                    <div key={`${f.label}-${idx}`} className="flex items-start justify-between gap-3">
                      <dt className="shrink-0 text-muted-foreground">{f.label}</dt>
                      <dd className="text-right font-medium text-foreground [overflow-wrap:anywhere]">
                        {f.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : undefined}
            </AiTool>
          ) : (
            <WorkflowCard
              card={msg.card}
              conversationId={msg.conversationId}
              messageId={msg.id}
              onOpenApp={(appId, route) => onOpenApp?.(appId, route)}
              onPreviewFile={onPreviewFile}
              onRevealFile={(r) => onRevealFile?.(r)}
              onAgentCallback={(payload) => {
                if (typeof payload.planToken === 'string') {
                  return toolExec.handleConfirmPlan(payload.planToken);
                }
                return Promise.resolve(false);
              }}
              committingPlanToken={toolExec.committingPlanToken}
              committedPlanTokens={toolExec.committedPlanTokens}
            />
          )
        ) : null}

        {isRecalled ? (
          <div className="rounded-lg bg-muted/45 px-3.5 py-2 text-body italic text-muted-foreground">
            {msg.body}
          </div>
        ) : msg.body.trim().length > 0 || (isStreaming && !showReasoning && !msg.card) ? (
          <div
            className={cn(
              'rounded-xl px-0.5 py-0.5',
              isFailed &&
                !msg.card &&
                'rounded-lg border border-destructive/30 bg-destructive/6 px-3.5 py-2.5'
            )}
          >
            {isFailed && !msg.card ? (
              <div className="mb-1 flex items-center gap-1.5 text-caption font-medium text-destructive">
                <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                <span>响应中断</span>
              </div>
            ) : null}
            <AiMarkdownResponse
              content={msg.body}
              isStreaming={isStreaming && Boolean(msg.body)}
              renderPlainText={(txt, keyPrefix) =>
                renderTextWithThemedEmojis(txt, { keyPrefix, size: 18 })
              }
            />
          </div>
        ) : null}

        {!isRecalled ? (
          <AgentTurnToolOutputsSection
            state={toolExec}
            onPreviewFile={onPreviewFile}
            onRevealFile={onRevealFile}
            onOpenApp={onOpenApp}
          />
        ) : null}

        {msg.attachments.length > 0 && !isRecalled ? (
          <div className="flex w-full max-w-md flex-col gap-2">
            {msg.attachments.map((att) => {
              const key = fileRefKey(att);
              return (
                <AttachmentButton
                  key={key}
                  file={att}
                  meta={fileMetaByKey[key]}
                  onPreview={onPreviewFile}
                  onReveal={onRevealFile}
                />
              );
            })}
          </div>
        ) : null}

        {msg.linkedTaskId ? (
          <div>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={(e) => {
                e.stopPropagation();
                onOpenTask(msg.linkedTaskId!, msg.id);
              }}
              className="rounded-full bg-muted/70 text-caption"
            >
              <CheckSquare className="mr-1.5 size-3.5 text-primary" />
              <span>已转任务 · 查看任务</span>
            </Button>
          </div>
        ) : null}

        {reactionEntries.length > 0 && !isRecalled ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {reactionEntries.map(([emoji, count]) => (
              <button
                key={emoji}
                type="button"
                data-ui-surface="custom-trigger"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleReaction(msg.id, emoji);
                }}
                className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-caption font-medium text-primary transition-colors hover:bg-primary/18 tabular"
              >
                <ThemedEmoji emoji={emoji} size={18} />
                <span>{count}</span>
              </button>
            ))}
          </div>
        ) : null}

        {!isStreaming && !isRecalled && !selectionMode ? (
          <AiMessageActions>
            {msg.body.trim().length > 0 ? (
              <AiMessageAction
                label={copied ? '已复制' : '复制回复'}
                onClick={(e) => {
                  e.stopPropagation();
                  handleCopy();
                }}
              >
                {copied ? <Check className="size-3.5 text-primary" /> : <Copy className="size-3.5" />}
              </AiMessageAction>
            ) : null}

            {onReaskPrompt && quoted?.body ? (
              <AiMessageAction
                label="重新生成"
                onClick={(e) => {
                  e.stopPropagation();
                  onReaskPrompt(quoted.body);
                }}
              >
                <RotateCcw className="size-3.5" />
              </AiMessageAction>
            ) : null}

            <AiMessageAction
              label="引用回复"
              onClick={(e) => {
                e.stopPropagation();
                onReply(msg);
              }}
            >
              <Reply className="size-3.5" />
            </AiMessageAction>

            {!msg.linkedTaskId && msg.body.trim().length > 0 ? (
              <AiMessageAction
                label="转为协同任务"
                onClick={(e) => {
                  e.stopPropagation();
                  onConvertToTask(msg);
                }}
              >
                <ListTodo className="size-3.5" />
              </AiMessageAction>
            ) : null}

            {modelName || totalTokens ? (
              <span className="ml-1.5 text-caption text-muted-foreground tabular">
                {[modelName, totalTokens ? `${totalTokens.toLocaleString()} Tokens` : null]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            ) : null}
          </AiMessageActions>
        ) : null}
      </AiMessageContent>
    </AiMessage>
  );
}
