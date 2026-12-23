import * as React from 'react';
import { Activity, ChevronRight, FolderOpen } from 'lucide-react';
import type {
  WidgetActivityData,
  WidgetFileListData,
  WidgetSize,
  WidgetViewConfig,
} from '@swhi/system-contracts';
import { cn } from '../lib/cn';
import { MiddleTruncate } from '../primitives/MiddleTruncate';
import {
  HAIRLINE_ROW_BASE,
  HAIRLINE_ROW_INTERACTIVE,
  HAIRLINE_ROW_STATIC,
  WidgetHeaderAction,
  WidgetListEmpty,
  WidgetListFooter,
  WidgetListHeader,
  WidgetToneDot,
  getFileTypeBadgeMeta,
  tonePillClass,
} from './widget-list-chrome';

export const FileListWidgetContent: React.FC<{
  data: WidgetFileListData;
  size: WidgetSize;
  viewConfig?: WidgetViewConfig;
  customTitle?: string;
  onAction?: (appId: string, route: string) => void;
}> = ({ data, size, viewConfig, customTitle, onAction }) => {
  const heading = customTitle || data.heading;

  if (size === 'sm' || viewConfig?.renderer === 'metric') {
    const previewFiles = data.files.slice(0, 2);
    return (
      <div
        data-widget-size={size}
        data-testid="file-list-view-sm"
        className="flex h-full min-h-0 flex-col text-foreground"
      >
        <div className="flex h-6 shrink-0 items-center justify-between gap-1.5">
          <span className="inline-flex min-w-0 items-center gap-1 text-caption font-semibold text-foreground/85">
            <FolderOpen className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">{heading}</span>
          </span>
          {data.primaryAction && onAction ? (
            <WidgetHeaderAction
              label={`打开 ${heading}`}
              onClick={() => onAction(data.primaryAction!.appId, data.primaryAction!.route)}
            />
          ) : null}
        </div>

        <div className="mt-1.5 flex shrink-0 items-baseline gap-1">
          <span className="text-metric font-semibold leading-none tracking-tight tabular-nums text-foreground">
            {data.totalCount}
          </span>
          <span className="text-caption text-muted-foreground">份文件</span>
        </div>

        <div className="mt-auto border-t border-foreground/[0.08] pt-2 dark:border-white/[0.09]">
          {previewFiles.length > 0 ? (
            <ul className="space-y-1">
              {previewFiles.map((file, idx) => {
                const badge = getFileTypeBadgeMeta(file.extension);
                return (
                  <li key={file.id} className="flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className={cn('inline-block size-1.5 shrink-0 rounded-full', badge.dotClassName)}
                    />
                    <MiddleTruncate
                      text={file.name}
                      showTooltip={false}
                      className={cn(
                        'min-w-0 flex-1 text-caption leading-snug',
                        idx === 0 ? 'font-medium text-foreground' : 'text-muted-foreground'
                      )}
                    />
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="truncate text-caption text-muted-foreground">
              {data.summary || data.emptyText}
            </div>
          )}
        </div>
      </div>
    );
  }

  const visualCap = size === 'md' ? 3 : 5;
  const maxItems = Math.max(1, Math.min(viewConfig?.maxItems ?? visualCap, visualCap));
  const visibleFiles = data.files.slice(0, maxItems);
  const remainingCount = Math.max(0, data.totalCount - visibleFiles.length);
  const showOwner = size === 'lg' && viewConfig?.showOwner !== false;
  const showModified = size === 'lg' && viewConfig?.showModifiedTime !== false;
  const showLocation = viewConfig?.showLocation !== false;

  return (
    <div
      data-widget-size={size}
      data-testid={`file-list-view-${size}`}
      className="flex h-full min-h-0 flex-col text-foreground"
    >
      <WidgetListHeader
        heading={heading}
        count={data.totalCount}
        summary={data.summary}
        icon={<FolderOpen className="size-3.5 shrink-0 text-primary" aria-hidden="true" />}
        primaryAction={data.primaryAction}
        onAction={onAction}
        size={size}
      />

      {visibleFiles.length === 0 ? (
        <WidgetListEmpty
          summary={data.summary}
          emptyText={data.emptyText}
          kind="file-list"
          size={size}
        />
      ) : (
        <ul className="-mx-1.5 min-h-0 flex-1 overflow-hidden pt-0.5">
          {visibleFiles.map((file) => {
            const interactive = Boolean(file.action && onAction);
            const badge = getFileTypeBadgeMeta(file.extension);
            const metaParts = [
              showLocation ? file.locationLabel : undefined,
              showOwner ? file.ownerLabel : undefined,
              showModified ? file.modifiedLabel || file.sizeLabel : undefined,
            ].filter(Boolean);

            const rowContent = (
              <>
                <span
                  className={cn(
                    'flex shrink-0 items-center justify-center rounded-md px-1.5 font-mono text-caption font-semibold leading-none tracking-tight',
                    size === 'lg' ? 'h-6 min-w-[40px]' : 'h-[22px] min-w-[38px]',
                    badge.className
                  )}
                >
                  {badge.label}
                </span>
                <div className="min-w-0 flex-1">
                  <MiddleTruncate
                    text={file.name}
                    showTooltip={false}
                    className={cn(
                      'block font-medium text-foreground',
                      size === 'lg' ? 'text-control leading-[1.22]' : 'text-supporting leading-tight'
                    )}
                  />
                  {size === 'lg' && metaParts.length > 0 ? (
                    <div className="mt-0.5 truncate text-caption leading-[1.2] tabular-nums text-muted-foreground">
                      {metaParts.join(' · ')}
                    </div>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {size === 'md' && showLocation && file.locationLabel ? (
                    <span className="max-w-[74px] truncate text-caption text-muted-foreground">
                      {file.locationLabel}
                    </span>
                  ) : null}
                  {interactive ? (
                    <ChevronRight
                      className="size-3 text-muted-foreground/35 opacity-60 transition-[transform,color,opacity] duration-150 group-hover/row:translate-x-0.5 group-hover/row:text-foreground/80 group-hover/row:opacity-100"
                      aria-hidden="true"
                    />
                  ) : null}
                </div>
              </>
            );

            const layoutClass =
              size === 'lg'
                ? 'flex items-center gap-2.5 py-[5px]'
                : 'flex h-[34px] items-center gap-2';

            return (
              <li key={file.id} className={HAIRLINE_ROW_BASE}>
                {interactive ? (
                  <button
                    type="button"
                    onClick={() => onAction!(file.action!.appId, file.action!.route)}
                    className={cn(layoutClass, HAIRLINE_ROW_INTERACTIVE, 'w-full text-left')}
                  >
                    {rowContent}
                  </button>
                ) : (
                  <div className={cn(layoutClass, HAIRLINE_ROW_STATIC)}>{rowContent}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {size === 'lg' && visibleFiles.length > 0 ? (
        <WidgetListFooter
          remaining={remainingCount}
          totalCount={data.totalCount}
          unit="份文件"
          primaryAction={data.primaryAction}
          onAction={onAction}
        />
      ) : null}
    </div>
  );
};

export const ActivityWidgetContent: React.FC<{
  data: WidgetActivityData;
  size: WidgetSize;
  viewConfig?: WidgetViewConfig;
  customTitle?: string;
  onAction?: (appId: string, route: string) => void;
}> = ({ data, size, viewConfig, customTitle, onAction }) => {
  const heading = customTitle || data.heading;
  const totalCount = data.totalCount ?? data.items.length;

  if (size === 'sm') {
    const previewItems = data.items.slice(0, 2);
    return (
      <div
        data-widget-size="sm"
        data-testid="activity-view-sm"
        className="flex h-full min-h-0 flex-col text-foreground"
      >
        <div className="flex h-6 shrink-0 items-center justify-between gap-1.5">
          <span className="inline-flex min-w-0 items-center gap-1 text-caption font-semibold text-foreground/85">
            <Activity className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">{heading}</span>
          </span>
          {data.primaryAction && onAction ? (
            <WidgetHeaderAction
              label={`打开 ${heading}`}
              onClick={() => onAction(data.primaryAction!.appId, data.primaryAction!.route)}
            />
          ) : null}
        </div>

        <div className="mt-1.5 flex shrink-0 items-baseline gap-1">
          <span className="text-metric font-semibold leading-none tracking-tight tabular-nums text-foreground">
            {totalCount}
          </span>
          <span className="text-caption text-muted-foreground">条动态</span>
        </div>

        <div className="mt-auto border-t border-foreground/[0.08] pt-2 dark:border-white/[0.09]">
          {previewItems.length > 0 ? (
            <ul className="space-y-1">
              {previewItems.map((entry, idx) => (
                <li key={entry.id} className="flex items-center gap-1.5">
                  <WidgetToneDot tone={entry.tone} size="sm" />
                  <span
                    className={cn(
                      'min-w-0 flex-1 truncate text-caption leading-snug',
                      idx === 0 ? 'font-medium text-foreground' : 'text-muted-foreground'
                    )}
                  >
                    {entry.actor} · {entry.title}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="truncate text-caption text-muted-foreground">{data.emptyText}</div>
          )}
        </div>
      </div>
    );
  }

  const visualCap = size === 'md' ? 3 : 5;
  const maxItems = Math.max(1, Math.min(viewConfig?.maxItems ?? visualCap, visualCap));
  const items = data.items.slice(0, maxItems);
  const remainingCount = Math.max(0, totalCount - items.length);

  return (
    <div
      data-widget-size={size}
      data-testid={`activity-view-${size}`}
      className="flex h-full min-h-0 flex-col text-foreground"
    >
      <WidgetListHeader
        heading={heading}
        count={totalCount}
        icon={<Activity className="size-3.5 shrink-0 text-primary" aria-hidden="true" />}
        primaryAction={data.primaryAction}
        onAction={onAction}
        size={size}
      />

      {items.length === 0 ? (
        <WidgetListEmpty emptyText={data.emptyText} kind="activity" size={size} />
      ) : (
        <ul className="-mx-1.5 min-h-0 flex-1 overflow-hidden pt-0.5">
          {items.map((entry) => {
            const interactive = Boolean(entry.action && onAction);
            const hasSubline = size === 'lg' && Boolean(entry.detail || entry.tag);
            const inner = (
              <>
                <WidgetToneDot
                  tone={entry.tone}
                  className={hasSubline ? 'mt-[6px]' : undefined}
                />
                <div className="min-w-0 flex-1">
                  <div
                    className={cn(
                      'flex items-center gap-1.5',
                      size === 'lg' ? 'text-control leading-[1.22]' : 'text-supporting leading-tight'
                    )}
                  >
                    <span className="shrink-0 font-semibold text-foreground">{entry.actor}</span>
                    <span className="min-w-0 flex-1 truncate text-foreground/85">{entry.title}</span>
                  </div>
                  {hasSubline ? (
                    <div className="mt-0.5 flex items-center gap-1.5 text-caption leading-[1.2] text-muted-foreground">
                      {entry.tag ? (
                        <span
                          className={cn(
                            'inline-flex shrink-0 items-center rounded-full px-1.5 py-px text-caption font-medium leading-tight',
                            tonePillClass(entry.tone)
                          )}
                        >
                          {entry.tag}
                        </span>
                      ) : null}
                      {entry.detail ? <span className="min-w-0 truncate">{entry.detail}</span> : null}
                    </div>
                  ) : null}
                </div>
                <div
                  className={cn(
                    'flex shrink-0 items-center gap-1',
                    hasSubline ? 'mt-0.5' : undefined
                  )}
                >
                  <span className="font-mono text-caption tabular-nums text-muted-foreground">
                    {entry.timeLabel}
                  </span>
                  {interactive ? (
                    <ChevronRight
                      className="size-3 text-muted-foreground/35 opacity-60 transition-[transform,color,opacity] duration-150 group-hover/row:translate-x-0.5 group-hover/row:text-foreground/80 group-hover/row:opacity-100"
                      aria-hidden="true"
                    />
                  ) : null}
                </div>
              </>
            );

            const layoutClass = hasSubline
              ? 'flex items-start gap-2.5 py-[5px]'
              : 'flex h-[34px] items-center gap-2.5';

            return (
              <li key={entry.id} className={HAIRLINE_ROW_BASE}>
                {interactive ? (
                  <button
                    type="button"
                    onClick={() => onAction!(entry.action!.appId, entry.action!.route)}
                    className={cn(layoutClass, HAIRLINE_ROW_INTERACTIVE, 'w-full text-left')}
                  >
                    {inner}
                  </button>
                ) : (
                  <div className={cn(layoutClass, HAIRLINE_ROW_STATIC)}>{inner}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {size === 'lg' && items.length > 0 ? (
        <WidgetListFooter
          remaining={remainingCount}
          totalCount={totalCount}
          unit="条动态"
          primaryAction={data.primaryAction}
          onAction={onAction}
        />
      ) : null}
    </div>
  );
};
