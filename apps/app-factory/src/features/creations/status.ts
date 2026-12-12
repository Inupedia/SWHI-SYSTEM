import type {
  GateStatus,
  JobError,
  JobEvent,
  JobPreviewState,
  JobSnapshot,
  JobStage,
  JobStatus,
  OperationKind,
  OperationStatus,
  VersionStatus,
  VersionSummary,
} from '@swhi/app-factory-contracts';

export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'brand';

const JOB_STATUS_LABELS: Record<JobStatus, { label: string; tone: Tone }> = {
  queued: { label: '排队中', tone: 'neutral' },
  running: { label: '运行中', tone: 'info' },
  cancelling: { label: '取消中', tone: 'warning' },
  cancelled: { label: '已取消', tone: 'neutral' },
  failed: { label: '失败', tone: 'danger' },
  blocked: { label: '已暂停', tone: 'warning' },
  succeeded: { label: '已完成', tone: 'success' },
};

const VERSION_STATUS_LABELS: Record<VersionStatus, { label: string; tone: Tone }> = {
  candidate: { label: '候选', tone: 'neutral' },
  approved: { label: '验收通过', tone: 'info' },
  installed: { label: '已安装', tone: 'success' },
  superseded: { label: '已取代', tone: 'neutral' },
  revoked: { label: '已撤销', tone: 'neutral' },
  failed: { label: '失败', tone: 'danger' },
};

const GATE_STATUS_LABELS: Record<GateStatus, { label: string; tone: Tone }> = {
  pass: { label: '通过', tone: 'success' },
  fail: { label: '未通过', tone: 'danger' },
  blocked: { label: '受阻', tone: 'warning' },
  not_run: { label: '未运行', tone: 'neutral' },
};

const OPERATION_STATUS_LABELS: Record<OperationStatus, { label: string; tone: Tone }> = {
  pending: { label: '排队中', tone: 'neutral' },
  preparing: { label: '准备中', tone: 'info' },
  checking: { label: '检查中', tone: 'info' },
  activating: { label: '激活中', tone: 'info' },
  completed: { label: '已完成', tone: 'success' },
  failed: { label: '失败', tone: 'danger' },
  blocked: { label: '受阻', tone: 'warning' },
};

const OPERATION_KIND_LABELS: Record<OperationKind, string> = {
  install: '安装',
  update: '更新',
  rollback: '回滚',
  uninstall: '卸载',
};

const PREVIEW_STATUS_LABELS: Record<NonNullable<JobPreviewState['status']>, { label: string; tone: Tone }> = {
  prototype: { label: '原型', tone: 'warning' },
  pending: { label: '准备中', tone: 'neutral' },
  ready: { label: '可试用', tone: 'success' },
  expired: { label: '已过期', tone: 'warning' },
  revoked: { label: '已撤销', tone: 'danger' },
};

export const GATE_KEYS = ['design', 'build', 'ship'] as const;
export type GateKey = (typeof GATE_KEYS)[number];

export const JOB_STAGES = ['design', 'build', 'ship'] as const;

export const STAGE_LABELS: Record<JobStage, string> = {
  design: '设计',
  build: '开发',
  ship: '验收',
};

export const GATE_LABELS: Record<GateKey, string> = {
  design: '设计',
  build: '开发',
  ship: '验收',
};

export function jobStatusLabel(status: JobStatus): string {
  return JOB_STATUS_LABELS[status].label;
}

export function jobStatusTone(status: JobStatus): Tone {
  return JOB_STATUS_LABELS[status].tone;
}

export function jobStageLabel(stage: JobStage | null | undefined): string {
  return stage ? STAGE_LABELS[stage] : '—';
}

export function versionStatusLabel(status: VersionStatus): string {
  return VERSION_STATUS_LABELS[status].label;
}

export function versionStatusTone(status: VersionStatus): Tone {
  return VERSION_STATUS_LABELS[status].tone;
}

export function gateStatusLabel(status: GateStatus): string {
  return GATE_STATUS_LABELS[status].label;
}

export function gateStatusTone(status: GateStatus): Tone {
  return GATE_STATUS_LABELS[status].tone;
}

export function operationStatusLabel(status: OperationStatus): string {
  return OPERATION_STATUS_LABELS[status].label;
}

export function operationStatusTone(status: OperationStatus): Tone {
  return OPERATION_STATUS_LABELS[status].tone;
}

export function operationKindLabel(kind: OperationKind): string {
  return OPERATION_KIND_LABELS[kind];
}

export function previewStatusLabel(status: JobPreviewState['status'] | undefined): string {
  return status ? PREVIEW_STATUS_LABELS[status].label : '暂无预览';
}

export function previewStatusTone(status: JobPreviewState['status'] | undefined): Tone {
  return status ? PREVIEW_STATUS_LABELS[status].tone : 'neutral';
}

export function isActiveJobStatus(status: JobStatus | null | undefined): boolean {
  return status === 'queued' || status === 'running' || status === 'cancelling';
}

export function isTerminalJobStatus(status: JobStatus | null | undefined): boolean {
  return status === 'cancelled' || status === 'failed' || status === 'blocked' || status === 'succeeded';
}

export function isActiveOperationStatus(status: OperationStatus | null | undefined): boolean {
  return status === 'pending' || status === 'preparing' || status === 'checking' || status === 'activating';
}

export interface CreationStatusInput {
  state: 'active' | 'uninstalled';
  installedVersion: string | null;
  activeJob: Pick<JobSnapshot, 'status'> | null;
  latestVersion: Pick<VersionSummary, 'status'> | null;
}

/** Product-facing creation status: live job first, then installed/candidate state. */
export function creationDisplayStatus(creation: CreationStatusInput): {
  label: string;
  tone: Tone;
} {
  if (creation.state === 'uninstalled') return { label: '已卸载', tone: 'neutral' };
  if (creation.activeJob) return JOB_STATUS_LABELS[creation.activeJob.status];
  if (creation.installedVersion) return { label: '已安装', tone: 'success' };
  if (creation.latestVersion) return VERSION_STATUS_LABELS[creation.latestVersion.status];
  return { label: '暂无版本', tone: 'neutral' };
}

export type JobFailureKind =
  | 'provider'
  | 'budget'
  | 'migration'
  | 'timeout'
  | 'gate'
  | 'runtime'
  | 'cancelled'
  | 'other';

export interface JobFailureAdvice {
  kind: JobFailureKind;
  title: string;
  detail: string;
  nextStep: string;
  retryable: boolean;
}

/** Classifies failed/blocked jobs so provider, budget, timeout and gate causes are distinct. */
export function jobFailureAdvice(
  job: Pick<JobSnapshot, 'status' | 'error'> | null | undefined,
  events: readonly Pick<JobEvent, 'type' | 'payload'>[] = []
): JobFailureAdvice | null {
  if (!job) return null;
  const error: JobError | null = job.error;
  if (job.status !== 'failed' && job.status !== 'blocked' && job.status !== 'cancelled') {
    return null;
  }

  const code = error?.code;
  const detail = error?.message?.trim() || '任务未提供错误说明。';
  const retryable = error?.retryable ?? false;

  if (code === 'cancelled' || job.status === 'cancelled') {
    return {
      kind: 'cancelled',
      title: '任务已取消',
      detail: error?.message?.trim() || '取消已生效，模型调用与执行进程已停止。',
      nextStep: '可以调整需求后重新创建应用；已安装的版本不受影响。',
      retryable: false,
    };
  }
  if (code === 'provider_auth_failed' || code === 'provider_unavailable') {
    return {
      kind: 'provider',
      title: code === 'provider_auth_failed' ? '模型服务认证失败' : '模型服务暂不可用',
      detail,
      nextStep:
        code === 'provider_auth_failed'
          ? '需要管理员检查 Factory Provider 凭据。你可以稍后重试。'
          : '请稍后重试；若持续失败，请联系管理员检查模型服务。',
      retryable,
    };
  }
  if (code === 'budget_exhausted') {
    return {
      kind: 'budget',
      title: '任务已暂停（达到当前配额上限）',
      detail,
      nextStep: '工作区与检查点已保留。管理员可在下方批准额外配额后继续任务，无需重新提交需求。',
      retryable: true,
    };
  }
  if (code === 'model_migration_required') {
    return {
      kind: 'migration',
      title: '任务已暂停（模型配置已变更）',
      detail,
      nextStep: '工作区与检查点已保留。确认允许切换至当前已配置的模型服务商后，可继续从断点执行。',
      retryable: true,
    };
  }
  if (code === 'corrupted_checkpoint') {
    return {
      kind: 'runtime',
      title: '任务检查点损坏',
      detail,
      nextStep: '历史检查点无法恢复，建议调整需求后重新创建应用。',
      retryable: false,
    };
  }
  if (code === 'no_progress') {
    return {
      kind: 'gate',
      title: '任务已暂停（修复暂未取得进展）',
      detail,
      nextStep: '工作区与检查点已保留，查看剩余问题后可点击「继续任务」从断点续跑。',
      retryable: true,
    };
  }
  if (code === 'deadline_exceeded') {
    return {
      kind: 'timeout',
      title: '任务已暂停（达到单次时长上限）',
      detail,
      nextStep: '工作区与检查点已保留，点击「继续任务」即可从断点续跑，无需重新提交需求。',
      retryable: true,
    };
  }
  if (
    code === 'design_gate_failed' ||
    code === 'build_gate_failed' ||
    code === 'test_gate_failed' ||
    code === 'visual_gate_failed'
  ) {
    const reasons = [...events].reverse().find((event) => event.type === 'job.failed')?.payload.reasons;
    const recordedDetail = Array.isArray(reasons)
      ? reasons.filter((reason): reason is string =>
          typeof reason === 'string' && !reason.startsWith('Runner 最终状态不是 succeeded：'))
          .slice(0, 3).join('。')
      : '';
    return {
      kind: 'gate',
      title: '验收未通过',
      detail: detail.startsWith('Runner 最终状态不是 succeeded：') && recordedDetail ? recordedDetail : detail,
      nextStep: '请先查看失败门禁与验收报告，再按具体原因处理。已安装版本可继续使用。',
      retryable,
    };
  }
  if (code === 'runner_lost' || code === 'workspace_violation') {
    return {
      kind: 'runtime',
      title: code === 'runner_lost' ? '执行环境中断' : '工作区安全校验失败',
      detail,
      nextStep:
        code === 'runner_lost'
          ? '工作区与检查点已保留，点击「继续任务」即可从断点续跑；若持续中断，请联系管理员检查隔离 Runner。'
          : '请联系管理员检查任务隔离配置后再试。',
      retryable: code === 'runner_lost' || retryable,
    };
  }
  if (code === 'invalid_requirement') {
    return {
      kind: 'other',
      title: '需求未通过校验',
      detail,
      nextStep: '请补充更明确的功能、交互与验收要求后重新提交。',
      retryable,
    };
  }
  return {
    kind: 'other',
    title: job.status === 'blocked' ? '任务受阻' : '任务失败',
    detail:
      error?.message?.trim() ||
      (job.status === 'blocked'
        ? '执行环境或依赖暂时不可用。'
        : '任务执行失败，未返回具体原因。'),
    nextStep:
      job.status === 'blocked'
        ? '请稍后重试；若持续受阻，请联系系统管理员。'
        : '请稍后重试；若持续失败，请联系系统管理员并提供任务编号。',
    retryable,
  };
}

const dateTimeFormatter = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const eventTimeFormatter = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return dateTimeFormatter.format(date);
}

export function formatEventTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return eventTimeFormatter.format(date);
}

export function formatRelativeTime(
  value: string | null | undefined,
  now: number = Date.now()
): string {
  if (!value) return '—';
  const date = new Date(value);
  const timestamp = date.getTime();
  if (Number.isNaN(timestamp)) return '—';
  const diff = now - timestamp;
  if (diff < 0) return formatDateTime(value);
  if (diff < 45_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.max(1, Math.floor(diff / 60_000))} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)} 天前`;
  return formatDateTime(value);
}
