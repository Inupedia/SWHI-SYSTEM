import { useRef, useState } from 'react';
import type { JobEvent, ResumeJobRequest } from '@swhi/app-factory-contracts';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Checkbox,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Input,
  Label,
  Progress,
  ScrollArea,
  Spinner,
} from '@swhi/system-ui';
import { AlertTriangle, Check, ChevronDown, Circle, Clock, XCircle } from '@swhi/system-ui/icons';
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
  if (
    resumable ||
    kind === 'provider' ||
    kind === 'timeout' ||
    kind === 'budget' ||
    kind === 'migration'
  ) {
    return 'warning';
  }
  return 'destructive';
}

export function JobTimeline({
  job,
  events,
  cancelling,
  cancelError,
  onCancel,
  onResume,
  canConfigureModels = false,
}: {
  job: FactoryJobSnapshot;
  events: JobEvent[];
  cancelling: boolean;
  cancelError: unknown | null;
  onCancel: () => void;
  onResume: () => void;
  canConfigureModels?: boolean;
}) {
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const failure = jobFailureAdvice(job, events);
  const [resuming, setResuming] = useState(false);
  const [resumeError, setResumeError] = useState<unknown>(null);
  const [extraModelCalls, setExtraModelCalls] = useState('20');
  const [extraTokens, setExtraTokens] = useState('200000');
  const [allowMigration, setAllowMigration] = useState(false);
  const resumingRef = useRef(false);

  const newestEvents = [...events].reverse();
  const startedStage = newestEvents.find((event) => event.type === 'stage.started' && event.stage)?.stage;
  const stage = job.status === 'blocked' ? startedStage ?? job.stage : job.progress?.stage ?? job.stage;
  const stageIndex = JOB_STAGES.indexOf(stage);
  const active = isActiveJobStatus(job.status);
  const cancelBusy = cancelling || job.status === 'cancelling';
  const recentEvents = newestEvents.slice(0, 50);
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
  const errorCode = job.error?.code;
  const needsBudgetApproval = job.status === 'blocked' && errorCode === 'budget_exhausted';
  const needsMigrationApproval = job.status === 'blocked' && errorCode === 'model_migration_required';

  async function resume(options?: ResumeJobRequest) {
    if (resumingRef.current) return;
    resumingRef.current = true;
    setResumeError(null);
    setResuming(true);
    try {
      await resumeJob(job.id, options);
      onResume();
    } catch (error) {
      setResumeError(error);
    } finally {
      resumingRef.current = false;
      setResuming(false);
    }
  }

  function handleResumeClick() {
    if (needsBudgetApproval) {
      const parsedCalls = Math.floor(Number(extraModelCalls));
      const parsedTokens = Math.floor(Number(extraTokens));
      const approvedAdditionalBudget: NonNullable<ResumeJobRequest['approvedAdditionalBudget']> = {};
      if (Number.isFinite(parsedCalls) && parsedCalls > 0) approvedAdditionalBudget.modelCalls = parsedCalls;
      if (Number.isFinite(parsedTokens) && parsedTokens > 0) approvedAdditionalBudget.tokens = parsedTokens;
      void resume(
        Object.keys(approvedAdditionalBudget).length > 0 ? { approvedAdditionalBudget } : undefined
      );
      return;
    }
    if (needsMigrationApproval) {
      void resume({ allowProviderMigration: true });
      return;
    }
    void resume();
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
          const cancelledHere = current && job.status === 'cancelled';
          const queuedHere = current && job.status === 'queued';
          const runningHere = current && (job.status === 'running' || job.status === 'cancelling');
          return (
            <li
              key={stageKey}
              className="min-w-0"
              aria-current={current && active ? 'step' : undefined}
            >
              <div
                className={[
                  'flex min-h-10 items-center gap-2 rounded-lg border px-2.5 text-control',
                  completed
                    ? 'border-success/20 bg-success-soft text-success'
                    : failedHere
                      ? 'border-danger/25 bg-danger-soft text-danger'
                      : pausedHere
                        ? 'border-warning/25 bg-warning-soft text-warning'
                        : cancelledHere
                          ? 'border-border bg-muted/60 text-muted-foreground'
                          : current
                            ? 'border-primary/25 bg-accent text-accent-foreground'
                            : 'border-border bg-surface-secondary text-muted-foreground',
                ].join(' ')}
              >
                {completed ? (
                  <Check size={14} aria-hidden="true" />
                ) : failedHere || cancelledHere ? (
                  <XCircle size={14} aria-hidden="true" />
                ) : pausedHere ? (
                  <AlertTriangle size={14} aria-hidden="true" />
                ) : runningHere ? (
                  <Spinner aria-hidden="true" className="size-3.5" />
                ) : queuedHere ? (
                  <Clock size={14} aria-hidden="true" />
                ) : (
                  <Circle size={10} aria-hidden="true" />
                )}
                <span className="truncate">{STAGE_LABELS[stageKey]}</span>
                <span className="sr-only">
                  {completed
                    ? '已完成'
                    : failedHere
                      ? '失败'
                      : pausedHere
                        ? '已暂停'
                        : cancelledHere
                          ? '已取消'
                          : queuedHere
                            ? '排队中'
                            : runningHere
                              ? '进行中'
                              : '未开始'}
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
          <AlertTriangle className="size-4" aria-hidden="true" />
          <AlertTitle>{failure.title}</AlertTitle>
          <AlertDescription className="space-y-2">
            <p className="factory-text">{failure.detail}</p>
            <p>{failure.nextStep}</p>
            {job.status === 'blocked' && failure.retryable && (
              needsBudgetApproval ? (
                canConfigureModels ? (
                  <div className="space-y-2 pt-1">
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label htmlFor={`resume-calls-${job.id}`} className="text-supporting">
                          追加模型调用次数
                        </Label>
                        <Input
                          id={`resume-calls-${job.id}`}
                          type="number"
                          min={0}
                          max={10000}
                          value={extraModelCalls}
                          disabled={resuming}
                          onChange={(event) => setExtraModelCalls(event.target.value)}
                          className="h-9 bg-background text-control tabular-nums"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={`resume-tokens-${job.id}`} className="text-supporting">
                          追加 Token 配额
                        </Label>
                        <Input
                          id={`resume-tokens-${job.id}`}
                          type="number"
                          min={0}
                          max={500000000}
                          step={50000}
                          value={extraTokens}
                          disabled={resuming}
                          onChange={(event) => setExtraTokens(event.target.value)}
                          className="h-9 bg-background text-control tabular-nums"
                        />
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={resuming}
                      onClick={handleResumeClick}
                    >
                      {resuming ? <Spinner aria-hidden="true" /> : null}
                      {resuming ? '正在恢复…' : '批准配额并继续任务'}
                    </Button>
                  </div>
                ) : (
                  <p className="text-supporting text-muted-foreground">
                    当前账号无配额审批权限，请联系平台管理员在管理后台批准额外配额后继续。
                  </p>
                )
              ) : needsMigrationApproval ? (
                canConfigureModels ? (
                  <div className="space-y-2 pt-1">
                    <label className="flex items-center gap-2 text-control">
                      <Checkbox
                        checked={allowMigration}
                        disabled={resuming}
                        onCheckedChange={(checked) => setAllowMigration(checked === true)}
                      />
                      <span>允许切换至当前已配置的模型服务商继续执行</span>
                    </label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={resuming || !allowMigration}
                      onClick={handleResumeClick}
                    >
                      {resuming ? <Spinner aria-hidden="true" /> : null}
                      {resuming ? '正在恢复…' : '确认迁移并继续任务'}
                    </Button>
                  </div>
                ) : (
                  <p className="text-supporting text-muted-foreground">
                    模型服务商已变更，请联系平台管理员确认迁移后继续任务。
                  </p>
                )
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={resuming}
                  onClick={handleResumeClick}
                >
                  {resuming ? <Spinner aria-hidden="true" /> : null}
                  {resuming ? '正在恢复…' : '继续任务'}
                </Button>
              )
            )}
          </AlertDescription>
        </Alert>
      )}

      {resumeError != null && <ErrorNotice title="暂时无法继续任务" error={resumeError} />}
      {cancelError ? (
        <ErrorNotice
          title="取消请求未完成"
          error={cancelError}
          onRetry={cancelBusy ? undefined : onCancel}
          retryLabel="重试取消"
        />
      ) : null}

      <Collapsible open={detailsOpen} onOpenChange={setDetailsOpen} className="space-y-2">
        <CollapsibleTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="group h-8 px-2 text-control font-medium text-foreground"
          >
            <ChevronDown
              aria-hidden="true"
              className="size-4 transition-transform group-data-[state=open]:rotate-180"
            />
            查看工程详情
            {events.length > 0 && (
              <span className="tabular-nums text-supporting font-normal text-muted-foreground">
                （{events.length} 条事件）
              </span>
            )}
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-2.5 pl-1">
          <p className="text-supporting text-muted-foreground">
            第 {job.attempt} 次执行 · {job.kind === 'create' ? '创建' : '修改'}
            {job.error?.code ? ` · ${job.error.code}` : ''}
            {` · 模型调用 ${job.usage.modelCalls.toLocaleString()} 次 · Token ${(job.usage.totalTokens ?? job.usage.inputTokens + job.usage.outputTokens).toLocaleString()}`}
          </p>
          {recentEvents.length === 0 ? (
            <p className="text-supporting text-muted-foreground">暂无事件。任务开始后会显示阶段动态。</p>
          ) : (
            <div className="space-y-1.5">
              {events.length > recentEvents.length && (
                <p className="text-supporting text-muted-foreground">
                  仅展示最新 {recentEvents.length} 条（共 {events.length} 条）
                </p>
              )}
              <ScrollArea className="max-h-72 rounded-lg border border-border bg-surface-secondary/40 p-3">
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
              </ScrollArea>
            </div>
          )}
        </CollapsibleContent>
      </Collapsible>

      <AlertDialog
        open={confirmCancel && active}
        onOpenChange={(open) => setConfirmCancel(open)}
      >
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
