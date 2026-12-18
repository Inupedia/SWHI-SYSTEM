import { useEffect, useMemo, useState } from 'react';
import {
  AppPage,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  FeedbackModal,
  Input,
  Label,
  LogDialog,
  PageHeader,
  PageToolbar,
  ScrollArea,
  SegmentedControl,
  SelectControl,
  Spinner,
  Textarea,
  ToneBadge,
  ToolbarGroup,
  notify,
} from '@swhi/system-ui';
import { Copy, FileText, Play, ShieldAlert } from '@swhi/system-ui/icons';
import {
  describeDiagnosticsError,
  runDiagnosticsProbe,
  type DiagnosticsProbeCatalogItem,
  type DiagnosticsProbeRunResponse,
} from '../api';
import {
  copyToClipboard,
  domainLabel,
  formatProbeReport,
  validateProbeJsonInput,
  VIEW_META,
} from '../utils';

export interface ProbePanelProps {
  catalog: DiagnosticsProbeCatalogItem[];
  initialDraft?: { method: 'GET' | 'POST'; extPath: string } | null;
}

export function ProbePanel({ catalog, initialDraft }: ProbePanelProps) {
  const meta = VIEW_META.probes;
  const firstPreset = catalog[0];

  const [selectedPresetId, setSelectedPresetId] = useState<string>(firstPreset?.id ?? 'custom-get');
  const [method, setMethod] = useState<'GET' | 'POST'>(firstPreset?.method ?? 'GET');
  const [extPath, setExtPath] = useState<string>(firstPreset?.extPath ?? '/api/v1/ext/pm/hello/');
  const [bodyText, setBodyText] = useState<string>(
    firstPreset?.defaultBody ? JSON.stringify(firstPreset.defaultBody, null, 2) : '{}'
  );
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DiagnosticsProbeRunResponse | null>(null);
  const [logOpen, setLogOpen] = useState(false);

  useEffect(() => {
    if (!initialDraft) return;
    const matched = catalog.find(
      (item) => item.method === initialDraft.method && item.extPath === initialDraft.extPath.split('?')[0]
    );
    if (matched) {
      setSelectedPresetId(matched.id);
      setMethod(matched.method);
      setExtPath(initialDraft.extPath);
      setBodyText(matched.defaultBody ? JSON.stringify(matched.defaultBody, null, 2) : '{}');
    } else if (initialDraft.method === 'GET') {
      setSelectedPresetId('custom-get');
      setMethod('GET');
      setExtPath(initialDraft.extPath);
    }
  }, [catalog, initialDraft]);

  const presetOptions = useMemo(
    () => [
      ...catalog.map((item) => ({
        value: item.id,
        label: `[${item.method}] ${item.label} (${item.upstreamPath})`,
      })),
      { value: 'custom-get', label: '[GET] 自定义只读 /api/v1/ext/* 路径' },
    ],
    [catalog]
  );

  const selectedPreset = useMemo(
    () => catalog.find((item) => item.id === selectedPresetId) ?? null,
    [catalog, selectedPresetId]
  );

  const handlePresetChange = (nextId: string) => {
    setSelectedPresetId(nextId);
    setError(null);
    if (nextId === 'custom-get') {
      setMethod('GET');
      if (!extPath.startsWith('/api/v1/ext/')) {
        setExtPath('/api/v1/ext/pm/hello/');
      }
      return;
    }
    const preset = catalog.find((item) => item.id === nextId);
    if (preset) {
      setMethod(preset.method);
      setExtPath(preset.extPath);
      setBodyText(preset.defaultBody ? JSON.stringify(preset.defaultBody, null, 2) : '{}');
    }
  };

  const handleRun = async () => {
    setError(null);
    const trimmedPath = extPath.trim();
    if (!trimmedPath.startsWith('/api/v1/ext/')) {
      setError('路径必须以 /api/v1/ext/{pm|system|resource}/ 开头，禁止请求其他域或任意 URL。');
      return;
    }

    let parsedBody: Record<string, unknown> | undefined;
    if (method === 'POST') {
      const checked = validateProbeJsonInput(bodyText);
      if (!checked.ok) {
        setError(checked.error);
        return;
      }
      parsedBody = checked.value;
    }

    setRunning(true);
    try {
      const response = await runDiagnosticsProbe({
        method,
        extPath: trimmedPath,
        ...(method === 'POST' ? { body: parsedBody } : {}),
      });
      setResult(response);
      if (response.ok) {
        notify.success('白名单试调成功', {
          description: `${response.method} ${response.upstreamPath ?? response.extPath}`,
        });
      } else {
        notify.warning('上游返回非成功状态', {
          description: `HTTP ${response.statusCode}${response.upstreamCode !== null ? ` / code=${response.upstreamCode}` : ''}`,
        });
      }
    } catch (err) {
      setError(describeDiagnosticsError(err));
    } finally {
      setRunning(false);
    }
  };

  const handleCopy = async (text: string, label: string) => {
    const ok = await copyToClipboard(text);
    if (ok) notify.success(label);
    else notify.error('复制失败');
  };

  return (
    <AppPage width="contained" layout="scroll">
      <PageHeader
        title={meta.title}
        description={meta.subtitle}
        actions={
          <Button onClick={() => void handleRun()} disabled={running} data-testid="run-probe-btn">
            {running ? <Spinner /> : <Play size={15} aria-hidden="true" />}
            {running ? '执行试调中…' : '发送白名单探针'}
          </Button>
        }
      />

      <PageToolbar density="compact">
        <ToolbarGroup>
          <ToneBadge tone="info">
            <ShieldAlert size={13} aria-hidden="true" />
            只读安全边界：仅允许非流式 GET 与服务端白名单 POST 查询接口，拒绝所有写操作与任意 URL
          </ToneBadge>
        </ToolbarGroup>
      </PageToolbar>

      <Card>
        <CardHeader>
          <CardTitle>构造受控探测请求</CardTitle>
          <CardDescription>
            所有请求将经由 production-api 的真实企业令牌桥接与请求头透传器发出，并同步写入脱敏追踪流与审计日志。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label>选择预设只读探针</Label>
              <SelectControl
                label="选择预设探针"
                value={selectedPresetId}
                onChange={handlePresetChange}
                options={presetOptions}
                width="full"
              />
              {selectedPreset ? (
                <p className="text-caption text-muted-foreground">{selectedPreset.description}</p>
              ) : (
                <p className="text-caption text-muted-foreground">
                  自定义模式仅允许只读 GET 请求（服务端仍会拦截路径穿越与二进制流式下载路由）。
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>请求方法</Label>
              <div>
                <SegmentedControl
                  ariaLabel="探测方法"
                  value={method}
                  onValueChange={(next) => {
                    if (next === 'GET') {
                      setMethod('GET');
                    } else if (selectedPreset?.method === 'POST') {
                      setMethod('POST');
                    } else {
                      notify.warning('POST 试调仅允许从左侧白名单查询预设中选择');
                    }
                  }}
                  options={[
                    { value: 'GET', label: 'GET（只读）' },
                    { value: 'POST', label: 'POST（白名单查询）' },
                  ]}
                />
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="diag-ext-path">BFF 代理路径（/api/v1/ext/...）</Label>
            <Input
              id="diag-ext-path"
              value={extPath}
              onChange={(e) => setExtPath(e.target.value)}
              readOnly={method === 'POST'}
              placeholder="/api/v1/ext/pm/hello/"
              className="font-mono"
            />
          </div>

          {method === 'POST' ? (
            <div className="space-y-1.5">
              <Label htmlFor="diag-probe-body">查询参数（JSON 对象）</Label>
              <Textarea
                id="diag-probe-body"
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                rows={4}
                className="font-mono"
                placeholder='{"pageNum": 1, "pageSize": 5}'
              />
            </div>
          ) : null}

          <FeedbackModal
            open={Boolean(error)}
            resetKey={error}
            tone="error"
            title="请求校验或执行失败"
            message={error ?? ''}
            onDismiss={() => setError(null)}
            testId="probe-error-dialog"
          />
        </CardContent>
      </Card>

      {result ? (
        <Card data-testid="probe-result-card">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>脱敏诊断回执</CardTitle>
                <ToneBadge tone={result.ok ? 'success' : 'danger'}>
                  {result.ok ? '上游正常' : '上游/网关异常'}
                </ToneBadge>
                <Badge variant="outline" className="font-mono">
                  BFF {result.statusCode}
                </Badge>
                {result.upstreamStatus !== null ? (
                  <Badge variant="outline" className="font-mono">
                    上游 HTTP {result.upstreamStatus}
                    {result.upstreamCode !== null ? ` / code=${result.upstreamCode}` : ''}
                  </Badge>
                ) : null}
                <Badge variant="outline" className="font-mono">
                  {result.durationMs} ms
                </Badge>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => void handleCopy(result.requestId, '已复制 Request ID')}
                >
                  <Copy size={13} aria-hidden="true" />
                  复制 Request ID
                </Button>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => setLogOpen(true)}
                >
                  <FileText size={13} aria-hidden="true" />
                  弹窗查看日志
                </Button>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => void handleCopy(formatProbeReport(result), '已复制排查摘要')}
                >
                  <FileText size={13} aria-hidden="true" />
                  复制排查摘要
                </Button>
              </div>
            </div>
            <CardDescription className="font-mono">
              {result.method} {result.upstreamPath ?? result.extPath} · {domainLabel(result.domain)} ·
              Request-Id: {result.requestId}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-supporting">
              <span className="text-muted-foreground">透传请求头名称：</span>
              {result.forwardedHeaderNames.length > 0 ? (
                result.forwardedHeaderNames.map((name) => (
                  <Badge key={name} variant="secondary" className="font-mono">
                    {name}
                  </Badge>
                ))
              ) : (
                <span className="text-muted-foreground">无</span>
              )}
              {result.errorCode ? (
                <ToneBadge tone="danger" className="font-mono">
                  {result.errorCode}
                </ToneBadge>
              ) : null}
            </div>

            {result.upstreamMessage ? (
              <div className="rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-supporting">
                <div className="text-caption text-muted-foreground">上游返回消息</div>
                <div className="mt-1 text-body text-foreground diag-pre">{result.upstreamMessage}</div>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <div className="text-caption text-muted-foreground">
                脱敏响应预览（敏感字段自动替换为 [REDACTED]，超过 4 KiB 自动截断）
              </div>
              <ScrollArea className="max-h-72 rounded-lg border border-border bg-muted/40">
                <pre className="p-3 font-mono text-supporting text-foreground diag-pre">
                  {result.responsePreview ?? '(无响应体预览)'}
                </pre>
              </ScrollArea>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <LogDialog
        open={logOpen && result !== null}
        onOpenChange={setLogOpen}
        title="白名单试调完整回执日志"
        description={result ? `${result.method} ${result.upstreamPath ?? result.extPath} · Request-Id: ${result.requestId}` : undefined}
        badge={
          result ? (
            <ToneBadge tone={result.ok ? 'success' : 'danger'}>
              {result.ok ? '上游正常' : '上游/网关异常'}
            </ToneBadge>
          ) : undefined
        }
        rawText={
          result
            ? `${formatProbeReport(result)}\n\n--- 脱敏响应正文 ---\n${result.responsePreview ?? '(无响应体预览)'}`
            : undefined
        }
        copyLabel="复制完整回执日志"
        testId="probe-log-dialog"
      />
    </AppPage>
  );
}
