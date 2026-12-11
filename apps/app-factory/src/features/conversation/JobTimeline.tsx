import { useState } from 'react';
import type { JobEvent } from '@swhi/app-factory-contracts';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Progress,
  ScrollArea,
  Spinner,
} from '@swhi/system-ui';
import { AlertTriangle, Check, Circle, XCircle } from '@swhi/system-ui/icons';
import type { FactoryJobSnapshot } from '../../api';
import { ErrorNotice } from '../../components/ErrorNotice';
import { StatusPill } from '../../components/StatusPill';
import {
  formatEventTime,
  isActiveJobStatus,
  JOB_STAGES,
  jobFailureAdvice,
  jobStageLabel,
  jobStatusLabel,
  jobStatusTone,
  STAGE_LABELS,
} from '../creations/status';

function failureTone(kind: string): 'destructive' | 'warning' | 'info' {
  if (kind === 'cancelled') return 'info';
  if (kind === 'provider' || kind === 'timeout') return 'warning';
  return 'destructive';
}

export function JobTimeline({
  job,
  events,
  cancelling,
  cancelError,
  onCancel,
}: {
  job: FactoryJobSnapshot;
  events: JobEvent[];
  cancelling: boolean;
  cancelError: unknown | null;
  onCancel: () => void;
}) {
  const [confirmCancel, setConfirmCancel] = useState(false);
  const failure = jobFailureAdvice(job, events);
  const percent = job.progress?.percent ?? 0;
  const stage = job.progress?.stage ?? job.stage;
  const stageIndex = JOB_STAGES.indexOf(stage);
  const active = isActiveJobStatus(job.status);
  const cancelBusy = cancelling || job.status === 'cancelling';
  const recentEvents = events.slice(-30).reverse();

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 p-4 pb-0">
        <div className="flex min-w-0 items-center gap-2">
          <CardTitle className="text-section-title">最新任务</CardTitle>
          <StatusPill tone={jobStatusTone(job.status)}>{jobStatusLabel(job.status)}</StatusPill>
        </div>
        <span className="text-supporting text-muted-foreground">
          第 {job.attempt} 次执行 · {job.kind === 'create' ? '创建' : '修改'}
        </span>
      </CardHeader>

      <CardContent className="space-y-4 p-4">
        <div className="space-y-1.5">
          <div
            role="status"
            aria-live="polite"
            className="flex flex-wrap items-center justify-between gap-2 text-control"
          >
            <span className="text-muted-foreground">
              {job.progress?.message || `${jobStageLabel(stage)}阶段进行中`}
            </span>
            <span className="tabular-nums font-medium" aria-hidden="true">
              {percent}%
            </span>
          </div>
          <Progress value={percent} aria-label={`任务进度 ${percent}%`} />
        </div>

        <ol className="grid grid-cols-3 gap-2" aria-label="任务阶段">
          {JOB_STAGES.map((stageKey, index) => {
            const completed = job.status === 'succeeded' || index < stageIndex;
            const current = index === stageIndex;
            const failedHere = current && (job.status === 'failed' || job.status === 'blocked');
            return (
              <li key={stageKey} className="min-w-0">
                <div
                  className={[
                    'flex min-h-10 items-center gap-2 rounded-lg border px-2.5 text-control',
                    completed
                      ? 'border-success/20 bg-success-soft text-success'
                      : failedHere
                        ? 'border-danger/25 bg-danger-soft text-danger'
                        : current
                          ? 'border-primary/25 bg-accent text-accent-foreground'
                          : 'border-border bg-surface-secondary text-muted-foreground',
                  ].join(' ')}
                >
                  {completed ? (
                    <Check size={14} aria-hidden="true" />
                  ) : failedHere ? (
                    <XCircle size={14} aria-hidden="true" />
                  ) : current ? (
                    job.status === 'running' ? (
                      <Spinner aria-hidden="true" className="size-3.5" />
                    ) : (
                      <Circle size={10} aria-hidden="true" />
                    )
                  ) : (
                    <Circle size={10} aria-hidden="true" />
                  )}
                  <span className="truncate">{STAGE_LABELS[stageKey]}</span>
                  <span className="sr-only">
                    {completed ? '已完成' : failedHere ? '失败' : current ? '进行中' : '未开始'}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>

        {job.status === 'cancelling' && (
          <p role="status" aria-live="polite" className="text-control text-warning">
            已请求取消，正在停止模型调用与执行进程…
          </p>
        )}

        {failure && (
          <Alert variant={failureTone(failure.kind)}>
            <AlertTriangle aria-hidden="true" />
            <AlertTitle>
              {failure.title}
              {failure.retryable ? '（可重试）' : ''}
            </AlertTitle>
            <AlertDescription>
              <p className="factory-text">{failure.detail}</p>
              <p className="mt-1">下一步：{failure.nextStep}</p>
              <p className="mt-1 font-mono text-supporting">
                错误码：{job.error?.code ?? '—'}
              </p>
            </AlertDescription>
          </Alert>
        )}

        {cancelError ? (
          <ErrorNotice
            title="取消请求未完成"
            error={cancelError}
            onRetry={cancelBusy ? undefined : () => setConfirmCancel(true)}
            retryLabel="重新取消"
          />
        ) : null}

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-control font-medium">任务动态</h3>
            {active && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={cancelBusy}
                onClick={() => setConfirmCancel(true)}
              >
                {cancelBusy ? <Spinner aria-hidden="true" /> : null}
                {cancelBusy ? '取消中…' : '取消任务'}
              </Button>
            )}
          </div>

          <ScrollArea className="h-52 rounded-lg border border-border bg-surface-secondary" contentClassName="p-3">
            {recentEvents.length === 0 ? (
              <p className="text-supporting text-muted-foreground">暂无事件。任务开始后会显示阶段动态。</p>
            ) : (
              <ol className="space-y-2.5">
                {recentEvents.map((event) => (
                  <li key={`${event.jobId}-${event.seq}`} className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-x-2 text-supporting text-muted-foreground">
                      <time dateTime={event.at}>{formatEventTime(event.at)}</time>
                      <span aria-hidden="true">·</span>
                      <span>{event.stage ? jobStageLabel(event.stage) : '任务'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{event.type}</span>
                    </div>
                    <p className="factory-text text-control">{event.message}</p>
                  </li>
                ))}
              </ol>
            )}
          </ScrollArea>
        </div>
      </CardContent>

      <Dialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>取消这个任务？</DialogTitle>
            <DialogDescription>
              取消会停止当前模型调用与执行进程，已产生的阶段证据会保留。任务取消后可以调整需求再重新创建。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setConfirmCancel(false)}>
              继续等待
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                setConfirmCancel(false);
                onCancel();
              }}
            >
              确认取消
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
