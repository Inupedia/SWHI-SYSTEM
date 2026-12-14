import {
  FACTORY_MODEL_PROVIDERS,
  type ModelSettingsResponse,
} from '@swhi/app-factory-contracts';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Card,
  CardContent,
  DialogFooter,
} from '@swhi/system-ui';
import { CheckCircle2, Cpu, KeyRound, ScanEye } from '@swhi/system-ui/icons';
import { StatusPill } from '../../components/StatusPill';
import { formatDateTime } from '../creations/status';

export interface ConnectionSummaryViewProps {
  current: NonNullable<ModelSettingsResponse['settings']>;
  savedNotice: boolean;
  onEdit: () => void;
  onClose: () => void;
}

export function ConnectionSummaryView({
  current,
  savedNotice,
  onEdit,
  onClose,
}: ConnectionSummaryViewProps) {
  const primaryMeta = FACTORY_MODEL_PROVIDERS[current.provider];
  const visualMeta = current.visualConnection
    ? FACTORY_MODEL_PROVIDERS[current.visualConnection.provider]
    : primaryMeta;

  return (
    <div className="space-y-4">
      {savedNotice && (
        <Alert variant="success">
          <CheckCircle2 className="size-4" aria-hidden="true" />
          <AlertTitle>模型连通性测试通过</AlertTitle>
          <AlertDescription>新配置已加密保存，后续创建与修改任务将立即生效。</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="border-border bg-surface-secondary/50 shadow-none">
          <CardContent className="space-y-2 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-supporting font-medium text-muted-foreground">
                <Cpu className="size-3.5" aria-hidden="true" />
                开发与推理引擎
              </span>
              <StatusPill tone="brand">{primaryMeta.label}</StatusPill>
            </div>
            <p className="wrap-anywhere font-mono text-control font-semibold text-foreground">
              {current.model}
            </p>
            {current.reasoningModel && (
              <p className="wrap-anywhere text-supporting text-muted-foreground">
                推理 / 审查：<span className="font-mono text-foreground">{current.reasoningModel}</span>
              </p>
            )}
            <p className="wrap-anywhere font-mono text-caption text-muted-foreground">{current.baseUrl}</p>
          </CardContent>
        </Card>

        <Card className="border-border bg-surface-secondary/50 shadow-none">
          <CardContent className="space-y-2 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-supporting font-medium text-muted-foreground">
                <ScanEye className="size-3.5" aria-hidden="true" />
                视觉验收引擎
              </span>
              <StatusPill tone={current.visualConnection ? 'info' : 'neutral'}>
                {current.visualConnection ? `独立 · ${visualMeta.label}` : '同主连接'}
              </StatusPill>
            </div>
            <p className="wrap-anywhere font-mono text-control font-semibold text-foreground">
              {current.visualModel}
            </p>
            <p className="wrap-anywhere font-mono text-caption text-muted-foreground">
              {current.visualConnection?.baseUrl ?? current.baseUrl}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-3 text-supporting text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <KeyRound className="size-3.5 text-success" aria-hidden="true" />
          API Key 已加密保存（更新模型时无需重复输入）
        </span>
        <span className="tabular-nums">更新于 {formatDateTime(current.updatedAt)}</span>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          关闭
        </Button>
        <Button type="button" onClick={onEdit}>
          调整模型与连接
        </Button>
      </DialogFooter>
    </div>
  );
}
