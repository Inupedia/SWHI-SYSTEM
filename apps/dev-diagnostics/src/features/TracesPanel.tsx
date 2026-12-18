import { useCallback, useEffect, useState } from 'react';
import {
  AppPage,
  Badge,
  Button,
  Card,
  CardContent,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyState,
  EmptyTitle,
  FeedbackModal,
  LogDialog,
  PageHeader,
  PageToolbar,
  SearchInput,
  SegmentedControl,
  SelectControl,
  Spinner,
  Switch,
  ToneBadge,
  ToolbarGroup,
  notify,
} from '@swhi/system-ui';
import { Copy, Eye, Radio, RefreshCw, ShieldCheck } from '@swhi/system-ui/icons';
import {
  describeDiagnosticsError,
  fetchDiagnosticsTraces,
  type DiagnosticsTraceItem,
  type DiagnosticsTracesQuery,
  type DiagnosticsTracesResponse,
} from '../api';
import {
  copyToClipboard,
  domainLabel,
  formatShortTime,
  formatTraceReport,
  traceOutcomeMeta,
  VIEW_META,
} from '../utils';

export interface TracesPanelProps {
  isPlatformAdmin: boolean;
  onJumpToProbe?: (trace: DiagnosticsTraceItem) => void;
}

const DOMAIN_OPTIONS = [
  { value: 'all', label: '全部上游域' },
  { value: 'pm', label: '项目管理 (pm)' },
  { value: 'system', label: '企业系统 (system)' },
  { value: 'resource', label: '资源中心 (resource)' },
];

const OUTCOME_OPTIONS = [
  { value: 'all', label: '全部状态' },
  { value: 'upstream_error', label: '上游错误 (5xx/业务错)' },
  { value: 'auth_error', label: '鉴权失败 (401/403)' },
  { value: 'timeout', label: '请求超时' },
  { value: 'client_error', label: '客户端错误 (4xx)' },
  { value: 'success', label: '成功 (2xx)' },
];

export function TracesPanel({ isPlatformAdmin, onJumpToProbe }: TracesPanelProps) {
  const meta = VIEW_META.traces;
  const [domain, setDomain] = useState('all');
  const [outcome, setOutcome] = useState('all');
  const [scope, setScope] = useState<'self' | 'all'>('self');
  const [search, setSearch] = useState('');
  const [livePoll, setLivePoll] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<DiagnosticsTracesResponse | null>(null);
  const [selectedTrace, setSelectedTrace] = useState<DiagnosticsTraceItem | null>(null);

  const loadTraces = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const query: DiagnosticsTracesQuery = {
          scope: isPlatformAdmin ? scope : 'self',
          limit: 80,
          ...(domain !== 'all' ? { domain: domain as 'pm' | 'system' | 'resource' } : {}),
          ...(outcome !== 'all'
            ? {
                outcome: outcome as
                  | 'success'
                  | 'client_error'
                  | 'upstream_error'
                  | 'timeout'
                  | 'auth_error',
              }
            : {}),
          ...(search.trim() ? { search: search.trim() } : {}),
        };
        const res = await fetchDiagnosticsTraces(query);
        setData(res);
      } catch (err) {
        setError(describeDiagnosticsError(err));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [domain, isPlatformAdmin, outcome, scope, search]
  );

  useEffect(() => {
    void loadTraces(false);
  }, [loadTraces]);

  useEffect(() => {
    if (!livePoll) return;
    const timer = window.setInterval(() => {
      void loadTraces(true);
    }, 5_000);
    return () => window.clearInterval(timer);
  }, [livePoll, loadTraces]);

  const handleCopy = async (text: string, title: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      notify.success(title);
    } else {
      notify.error('复制失败，请检查浏览器剪贴板权限');
    }
  };

  return (
    <AppPage width="contained" layout="scroll">
      <PageHeader
        title={meta.title}
        description={meta.subtitle}
        meta={
          data ? (
            <Badge variant="outline" className="font-mono">
              缓冲区 {data.totalBuffered} 条 / 当前命中 {data.traces.length} 条
            </Badge>
          ) : null
        }
        actions={
          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-2 text-supporting text-muted-foreground">
              <Switch
                checked={livePoll}
                onCheckedChange={setLivePoll}
                aria-label="每 5 秒自动刷新追踪流"
              />
              <span>自动刷新 (5s)</span>
            </label>
            <Button
              variant="outline"
              onClick={() => void loadTraces(false)}
              disabled={loading}
              data-testid="refresh-traces-btn"
            >
              {loading ? <Spinner /> : <RefreshCw size={15} aria-hidden="true" />}
              刷新
            </Button>
          </div>
        }
      />

      <PageToolbar density="compact">
        <ToolbarGroup>
          <SearchInput
            value={search}
            onChange={(val) => setSearch(val)}
            onClear={() => setSearch('')}
            placeholder="搜索路径、Request ID、错误码或上游提示…"
            aria-label="筛选转发追踪记录"
          />
          <SelectControl
            label="筛选上游域"
            value={domain}
            onChange={setDomain}
            options={DOMAIN_OPTIONS}
            width="standard"
          />
          <SelectControl
            label="筛选状态"
            value={outcome}
            onChange={setOutcome}
            options={OUTCOME_OPTIONS}
            width="standard"
          />
        </ToolbarGroup>

        <ToolbarGroup>
          {isPlatformAdmin ? (
            <SegmentedControl
              ariaLabel="追踪范围"
              value={scope}
              onValueChange={(val) => setScope(val === 'all' ? 'all' : 'self')}
              options={[
                { value: 'self', label: '仅本人' },
                { value: 'all', label: '全部用户' },
              ]}
            />
          ) : (
            <ToneBadge tone="info">
              <ShieldCheck size={13} aria-hidden="true" />
              用户隔离：仅本人请求
            </ToneBadge>
          )}
        </ToolbarGroup>
      </PageToolbar>

      <FeedbackModal
        open={Boolean(error)}
        resetKey={error}
        tone="error"
        title="无法获取转发追踪"
        message={error ?? ''}
        onRetry={() => void loadTraces(false)}
        testId="traces-error-dialog"
      />

      {loading && !data ? (
        <Card>
          <CardContent className="flex items-center justify-center gap-3 py-12">
            <Spinner />
            <span className="text-body text-muted-foreground">正在拉取脱敏转发追踪记录…</span>
          </CardContent>
        </Card>
      ) : null}

      {data && data.traces.length === 0 ? (
        <EmptyState>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Radio size={22} aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>暂无匹配的转发记录</EmptyTitle>
            <EmptyDescription>
              当您在“生产管理”操作业务页面或在本应用执行“链路自检 / 白名单试调”时，production-api 会自动记录脱敏诊断摘要（绝不包含令牌与敏感正文）。
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" onClick={() => void loadTraces(false)}>
              重新加载
            </Button>
          </EmptyContent>
        </EmptyState>
      ) : null}

      {data && data.traces.length > 0 ? (
        <div className="grid gap-2.5" data-testid="traces-list">
          {data.traces.map((trace) => {
            const outcomeBadge = traceOutcomeMeta(trace.outcome);
            return (
              <Card key={trace.id} data-testid={`trace-item-${trace.id}`}>
                <CardContent className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                    <span className="font-mono text-caption text-muted-foreground">
                      {formatShortTime(trace.timestamp)}
                    </span>
                    <Badge variant="secondary" className="font-mono">
                      {trace.method}
                    </Badge>
                    <span className="min-w-0 truncate font-mono text-body font-medium text-foreground">
                      {trace.upstreamPath ?? trace.extPath}
                    </span>
                    <ToneBadge tone={outcomeBadge.tone}>{outcomeBadge.label}</ToneBadge>
                    <Badge variant="outline" className="font-mono">
                      BFF {trace.statusCode}
                    </Badge>
                    {trace.upstreamStatus !== null ? (
                      <Badge variant="outline" className="font-mono">
                        上游 {trace.upstreamStatus}
                        {trace.upstreamCode !== null ? ` / code=${trace.upstreamCode}` : ''}
                      </Badge>
                    ) : null}
                    <Badge variant="outline" className="font-mono">
                      {trace.durationMs} ms
                    </Badge>
                    <Badge variant="outline">
                      {trace.source === 'probe' ? '诊断探针' : '实时转发'}
                    </Badge>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => setSelectedTrace(trace)}
                    data-testid={`trace-detail-btn-${trace.id}`}
                  >
                    <Eye size={13} aria-hidden="true" />
                    日志详情
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : null}

      <LogDialog
        open={selectedTrace !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedTrace(null);
        }}
        title={selectedTrace ? `${selectedTrace.method} ${selectedTrace.upstreamPath ?? selectedTrace.extPath}` : '转发追踪详情'}
        description={selectedTrace ? `${formatShortTime(selectedTrace.timestamp)} · Request ID: ${selectedTrace.requestId}` : undefined}
        badge={
          selectedTrace ? (
            <ToneBadge tone={traceOutcomeMeta(selectedTrace.outcome).tone}>
              {traceOutcomeMeta(selectedTrace.outcome).label}
            </ToneBadge>
          ) : undefined
        }
        copyText={selectedTrace ? formatTraceReport(selectedTrace) : undefined}
        copyLabel="复制跨团队排查摘要"
        footerActions={
          selectedTrace ? (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void handleCopy(selectedTrace.requestId, '已复制 Request ID')}
              >
                <Copy size={13} aria-hidden="true" />
                复制 Request ID
              </Button>
              {onJumpToProbe && (selectedTrace.method === 'GET' || selectedTrace.method === 'POST') ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const target = selectedTrace;
                    setSelectedTrace(null);
                    onJumpToProbe(target);
                  }}
                >
                  载入白名单试调
                </Button>
              ) : null}
            </>
          ) : undefined
        }
        testId="trace-detail-log-dialog"
      >
        {selectedTrace ? (
          <div className="space-y-3 text-supporting">
            <div className="grid gap-3 rounded-xl border border-border bg-surface-secondary/35 p-3.5 sm:grid-cols-2">
              <div>
                <div className="text-caption text-muted-foreground">Request ID</div>
                <div className="font-mono text-foreground diag-pre">{selectedTrace.requestId}</div>
              </div>
              <div>
                <div className="text-caption text-muted-foreground">所属域 / 触发账号</div>
                <div className="text-foreground">
                  {domainLabel(selectedTrace.domain)} · {selectedTrace.actorLogin}
                </div>
              </div>
              <div>
                <div className="text-caption text-muted-foreground">BFF 入口路径（已脱敏）</div>
                <div className="font-mono text-foreground diag-pre">{selectedTrace.extPath}</div>
              </div>
              <div>
                <div className="text-caption text-muted-foreground">错误码 / 请求体字节</div>
                <div className="font-mono text-foreground">
                  {selectedTrace.errorCode ?? '无'} · {selectedTrace.requestBodyBytes} B
                </div>
              </div>
              <div>
                <div className="text-caption text-muted-foreground">企业标识头配置状态</div>
                <div className="text-foreground">
                  AppId: {selectedTrace.appIdConfigured ? '已注入' : '未配置'} · ClientId:{' '}
                  {selectedTrace.clientIdConfigured ? '已注入' : '未配置'}
                </div>
              </div>
              <div>
                <div className="text-caption text-muted-foreground">透传请求头名称（不含值）</div>
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {selectedTrace.forwardedHeaderNames.length > 0 ? (
                    selectedTrace.forwardedHeaderNames.map((h) => (
                      <Badge key={h} variant="secondary" className="font-mono">
                        {h}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-muted-foreground">无</span>
                  )}
                </div>
              </div>
            </div>

            {selectedTrace.upstreamMessage ? (
              <div className="rounded-xl border border-border bg-muted/50 px-3.5 py-2.5">
                <div className="text-caption text-muted-foreground">上游返回消息</div>
                <div className="mt-1 text-body text-foreground diag-pre">
                  {selectedTrace.upstreamMessage}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </LogDialog>
    </AppPage>
  );
}
