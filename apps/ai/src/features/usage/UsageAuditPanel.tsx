import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AiAuditEventItem,
  AiRole,
  AiUsageLedgerItem,
  AiUsageLedgerSummaryByApp,
} from '@swhi/system-contracts';
import {
  AppPage,
  Button,
  ContentSurface,
  Empty,
  PageHeader,
  PageToolbar,
  SearchInput,
  SegmentedControl,
  SelectControl,
  Spinner,
  ToolbarFilterPopover,
  notify,
} from '@swhi/system-ui';
import { Select } from '@swhi/system-ui/patterns';
import { RefreshCw } from '@swhi/system-ui/icons';
import {
  describeAiError,
  fetchAdminAuditEvents,
  fetchAdminUsageOverview,
} from '../../api';
import {
  AI_ROLE_LABELS,
  formatAuditActionLabel,
  formatCallerAppLabel,
  formatCompactTokens,
} from '../shared/ai-labels';
import { UsageAppsTable, UsageAuditTable, UsageLedgerTable } from './UsageTables';

type UsageTab = 'apps' | 'ledger' | 'audit';
type LedgerOutcomeFilter = 'all' | 'success' | 'budget_blocked' | 'error';

const TAB_OPTIONS: ReadonlyArray<{ value: UsageTab; label: string }> = [
  { value: 'apps', label: '应用计量' },
  { value: 'ledger', label: '调用流水' },
  { value: 'audit', label: '治理审计' },
];

const OUTCOME_FILTER_OPTIONS: ReadonlyArray<{ value: LedgerOutcomeFilter; label: string }> = [
  { value: 'all', label: '全部结果' },
  { value: 'success', label: '成功' },
  { value: 'budget_blocked', label: '预算拦截' },
  { value: 'error', label: '调用失败' },
];

export function UsageAuditPanel() {
  const [byApp, setByApp] = useState<AiUsageLedgerSummaryByApp[]>([]);
  const [recent, setRecent] = useState<AiUsageLedgerItem[]>([]);
  const [audits, setAudits] = useState<AiAuditEventItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [tab, setTab] = useState<UsageTab>('apps');
  const [query, setQuery] = useState('');
  const [callerFilter, setCallerFilter] = useState<string>('all');
  const [outcomeFilter, setOutcomeFilter] = useState<LedgerOutcomeFilter>('all');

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

  const totals = useMemo(() => {
    let tasks = 0;
    let calls = 0;
    let inputTokens = 0;
    let outputTokens = 0;
    let totalTokens = 0;
    let activeLeases = 0;
    let enabledApps = 0;
    for (const row of byApp) {
      tasks += row.taskCount ?? 0;
      calls += row.callCount;
      inputTokens += row.inputTokens;
      outputTokens += row.outputTokens;
      totalTokens += row.totalTokens;
      activeLeases += row.activeLeases;
      if (row.enabled) enabledApps += 1;
    }
    return {
      tasks,
      calls,
      inputTokens,
      outputTokens,
      totalTokens,
      activeLeases,
      enabledApps,
    };
  }, [byApp]);

  const callerOptions = useMemo(() => {
    const ids = new Set<string>();
    for (const row of byApp) ids.add(row.callerAppId);
    for (const item of recent) ids.add(item.callerAppId);
    return [
      { value: 'all', label: '全部应用' },
      ...Array.from(ids).map((id) => ({
        value: id,
        label: formatCallerAppLabel(id),
      })),
    ];
  }, [byApp, recent]);

  const normalizedQuery = query.trim().toLowerCase();

  const filteredApps = useMemo(() => {
    return byApp.filter((row) => {
      if (callerFilter !== 'all' && row.callerAppId !== callerFilter) return false;
      if (!normalizedQuery) return true;
      const appTitle = formatCallerAppLabel(row.callerAppId, row.label);
      return `${appTitle} ${row.callerAppId}`.toLowerCase().includes(normalizedQuery);
    });
  }, [byApp, callerFilter, normalizedQuery]);

  const filteredLedger = useMemo(() => {
    return recent.filter((item) => {
      if (callerFilter !== 'all' && item.callerAppId !== callerFilter) return false;
      if (outcomeFilter === 'success' && item.outcome !== 'success') return false;
      if (outcomeFilter === 'budget_blocked' && item.outcome !== 'budget_blocked') return false;
      if (
        outcomeFilter === 'error' &&
        (item.outcome === 'success' || item.outcome === 'budget_blocked')
      ) {
        return false;
      }
      if (!normalizedQuery) return true;
      const appTitle = formatCallerAppLabel(item.callerAppId);
      const roleTitle = AI_ROLE_LABELS[item.role as AiRole] ?? item.role;
      return `${appTitle} ${item.model} ${roleTitle} ${item.actorLogin ?? ''}`
        .toLowerCase()
        .includes(normalizedQuery);
    });
  }, [callerFilter, normalizedQuery, outcomeFilter, recent]);

  const filteredAudits = useMemo(() => {
    return audits.filter((a) => {
      if (!normalizedQuery) return true;
      const actionLabel = formatAuditActionLabel(a.action);
      const targetLabel = formatCallerAppLabel(a.targetId);
      return `${actionLabel} ${a.action} ${targetLabel} ${a.actorLogin ?? ''}`
        .toLowerCase()
        .includes(normalizedQuery);
    });
  }, [audits, normalizedQuery]);

  return (
    <AppPage layout="scroll" width="contained">
      <PageHeader
        title="用量与审计"
        description="按消费方应用核查任务轮次、真实上游模型请求计量、活跃租约与脱敏治理记录。"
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

      <ContentSurface variant="card" className="flex-none">
        <div className="grid grid-cols-2 gap-px bg-border/75 @3xl/ai-stage:grid-cols-4">
          <div className="bg-card px-4 py-3">
            <div className="text-caption text-muted-foreground">已启用准入应用</div>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="tabular text-detail-title font-semibold text-foreground">
                {totals.enabledApps}
              </span>
              <span className="tabular text-caption text-muted-foreground">
                / {byApp.length} 个应用
              </span>
            </div>
          </div>

          <div className="bg-card px-4 py-3">
            <div className="text-caption text-muted-foreground">累计任务轮次 / 模型请求</div>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="tabular text-detail-title font-semibold text-foreground">
                {totals.tasks.toLocaleString('zh-CN')}
              </span>
              <span className="tabular text-caption text-muted-foreground">
                轮 · {totals.calls.toLocaleString('zh-CN')} 次请求
              </span>
            </div>
          </div>

          <div className="bg-card px-4 py-3">
            <div className="text-caption text-muted-foreground">累计消耗 Tokens</div>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="tabular text-detail-title font-semibold text-foreground">
                {formatCompactTokens(totals.totalTokens)}
              </span>
              <span className="tabular text-caption text-muted-foreground">
                入 {formatCompactTokens(totals.inputTokens)} · 出 {formatCompactTokens(totals.outputTokens)}
              </span>
            </div>
          </div>

          <div className="bg-card px-4 py-3">
            <div className="text-caption text-muted-foreground">当前活跃租约</div>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="tabular text-detail-title font-semibold text-foreground">
                {totals.activeLeases}
              </span>
              <span className="text-caption text-muted-foreground">个运行中任务</span>
            </div>
          </div>
        </div>
      </ContentSurface>

      <ContentSurface variant="card">
        <PageToolbar
          variant="attached"
          collapseBelow={760}
          start={
            <SegmentedControl<UsageTab>
              ariaLabel="切换用量与审计视图"
              value={tab}
              onValueChange={setTab}
              options={[...TAB_OPTIONS]}
            />
          }
          search={
            <SearchInput
              value={query}
              onValueChange={setQuery}
              clearable
              placeholder={
                tab === 'apps'
                  ? '筛选应用名称…'
                  : tab === 'ledger'
                    ? '搜索应用、模型或操作人…'
                    : '搜索治理动作、目标或操作人…'
              }
            />
          }
          filters={({ isCompact }) => {
            if (tab === 'audit') return null;
            const callerSelect = isCompact ? (
              <Select
                label="消费方应用"
                width="full"
                value={callerFilter}
                onChange={setCallerFilter}
                options={callerOptions}
              />
            ) : (
              <SelectControl
                label="按应用筛选"
                width="compact"
                value={callerFilter}
                onChange={setCallerFilter}
                options={callerOptions}
              />
            );
            const outcomeOptions = OUTCOME_FILTER_OPTIONS.map((o) => ({ value: o.value, label: o.label }));
            const onOutcome = (v: string) => setOutcomeFilter(v as LedgerOutcomeFilter);
            const outcomeSelect =
              tab !== 'ledger' ? null : isCompact ? (
                <Select
                  label="调用结果"
                  width="full"
                  value={outcomeFilter}
                  onChange={onOutcome}
                  options={outcomeOptions}
                />
              ) : (
                <SelectControl
                  label="按调用结果筛选"
                  width="narrow"
                  value={outcomeFilter}
                  onChange={onOutcome}
                  options={outcomeOptions}
                />
              );
            if (!isCompact) {
              return (
                <>
                  {callerSelect}
                  {outcomeSelect}
                </>
              );
            }
            const activeCount =
              (callerFilter !== 'all' ? 1 : 0) +
              (tab === 'ledger' && outcomeFilter !== 'all' ? 1 : 0);
            return (
              <ToolbarFilterPopover
                title="筛选计量记录"
                activeCount={activeCount}
                onReset={() => {
                  setCallerFilter('all');
                  setOutcomeFilter('all');
                }}
              >
                {callerSelect}
                {outcomeSelect}
              </ToolbarFilterPopover>
            );
          }}
        />

        {loading && byApp.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-12 text-supporting text-muted-foreground">
            <Spinner className="size-4" aria-hidden="true" />
            <span>正在加载计量与审计数据…</span>
          </div>
        ) : tab === 'apps' ? (
          filteredApps.length === 0 ? (
            <Empty
              fill
              variant="search"
              title="暂无匹配的应用计量记录"
              detail="尝试重置应用筛选或清空搜索关键词。"
            />
          ) : (
            <UsageAppsTable rows={filteredApps} />
          )
        ) : tab === 'ledger' ? (
          filteredLedger.length === 0 ? (
            <Empty
              fill
              title="暂无模型调用流水"
              detail="当工作台、即时通讯或应用工厂发起模型请求后，将在此记录实时消耗。"
            />
          ) : (
            <UsageLedgerTable items={filteredLedger.slice(0, 50)} />
          )
        ) : filteredAudits.length === 0 ? (
          <Empty
            fill
            title="暂无治理审计事件"
            detail="模型配置变更、应用配额修改与智能体编排操作将自动脱敏留痕。"
          />
        ) : (
          <UsageAuditTable events={filteredAudits.slice(0, 50)} />
        )}
      </ContentSurface>
    </AppPage>
  );
}
