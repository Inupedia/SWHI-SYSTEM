import type { JobEvent } from '@swhi/app-factory-contracts';
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Spinner,
} from '@swhi/system-ui';
import { RefreshCw } from '@swhi/system-ui/icons';

export const STAGE_DESCRIPTIONS = {
  design: '方案设计 · 原型骨架',
  build: '功能开发 · 自动校验',
  ship: '兼容测试 · 界面验收',
} as const;

export function failureTone(kind: string, resumable: boolean): 'error' | 'warning' | 'info' {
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

export function eventTypeLabel(type: JobEvent['type']): string {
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

export function eventTypeTone(
  type: JobEvent['type']
): 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'brand' {
  if (type === 'stage.completed' || type === 'job.succeeded' || type === 'build.completed') {
    return 'success';
  }
  if (type === 'job.rework' || type === 'job.blocked') return 'warning';
  if (type === 'stage.failed' || type === 'job.failed') return 'danger';
  if (type === 'review.started' || type === 'review.completed' || type === 'visual.completed') {
    return 'brand';
  }
  if (type === 'stage.started' || type === 'test.completed') return 'info';
  return 'neutral';
}

export function formatCompactTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(2)}M`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}K`;
  return String(tokens);
}

export function JobApprovalDialog({
  open,
  onOpenChange,
  jobId,
  needsBudgetApproval,
  needsMigrationApproval,
  detail,
  resuming,
  extraModelCalls,
  onExtraModelCallsChange,
  extraTokens,
  onExtraTokensChange,
  allowMigration,
  onAllowMigrationChange,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  jobId: string;
  needsBudgetApproval: boolean;
  needsMigrationApproval: boolean;
  detail?: string;
  resuming: boolean;
  extraModelCalls: string;
  onExtraModelCallsChange: (value: string) => void;
  extraTokens: string;
  onExtraTokensChange: (value: string) => void;
  allowMigration: boolean;
  onAllowMigrationChange: (checked: boolean) => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-md"
        header={
          <DialogHeader>
            <DialogTitle>
              {needsBudgetApproval ? '审批追加任务配额' : '确认切换模型服务商'}
            </DialogTitle>
            <DialogDescription>{detail}</DialogDescription>
          </DialogHeader>
        }
        footer={
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={resuming || (needsMigrationApproval && !allowMigration)}
              onClick={onConfirm}
            >
              {resuming ? (
                <Spinner aria-hidden="true" />
              ) : (
                <RefreshCw className="size-3.5" aria-hidden="true" />
              )}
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
              <Label htmlFor={`resume-calls-${jobId}`} className="text-supporting">
                追加模型调用次数
              </Label>
              <Input
                id={`resume-calls-${jobId}`}
                type="number"
                size="sm"
                min={0}
                max={10000}
                value={extraModelCalls}
                disabled={resuming}
                onChange={(event) => onExtraModelCallsChange(event.target.value)}
                className="bg-background text-control tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`resume-tokens-${jobId}`} className="text-supporting">
                追加 Token 配额
              </Label>
              <Input
                id={`resume-tokens-${jobId}`}
                type="number"
                size="sm"
                min={0}
                max={500000000}
                step={50000}
                value={extraTokens}
                disabled={resuming}
                onChange={(event) => onExtraTokensChange(event.target.value)}
                className="bg-background text-control tabular-nums"
              />
            </div>
          </div>
        ) : (
          <label className="flex items-center gap-2 text-control">
            <Checkbox
              checked={allowMigration}
              disabled={resuming}
              onCheckedChange={(checked) => onAllowMigrationChange(checked === true)}
            />
            <span>允许切换至当前已配置的模型服务商继续执行</span>
          </label>
        )}
      </DialogContent>
    </Dialog>
  );
}
