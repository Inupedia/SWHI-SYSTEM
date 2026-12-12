import { Button, Card, CardContent, Spinner } from '@swhi/system-ui';
import { Blocks, LockKeyhole, MonitorUp, ShieldAlert } from '@swhi/system-ui/icons';
import type { FactoryAuthStatus } from './useFactorySession';

const TITLES: Record<Exclude<FactoryAuthStatus, 'authenticated'>, string> = {
  connecting: '正在连接 InupediaOS',
  'not-embedded': '请从 InupediaOS 启动台打开',
  locked: '系统已锁定',
  error: '暂时无法打开应用工厂',
};

function StatusIcon({ status }: { status: Exclude<FactoryAuthStatus, 'authenticated'> }) {
  const iconProps = { size: 22, 'aria-hidden': true } as const;
  if (status === 'locked') return <LockKeyhole {...iconProps} />;
  if (status === 'not-embedded') return <MonitorUp {...iconProps} />;
  if (status === 'error') return <ShieldAlert {...iconProps} />;
  return <Blocks {...iconProps} />;
}

export function FactoryGate({
  status,
  message,
  onRetry,
}: {
  status: Exclude<FactoryAuthStatus, 'authenticated'>;
  message: string;
  onRetry: () => void;
}) {
  const canRetry = status === 'error' || status === 'locked';
  return (
    <main className="flex h-dvh w-full items-center justify-center bg-canvas p-4">
      <Card className="w-full max-w-md border-border/85 shadow-card">
        <CardContent className="flex flex-col items-center gap-4 p-8 text-center">
          <span className="grid size-12 place-items-center rounded-xl bg-primary text-primary-foreground shadow-soft">
            <StatusIcon status={status} />
          </span>
          <div className="space-y-1">
            <h1 className="text-page-title font-semibold text-foreground">{TITLES[status]}</h1>
            <p className="text-supporting text-muted-foreground">应用工厂 · InupediaOS 第一方应用</p>
          </div>

          {status === 'connecting' ? (
            <div role="status" aria-live="polite" className="flex items-center gap-2 text-control text-muted-foreground">
              <Spinner aria-hidden="true" className="size-4" />
              <span>{message}</span>
            </div>
          ) : (
            <p className="factory-text text-control text-muted-foreground" role="status" aria-live="polite">
              {message}
            </p>
          )}

          {status === 'not-embedded' && (
            <ol className="w-full space-y-2 rounded-lg border border-border bg-surface-secondary p-4 text-left text-control text-muted-foreground">
              <li>1. 打开 InupediaOS 启动台。</li>
              <li>2. 找到「应用工厂」。</li>
              <li>3. 在系统窗口中打开应用。</li>
            </ol>
          )}

          {canRetry && (
            <Button type="button" onClick={onRetry}>
              {status === 'locked' ? '我已解锁，重新连接' : '重新连接'}
            </Button>
          )}

          <p className="text-supporting text-muted-foreground">身份、授权与锁屏状态由 SWHI 统一认证托管。</p>
        </CardContent>
      </Card>
    </main>
  );
}
