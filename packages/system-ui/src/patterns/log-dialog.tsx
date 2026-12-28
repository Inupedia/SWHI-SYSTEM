import * as React from 'react';
import { Copy, FileText, RefreshCw } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { Button } from '../ui/button';
import { ToneBadge, type Tone } from '../ui/tone-badge';
import { notify } from '../lib/feedback';
import { copyTextToClipboard } from '../lib/clipboard';
import { cn } from '../lib/cn';

export interface LogDialogEntry {
  id: string;
  timestamp?: string;
  level?: Tone;
  levelLabel?: string;
  tag?: string;
  message: string;
  detail?: string;
}

export interface LogDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  badge?: React.ReactNode;
  /** Optional structured log entries rendered in a clean list inside the scrollable modal body. */
  entries?: readonly LogDialogEntry[];
  /** Optional monospace payload (e.g. raw trace snippet, JSON response, stack trace). */
  rawText?: string;
  /** Optional custom structured content rendered above entries/rawText. */
  children?: React.ReactNode;
  emptyTitle?: string;
  emptyDetail?: string;
  /** Plain text written to clipboard when the user clicks the copy button. */
  copyText?: string;
  copyLabel?: string;
  onRefresh?: () => void;
  refreshing?: boolean;
  footerActions?: React.ReactNode;
  maxWidthClassName?: string;
  testId?: string;
}

/**
 * 全平台统一的日志、追踪与诊断详情弹窗。
 *
 * 采用三段式 macOS 26 `<Dialog>` 结构（固定头部 + 独立 `<ScrollArea>` 正文 + 固定底部操作栏），
 * 避免在卡片或列表内展开冗长日志导致界面形变与跳动。
 */
export function LogDialog({
  open,
  onOpenChange,
  title,
  description,
  badge,
  entries,
  rawText,
  children,
  emptyTitle = '暂无日志记录',
  emptyDetail = '当前没有可展示的执行或诊断记录。',
  copyText,
  copyLabel = '复制日志',
  onRefresh,
  refreshing = false,
  footerActions,
  maxWidthClassName = 'max-w-3xl',
  testId = 'log-dialog',
}: LogDialogProps) {
  const handleCopy = async () => {
    const text =
      copyText ??
      rawText ??
      (entries
        ? entries
            .map((item) =>
              [
                item.timestamp ? `[${item.timestamp}]` : null,
                item.levelLabel ? `[${item.levelLabel}]` : null,
                item.tag ? `(${item.tag})` : null,
                item.message,
                item.detail ? `\n  ${item.detail}` : null,
              ]
                .filter(Boolean)
                .join(' '),
            )
            .join('\n')
        : '');
    if (!text) return;
    const ok = await copyTextToClipboard(text);
    if (ok) {
      notify.success('已复制到剪贴板');
    } else {
      notify.error('复制失败，请检查浏览器剪贴板权限');
    }
  };

  const hasEntries = Boolean(entries && entries.length > 0);
  const hasRaw = Boolean(rawText && rawText.trim().length > 0);
  const showEmpty = !children && !hasEntries && !hasRaw;
  const canCopy = Boolean(copyText || hasRaw || hasEntries);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid={testId}
        className={cn(maxWidthClassName)}
        header={
          <DialogHeader>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="grid size-8 shrink-0 place-items-center rounded-lg border border-border bg-muted/60 text-muted-foreground"
                aria-hidden="true"
              >
                <FileText size={16} />
              </span>
              <DialogTitle className="min-w-0">{title}</DialogTitle>
              {badge}
            </div>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </DialogHeader>
        }
        footer={
          <DialogFooter>
            <div className="flex flex-wrap items-center gap-2 sm:mr-auto">
              {canCopy ? (
                <Button type="button" variant="outline" size="sm" onClick={() => void handleCopy()}>
                  <Copy size={14} aria-hidden="true" />
                  {copyLabel}
                </Button>
              ) : null}
              {onRefresh ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={refreshing}
                  onClick={onRefresh}
                >
                  <RefreshCw size={14} className={cn(refreshing && 'animate-spin')} aria-hidden="true" />
                  {refreshing ? '刷新中…' : '刷新'}
                </Button>
              ) : null}
              {footerActions}
            </div>
            <Button type="button" variant="secondary" size="sm" onClick={() => onOpenChange(false)}>
              关闭
            </Button>
          </DialogFooter>
        }
      >
        {children}

        {hasEntries ? (
          <ol className="divide-y divide-border rounded-xl border border-border bg-surface-secondary/35 px-3.5 py-1">
            {entries!.map((entry) => (
              <li key={entry.id} className="space-y-1 py-2.5">
                <div className="flex flex-wrap items-center gap-2 text-caption text-muted-foreground">
                  {entry.timestamp ? (
                    <time className="font-mono tabular">{entry.timestamp}</time>
                  ) : null}
                  {entry.levelLabel ? (
                    <ToneBadge tone={entry.level ?? 'neutral'}>{entry.levelLabel}</ToneBadge>
                  ) : null}
                  {entry.tag ? <span className="truncate">{entry.tag}</span> : null}
                </div>
                <p className="text-control break-words text-foreground">{entry.message}</p>
                {entry.detail ? (
                  <p className="font-mono text-caption break-words text-muted-foreground">
                    {entry.detail}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        ) : null}

        {hasRaw ? (
          <pre className="overflow-x-auto rounded-xl border border-border bg-muted/40 p-3.5 font-mono text-supporting leading-relaxed whitespace-pre-wrap break-words text-foreground">
            {rawText}
          </pre>
        ) : null}

        {showEmpty ? (
          <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center">
            <p className="text-control font-medium text-foreground">{emptyTitle}</p>
            <p className="mt-1 text-supporting text-muted-foreground">{emptyDetail}</p>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
