import { useState } from 'react';
import type { JobEvent } from '@swhi/app-factory-contracts';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Progress,
  Spinner,
} from '@swhi/system-ui';
import { AlertTriangle, Check, Circle, XCircle } from '@swhi/system-ui/icons';
import type { FactoryJobSnapshot } from '../../api';
import { ErrorNotice } from '../../components/ErrorNotice';
import {
  formatEventTime,
  isActiveJobStatus,
  JOB_STAGES,
  jobFailureAdvice,
  jobStageLabel,
  jobStatusLabel,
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
    <section aria-labelledby="factory-progress-heading" className="space-y-4 border-t border-border pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="factory-progress-heading" className="text-section-title font-semibold">最新任务</h2>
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

      <div className="space-y-1.5">
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-2 text-control"
        >
          <span className="text-muted-foreground">
            {active ? `${jobStageLabel(stage)} · ${jobStatusLabel(job.status)}` : jobStatusLabel(job.status)}
          </span>
          <span className="tabular-nums font-medium" aria-hidden="true">
            {percent}%
          </span>
        </div>
        <Progress value={percent} aria-label={`任务进度 ${percent}%`} />
      </div>

      {active && job.progress?.message && (
        <p className="factory-text text-control text-muted-foreground">{job.progress.message}</p>
      )}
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
                  {completed ? '已完成' : failedHere ? '失败' : current && active ? '进行中' : current && job.status === 'cancelled' ? '已取消' : '未开始'}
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

      <details className="space-y-2">
        <summary className="cursor-pointer text-control font-medium">查看工程详情</summary>
        <p className="text-supporting text-muted-foreground">
          第 {job.attempt} 次执行 · {job.kind === 'create' ? '创建' : '修改'}
          {job.error?.code ? ` · ${job.error.code}` : ''}
        </p>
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
      </details>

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
    </section>
  );
}
