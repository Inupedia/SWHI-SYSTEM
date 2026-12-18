import {
  Alert,
  AlertDescription,
  AlertTitle,
  AppPage,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyState,
  EmptyTitle,
  PageHeader,
  PageToolbar,
  Spinner,
  ToneBadge,
  ToolbarGroup,
  notify,
} from '@swhi/system-ui';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  Play,
  SkipForward,
  XCircle,
} from '@swhi/system-ui/icons';
import type { DiagnosticsCheckStage, DiagnosticsConnectivityResponse } from '../api';
import {
  copyToClipboard,
  formatDateTime,
  overallStatusMeta,
  stageStatusMeta,
  VIEW_META,
} from '../utils';

export interface ConnectivityPanelProps {
  result: DiagnosticsConnectivityResponse | null;
  running: boolean;
  error: string | null;
  onRun: () => void;
  onOpenTraces: () => void;
}

function StageStatusIcon({ status }: { status: DiagnosticsCheckStage['status'] }) {
  switch (status) {
    case 'pass':
      return <CheckCircle2 size={18} className="shrink-0 text-success" aria-hidden="true" />;
    case 'warn':
      return <AlertTriangle size={18} className="shrink-0 text-warning" aria-hidden="true" />;
    case 'fail':
      return <XCircle size={18} className="shrink-0 text-danger" aria-hidden="true" />;
    case 'skip':
      return <SkipForward size={18} className="shrink-0 text-muted-foreground" aria-hidden="true" />;
  }
}

export function ConnectivityPanel({
  result,
  running,
  error,
  onRun,
  onOpenTraces,
}: ConnectivityPanelProps) {
  const meta = VIEW_META.connectivity;

  const handleCopyRequestId = async (requestId: string) => {
    const ok = await copyToClipboard(requestId);
    if (ok) {
      notify.success('已复制 Request ID', { description: requestId });
    } else {
      notify.error('复制失败，请手动选中复制');
    }
  };

  const overall = result ? overallStatusMeta(result.overallStatus) : null;
  const passCount = result ? result.stages.filter((s) => s.status === 'pass').length : 0;
  const failCount = result ? result.stages.filter((s) => s.status === 'fail').length : 0;

  return (
    <AppPage width="contained" layout="scroll">
      <PageHeader
        title={meta.title}
        description={meta.subtitle}
        meta={
          overall ? (
            <ToneBadge tone={overall.tone} data-testid="connectivity-overall-badge">
              {overall.label}
            </ToneBadge>
          ) : null
        }
        actions={
          <Button onClick={onRun} disabled={running} data-testid="run-connectivity-btn">
            {running ? <Spinner /> : <Play size={15} aria-hidden="true" />}
            {running ? '正在分层探测…' : '运行全链路自检'}
          </Button>
        }
      />

      <PageToolbar density="compact">
        <ToolbarGroup>
          {result ? (
            <span className="inline-flex items-center gap-1.5 text-supporting text-muted-foreground">
              <Clock size={14} aria-hidden="true" />
              最近检查：{formatDateTime(result.checkedAt)}
            </span>
          ) : (
            <span className="text-supporting text-muted-foreground">
              自动串联 6 级探测，零明文凭据外泄
            </span>
          )}
        </ToolbarGroup>
        <ToolbarGroup>
          {result ? (
            <div className="flex flex-wrap items-center gap-2">
              <ToneBadge tone="success">通过 {passCount}</ToneBadge>
              {failCount > 0 ? <ToneBadge tone="danger">失败 {failCount}</ToneBadge> : null}
              <Button variant="outline" size="sm" onClick={onOpenTraces}>
                查看转发追踪
              </Button>
            </div>
          ) : null}
        </ToolbarGroup>
      </PageToolbar>

      {error ? (
        <Alert variant="destructive">
          <AlertTitle>链路自检执行失败</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {!result && running ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-14 text-center">
            <Spinner />
            <p className="text-body font-medium text-foreground">
              正在逐层探测平台会话、令牌桥接、上游 OpenAPI 与 BFF 转发…
            </p>
            <p className="text-supporting text-muted-foreground">
              所有探针均为只读操作，不会修改任何业务数据。
            </p>
          </CardContent>
        </Card>
      ) : null}

      {!result && !running && !error ? (
        <EmptyState>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Activity size={22} aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>尚未执行链路自检</EmptyTitle>
            <EmptyDescription>
              点击运行后将依次检测 SWHI 会话、企业令牌桥接、/system/user/getInfo、/sw-pm/v3/api-docs 及 BFF 代理探针，快速区分网关故障与上游服务内部异常。
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={onRun}>立即开始自检</Button>
          </EmptyContent>
        </EmptyState>
      ) : null}

      {result ? (
        <div className="grid gap-4">
          <Card data-testid="connectivity-diagnosis-card">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>根因研判结论</CardTitle>
                {overall ? <ToneBadge tone={overall.tone}>{overall.label}</ToneBadge> : null}
              </div>
              <CardDescription className="text-body text-foreground">
                {result.diagnosis}
              </CardDescription>
            </CardHeader>
          </Card>

          <div className="grid gap-3">
            {result.stages.map((stage, index) => {
              const badge = stageStatusMeta(stage.status);
              return (
                <Card key={stage.id} data-testid={`connectivity-stage-${stage.id}`}>
                  <CardContent className="flex flex-col gap-3 py-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <div className="mt-0.5">
                          <StageStatusIcon status={stage.status} />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-caption font-mono text-muted-foreground">
                              STEP {index + 1}
                            </span>
                            <span className="text-body font-semibold text-foreground">
                              {stage.label}
                            </span>
                            <ToneBadge tone={badge.tone}>{badge.label}</ToneBadge>
                            <Badge variant="outline" className="font-mono">
                              {stage.durationMs} ms
                            </Badge>
                            {stage.httpStatus !== null ? (
                              <Badge variant="outline" className="font-mono">
                                HTTP {stage.httpStatus}
                              </Badge>
                            ) : null}
                            {stage.upstreamCode !== null ? (
                              <Badge variant="outline" className="font-mono">
                                code={stage.upstreamCode}
                              </Badge>
                            ) : null}
                            {stage.errorCode ? (
                              <ToneBadge tone="danger" className="font-mono">
                                {stage.errorCode}
                              </ToneBadge>
                            ) : null}
                          </div>
                          <p className="text-body text-foreground diag-pre">{stage.summary}</p>
                        </div>
                      </div>

                      {stage.requestId ? (
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => void handleCopyRequestId(stage.requestId!)}
                        >
                          <Copy size={13} aria-hidden="true" />
                          复制 Request ID
                        </Button>
                      ) : null}
                    </div>

                    {stage.forwardedHeaderNames.length > 0 || stage.requestId ? (
                      <div className="flex flex-wrap items-center gap-2 pl-7 text-caption text-muted-foreground">
                        {stage.requestId ? (
                          <span className="font-mono">Request-Id: {stage.requestId}</span>
                        ) : null}
                        {stage.forwardedHeaderNames.length > 0 ? (
                          <span className="inline-flex flex-wrap items-center gap-1">
                            <span>透传头名称：</span>
                            {stage.forwardedHeaderNames.map((name) => (
                              <Badge key={name} variant="secondary" className="font-mono">
                                {name}
                              </Badge>
                            ))}
                          </span>
                        ) : null}
                      </div>
                    ) : null}

                    {stage.hint ? (
                      <div className="ml-7 rounded-lg border border-warning/25 bg-warning-soft px-3 py-2 text-supporting text-foreground">
                        排查建议：{stage.hint}
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      ) : null}
    </AppPage>
  );
}
