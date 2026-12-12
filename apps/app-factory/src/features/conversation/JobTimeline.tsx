import { useState } from 'react';
import type { JobEvent } from '@swhi/app-factory-contracts';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Progress,
  Spinner,
} from '@swhi/system-ui';
import { AlertTriangle, Check, Circle, XCircle } from '@swhi/system-ui/icons';
import { resumeJob, type FactoryJobSnapshot } from '../../api';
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

function failureTone(kind: string, resumable: boolean): 'destructive' | 'warning' | 'info' {
  if (kind === 'cancelled') return 'info';
  if (resumable || kind === 'provider' || kind === 'timeout' || kind === 'budget') return 'warning';
  return 'destructive';
}

export function JobTimeline({
  job,
  events,
  cancelling,
  cancelError,
  onCancel,
  onResume,
}: {
  job: FactoryJobSnapshot;
  events: JobEvent[];
  cancelling: boolean;
  cancelError: unknown | null;
  onCancel: () => void;
  onResume: () => void;
}) {
  const [confirmCancel, setConfirmCancel] = useState(false);
  const failure = jobFailureAdvice(job, events);
  const [resuming, setResuming] = useState(false);
  const [resumeError, setResumeError] = useState<unknown>(null);
  const newestEvents = [...events].reverse();
  const startedStage = newestEvents.find((event) => event.type === 'stage.started' && event.stage)?.stage;
  const stage = job.status === 'blocked' ? startedStage ?? job.stage : job.progress?.stage ?? job.stage;
  const stageIndex = JOB_STAGES.indexOf(stage);
  const active = isActiveJobStatus(job.status);
  const cancelBusy = cancelling || job.status === 'cancelling';
  const recentEvents = newestEvents.slice(0, 30);
  const acceptance = newestEvents.find((event) =>
    event.type === 'test.completed' && typeof event.payload.acceptanceTotal === 'number'
  )?.payload;
  const acceptancePassed = typeof acceptance?.acceptancePassed === 'number' ? acceptance.acceptancePassed : null;
  const acceptanceTotal = typeof acceptance?.acceptanceTotal === 'number' ? acceptance.acceptanceTotal : null;
  const acceptancePercent =
    acceptancePassed !== null && acceptanceTotal !== null && acceptanceTotal > 0
      ? Math.round((acceptancePassed / acceptanceTotal) * 100)
      : null;
  const isReworking = active && newestEvents.some((event) => event.type === 'job.rework');

  async function resume() {
    setResumeError(null);
    setResuming(true);
    try {
      await resumeJob(job.id);
      onResume();
    } catch (error) {
      setResumeError(error);
    } finally {
      setResuming(false);
    }
  }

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
          {acceptancePassed !== null && acceptanceTotal !== null && (
            <span className="tabular-nums font-medium">
              验收条件：已通过 {acceptancePassed} / {acceptanceTotal} 项
            </span>
          )}
        </div>
        {acceptancePercent !== null && (
          <Progress value={acceptancePercent} aria-label="验收条件通过进度" className="h-1.5" />
        )}
      </div>

      {active && (
        <div className="space-y-1">
          {job.progress?.message && (
            <p className="factory-text text-control text-muted-foreground">{job.progress.message}</p>
          )}
          <p className="text-supporting text-muted-foreground">
            {isReworking
              ? '智能体正在根据验收结果持续完善应用，无需重新提交需求。'
              : '工程进度与检查点会持续保存，执行中断也可从断点继续。'}
          </p>
        </div>
      )}
      <ol className="grid grid-cols-3 gap-2" aria-label="任务阶段">
        {JOB_STAGES.map((stageKey, index) => {
          const completed = job.status === 'succeeded' || index < stageIndex;
          const current = index === stageIndex;
          const failedHere = current && job.status === 'failed';
          const pausedHere = current && job.status === 'blocked';
          return (
            <li key={stageKey} className="min-w-0">
              <div
                className={[
                  'flex min-h-10 items-center gap-2 rounded-lg border px-2.5 text-control',
                  completed
                    ? 'border-success/20 bg-success-soft text-success'
                    : failedHere
                      ? 'border-danger/25 bg-danger-soft text-danger'
                      : pausedHere
                        ? 'border-warning/25 bg-warning-soft text-warning'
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
                  {completed ? '已完成' : failedHere ? '失败' : pausedHere ? '已暂停' : current && active ? '进行中' : current && job.status === 'cancelled' ? '已取消' : '未开始'}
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
        <Alert variant={failureTone(failure.kind, job.status === 'blocked' && failure.retryable)}>
          <AlertTriangle aria-hidden="true" />
          <AlertTitle>
            {failure.title}
          </AlertTitle>
          <AlertDescription>
            <p className="factory-text">{failure.detail}</p>
            <p className="mt-1">{failure.nextStep}</p>
            {job.status === 'blocked' && failure.retryable && (
              <Button type="button" variant="outline" size="sm" className="mt-2"
                disabled={resuming} onClick={() => void resume()}>
                {resuming ? '正在恢复…' : '继续任务'}
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      {resumeError != null && <ErrorNotice title="暂时无法继续任务" error={resumeError} />}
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
          {` · 模型调用 ${job.usage.modelCalls.toLocaleString()} 次 · Token ${(job.usage.totalTokens ?? job.usage.inputTokens + job.usage.outputTokens).toLocaleString()}`}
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

      <AlertDialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>取消这个任务？</AlertDialogTitle>
            <AlertDialogDescription>
              取消会停止当前模型调用与执行进程，已产生的阶段证据会保留。任务取消后可以调整需求再重新创建。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setConfirmCancel(false)}>继续等待</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setConfirmCancel(false);
                onCancel();
              }}
            >
              确认取消
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
