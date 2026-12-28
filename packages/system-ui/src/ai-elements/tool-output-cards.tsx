import React from 'react';
import type {
  AiPlanExecutionRecord,
  AiToolRichOutput,
  FileRef,
} from '@swhi/system-contracts';
import {
  ArrowUpRight,
  BarChart3,
  Check,
  Eye,
  FileText,
  Folder,
  FolderOpen,
  Layers,
  ShieldAlert,
} from 'lucide-react';
import { cn } from '../lib/cn';
import { Button } from '../ui/button';
import { Spinner } from '../ui/spinner';
import { ToneBadge } from '../ui/tone-badge';
import { AiMarkdownResponse } from './markdown-and-code';

function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export interface AiToolOutputCardProps {
  output: AiToolRichOutput;
  onPreviewFile?: (ref: FileRef) => void;
  onRevealFile?: (ref: FileRef) => void;
  onOpenDirectory?: (locationId: string, folderId?: string | null) => void;
  onOpenApp?: (appId: string, route?: string) => void;
  onConfirmPlan?: (planToken: string) => void;
  committingPlanToken?: string | null;
  committedPlanTokens?: ReadonlySet<string>;
  planStates?: Readonly<Record<string, AiPlanExecutionRecord>>;
  className?: string;
}

export const AiToolOutputCard: React.FC<AiToolOutputCardProps> = ({
  output,
  onPreviewFile,
  onRevealFile,
  onOpenDirectory,
  onOpenApp,
  onConfirmPlan,
  committingPlanToken,
  committedPlanTokens,
  planStates,
  className,
}) => {
  if (output.renderer === 'file-list') {
    return (
      <div
        data-testid="ai-tool-output-file-list"
        className={cn(
          'w-full overflow-hidden rounded-xl border border-border/80 bg-card text-left shadow-soft',
          className
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b border-border/70 bg-muted/30 px-3.5 py-2.5">
          <span className="inline-flex items-center gap-1.5 text-control font-semibold text-foreground">
            <FileText className="size-3.5 text-primary" aria-hidden="true" />
            <span>{output.title}</span>
          </span>
          <ToneBadge tone="neutral">{output.totalCount} 项</ToneBadge>
        </div>

        {output.items.length === 0 ? (
          <p className="px-3.5 py-4 text-supporting text-muted-foreground">
            {output.summary || '未找到匹配的文件或目录'}
          </p>
        ) : (
          <ul className="max-h-64 divide-y divide-border/60 overflow-y-auto">
            {output.items.map((item) => (
              <li
                key={item.nodeId}
                className="flex items-center justify-between gap-3 px-3.5 py-2 transition-colors hover:bg-muted/35"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {item.kind === 'folder' ? (
                    <Folder className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  ) : (
                    <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  )}
                  <div className="min-w-0">
                    <div className="truncate text-control font-medium text-foreground">
                      {item.name}
                    </div>
                    <div className="truncate text-caption text-muted-foreground tabular">
                      {[
                        item.locationName || item.locationId,
                        item.kind === 'file' ? formatBytesCompact(item.sizeBytes) : '文件夹',
                        item.virtualPath,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {item.kind === 'file' && item.fileRef && onPreviewFile && (
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      data-testid={`ai-file-preview-${item.nodeId}`}
                      onClick={() => onPreviewFile(item.fileRef!)}
                    >
                      <Eye className="mr-1 size-3.5" aria-hidden="true" />
                      预览
                    </Button>
                  )}
                  {item.kind === 'file' && item.fileRef && onRevealFile && (
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      onClick={() => onRevealFile(item.fileRef!)}
                    >
                      <FolderOpen className="mr-1 size-3.5" aria-hidden="true" />
                      定位
                    </Button>
                  )}
                  {item.kind === 'folder' && onOpenDirectory && (
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => onOpenDirectory(item.locationId, item.nodeId)}
                    >
                      <FolderOpen className="mr-1 size-3.5" aria-hidden="true" />
                      打开
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        {output.omittedPrivateCount && output.omittedPrivateCount > 0 ? (
          <div className="border-t border-border/70 bg-muted/25 px-3.5 py-2 text-caption text-muted-foreground">
            已按多人会话共享可见范围过滤 {output.omittedPrivateCount} 项非全员共享文件；如需查看个人或受限资料，请前往智能体 1v1 私聊或 AI 个人工作台。
          </div>
        ) : null}
      </div>
    );
  }

  if (output.renderer === 'stats') {
    const isSampled = output.completeness === 'sampled';
    return (
      <div
        data-testid="ai-tool-output-stats"
        className={cn(
          'w-full space-y-3 rounded-xl border border-border/80 bg-card p-3.5 text-left shadow-soft',
          className
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-control font-semibold text-foreground">
            <BarChart3 className="size-3.5 text-primary" aria-hidden="true" />
            <span>{output.title}</span>
          </span>
          <ToneBadge tone={isSampled ? 'warning' : 'success'}>
            {isSampled ? '抽样统计' : '全量精确'}
          </ToneBadge>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {output.metrics.map((m, idx) => (
            <div
              key={`${m.label}-${idx}`}
              className="rounded-lg border border-border/70 bg-muted/30 px-3 py-2"
            >
              <div className="text-caption text-muted-foreground">{m.label}</div>
              <div className="mt-0.5 text-section-title font-semibold text-foreground tabular">
                {m.value}
              </div>
              {m.hint && (
                <div className="text-caption text-muted-foreground tabular">{m.hint}</div>
              )}
            </div>
          ))}
        </div>

        {output.breakdown && output.breakdown.length > 0 && (
          <div className="space-y-1.5 border-t border-border/60 pt-2.5">
            <div className="text-caption font-medium text-muted-foreground">分类分布</div>
            {output.breakdown.map((b) => (
              <div key={b.label} className="space-y-1 text-caption">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-foreground">{b.label}</span>
                  <span className="text-muted-foreground tabular">
                    {b.count} 项{b.sizeLabel ? ` · ${b.sizeLabel}` : ''} · {b.percent}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary transition-[width] duration-200"
                    style={{ width: `${Math.min(100, Math.max(2, b.percent))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {output.topFiles && output.topFiles.length > 0 && (
          <div className="space-y-1 border-t border-border/60 pt-2.5">
            <div className="text-caption font-medium text-muted-foreground">体积排名前列文件</div>
            {output.topFiles.slice(0, 4).map((f) => (
              <div
                key={f.nodeId}
                className="flex items-center justify-between gap-2 rounded-md px-2 py-1 text-caption hover:bg-muted/40"
              >
                <span className="truncate text-foreground">{f.name}</span>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-muted-foreground tabular">
                    {formatBytesCompact(f.sizeBytes)}
                  </span>
                  {f.fileRef && onPreviewFile && (
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      aria-label={`预览 ${f.name}`}
                      onClick={() => onPreviewFile(f.fileRef!)}
                    >
                      <Eye className="size-3.5" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {(output.note || output.asOf) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2 text-caption text-muted-foreground">
            <span>{output.note || (output.scopeLabel ? `统计范围：${output.scopeLabel}` : '与业务领域服务同源口径')}</span>
            {output.asOf && (
              <span className="tabular">
                更新于 {new Date(output.asOf).toLocaleTimeString('zh-CN', { hour12: false })}
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  if (output.renderer === 'mutation-plan') {
    const token = output.planToken ?? '';
    const record = token ? planStates?.[token] : undefined;
    const isCommitting = Boolean(
      token && (committingPlanToken === token || record?.status === 'executing')
    );
    const effectiveStatus = isCommitting
      ? 'executing'
      : record?.status
        ? record.status
        : token && committedPlanTokens?.has(token)
          ? 'succeeded'
          : 'pending_confirmation';
    const isTerminalDone =
      effectiveStatus === 'succeeded' || effectiveStatus === 'partially_succeeded';
    const badgeTone =
      effectiveStatus === 'succeeded'
        ? 'success'
        : effectiveStatus === 'failed'
          ? 'danger'
          : effectiveStatus === 'executing'
            ? 'brand'
            : effectiveStatus === 'partially_succeeded' || effectiveStatus === 'unverified'
              ? 'warning'
              : (output.riskTone ?? 'warning');
    const badgeLabel =
      effectiveStatus === 'succeeded'
        ? '执行成功'
        : effectiveStatus === 'partially_succeeded'
          ? '部分成功'
          : effectiveStatus === 'failed'
            ? '执行失败'
            : effectiveStatus === 'unverified'
              ? '结果待核实'
              : effectiveStatus === 'executing'
                ? '执行中…'
                : `待确认 · ${output.totalAffected} 项`;

    return (
      <div
        data-testid="ai-tool-output-mutation-plan"
        className={cn(
          'w-full space-y-3 rounded-xl border border-border bg-card p-3.5 text-left shadow-soft',
          className
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-control font-semibold text-foreground">
            <ShieldAlert className="size-4 text-primary" aria-hidden="true" />
            <span>{output.title}</span>
          </span>
          <ToneBadge tone={badgeTone}>{badgeLabel}</ToneBadge>
        </div>

        <p className="text-supporting text-muted-foreground">{output.summary}</p>

        {record?.summary &&
        (effectiveStatus === 'failed' ||
          effectiveStatus === 'unverified' ||
          effectiveStatus === 'partially_succeeded') ? (
          <div
            data-testid="ai-mutation-plan-feedback"
            className={cn(
              'rounded-lg border px-3 py-2 text-caption',
              effectiveStatus === 'failed'
                ? 'border-destructive/35 bg-destructive/10 text-destructive'
                : 'border-warning/35 bg-warning/10 text-foreground'
            )}
          >
            {record.summary}
          </div>
        ) : null}

        {output.changes.length > 0 && (
          <div className="max-h-48 divide-y divide-border/60 overflow-y-auto rounded-lg border border-border/70 bg-muted/25">
            {output.changes.slice(0, 20).map((chg, idx) => (
              <div
                key={`${chg.sourceLabel}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-caption"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <ToneBadge tone="neutral">{chg.action}</ToneBadge>
                  <span className="truncate text-foreground">{chg.sourceLabel}</span>
                </div>
                {chg.targetLabel && (
                  <span className="truncate font-medium text-primary">→ {chg.targetLabel}</span>
                )}
              </div>
            ))}
          </div>
        )}

        {token && onConfirmPlan && (
          <div className="flex items-center justify-end gap-2 border-t border-border/70 pt-2.5">
            <Button
              type="button"
              size="xs"
              variant={effectiveStatus === 'failed' ? 'outline' : 'default'}
              data-testid="ai-mutation-confirm-btn"
              disabled={isCommitting || isTerminalDone}
              onClick={() => onConfirmPlan(token)}
            >
              {isCommitting ? (
                <>
                  <Spinner className="mr-1.5 size-3.5" aria-hidden="true" />
                  执行中…
                </>
              ) : isTerminalDone ? (
                <>
                  <Check className="mr-1 size-3.5" aria-hidden="true" />
                  {effectiveStatus === 'partially_succeeded' ? '已部分执行' : '已完成执行'}
                </>
              ) : effectiveStatus === 'failed' || effectiveStatus === 'unverified' ? (
                '重试执行'
              ) : (
                output.confirmLabel || '确认执行'
              )}
            </Button>
          </div>
        )}
      </div>
    );
  }

  if (output.renderer === 'resource-list') {
    return (
      <div
        data-testid="ai-tool-output-resource-list"
        className={cn(
          'w-full overflow-hidden rounded-xl border border-border/80 bg-card text-left shadow-soft',
          className
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b border-border/70 bg-muted/30 px-3.5 py-2.5">
          <span className="inline-flex items-center gap-1.5 text-control font-semibold text-foreground">
            <Layers className="size-3.5 text-primary" aria-hidden="true" />
            <span>{output.title}</span>
          </span>
          <ToneBadge tone="neutral">{output.totalCount} 项</ToneBadge>
        </div>

        {output.items.length === 0 ? (
          <p className="px-3.5 py-4 text-supporting text-muted-foreground">
            {output.summary || '暂无匹配记录'}
          </p>
        ) : (
          <ul className="max-h-60 divide-y divide-border/60 overflow-y-auto">
            {output.items.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 px-3.5 py-2 transition-colors hover:bg-muted/35"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-control font-medium text-foreground">
                      {item.title}
                    </span>
                    {item.badge && (
                      <ToneBadge tone={item.statusTone ?? 'neutral'}>{item.badge}</ToneBadge>
                    )}
                  </div>
                  {item.subtitle && (
                    <div className="truncate text-caption text-muted-foreground">
                      {item.subtitle}
                    </div>
                  )}
                </div>

                {onOpenApp && (
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => onOpenApp(item.appId, item.route)}
                  >
                    <ArrowUpRight className="mr-1 size-3.5" aria-hidden="true" />
                    打开
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}

        {output.omittedPrivateCount && output.omittedPrivateCount > 0 ? (
          <div className="border-t border-border/70 bg-muted/25 px-3.5 py-2 text-caption text-muted-foreground">
            已按多人会话共享可见范围过滤 {output.omittedPrivateCount} 项非全员共享记录；如需查询全盘权限数据，请前往智能体 1v1 私聊或 AI 个人工作台。
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div
      data-testid="ai-tool-output-markdown"
      className={cn('w-full rounded-xl border border-border/80 bg-card p-3.5 shadow-soft', className)}
    >
      {output.title && (
        <div className="mb-2 text-control font-semibold text-foreground">{output.title}</div>
      )}
      <AiMarkdownResponse content={output.markdown} />
    </div>
  );
};
