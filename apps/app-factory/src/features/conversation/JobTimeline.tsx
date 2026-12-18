import { useRef, useState } from 'react';
import type { JobEvent, ResumeJobRequest } from '@swhi/app-factory-contracts';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FeedbackModal,
  Input,
  Label,
  LogDialog,
  Progress,
  Spinner,
  useEffectiveReduceMotion,
} from '@swhi/system-ui';
import {
  Activity,
  AlertTriangle,
  Check,
  Circle,
  Clock,
  Cpu,
  FileText,
  Layers,
  RefreshCw,
  XCircle,
} from '@swhi/system-ui/icons';
import { resumeJob, type FactoryJobSnapshot } from '../../api';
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

const STAGE_DESCRIPTIONS = {
  design: '方案设计 · 原型骨架',
  build: '功能开发 · 自动校验',
  ship: '兼容测试 · 界面验收',
} as const;

function failureTone(kind: string, resumable: boolean): 'error' | 'warning' | 'info' {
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
  return 'error';
}

function eventTypeLabel(type: JobEvent['type']): string {
  switch (type) {
    case 'job.queued':
      return '排队';
    case 'job.started':
      return '启动';
    case 'job.reconnected':
      return '断点续跑';
    case 'stage.started':
      return '阶段开始';
    case 'stage.completed':
      return '阶段通过';
    case 'stage.failed':
      return '阶段失败';
    case 'review.started':
      return '独立审查';
    case 'review.completed':
      return '审查结果';
    case 'build.completed':
      return '构建完成';
    case 'test.completed':
      return '兼容测试';
    case 'visual.completed':
      return '界面验收';
    case 'job.rework':
      return '自动修复';
    case 'job.succeeded':
      return '交付完成';
    case 'job.blocked':
      return '已暂停';
    case 'job.failed':
      return '任务失败';
    case 'job.cancelled':
      return '已取消';
    default:
      return '工程动态';
  }
}

function eventTypeTone(type: JobEvent['type']): 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'brand' {
  if (type === 'stage.completed' || type === 'job.succeeded' || type === 'build.completed') return 'success';
  if (type === 'job.rework' || type === 'job.blocked') return 'warning';
  if (type === 'stage.failed' || type === 'job.failed') return 'danger';
  if (type === 'review.started' || type === 'review.completed' || type === 'visual.completed') return 'brand';
  if (type === 'stage.started' || type === 'test.completed') return 'info';
  return 'neutral';
}

function formatCompactTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(2)}M`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}K`;
  return String(tokens);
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
  const active = isActiveJobStatus(job.status);
  const reduceMotion = useEffectiveReduceMotion();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [failureReviewTick, setFailureReviewTick] = useState(0);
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
  const cancelBusy = cancelling || job.status === 'cancelling';
  const recentEvents = newestEvents.slice(0, 60);
  const acceptance = newestEvents.find(
    (event) => event.type === 'test.completed' && typeof event.payload.acceptanceTotal === 'number'
  )?.payload;
  const acceptancePassed = typeof acceptance?.acceptancePassed === 'number' ? acceptance.acceptancePassed : null;
  const acceptanceTotal = typeof acceptance?.acceptanceTotal === 'number' ? acceptance.acceptanceTotal : null;
  const acceptancePercent =
    acceptancePassed !== null && acceptanceTotal !== null && acceptanceTotal > 0
      ? Math.round((acceptancePassed / acceptanceTotal) * 100)
      : null;
  const overallPercent =
    job.status === 'succeeded' ? 100 : job.progress?.percent ?? (active ? 5 : 0);
  const isReworking = active && newestEvents.some((event) => event.type === 'job.rework');
  const errorCode = job.error?.code;
  const needsBudgetApproval = job.status === 'blocked' && errorCode === 'budget_exhausted';
  const needsMigrationApproval = job.status === 'blocked' && errorCode === 'model_migration_required';
  const totalTokens = job.usage.totalTokens ?? job.usage.inputTokens + job.usage.outputTokens;
  const maxCalls = job.budget.maxModelCalls > 0 ? job.budget.maxModelCalls : null;
  const maxTokens = job.budget.maxTokens > 0 ? job.budget.maxTokens : null;
  const softTokens = job.budget.softTokens && job.budget.softTokens > 0 ? job.budget.softTokens : null;
  const nearBudgetLimit = active && (
    (maxCalls !== null && job.usage.modelCalls >= Math.floor(maxCalls * 0.8)) ||
    (maxTokens !== null && totalTokens >= Math.floor(maxTokens * 0.8)) ||
    (softTokens !== null && totalTokens >= softTokens)
  );

  async function resume(options?: ResumeJobRequest) {
    if (resumingRef.current) return;
    resumingRef.current = true;
    setResumeError(null);
    setResuming(true);
    try {
      await resumeJob(job.id, options);
      setApprovalOpen(false);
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

  const canInteractiveApproval =
    Boolean(failure) &&
    job.status === 'blocked' &&
    Boolean(failure?.retryable) &&
    canConfigureModels &&
    (needsBudgetApproval || needsMigrationApproval);

  const logEntries = recentEvents.map((event) => ({
    id: `${event.jobId}-${event.seq}`,
    timestamp: formatEventTime(event.at),
    level: eventTypeTone(event.type),
    levelLabel: eventTypeLabel(event.type),
    tag: event.stage ? jobStageLabel(event.stage) : undefined,
    message: event.message,
  }));

  return (
    <Card
      data-reduce-motion={reduceMotion ? 'true' : undefined}
      className="overflow-hidden border-border shadow-soft"
    >
      <CardHeader className="border-b border-border/70 bg-surface-secondary/40 px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <CardTitle id="factory-progress-heading" className="text-section-title font-semibold">
              {job.kind === 'create' ? '应用生成流水线' : '迭代修改流水线'}
            </CardTitle>
            <StatusPill tone={jobStatusTone(job.status)}>
              {active ? `${jobStageLabel(stage)} · ${jobStatusLabel(job.status)}` : jobStatusLabel(job.status)}
            </StatusPill>
            {isReworking && <StatusPill tone="warning">自动返工修复中</StatusPill>}
          </div>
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
      </CardHeader>

      <CardContent className="space-y-5 p-5">
        {/* 3-Stage Stepper */}
        <ol className="grid gap-2.5 sm:grid-cols-3" aria-label="任务阶段">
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
                    'flex h-full flex-col justify-between gap-1.5 rounded-xl border p-3 transition-[background-color,border-color,color,box-shadow] duration-(--motion-feedback) ease-out-soft',
                    completed
                      ? 'border-success/25 bg-success-soft/70 text-success'
                      : failedHere
                        ? 'border-danger/30 bg-danger-soft text-danger'
                        : pausedHere
                          ? 'border-warning/30 bg-warning-soft text-warning'
                          : cancelledHere
                            ? 'border-border bg-muted/60 text-muted-foreground'
                            : current
                              ? 'border-primary/35 bg-accent/70 text-foreground ring-1 ring-primary/15'
                              : 'border-border bg-surface-secondary/50 text-muted-foreground',
                  ].join(' ')}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-control font-semibold">
                      {completed ? (
                        <Check size={15} aria-hidden="true" />
                      ) : failedHere || cancelledHere ? (
                        <XCircle size={15} aria-hidden="true" />
                      ) : pausedHere ? (
                        <AlertTriangle size={15} aria-hidden="true" />
                      ) : runningHere ? (
                        <Spinner aria-hidden="true" className="size-3.5 text-primary" />
                      ) : queuedHere ? (
                        <Clock size={15} aria-hidden="true" />
                      ) : (
                        <Circle size={10} aria-hidden="true" />
                      )}
                      <span>
                        0{index + 1} · {STAGE_LABELS[stageKey]}
                      </span>
                    </span>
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
                  <p className="text-caption opacity-80">{STAGE_DESCRIPTIONS[stageKey]}</p>
                </div>
              </li>
            );
          })}
        </ol>

        {/* Progress & Acceptance Bars */}
        <div className="space-y-3 rounded-xl border border-border/80 bg-surface-secondary/40 p-3.5">
          <div className="space-y-1.5">
            <div
              role="status"
              aria-live="polite"
              className="flex flex-wrap items-center justify-between gap-2 text-control"
            >
              <span className="factory-text font-medium text-foreground">
                {job.progress?.message ?? (active ? '正在生成应用…' : jobStatusLabel(job.status))}
              </span>
              {(active || job.status === 'succeeded') && (
                <span className="tabular-nums text-supporting font-semibold text-primary">
                  {overallPercent}%
                </span>
              )}
            </div>
            {(active || job.status === 'succeeded') && (
              <Progress value={overallPercent} aria-label="任务总体进度" className="h-1.5" />
            )}
            {active && (
              <p className="text-caption text-muted-foreground">
                {isReworking
                  ? '正在根据验收结果自动优化应用，无需重新提交。'
                  : '进度会自动保存，暂停后可随时继续。'}
              </p>
            )}
          </div>

          {acceptancePassed !== null && acceptanceTotal !== null && (
            <div className="space-y-1.5 border-t border-border/60 pt-2.5">
              <div className="flex items-center justify-between gap-2 text-supporting">
                <span className="text-muted-foreground">功能验收通过项</span>
                <span className="tabular-nums font-medium text-foreground">
                  已通过 {acceptancePassed} / {acceptanceTotal} 项（{acceptancePercent ?? 0}%）
                </span>
              </div>
              {acceptancePercent !== null && (
                <Progress value={acceptancePercent} aria-label="验收条件通过进度" className="h-1.5" />
              )}
            </div>
          )}

          {/* Compact Telemetry KPIs */}
          <div className="grid grid-cols-3 gap-2 border-t border-border/60 pt-2.5 text-supporting">
            <div className="flex items-center gap-1.5 text-muted-foreground">
              <Cpu className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                调用{' '}
                <strong className="tabular-nums font-medium text-foreground">
                  {job.usage.modelCalls}
                  {maxCalls !== null ? ` / ${maxCalls}` : ''}
                </strong>{' '}
                次
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-muted-foreground">
              <Activity className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                Token{' '}
                <strong className="tabular-nums font-medium text-foreground">
                  {formatCompactTokens(totalTokens)}
                  {maxTokens !== null ? ` / ${formatCompactTokens(maxTokens)}` : ''}
                </strong>
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-muted-foreground">
              <Layers className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                第 <strong className="tabular-nums font-medium text-foreground">{job.attempt}</strong> 次执行
              </span>
            </div>
          </div>

          {nearBudgetLimit && (
            <p role="status" className="text-caption text-warning">
              当前任务已接近预算上限；达到上限时将自动暂停并保留进度。
            </p>
          )}
        </div>

        {job.status === 'cancelling' && (
          <p role="status" aria-live="polite" className="text-control text-warning">
            正在取消任务并停止后台执行…
          </p>
        )}

        {failure && (
          <FeedbackModal
            open
            resetKey={`${job.id}:${job.status}:${job.attempt}:${failure.title}:${failureReviewTick}`}
            tone={failureTone(failure.kind, job.status === 'blocked' && failure.retryable)}
            title={failure.title}
            message={failure.detail}
            code={job.error?.code}
            details={
              <div className="space-y-1">
                <p>{failure.nextStep}</p>
                {job.status === 'blocked' && failure.retryable && !canConfigureModels && needsBudgetApproval ? (
                  <p>当前账号无配额审批权限，请联系平台管理员批准额外配额后继续。</p>
                ) : null}
                {job.status === 'blocked' && failure.retryable && !canConfigureModels && needsMigrationApproval ? (
                  <p>模型服务商已变更，请联系平台管理员确认迁移后继续任务。</p>
                ) : null}
              </div>
            }
            onRetry={
              job.status === 'blocked' && failure.retryable
                ? canInteractiveApproval
                  ? () => setApprovalOpen(true)
                  : !needsBudgetApproval && !needsMigrationApproval
                    ? handleResumeClick
                    : undefined
                : undefined
            }
            retryLabel={
              canInteractiveApproval
                ? needsBudgetApproval
                  ? '审批追加配额'
                  : '确认服务商迁移'
                : resuming
                  ? '正在恢复…'
                  : '从断点继续任务'
            }
            action={
              events.length > 0 ? (
                <Button type="button" variant="outline" size="sm" onClick={() => setDetailsOpen(true)}>
                  <FileText size={14} aria-hidden="true" />
                  查看执行日志
                </Button>
              ) : undefined
            }
          />
        )}

        {resumeError != null && (
          <ErrorNotice
            title="暂时无法继续任务"
            error={resumeError}
            onDismiss={() => setResumeError(null)}
          />
        )}
        {cancelError ? (
          <ErrorNotice
            title="取消请求未完成"
            error={cancelError}
            onRetry={cancelBusy ? undefined : onCancel}
            retryLabel="重试取消"
          />
        ) : null}

        {/* Modal triggers for logs & failure actions (zero inline layout shift) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setDetailsOpen(true)}
            data-testid="job-timeline-open-logs"
          >
            <FileText size={14} aria-hidden="true" />
            查看执行日志
            {events.length > 0 ? (
              <span className="tabular-nums text-supporting text-muted-foreground">
                （{events.length} 条）
              </span>
            ) : null}
          </Button>

          <div className="flex flex-wrap items-center gap-2">
            {job.error?.code ? (
              <span className="font-mono text-caption text-muted-foreground">{job.error.code}</span>
            ) : null}
            {failure ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  canInteractiveApproval
                    ? setApprovalOpen(true)
                    : setFailureReviewTick((tick) => tick + 1)
                }
              >
                <AlertTriangle size={14} aria-hidden="true" />
                {canInteractiveApproval
                  ? needsBudgetApproval
                    ? '审批追加配额'
                    : '确认服务商迁移'
                  : '查看异常详情'}
              </Button>
            ) : null}
          </div>
        </div>

        <LogDialog
          open={detailsOpen}
          onOpenChange={setDetailsOpen}
          title="任务执行日志"
          description={job.progress?.message ?? jobStatusLabel(job.status)}
          badge={<StatusPill tone={jobStatusTone(job.status)}>{jobStatusLabel(job.status)}</StatusPill>}
          entries={logEntries}
          emptyTitle="暂无执行记录"
          emptyDetail="任务开始后将在此实时显示阶段进度与日志。"
          copyLabel="复制执行日志"
          testId="job-timeline-log-dialog"
        />

        <Dialog open={approvalOpen && canInteractiveApproval} onOpenChange={setApprovalOpen}>
          <DialogContent
            className="max-w-md"
            header={
              <DialogHeader>
                <DialogTitle>
                  {needsBudgetApproval ? '审批追加任务配额' : '确认切换模型服务商'}
                </DialogTitle>
                <DialogDescription>{failure?.detail}</DialogDescription>
              </DialogHeader>
            }
            footer={
              <DialogFooter>
                <Button type="button" variant="outline" size="sm" onClick={() => setApprovalOpen(false)}>
                  取消
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={resuming || (needsMigrationApproval && !allowMigration)}
                  onClick={handleResumeClick}
                >
                  {resuming ? <Spinner aria-hidden="true" /> : <RefreshCw className="size-3.5" aria-hidden="true" />}
                  {resuming
                    ? '正在恢复…'
                    : needsBudgetApproval
                      ? '批准配额并继续任务'
                      : '确认迁移并继续任务'}
                </Button>
              </DialogFooter>
            }
          >
            {needsBudgetApproval ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor={`resume-calls-${job.id}`} className="text-supporting">
                    追加模型调用次数
                  </Label>
                  <Input
                    id={`resume-calls-${job.id}`}
                    type="number"
                    size="sm"
                    min={0}
                    max={10000}
                    value={extraModelCalls}
                    disabled={resuming}
                    onChange={(event) => setExtraModelCalls(event.target.value)}
                    className="bg-background text-control tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`resume-tokens-${job.id}`} className="text-supporting">
                    追加 Token 配额
                  </Label>
                  <Input
                    id={`resume-tokens-${job.id}`}
                    type="number"
                    size="sm"
                    min={0}
                    max={500000000}
                    step={50000}
                    value={extraTokens}
                    disabled={resuming}
                    onChange={(event) => setExtraTokens(event.target.value)}
                    className="bg-background text-control tabular-nums"
                  />
                </div>
              </div>
            ) : (
              <label className="flex items-center gap-2 text-control">
                <Checkbox
                  checked={allowMigration}
                  disabled={resuming}
                  onCheckedChange={(checked) => setAllowMigration(checked === true)}
                />
                <span>允许切换至当前已配置的模型服务商继续执行</span>
              </label>
            )}
          </DialogContent>
        </Dialog>

        <AlertDialog open={confirmCancel && active} onOpenChange={setConfirmCancel}>
          <AlertDialogContent className="max-w-md">
            <AlertDialogHeader>
              <AlertDialogTitle>取消这个任务？</AlertDialogTitle>
              <AlertDialogDescription>
                取消后将停止当前生成任务，已完成的记录会保留，之后可调整需求重新创建。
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
      </CardContent>
    </Card>
  );
}
