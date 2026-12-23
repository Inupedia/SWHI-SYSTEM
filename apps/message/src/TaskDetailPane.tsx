import React, { useEffect, useState } from 'react';
import type { CollaborationTask } from '@swhi/system-contracts';
import {
  Button,
  notify,
  ScrollArea,
  Skeleton,
  ToneBadge,
} from '@swhi/system-ui';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  MessageSquare,
  Play,
  RotateCcw,
  XCircle,
} from '@swhi/system-ui/icons';
import {
  fetchCollaborationTaskDetail,
  updateCollaborationTask,
  type CollaborationTaskDetailResponse,
} from './api';

const PRIORITY_META: Record<
  CollaborationTask['priority'],
  { label: string; tone: 'neutral' | 'warning' | 'danger' }
> = {
  low: { label: '低优先级', tone: 'neutral' },
  normal: { label: '普通', tone: 'neutral' },
  high: { label: '高优先级', tone: 'warning' },
  urgent: { label: '紧急', tone: 'danger' },
};

const STATUS_TOAST: Record<CollaborationTask['status'], string> = {
  done: '已标记为已完成，已反馈给发起人与会话',
  in_progress: '已更新为进行中，已反馈给发起人与会话',
  open: '已重新打开待办，已同步反馈',
  cancelled: '已取消待办，已同步反馈',
};

function resolveStatusBadge(task: CollaborationTask, expired: boolean): {
  label: string;
  tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger';
} {
  if (task.status === 'done') return { label: '已完成', tone: 'success' };
  if (task.status === 'cancelled') return { label: '已取消', tone: 'neutral' };
  if (expired) return { label: '已逾期', tone: 'danger' };
  if (task.status === 'in_progress') return { label: '进行中', tone: 'info' };
  return { label: '待处理', tone: 'warning' };
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '未设置';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '未设置';
  return d.toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export interface TaskDetailPaneProps {
  taskId: string;
  sourceMessageId?: string;
  onJumpToMessage: (messageId: string, conversationId?: string) => void;
}

export function TaskDetailPane({
  taskId,
  sourceMessageId,
  onJumpToMessage,
}: TaskDetailPaneProps) {
  const [detail, setDetail] = useState<CollaborationTaskDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [updatingStatus, setUpdatingStatus] = useState<CollaborationTask['status'] | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void fetchCollaborationTaskDetail(taskId)
      .then((res) => {
        if (!cancelled) setDetail(res);
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [taskId]);

  const handleSetStatus = async (nextStatus: CollaborationTask['status']) => {
    if (!detail || updatingStatus) return;
    setUpdatingStatus(nextStatus);
    try {
      const updated = await updateCollaborationTask(detail.item.id, { status: nextStatus });
      setDetail(updated);
      notify.success(STATUS_TOAST[nextStatus]);
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '更新待办状态失败');
    } finally {
      setUpdatingStatus(null);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-1 flex-col gap-3 p-5" role="status" aria-busy="true">
        <Skeleton className="h-5 w-28 rounded-md" />
        <Skeleton className="h-7 w-full rounded-md" />
        <Skeleton className="h-24 w-full rounded-lg" />
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="space-y-2 p-5 py-8 text-center">
        <p className="text-control font-medium text-foreground">无权访问或任务不存在</p>
        <p className="text-supporting text-muted-foreground">任务 ID：{taskId.slice(0, 8)}</p>
      </div>
    );
  }

  const { item: task, creatorDisplayName, sourceConversationId } = detail;
  const expired =
    detail.expired ||
    (task.status !== 'done' &&
      task.status !== 'cancelled' &&
      Boolean(task.dueAt) &&
      Date.parse(task.dueAt!) < Date.now());
  const statusMeta = resolveStatusBadge(task, expired);
  const priorityMeta = PRIORITY_META[task.priority];
  const jumpMsgId = sourceMessageId ?? detail.sourceMessageId ?? undefined;
  const showDescription = Boolean(task.description?.trim() && task.description.trim() !== task.title.trim());

  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="flex flex-col gap-4 p-5" data-testid="task-detail-pane">
        <div className="flex flex-wrap items-center gap-1.5">
          <ToneBadge tone={statusMeta.tone} data-testid="task-status-badge">
            {statusMeta.label}
          </ToneBadge>
          {expired && task.status === 'in_progress' ? (
            <ToneBadge tone="info">进行中</ToneBadge>
          ) : null}
          <ToneBadge tone={priorityMeta.tone}>{priorityMeta.label}</ToneBadge>
        </div>

        <h3 className="break-words text-body font-semibold leading-snug text-foreground">
          {task.title}
        </h3>

        {showDescription ? (
          <p className="whitespace-pre-wrap break-words rounded-lg bg-surface-secondary/55 px-3 py-2 text-supporting text-muted-foreground">
            {task.description}
          </p>
        ) : null}

        {/* Status transitions with live feedback to creator */}
        <div className="flex flex-wrap gap-2" data-testid="task-status-actions">
          {task.status === 'open' ? (
            <>
              <Button
                type="button"
                size="sm"
                disabled={updatingStatus !== null}
                onClick={() => void handleSetStatus('done')}
                data-testid="task-action-done"
                className="flex-1"
              >
                <CheckCircle2 className="mr-1.5 size-4" aria-hidden="true" />
                {updatingStatus === 'done' ? '提交中…' : '标记完成'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={updatingStatus !== null}
                onClick={() => void handleSetStatus('in_progress')}
                data-testid="task-action-in-progress"
              >
                <Play className="mr-1.5 size-3.5" aria-hidden="true" />
                开始处理
              </Button>
            </>
          ) : task.status === 'in_progress' ? (
            <>
              <Button
                type="button"
                size="sm"
                disabled={updatingStatus !== null}
                onClick={() => void handleSetStatus('done')}
                data-testid="task-action-done"
                className="flex-1"
              >
                <CheckCircle2 className="mr-1.5 size-4" aria-hidden="true" />
                {updatingStatus === 'done' ? '提交中…' : '标记完成'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={updatingStatus !== null}
                onClick={() => void handleSetStatus('open')}
                data-testid="task-action-reopen"
              >
                <RotateCcw className="mr-1.5 size-3.5" aria-hidden="true" />
                退回待处理
              </Button>
            </>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={updatingStatus !== null}
              onClick={() => void handleSetStatus('open')}
              data-testid="task-action-reopen"
              className="flex-1"
            >
              <RotateCcw className="mr-1.5 size-3.5" aria-hidden="true" />
              重新打开
            </Button>
          )}
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border/75 pt-4 text-control">
          <div>
            <dt className="text-caption text-muted-foreground">发起人</dt>
            <dd className="mt-0.5 truncate font-medium text-foreground">
              {creatorDisplayName || '会话成员'}
            </dd>
          </div>
          <div>
            <dt className="text-caption text-muted-foreground">负责人</dt>
            <dd className="mt-0.5 truncate font-medium text-foreground">
              {task.assigneeDisplayName || '会话协作'}
            </dd>
          </div>
          <div className="col-span-2">
            <dt className="text-caption text-muted-foreground">截止时间</dt>
            <dd
              className={
                expired
                  ? 'mt-0.5 inline-flex items-center gap-1 font-medium text-danger tabular'
                  : 'mt-0.5 inline-flex items-center gap-1 text-foreground/90 tabular'
              }
            >
              {expired ? (
                <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Clock className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
              <span>
                {formatDateTime(task.dueAt)}
                {expired ? '（已逾期）' : ''}
              </span>
            </dd>
          </div>
        </dl>

        <div className="flex flex-col gap-2 border-t border-border/75 pt-4">
          {jumpMsgId ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onJumpToMessage(jumpMsgId, sourceConversationId ?? undefined)}
              className="justify-start"
            >
              <MessageSquare className="mr-2 size-4 text-muted-foreground" aria-hidden="true" />
              回到原消息
            </Button>
          ) : null}
          {task.status === 'open' || task.status === 'in_progress' ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={updatingStatus !== null}
              onClick={() => void handleSetStatus('cancelled')}
              className="justify-start text-muted-foreground hover:text-danger"
            >
              <XCircle className="mr-2 size-4" aria-hidden="true" />
              取消待办
            </Button>
          ) : null}
        </div>
      </div>
    </ScrollArea>
  );
}
