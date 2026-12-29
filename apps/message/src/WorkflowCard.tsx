import React from 'react';
import type { FileRef, MessageCard, MessageCardAction } from '@swhi/system-contracts';
import { Button, ToneBadge } from '@swhi/system-ui';
import {
  ArrowUpRight,
  Bot,
  Check,
  CheckSquare,
  Eye,
  FolderKanban,
  FolderOpen,
  Loader2,
  PackageCheck,
  Send,
  ShieldAlert,
  Terminal,
  ListTodo,
} from '@swhi/system-ui/icons';
import { CollabTaskBoardCard } from './CollabTaskBoardCard';

const KIND_META: Record<
  MessageCard['kind'],
  { label: string; Icon: React.ComponentType<{ className?: string }>; agentSlot?: boolean }
> = {
  project_created: { label: '项目启动', Icon: FolderKanban },
  task_assigned: { label: '设计派工', Icon: CheckSquare },
  review_updated: { label: '三审校审', Icon: CheckSquare },
  handoff_updated: { label: '跨专业提资', Icon: Send },
  delivery_archived: { label: '交付归档', Icon: PackageCheck },
  tool_call: { label: '智能体工具调用', Icon: Terminal, agentSlot: true },
  approval_request: { label: '智能体操作审批', Icon: ShieldAlert, agentSlot: true },
  collab_task_board: { label: '多智能体协作任务卡', Icon: ListTodo, agentSlot: true },
};

export interface WorkflowCardProps {
  card: MessageCard;
  conversationId?: string;
  messageId?: string;
  onOpenApp: (appId: string, route?: string) => void;
  onPreviewFile: (ref: FileRef) => void;
  onRevealFile: (ref: FileRef) => void;
  onAgentCallback?: (payload: Record<string, unknown>) => void;
  committingPlanToken?: string | null;
  committedPlanTokens?: ReadonlySet<string>;
}

export function WorkflowCard({
  card,
  conversationId,
  messageId,
  onOpenApp,
  onPreviewFile,
  onRevealFile,
  onAgentCallback,
  committingPlanToken,
  committedPlanTokens,
}: WorkflowCardProps) {
  if (card.kind === 'collab_task_board' && card.collabBoard) {
    return (
      <CollabTaskBoardCard
        card={card}
        conversationId={conversationId}
        messageId={messageId}
        onConfirmPlan={
          onAgentCallback
            ? (planToken) => {
                onAgentCallback({ planToken });
              }
            : undefined
        }
        committingPlanToken={committingPlanToken}
        committedPlanTokens={committedPlanTokens}
      />
    );
  }
  const { label: kindLabel, Icon, agentSlot } = KIND_META[card.kind] ?? KIND_META.task_assigned;
  const tone = card.statusTone ?? (card.kind === 'approval_request' ? 'warning' : 'neutral');

  const handleAction = (action: MessageCardAction) => {
    if (action.kind === 'agent_callback') {
      if (action.callbackPayload && onAgentCallback) {
        onAgentCallback(action.callbackPayload);
      }
      return;
    }
    if (action.kind === 'open_app' && action.appId) {
      onOpenApp(action.appId, action.route);
      return;
    }
    if (action.kind === 'preview_file' && action.fileRef) {
      onPreviewFile(action.fileRef);
      return;
    }
    if (action.kind === 'reveal_file' && action.fileRef) {
      onRevealFile(action.fileRef);
    }
  };

  return (
    <div
      data-testid={`workflow-card-${card.kind}`}
      className="w-full max-w-[420px] rounded-lg border border-border bg-card p-3.5 text-left shadow-soft"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-caption font-medium text-muted-foreground">
          <Icon className="size-3.5 text-primary" />
          <span>{kindLabel}</span>
          {agentSlot ? <ToneBadge tone="brand">智能体</ToneBadge> : null}
        </span>
        {card.statusLabel ? <ToneBadge tone={tone}>{card.statusLabel}</ToneBadge> : null}
      </div>

      <h4 className="mt-2 text-control font-semibold leading-snug text-foreground">
        {card.title}
      </h4>
      {card.subtitle ? (
        <p className="mt-0.5 text-caption text-muted-foreground">{card.subtitle}</p>
      ) : null}

      {card.fields && card.fields.length > 0 ? (
        <dl className="mt-2.5 space-y-1 rounded-md bg-muted/50 px-3 py-2 text-caption">
          {card.fields.map((f, idx) => (
            <div key={`${f.label}-${idx}`} className="flex items-start justify-between gap-3">
              <dt className="shrink-0 text-muted-foreground">{f.label}</dt>
              <dd className="text-right font-medium text-foreground [overflow-wrap:anywhere]">
                {f.value}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      {card.actions && card.actions.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-2.5">
          {card.actions.map((action) => {
            const callbackPlanToken =
              action.kind === 'agent_callback' &&
              typeof action.callbackPayload?.planToken === 'string'
                ? action.callbackPayload.planToken
                : '';
            const isReservedCallback =
              action.kind === 'agent_callback' && (!callbackPlanToken || !onAgentCallback);
            const isCommitted = Boolean(
              callbackPlanToken &&
                (committedPlanTokens?.has(callbackPlanToken) || card.statusTone === 'success')
            );
            const isCommitting = Boolean(
              callbackPlanToken && committingPlanToken === callbackPlanToken
            );

            return (
              <Button
                key={action.id}
                type="button"
                size="xs"
                variant={action.primary && !isCommitted ? 'default' : 'outline'}
                disabled={isReservedCallback || isCommitted || Boolean(committingPlanToken)}
                tooltip={isReservedCallback ? '请前往关联业务应用确认执行' : undefined}
                onClick={() => handleAction(action)}
              >
                {isCommitting ? (
                  <Loader2 className="mr-1 size-3.5 animate-spin" />
                ) : isCommitted ? (
                  <Check className="mr-1 size-3.5 text-primary" />
                ) : action.kind === 'agent_callback' ? (
                  <Bot className="mr-1 size-3.5" />
                ) : action.kind === 'preview_file' ? (
                  <Eye className="mr-1 size-3.5" />
                ) : action.kind === 'reveal_file' ? (
                  <FolderOpen className="mr-1 size-3.5" />
                ) : (
                  <ArrowUpRight className="mr-1 size-3.5" />
                )}
                {isCommitting ? '执行中…' : isCommitted ? '已确认执行' : action.label}
              </Button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
