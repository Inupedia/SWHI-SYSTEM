import { useCallback, useEffect, useState } from 'react';
import type {
  AiAuditEventItem,
  AiUsageLedgerItem,
  AiUsageLedgerSummaryByApp,
} from '@swhi/system-contracts';
import {
  AppPage,
  Button,
  ContentSurface,
  PageHeader,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ToneBadge,
  notify,
} from '@swhi/system-ui';
import { RefreshCw } from '@swhi/system-ui/icons';
import {
  describeAiError,
  fetchAdminAuditEvents,
  fetchAdminUsageOverview,
} from '../../api';

export function UsageAuditPanel() {
  const [byApp, setByApp] = useState<AiUsageLedgerSummaryByApp[]>([]);
  const [recent, setRecent] = useState<AiUsageLedgerItem[]>([]);
  const [audits, setAudits] = useState<AiAuditEventItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [usage, auditItems] = await Promise.all([
        fetchAdminUsageOverview(),
        fetchAdminAuditEvents(),
      ]);
      setByApp(usage.byApp);
      setRecent(usage.recent);
      setAudits(auditItems);
    } catch (err) {
      notify.error(describeAiError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  return (
    <AppPage layout="scroll" width="contained">
      <PageHeader
        title="用量与审计"
        description="按消费方应用区分统计用户任务轮次数与真实上游模型请求次数、Token 计量、活跃租约及脱敏治理审计记录。"
        actions={
          <Button variant="outline" disabled={loading} onClick={() => void loadAll()}>
            {loading ? (
              <Spinner className="size-4" aria-hidden="true" />
            ) : (
              <RefreshCw className="size-4" aria-hidden="true" />
            )}
            刷新数据
          </Button>
        }
      />

      {/* Per-App Usage Matrix */}
      <ContentSurface variant="card">
        <div className="border-b border-border/75 px-4 py-3">
          <h2 className="text-section-title font-semibold">各应用累计计量概览</h2>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>应用</TableHead>
              <TableHead>准入状态</TableHead>
              <TableHead className="text-right">任务轮次数</TableHead>
              <TableHead className="text-right">模型请求次数</TableHead>
              <TableHead className="text-right">输入 Tokens</TableHead>
              <TableHead className="text-right">输出 Tokens</TableHead>
              <TableHead className="text-right">总计 Tokens</TableHead>
              <TableHead className="text-right">活跃租约</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {byApp.map((row) => (
              <TableRow key={row.callerAppId}>
                <TableCell className="font-medium">
                  {row.label}{' '}
                  <span className="text-caption text-muted-foreground">({row.callerAppId})</span>
                </TableCell>
                <TableCell>
                  <ToneBadge tone={row.enabled ? 'success' : 'neutral'}>
                    {row.enabled ? '已启用' : '未启用'}
                  </ToneBadge>
                </TableCell>
                <TableCell className="tabular text-right">
                  {(row.taskCount ?? 0).toLocaleString()}
                </TableCell>
                <TableCell className="tabular text-right font-medium">
                  {row.callCount.toLocaleString()}
                </TableCell>
                <TableCell className="tabular text-right">
                  {row.inputTokens.toLocaleString()}
                </TableCell>
                <TableCell className="tabular text-right">
                  {row.outputTokens.toLocaleString()}
                </TableCell>
                <TableCell className="tabular text-right font-semibold">
                  {row.totalTokens.toLocaleString()}
                </TableCell>
                <TableCell className="tabular text-right">{row.activeLeases}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </ContentSurface>

      {/* Recent Usage Ledger */}
      <ContentSurface variant="card">
        <div className="border-b border-border/75 px-4 py-3">
          <h2 className="text-section-title font-semibold">最近调用流水</h2>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>时间</TableHead>
              <TableHead>调用方</TableHead>
              <TableHead>模型 / 角色</TableHead>
              <TableHead>操作人</TableHead>
              <TableHead className="text-right">模型请求数</TableHead>
              <TableHead className="text-right">Tokens</TableHead>
              <TableHead className="text-right">耗时</TableHead>
              <TableHead>结果</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {recent.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-muted-foreground">
                  暂无调用记录
                </TableCell>
              </TableRow>
            ) : (
              recent.slice(0, 25).map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="tabular text-supporting text-muted-foreground">
                    {new Date(item.createdAt).toLocaleString('zh-CN')}
                  </TableCell>
                  <TableCell>{item.callerAppId}</TableCell>
                  <TableCell>
                    {item.model}{' '}
                    <span className="text-caption text-muted-foreground">({item.role})</span>
                  </TableCell>
                  <TableCell>{item.actorLogin ?? '—'}</TableCell>
                  <TableCell className="tabular text-right">{item.modelCalls ?? 1}</TableCell>
                  <TableCell className="tabular text-right">
                    {item.totalTokens.toLocaleString()}
                  </TableCell>
                  <TableCell className="tabular text-right">{item.durationMs} ms</TableCell>
                  <TableCell>
                    <ToneBadge
                      tone={
                        item.outcome === 'success'
                          ? 'success'
                          : item.outcome === 'budget_blocked'
                            ? 'warning'
                            : 'danger'
                      }
                    >
                      {item.outcome === 'success'
                        ? '成功'
                        : item.outcome === 'budget_blocked'
                          ? '预算拦截'
                          : (item.errorCode ?? '失败')}
                    </ToneBadge>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </ContentSurface>

      {/* Audit Events */}
      <ContentSurface variant="card">
        <div className="border-b border-border/75 px-4 py-3">
          <h2 className="text-section-title font-semibold">治理与配置审计日志（脱敏）</h2>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>时间</TableHead>
              <TableHead>操作人</TableHead>
              <TableHead>动作</TableHead>
              <TableHead>目标</TableHead>
              <TableHead>状态</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {audits.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground">
                  暂无审计事件
                </TableCell>
              </TableRow>
            ) : (
              audits.slice(0, 25).map((a) => (
                <TableRow key={a.id}>
                  <TableCell className="tabular text-supporting text-muted-foreground">
                    {new Date(a.createdAt).toLocaleString('zh-CN')}
                  </TableCell>
                  <TableCell>{a.actorLogin ?? 'system'}</TableCell>
                  <TableCell className="font-mono text-caption">{a.action}</TableCell>
                  <TableCell>{a.targetId}</TableCell>
                  <TableCell>
                    <ToneBadge tone={a.outcome === 'success' ? 'success' : 'danger'}>
                      {a.outcome}
                    </ToneBadge>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </ContentSurface>
    </AppPage>
  );
}
