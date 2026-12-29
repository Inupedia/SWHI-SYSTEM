import React, { useState } from 'react';
import type {
  AiCollabTaskBoardPayload,
  AiTeamTaskStatus,
  MessageCard,
} from '@swhi/system-contracts';
import { Button, cn, Input, ToneBadge } from '@swhi/system-ui';
import {
  AlertCircle,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  ListTodo,
  Loader2,
  Send,
  ShieldAlert,
} from '@swhi/system-ui/icons';
import { resumeAgentTeamMessage } from './agent-actions-client';

function renderTaskStatusIcon(status: AiTeamTaskStatus) {
  switch (status) {
    case 'succeeded':
      return <Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />;
    case 'running':
      return (
        <Loader2 className="mt-0.5 size-3.5 shrink-0 animate-spin text-primary" aria-hidden="true" />
      );
    case 'awaiting_human':
    case 'awaiting_confirmation':
      return <ShieldAlert className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />;
    case 'failed':
      return (
        <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-destructive" aria-hidden="true" />
      );
    case 'blocked':
      return (
        <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      );
    default:
      return (
        <Clock className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      );
  }
}

function formatTaskStatusLabel(status: AiTeamTaskStatus): string {
  switch (status) {
    case 'succeeded':
      return '已完成';
    case 'running':
      return '执行中';
    case 'awaiting_human':
      return '待补充';
    case 'awaiting_confirmation':
      return '待确认';
    case 'failed':
      return '失败';
    case 'blocked':
      return '前置阻塞';
    case 'skipped':
      return '已收敛跳过';
    default:
      return '排队中';
  }
}

export interface CollabTaskBoardCardProps {
  card: MessageCard;
  conversationId?: string;
  messageId?: string;
  onConfirmPlan?: (planToken: string) => Promise<boolean | void> | void;
  committingPlanToken?: string | null;
  committedPlanTokens?: ReadonlySet<string>;
}

export function CollabTaskBoardCard({
  card,
  conversationId,
  messageId,
  onConfirmPlan,
  committingPlanToken,
  committedPlanTokens,
}: CollabTaskBoardCardProps) {
  const board: AiCollabTaskBoardPayload | undefined = card.collabBoard;
  const [expanded, setExpanded] = useState(true);
  const [answerDraft, setAnswerDraft] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  if (!board) return null;

  const doneCount = board.tasks.filter((t) => t.status === 'succeeded').length;
  const failedCount = board.tasks.filter((t) => t.status === 'failed').length;
  const blockedCount = board.tasks.filter(
    (t) => t.status === 'blocked' || t.status === 'skipped'
  ).length;
  const statusTone =
    card.statusTone ??
    (board.status === 'succeeded'
      ? 'success'
      : board.status === 'circuit_broken' || board.status === 'failed'
        ? 'danger'
        : board.status === 'partially_succeeded' ||
            board.status === 'awaiting_human' ||
            board.status === 'awaiting_confirmation'
          ? 'warning'
          : 'brand');

  const canInteract =
    Boolean(conversationId && messageId) && !String(messageId ?? '').startsWith('pending:');

  const handleAnswerSubmit = async () => {
    const trimmed = answerDraft.trim();
    if (!trimmed || !canInteract || !conversationId || !messageId || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await resumeAgentTeamMessage(conversationId, messageId, { humanAnswer: trimmed });
      setAnswerDraft('');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : '提交补充说明失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmAndResume = async (planToken: string) => {
    if (!planToken || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const outcome = await onConfirmPlan?.(planToken);
      if (outcome === false) {
        setSubmitError('变更方案执行未成功或结果待核实，任务图已暂停继续推进');
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : '确认并恢复任务图失败');
    } finally {
      setSubmitting(false);
    }
  };

  const pendingPlanToken = board.pendingPlanToken ?? null;
  const isPlanCommitted = Boolean(
    pendingPlanToken && committedPlanTokens?.has(pendingPlanToken)
  );
  const isPlanCommitting =
    submitting || Boolean(pendingPlanToken && committingPlanToken === pendingPlanToken);

  return (
    <div
      data-testid="collab-task-board-card"
      className="w-full max-w-xl rounded-lg border border-border bg-card p-3.5 text-left shadow-soft"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-caption font-medium text-muted-foreground">
          <ListTodo className="size-3.5 text-primary" aria-hidden="true" />
          <span>多智能体协作任务卡</span>
          <ToneBadge tone="brand">
            {doneCount}/{board.tasks.length}
          </ToneBadge>
          {failedCount > 0 ? <ToneBadge tone="danger">失败 {failedCount}</ToneBadge> : null}
          {blockedCount > 0 ? <ToneBadge tone="warning">阻塞 {blockedCount}</ToneBadge> : null}
        </span>

        <div className="flex items-center gap-1.5">
          {card.statusLabel ? <ToneBadge tone={statusTone}>{card.statusLabel}</ToneBadge> : null}
          <Button
            type="button"
            size="xs"
            variant="ghost"
            aria-expanded={expanded}
            onClick={(e) => {
              e.stopPropagation();
              setExpanded((prev) => !prev);
            }}
          >
            {expanded ? (
              <ChevronDown className="mr-1 size-3.5" aria-hidden="true" />
            ) : (
              <ChevronRight className="mr-1 size-3.5" aria-hidden="true" />
            )}
            {expanded ? '收起任务图' : '展开任务图'}
          </Button>
        </div>
      </div>

      <h4 className="mt-2 text-control font-semibold leading-snug text-foreground">
        {board.goal}
      </h4>
      <p className="mt-0.5 text-caption text-muted-foreground">
        协调调度：{board.coordinatorAgentName}
      </p>

      {expanded ? (
        <ul
          data-testid="collab-task-dag-list"
          className="mt-2.5 space-y-1.5 rounded-md border border-border/70 bg-muted/35 p-2.5"
        >
          {board.tasks.map((task) => (
            <li
              key={task.taskKey}
              data-testid={`collab-task-item-${task.taskKey}`}
              className={cn(
                'flex flex-col gap-1 rounded-md border border-border/60 bg-card px-2.5 py-2 text-caption',
                task.status === 'running' && 'border-primary/40'
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-1.5">
                  {renderTaskStatusIcon(task.status)}
                  <span className="font-semibold text-muted-foreground tabular">
                    {task.taskKey}
                  </span>
                  <span className="font-medium text-foreground [overflow-wrap:anywhere]">
                    {task.title}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <ToneBadge tone="neutral">{task.assignedAgentName}</ToneBadge>
                  <span className="text-caption text-muted-foreground">
                    {formatTaskStatusLabel(task.status)}
                  </span>
                </div>
              </div>

              {task.dependsOnKeys.length > 0 ? (
                <div className="pl-5 text-caption text-muted-foreground">
                  前置依赖：{task.dependsOnKeys.join(', ')}
                </div>
              ) : null}

              {task.summary ? (
                <p className="pl-5 text-caption text-muted-foreground [overflow-wrap:anywhere]">
                  {task.summary}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {board.status === 'awaiting_human' && board.pendingQuestion ? (
        <div
          data-testid="collab-human-question-box"
          className="mt-3 space-y-2 rounded-md border border-border bg-muted/45 p-2.5"
        >
          <div className="flex items-center gap-1.5 text-caption font-medium text-foreground">
            <Bot className="size-3.5 text-primary" aria-hidden="true" />
            <span>{board.pendingQuestion.agentName} 请求补充边界条件：</span>
          </div>
          <p className="text-caption text-muted-foreground">{board.pendingQuestion.prompt}</p>
          {canInteract ? (
            <div className="flex items-center gap-2">
              <Input
                value={answerDraft}
                onChange={(e) => setAnswerDraft(e.target.value)}
                placeholder="输入补充参数后继续执行任务图…"
                aria-label="补充任务边界参数"
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void handleAnswerSubmit();
                  }
                }}
              />
              <Button
                type="button"
                size="xs"
                disabled={submitting || !answerDraft.trim()}
                onClick={(e) => {
                  e.stopPropagation();
                  void handleAnswerSubmit();
                }}
              >
                {submitting ? (
                  <Loader2 className="mr-1 size-3.5 animate-spin" />
                ) : (
                  <Send className="mr-1 size-3.5" />
                )}
                继续执行
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {board.status === 'awaiting_confirmation' && pendingPlanToken && onConfirmPlan ? (
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/70 pt-2.5">
          <span className="text-caption text-muted-foreground">
            子任务包含待审批写操作方案，确认后将继续执行后续依赖节点
          </span>
          <Button
            type="button"
            size="xs"
            disabled={isPlanCommitted || isPlanCommitting}
            onClick={(e) => {
              e.stopPropagation();
              void handleConfirmAndResume(pendingPlanToken);
            }}
          >
            {isPlanCommitting ? (
              <Loader2 className="mr-1 size-3.5 animate-spin" />
            ) : (
              <Check className="mr-1 size-3.5" />
            )}
            {isPlanCommitted ? '已确认并恢复' : '确认方案并继续'}
          </Button>
        </div>
      ) : null}

      {board.errorMessage ? (
        <p role="alert" className="mt-2.5 text-caption text-destructive">
          {board.errorMessage}
        </p>
      ) : null}
      {submitError ? (
        <p role="alert" className="mt-2 text-caption text-destructive">
          {submitError}
        </p>
      ) : null}
    </div>
  );
}
