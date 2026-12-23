import * as React from 'react';
import { CheckCircle2, ChevronRight } from 'lucide-react';
import type { WidgetListData, WidgetSize, WidgetViewConfig } from '@swhi/system-contracts';
import { cn } from '../lib/cn';
import { AnimatedList, AnimatedListItem } from '../primitives/AnimatedList';
import {
  HAIRLINE_ROW_BASE,
  HAIRLINE_ROW_INTERACTIVE,
  HAIRLINE_ROW_STATIC,
  WidgetHeaderAction,
  WidgetListEmpty,
  WidgetListFooter,
  WidgetListHeader,
  WidgetToneDot,
  tonePillClass,
} from './widget-list-chrome';

export const ListWidgetContent: React.FC<{
  data: WidgetListData;
  size: WidgetSize;
  viewConfig?: WidgetViewConfig;
  customTitle?: string;
  onAction?: (appId: string, route: string) => void;
}> = ({ data, size, viewConfig, customTitle, onAction }) => {
  const heading = customTitle || data.heading;
  const totalCount = data.totalCount ?? data.items.length;

  // Small (1×1) or explicit metric projection: glanceable count + urgency cue + top 2 preview lines
  if (size === 'sm' || viewConfig?.renderer === 'metric') {
    const previewItems = data.items.slice(0, 2);
    const urgentItem =
      data.items.find((item) => item.tone === 'danger' && item.badge) ??
      data.items.find((item) => item.tone === 'warning' && item.badge);

    return (
      <div
        data-widget-size={size}
        data-testid={`list-view-${size}`}
        className="flex h-full min-h-0 flex-col text-foreground"
      >
        <div className="flex h-6 shrink-0 items-center justify-between gap-1.5">
          <span className="truncate text-caption font-semibold text-foreground/85">{heading}</span>
          {data.primaryAction && onAction ? (
            <WidgetHeaderAction
              label={`打开 ${heading}`}
              onClick={() => onAction(data.primaryAction!.appId, data.primaryAction!.route)}
            />
          ) : null}
        </div>

        <div className="mt-1.5 flex shrink-0 items-baseline justify-between gap-1.5">
          <div className="flex items-baseline gap-1">
            <span className="text-metric font-semibold leading-none tracking-tight tabular-nums text-foreground">
              {totalCount}
            </span>
            <span className="text-caption text-muted-foreground">项</span>
          </div>
          {urgentItem?.badge ? (
            <span
              className={cn(
                'max-w-[68px] shrink-0 truncate rounded-full px-1.5 py-0.5 text-caption font-medium leading-none',
                tonePillClass(urgentItem.tone)
              )}
            >
              {urgentItem.badge}
            </span>
          ) : null}
        </div>

        <div className="mt-auto border-t border-foreground/[0.08] pt-2 dark:border-white/[0.09]">
          {previewItems.length > 0 ? (
            <ul className="space-y-1">
              {previewItems.map((item, idx) => (
                <li key={item.id} className="flex items-center gap-1.5">
                  <WidgetToneDot tone={item.tone} size="sm" />
                  <span
                    className={cn(
                      'min-w-0 flex-1 truncate text-caption leading-snug',
                      idx === 0 ? 'font-medium text-foreground' : 'text-muted-foreground'
                    )}
                  >
                    {item.title}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex items-center gap-1.5 text-caption text-muted-foreground">
              <CheckCircle2 className="size-3 shrink-0 text-success" aria-hidden="true" />
              <span className="truncate">{data.summary || data.emptyText}</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  const showDetails = size === 'lg' || Boolean(viewConfig?.showDetails);
  const visualCap = size === 'md' ? 3 : showDetails ? 5 : 6;
  const requestedMax = viewConfig?.maxItems ?? visualCap;
  const maxItems = Math.max(1, Math.min(requestedMax, visualCap));
  const visibleItems = data.items.slice(0, maxItems);
  const remainingCount = Math.max(0, totalCount - visibleItems.length);

  return (
    <div
      data-widget-size={size}
      data-testid={`list-view-${size}`}
      className="flex h-full min-h-0 flex-col text-foreground"
    >
      <WidgetListHeader
        heading={heading}
        count={totalCount}
        summary={data.summary}
        primaryAction={data.primaryAction}
        onAction={onAction}
        size={size}
      />

      {visibleItems.length === 0 ? (
        <WidgetListEmpty
          summary={data.summary}
          emptyText={data.emptyText}
          kind="list"
          size={size}
        />
      ) : (
        <AnimatedList
          presence={false}
          className="-mx-1.5 min-h-0 flex-1 overflow-hidden pt-0.5"
        >
          {visibleItems.map((item, idx) => {
            const interactive = Boolean(item.action && onAction);
            const detailText = showDetails
              ? [item.subtitle, item.meta].filter(Boolean).join(' · ')
              : '';
            const rowInner = (
              <>
                <WidgetToneDot
                  tone={item.tone}
                  className={detailText ? 'mt-[6px]' : undefined}
                />
                <div className="min-w-0 flex-1">
                  <div
                    className={cn(
                      'truncate font-medium text-foreground',
                      size === 'lg' ? 'text-control leading-[1.22]' : 'text-supporting leading-tight'
                    )}
                  >
                    {item.title}
                  </div>
                  {detailText ? (
                    <div className="mt-0.5 truncate text-caption leading-[1.2] text-muted-foreground">
                      {detailText}
                    </div>
                  ) : null}
                </div>
                <div
                  className={cn(
                    'flex shrink-0 items-center gap-1',
                    detailText ? 'mt-0.5' : undefined
                  )}
                >
                  {item.badge ? (
                    <span
                      className={cn(
                        'inline-flex items-center rounded-full px-1.5 py-0.5 text-caption font-medium leading-none',
                        tonePillClass(item.tone)
                      )}
                    >
                      {item.badge}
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

            const layoutClass = detailText
              ? 'flex items-start gap-2.5 py-[5px]'
              : 'flex h-[34px] items-center gap-2.5';

            return (
              <AnimatedListItem
                key={item.id}
                layout={false}
                origin="top-center"
                index={idx}
                staggerDelayMs={36}
                animateExit={false}
                className={HAIRLINE_ROW_BASE}
              >
                {interactive ? (
                  <button
                    type="button"
                    onClick={() => onAction!(item.action!.appId, item.action!.route)}
                    className={cn(layoutClass, HAIRLINE_ROW_INTERACTIVE, 'w-full text-left')}
                  >
                    {rowInner}
                  </button>
                ) : (
                  <div className={cn(layoutClass, HAIRLINE_ROW_STATIC)}>{rowInner}</div>
                )}
              </AnimatedListItem>
            );
          })}
        </AnimatedList>
      )}

      {size === 'lg' && visibleItems.length > 0 ? (
        <WidgetListFooter
          remaining={remainingCount}
          totalCount={totalCount}
          unit="项"
          primaryAction={data.primaryAction}
          onAction={onAction}
        />
      ) : null}
    </div>
  );
};
