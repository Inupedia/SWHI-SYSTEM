import type {
  AiAuditEventItem,
  AiRole,
  AiUsageLedgerItem,
  AiUsageLedgerSummaryByApp,
} from '@swhi/system-contracts';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ToneBadge,
} from '@swhi/system-ui';
import {
  AI_ROLE_LABELS,
  formatAuditActionLabel,
  formatAuditOutcomeMeta,
  formatCallerAppLabel,
  formatCompactTokens,
  formatDurationCompact,
} from '../shared/ai-labels';
import { STAGE_COLUMN, StageMetaItem, StageRowMeta } from '../shared/stage-layout';

function formatCompactTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** 应用 · 准入 · Token are always visible; 模型请求 from lg; 任务轮次 / 活跃租约 / 入·出 from xl. */
export function UsageAppsTable({ rows }: { rows: readonly AiUsageLedgerSummaryByApp[] }) {
  return (
    <Table data-testid="ai-usage-apps-table">
      <TableHeader>
        <TableRow>
          <TableHead className="w-full">消费方应用</TableHead>
          <TableHead>准入状态</TableHead>
          <TableHead className={`text-right ${STAGE_COLUMN.xl}`}>任务轮次</TableHead>
          <TableHead className={`text-right ${STAGE_COLUMN.lg}`}>模型请求</TableHead>
          <TableHead className="text-right">Token 消耗</TableHead>
          <TableHead className={`text-right ${STAGE_COLUMN.xl}`}>活跃租约</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.callerAppId}>
            <TableCell className="min-w-40">
              <div className="font-medium text-foreground">
                {formatCallerAppLabel(row.callerAppId, row.label)}
              </div>
              <StageRowMeta hideFrom="xl">
                <StageMetaItem tier="xl" className="tabular">
                  {(row.taskCount ?? 0).toLocaleString('zh-CN')} 轮
                </StageMetaItem>
                <StageMetaItem tier="lg" className="tabular">
                  {row.callCount.toLocaleString('zh-CN')} 次请求
                </StageMetaItem>
                <StageMetaItem tier="xl" className="tabular">
                  租约 {row.activeLeases}
                </StageMetaItem>
              </StageRowMeta>
            </TableCell>
            <TableCell className="whitespace-nowrap">
              <ToneBadge tone={row.enabled ? 'success' : 'neutral'}>
                {row.enabled ? '已启用' : '未启用'}
              </ToneBadge>
            </TableCell>
            <TableCell className={`tabular whitespace-nowrap text-right ${STAGE_COLUMN.xl}`}>
              {(row.taskCount ?? 0).toLocaleString('zh-CN')}
            </TableCell>
            <TableCell className={`tabular whitespace-nowrap text-right font-medium ${STAGE_COLUMN.lg}`}>
              {row.callCount.toLocaleString('zh-CN')}
            </TableCell>
            <TableCell className="tabular whitespace-nowrap text-right">
              <div className="font-semibold text-foreground">
                {row.totalTokens.toLocaleString('zh-CN')}
              </div>
              {row.totalTokens > 0 ? (
                <div className="text-caption text-muted-foreground">
                  入 {formatCompactTokens(row.inputTokens)} · 出 {formatCompactTokens(row.outputTokens)}
                </div>
              ) : null}
            </TableCell>
            <TableCell className={`tabular whitespace-nowrap text-right ${STAGE_COLUMN.xl}`}>
              {row.activeLeases}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function ledgerOutcome(item: AiUsageLedgerItem): { tone: 'success' | 'warning' | 'danger'; label: string } {
  if (item.outcome === 'success') return { tone: 'success', label: '成功' };
  if (item.outcome === 'budget_blocked') return { tone: 'warning', label: '预算拦截' };
  return { tone: 'danger', label: item.errorCode || '失败' };
}

/** 时间 · 来源 · Tokens · 结果 always visible; 操作人 from lg; 模型 from xl; 请求数 / 耗时 from 2xl. */
export function UsageLedgerTable({ items }: { items: readonly AiUsageLedgerItem[] }) {
  return (
    <Table data-testid="ai-usage-ledger-table">
      <TableHeader>
        <TableRow>
          <TableHead>时间</TableHead>
          <TableHead className="w-full">调用来源</TableHead>
          <TableHead className={STAGE_COLUMN.xl}>模型 / 角色</TableHead>
          <TableHead className={STAGE_COLUMN.lg}>操作人</TableHead>
          <TableHead className={`text-right ${STAGE_COLUMN['2xl']}`}>请求数</TableHead>
          <TableHead className="text-right">Tokens</TableHead>
          <TableHead className={`text-right ${STAGE_COLUMN['2xl']}`}>耗时</TableHead>
          <TableHead>结果</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((item) => {
          const roleLabel = AI_ROLE_LABELS[item.role as AiRole] ?? item.role;
          const outcome = ledgerOutcome(item);
          const actor = item.actorLogin || '系统任务';
          return (
            <TableRow key={item.id}>
              <TableCell className="tabular whitespace-nowrap text-supporting text-muted-foreground">
                {formatCompactTimestamp(item.createdAt)}
              </TableCell>
              <TableCell className="min-w-36 max-w-0">
                <div className="truncate font-medium text-foreground">
                  {formatCallerAppLabel(item.callerAppId)}
                </div>
                <StageRowMeta hideFrom="2xl">
                  <StageMetaItem tier="xl" className="max-w-full">
                    <span className="truncate font-mono">{item.model}</span>
                    <span>{roleLabel}</span>
                  </StageMetaItem>
                  <StageMetaItem tier="lg">{actor}</StageMetaItem>
                  <StageMetaItem tier="2xl" className="tabular">
                    {item.modelCalls ?? 1} 次请求 · {formatDurationCompact(item.durationMs)}
                  </StageMetaItem>
                </StageRowMeta>
              </TableCell>
              <TableCell className={`whitespace-nowrap ${STAGE_COLUMN.xl}`}>
                <span className="font-mono text-control text-foreground">{item.model}</span>
                <span className="ml-1.5 text-caption text-muted-foreground">{roleLabel}</span>
              </TableCell>
              <TableCell className={`whitespace-nowrap ${STAGE_COLUMN.lg}`}>{actor}</TableCell>
              <TableCell className={`tabular whitespace-nowrap text-right ${STAGE_COLUMN['2xl']}`}>
                {item.modelCalls ?? 1}
              </TableCell>
              <TableCell className="tabular whitespace-nowrap text-right font-medium">
                {item.totalTokens.toLocaleString('zh-CN')}
              </TableCell>
              <TableCell
                className={`tabular whitespace-nowrap text-right text-muted-foreground ${STAGE_COLUMN['2xl']}`}
              >
                {formatDurationCompact(item.durationMs)}
              </TableCell>
              <TableCell className="whitespace-nowrap">
                <ToneBadge tone={outcome.tone}>{outcome.label}</ToneBadge>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

/** 时间 · 治理动作 · 状态 always visible; 作用对象 from md; 操作人 from lg. */
export function UsageAuditTable({ events }: { events: readonly AiAuditEventItem[] }) {
  return (
    <Table data-testid="ai-usage-audit-table">
      <TableHeader>
        <TableRow>
          <TableHead>时间</TableHead>
          <TableHead className={STAGE_COLUMN.lg}>操作人</TableHead>
          <TableHead className="w-full">治理动作</TableHead>
          <TableHead className={STAGE_COLUMN.md}>作用对象</TableHead>
          <TableHead>状态</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {events.map((a) => {
          const outcomeMeta = formatAuditOutcomeMeta(a.outcome);
          const actor = !a.actorLogin || a.actorLogin === 'system' ? '系统内核' : a.actorLogin;
          const target = formatCallerAppLabel(a.targetId);
          return (
            <TableRow key={a.id}>
              <TableCell className="tabular whitespace-nowrap text-supporting text-muted-foreground">
                {formatCompactTimestamp(a.createdAt)}
              </TableCell>
              <TableCell className={`whitespace-nowrap ${STAGE_COLUMN.lg}`}>{actor}</TableCell>
              <TableCell className="min-w-40">
                <div className="font-medium text-foreground">{formatAuditActionLabel(a.action)}</div>
                <StageRowMeta hideFrom="lg">
                  <StageMetaItem tier="md">{target}</StageMetaItem>
                  <StageMetaItem tier="lg">{actor}</StageMetaItem>
                </StageRowMeta>
              </TableCell>
              <TableCell className={`whitespace-nowrap text-muted-foreground ${STAGE_COLUMN.md}`}>
                {target}
              </TableCell>
              <TableCell className="whitespace-nowrap">
                <ToneBadge tone={outcomeMeta.tone}>{outcomeMeta.label}</ToneBadge>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
