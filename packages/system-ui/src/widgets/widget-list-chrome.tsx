import * as React from 'react';
import { ArrowUpRight, CheckCircle2, FolderOpen, Inbox } from 'lucide-react';
import type { WidgetAction, WidgetTone } from '@swhi/system-contracts';
import { cn } from '../lib/cn';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';

export interface WidgetHeaderActionProps {
  label: string;
  onClick: () => void;
  className?: string;
}

export function WidgetHeaderAction({ label, onClick, className }: WidgetHeaderActionProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          onClick={onClick}
          className={cn(
            'touch-target flex size-6 shrink-0 items-center justify-center rounded-full bg-foreground/[0.06] text-muted-foreground transition-colors hover:bg-foreground/[0.11] hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring dark:bg-white/[0.08] dark:hover:bg-white/[0.15]',
            className
          )}
        >
          <ArrowUpRight className="size-3.5" aria-hidden="true" />
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function tonePillClass(tone: WidgetTone | undefined): string {
  switch (tone) {
    case 'positive':
      return 'bg-success/12 text-success dark:bg-success/18';
    case 'warning':
      return 'bg-warning/14 text-warning dark:bg-warning/18';
    case 'danger':
      return 'bg-danger/12 text-danger dark:bg-danger/18';
    default:
      return 'bg-foreground/[0.06] text-muted-foreground dark:bg-white/[0.10]';
  }
}

export function WidgetToneDot({
  tone,
  size = 'md',
  className,
}: {
  tone: WidgetTone | undefined;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const dim = size === 'sm' ? 'size-1.5' : 'size-2';
  const fill =
    tone === 'danger'
      ? 'bg-danger ring-2 ring-danger/20'
      : tone === 'warning'
        ? 'bg-warning ring-2 ring-warning/20'
        : tone === 'positive'
          ? 'bg-success ring-2 ring-success/20'
          : 'border-[1.5px] border-foreground/30 bg-transparent dark:border-white/35';

  return <span aria-hidden="true" className={cn('inline-block shrink-0 rounded-full', dim, fill, className)} />;
}

export function getFileTypeBadgeMeta(extension: string): {
  label: string;
  className: string;
  dotClassName: string;
} {
  const clean = extension.replace(/^\./, '').trim().toLowerCase();
  const label = clean ? clean.toUpperCase().slice(0, 4) : 'FILE';
  if (['dwg', 'dxf', 'rvt', 'ifc', 'shp', 'geojson', 'tif', 'tiff', 'cad'].includes(clean)) {
    return {
      label,
      className: 'bg-domain-gis/14 text-domain-gis dark:bg-domain-gis/20',
      dotClassName: 'bg-domain-gis ring-2 ring-domain-gis/20',
    };
  }
  if (clean === 'pdf') {
    return {
      label,
      className: 'bg-danger/12 text-danger dark:bg-danger/18',
      dotClassName: 'bg-danger ring-2 ring-danger/20',
    };
  }
  if (['xls', 'xlsx', 'csv', 'ods'].includes(clean)) {
    return {
      label,
      className: 'bg-success/12 text-success dark:bg-success/18',
      dotClassName: 'bg-success ring-2 ring-success/20',
    };
  }
  if (['doc', 'docx', 'rtf', 'txt', 'md'].includes(clean)) {
    return {
      label,
      className: 'bg-info/12 text-info dark:bg-info/18',
      dotClassName: 'bg-info ring-2 ring-info/20',
    };
  }
  if (['zip', 'rar', '7z', 'tar', 'gz', 'ppt', 'pptx'].includes(clean)) {
    return {
      label,
      className: 'bg-warning/14 text-warning dark:bg-warning/18',
      dotClassName: 'bg-warning ring-2 ring-warning/20',
    };
  }
  return {
    label,
    className: 'bg-foreground/[0.07] text-muted-foreground dark:bg-white/[0.10]',
    dotClassName: 'border-[1.5px] border-foreground/30 bg-transparent dark:border-white/35',
  };
}

export const HAIRLINE_ROW_BASE =
  'group/row relative w-full text-left after:pointer-events-none after:absolute after:inset-x-1.5 after:bottom-0 after:h-px after:bg-foreground/[0.07] after:transition-opacity dark:after:bg-white/[0.08] last:after:hidden has-[button:hover]:after:opacity-0 has-[button:focus-visible]:after:opacity-0';

export const HAIRLINE_ROW_INTERACTIVE =
  'rounded-lg px-1.5 transition-colors duration-150 hover:bg-foreground/[0.055] active:bg-foreground/[0.09] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring dark:hover:bg-white/[0.08] dark:active:bg-white/[0.12]';

export const HAIRLINE_ROW_STATIC = 'px-1.5';

export function WidgetListHeader({
  heading,
  count,
  summary,
  icon,
  primaryAction,
  onAction,
  size,
}: {
  heading: string;
  count: number;
  summary?: string;
  icon?: React.ReactNode;
  primaryAction?: WidgetAction;
  onAction?: (appId: string, route: string) => void;
  size: 'md' | 'lg';
}) {
  return (
    <div className="shrink-0 border-b border-foreground/[0.08] pb-1.5 dark:border-white/[0.09]">
      <div className="flex h-6 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          {icon}
          <span className="truncate text-control font-semibold leading-none tracking-[-0.01em] text-foreground">
            {heading}
          </span>
          <span className="inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-foreground/[0.07] px-1.5 text-caption font-medium leading-none tabular-nums text-muted-foreground dark:bg-white/[0.10]">
            {count}
          </span>
        </div>
        {primaryAction && onAction ? (
          <WidgetHeaderAction
            label={`打开 ${heading}`}
            onClick={() => onAction(primaryAction.appId, primaryAction.route)}
          />
        ) : null}
      </div>
      {size === 'lg' && summary ? (
        <div className="mt-0.5 truncate text-caption leading-tight text-muted-foreground">
          {summary}
        </div>
      ) : null}
    </div>
  );
}

export function WidgetListFooter({
  remaining,
  totalCount,
  unit,
  primaryAction,
  onAction,
}: {
  remaining: number;
  totalCount: number;
  unit: string;
  primaryAction?: WidgetAction;
  onAction?: (appId: string, route: string) => void;
}) {
  if (remaining <= 0) return null;

  return (
    <div className="mt-auto shrink-0 border-t border-foreground/[0.07] pt-1 dark:border-white/[0.08]">
      {primaryAction && onAction ? (
        <button
          type="button"
          onClick={() => onAction(primaryAction.appId, primaryAction.route)}
          className="group/more -mx-1.5 flex h-5 w-[calc(100%+0.75rem)] items-center justify-between rounded-md px-1.5 text-caption font-medium text-muted-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring dark:hover:bg-white/[0.07]"
        >
          <span className="tabular-nums">还有 {remaining} {unit}未显示</span>
          <span className="inline-flex items-center gap-0.5 text-primary">
            查看全部
            <ArrowUpRight
              className="size-3 transition-transform duration-150 group-hover/more:translate-x-px group-hover/more:-translate-y-px"
              aria-hidden="true"
            />
          </span>
        </button>
      ) : (
        <div className="flex h-5 items-center justify-between text-caption tabular-nums text-muted-foreground">
          <span>还有 {remaining} {unit}</span>
          <span>共 {totalCount} {unit}</span>
        </div>
      )}
    </div>
  );
}

export function WidgetListEmpty({
  summary,
  emptyText,
  kind,
  size,
}: {
  summary?: string;
  emptyText: string;
  kind: 'list' | 'file-list' | 'activity';
  size: 'md' | 'lg';
}) {
  const showHeadline = Boolean(summary && summary !== emptyText);
  return (
    <div
      className={cn(
        'my-auto flex flex-col items-center justify-center text-center',
        size === 'lg' ? 'gap-2 px-4 py-6' : 'gap-1 px-3 py-2'
      )}
    >
      <span
        className={cn(
          'flex items-center justify-center rounded-full bg-foreground/[0.05] dark:bg-white/[0.07]',
          size === 'lg' ? 'size-9' : 'size-7'
        )}
      >
        {kind === 'list' ? (
          <CheckCircle2
            className={cn(size === 'lg' ? 'size-4.5' : 'size-3.5', 'text-success')}
            aria-hidden="true"
          />
        ) : kind === 'file-list' ? (
          <FolderOpen
            className={cn(size === 'lg' ? 'size-4.5' : 'size-3.5', 'text-muted-foreground')}
            aria-hidden="true"
          />
        ) : (
          <Inbox
            className={cn(size === 'lg' ? 'size-4.5' : 'size-3.5', 'text-muted-foreground')}
            aria-hidden="true"
          />
        )}
      </span>
      {showHeadline ? (
        <div className="max-w-full truncate text-supporting font-medium text-foreground/85">
          {summary}
        </div>
      ) : null}
      <div className="line-clamp-2 max-w-full text-balance text-caption leading-snug text-muted-foreground">
        {emptyText}
      </div>
    </div>
  );
}
