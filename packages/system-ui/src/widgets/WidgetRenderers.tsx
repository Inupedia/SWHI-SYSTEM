import * as React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Calendar as CalendarIcon,
  CheckCircle2,
  Circle,
  Clock,
  FileText,
  FolderOpen,
  Layers,
  TrendingUp,
  Zap,
} from 'lucide-react';
import type {
  WidgetActivityData,
  WidgetChartData,
  WidgetData,
  WidgetFileListData,
  WidgetListData,
  WidgetMetricData,
  WidgetProgressData,
  WidgetQuickActionsData,
  WidgetSize,
  WidgetTimelineData,
  WidgetTone,
  WidgetViewConfig,
} from '@swhi/system-contracts';
import { cn } from '../lib/cn';

function toneTextClass(tone: WidgetTone | undefined): string {
  switch (tone) {
    case 'positive':
      return 'text-success';
    case 'warning':
      return 'text-warning';
    case 'danger':
      return 'text-danger';
    default:
      return 'text-info';
  }
}

function toneBarClass(tone: WidgetTone | undefined): string {
  switch (tone) {
    case 'positive':
      return 'bg-success';
    case 'warning':
      return 'bg-warning';
    case 'danger':
      return 'bg-danger';
    default:
      return 'bg-primary';
  }
}

function tonePillClass(tone: WidgetTone | undefined): string {
  switch (tone) {
    case 'positive':
      return 'bg-success-soft text-success';
    case 'warning':
      return 'bg-warning-soft text-warning';
    case 'danger':
      return 'bg-danger-soft text-danger';
    default:
      return 'bg-primary/15 text-primary';
  }
}

function getIsoWeekNumber(year: number, monthIdx: number, day: number): number {
  const date = new Date(Date.UTC(year, monthIdx, day));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  return Math.ceil(((date.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
}

export interface ClockWidgetRendererProps {
  timezone: string;
  size?: WidgetSize;
}

export const ClockWidgetRenderer: React.FC<ClockWidgetRendererProps> = ({
  timezone,
  size = 'sm',
}) => {
  const [now, setNow] = React.useState(() => new Date());

  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const hm = now.toLocaleTimeString('zh-CN', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const hourNum = Number(
    now.toLocaleTimeString('en-GB', { timeZone: timezone, hour: '2-digit', hour12: false })
  );
  const minNum = Number(
    now.toLocaleTimeString('en-GB', { timeZone: timezone, minute: '2-digit' })
  );
  const sec = now
    .toLocaleTimeString('zh-CN', { timeZone: timezone, second: '2-digit' })
    .replace(/\D/g, '')
    .padStart(2, '0');
  const shortDate = now.toLocaleDateString('zh-CN', {
    timeZone: timezone,
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
  });
  const fullDate = now.toLocaleDateString('zh-CN', {
    timeZone: timezone,
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });
  const tzShort = timezone.split('/').pop()?.replace(/_/g, ' ') || timezone;
  const periodLabel =
    hourNum < 6
      ? '凌晨'
      : hourNum < 12
        ? '上午'
        : hourNum < 14
          ? '午间'
          : hourNum < 18
            ? '下午'
            : '晚间';

  if (size === 'md') {
    return (
      <div
        data-widget-size="md"
        className="flex h-full min-h-0 flex-col justify-between text-foreground"
      >
        <div className="flex items-center justify-between gap-2 text-caption font-medium text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            系统时钟
          </span>
          <span className="rounded-full bg-secondary/80 px-2 py-0.5 font-mono text-caption text-muted-foreground">
            {timezone}
          </span>
        </div>

        <div className="flex items-end justify-between gap-3">
          <div className="flex items-baseline gap-1.5">
            <span className="text-display font-light leading-none tracking-tight tabular-nums text-foreground">
              {hm}
            </span>
            <span className="font-mono text-supporting tabular-nums text-muted-foreground">
              :{sec}
            </span>
          </div>

          <div className="min-w-0 text-right">
            <div className="inline-flex items-center gap-1 rounded-full bg-primary/12 px-2 py-0.5 text-caption font-medium text-primary">
              {periodLabel}
            </div>
            <div className="mt-1 truncate text-supporting text-muted-foreground">{fullDate}</div>
          </div>
        </div>
      </div>
    );
  }

  if (size === 'lg') {
    const workdayStart = 9 * 60;
    const workdayEnd = 18 * 60;
    const currentMin = hourNum * 60 + minNum;
    const workdayPercent = Math.max(
      0,
      Math.min(100, Math.round(((currentMin - workdayStart) / (workdayEnd - workdayStart)) * 100))
    );
    return (
      <div
        data-widget-size="lg"
        className="flex h-full min-h-0 flex-col justify-between text-foreground"
      >
        <div className="flex items-center justify-between gap-2 text-caption font-medium text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            企业工作时钟
          </span>
          <span className="rounded-full bg-secondary/80 px-2 py-0.5 font-mono text-caption">
            {timezone}
          </span>
        </div>

        <div className="my-auto py-2">
          <div className="inline-flex items-center rounded-full bg-primary/12 px-2.5 py-0.5 text-caption font-medium text-primary">
            {periodLabel} · {tzShort}
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-display font-light leading-none tracking-tight tabular-nums text-foreground">
              {hm}
            </span>
            <span className="font-mono text-section-title tabular-nums text-muted-foreground">
              :{sec}
            </span>
          </div>
          <div className="mt-2 text-body text-muted-foreground">{fullDate}</div>
        </div>

        <div className="rounded-xl bg-secondary/55 p-3">
          <div className="flex items-center justify-between text-caption text-muted-foreground">
            <span>今日工作时段（09:00 - 18:00）</span>
            <span className="font-mono font-medium tabular-nums text-foreground">
              {workdayPercent}%
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-foreground/10">
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-300"
              style={{ width: `${workdayPercent}%` }}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      data-widget-size="sm"
      className="flex h-full min-h-0 flex-col justify-between text-foreground"
    >
      <div className="flex items-center justify-between gap-1 text-caption font-medium text-muted-foreground">
        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap">
          <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          时钟
        </span>
        <span className="truncate font-mono text-caption opacity-80">{tzShort}</span>
      </div>
      <div className="my-auto flex items-baseline gap-1">
        <span className="text-display font-light leading-none tabular-nums text-foreground">
          {hm}
        </span>
        <span className="font-mono text-caption tabular-nums text-muted-foreground">:{sec}</span>
      </div>
      <div className="truncate text-caption text-muted-foreground">{shortDate}</div>
    </div>
  );
};

export interface CalendarWidgetRendererProps {
  timezone: string;
  size?: WidgetSize;
}

export const CalendarWidgetRenderer: React.FC<CalendarWidgetRendererProps> = ({
  timezone,
  size = 'sm',
}) => {
  const now = new Date();
  const year = Number(now.toLocaleDateString('en-CA', { timeZone: timezone, year: 'numeric' }));
  const monthIdx =
    Number(now.toLocaleDateString('en-CA', { timeZone: timezone, month: 'numeric' })) - 1;
  const today = Number(now.toLocaleDateString('en-CA', { timeZone: timezone, day: 'numeric' }));
  const weekdayLong = now.toLocaleDateString('zh-CN', { timeZone: timezone, weekday: 'long' });
  const monthShort = now.toLocaleDateString('zh-CN', { timeZone: timezone, month: 'long' });
  const monthYearLabel = now.toLocaleDateString('zh-CN', {
    timeZone: timezone,
    year: 'numeric',
    month: 'long',
  });
  const weekNumber = getIsoWeekNumber(year, monthIdx, today);
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const todayDate = new Date(year, monthIdx, today);
  const todayDow = todayDate.getDay();

  // Small (1×1): Crisp current date focal card (weekday + prominent day number + month/week)
  if (size === 'sm') {
    return (
      <div
        data-widget-size="sm"
        data-testid="calendar-view-sm"
        className="flex h-full min-h-0 flex-col justify-between text-foreground"
      >
        <div className="flex items-center justify-between gap-1 text-caption font-semibold">
          <span className="inline-flex items-center gap-1 text-primary">
            <CalendarIcon className="h-3.5 w-3.5" aria-hidden="true" />
            {weekdayLong}
          </span>
          <span className="text-caption font-normal text-muted-foreground">{monthShort}</span>
        </div>

        <div className="my-auto flex items-baseline gap-2">
          <span className="text-display font-semibold leading-none tracking-tight tabular-nums text-foreground">
            {today}
          </span>
          <span className="text-caption text-muted-foreground">日</span>
        </div>

        <div className="flex items-center justify-between text-caption text-muted-foreground">
          <span>{year} 年</span>
          <span className="rounded-md bg-secondary/75 px-1.5 py-0.5 tabular-nums">
            第 {weekNumber} 周
          </span>
        </div>
      </div>
    );
  }

  // Medium (2×1): This week overview (today card on left + 7-day interactive week strip on right)
  if (size === 'md') {
    const weekStart = new Date(year, monthIdx, today - todayDow);
    const weekDays = Array.from({ length: 7 }, (_, offset) => {
      const d = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + offset);
      return {
        label: ['日', '一', '二', '三', '四', '五', '六'][offset]!,
        day: d.getDate(),
        isToday:
          d.getFullYear() === year && d.getMonth() === monthIdx && d.getDate() === today,
        isWeekend: offset === 0 || offset === 6,
      };
    });
    const remainingDays = Math.max(0, daysInMonth - today);

    return (
      <div
        data-widget-size="md"
        data-testid="calendar-view-md"
        className="flex h-full min-h-0 items-stretch gap-3 text-foreground"
      >
        <div className="flex w-[104px] shrink-0 flex-col justify-between rounded-2xl bg-secondary/55 p-2.5">
          <div className="text-caption font-semibold text-primary">{weekdayLong}</div>
          <div className="text-display font-semibold leading-none tabular-nums text-foreground">
            {today}
          </div>
          <div className="truncate text-caption text-muted-foreground">{monthShort}</div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
          <div className="flex items-center justify-between gap-2 text-caption">
            <span className="inline-flex items-center gap-1 font-semibold text-foreground">
              <CalendarIcon className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              本周安排
            </span>
            <span className="tabular-nums text-muted-foreground">
              {year} · 第 {weekNumber} 周
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {weekDays.map((entry, idx) => (
              <div key={idx} className="flex flex-col items-center gap-1">
                <span className="text-caption text-muted-foreground">{entry.label}</span>
                <span
                  className={cn(
                    'flex h-7 w-7 items-center justify-center rounded-full text-caption tabular-nums',
                    entry.isToday
                      ? 'bg-primary font-semibold text-primary-foreground'
                      : entry.isWeekend
                        ? 'text-muted-foreground'
                        : 'bg-secondary/60 text-foreground'
                  )}
                >
                  {entry.day}
                </span>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between text-caption text-muted-foreground">
            <span>今日 · {monthYearLabel}</span>
            <span className="tabular-nums">本月余 {remainingDays} 天</span>
          </div>
        </div>
      </div>
    );
  }

  // Large (2×2): Spacious full month grid + header + focused today summary footer
  const firstDayOfWeek = new Date(year, monthIdx, 1).getDay();
  const cells: Array<number | null> = [];
  for (let i = 0; i < firstDayOfWeek; i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) cells.push(d);

  return (
    <div
      data-widget-size="lg"
      data-testid="calendar-view-lg"
      className="flex h-full min-h-0 flex-col justify-between text-foreground"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-control font-semibold text-primary">
          <CalendarIcon className="h-4 w-4" aria-hidden="true" />
          {monthYearLabel}
        </span>
        <span className="rounded-full bg-primary/12 px-2 py-0.5 text-caption font-medium tabular-nums text-primary">
          第 {weekNumber} 周
        </span>
      </div>

      <div className="my-auto">
        <div className="grid grid-cols-7 gap-1 text-center text-caption font-medium text-muted-foreground">
          {['日', '一', '二', '三', '四', '五', '六'].map((d) => (
            <div key={d} className="py-1">
              {d}
            </div>
          ))}
        </div>
        <div className="mt-1 grid grid-cols-7 gap-1 text-center text-supporting tabular-nums">
          {cells.map((day, idx) => {
            const isWeekend = idx % 7 === 0 || idx % 7 === 6;
            return (
              <div
                key={idx}
                className={cn(
                  'mx-auto flex h-7 w-7 items-center justify-center rounded-full',
                  day === today
                    ? 'bg-primary font-semibold text-primary-foreground shadow-sm'
                    : day
                      ? isWeekend
                        ? 'text-muted-foreground'
                        : 'text-foreground/90'
                      : ''
                )}
              >
                {day ?? ''}
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between rounded-xl bg-secondary/55 px-3 py-2 text-caption">
        <span className="font-medium text-foreground">
          今日 {monthShort}
          {today}日 · {weekdayLong}
        </span>
        <span className="tabular-nums text-muted-foreground">
          {today}/{daysInMonth}
        </span>
      </div>
    </div>
  );
};

export interface StandardWidgetRendererProps {
  data: WidgetData;
  size?: WidgetSize;
  viewConfig?: WidgetViewConfig;
  customTitle?: string;
  onAction?: (appId: string, route: string) => void;
}

const MetricWidgetContent: React.FC<{
  data: WidgetMetricData;
  size: WidgetSize;
  customTitle?: string;
  onAction?: (appId: string, route: string) => void;
}> = ({ data, size, customTitle, onAction }) => {
  const title = customTitle || data.headline;
  const statusTone = toneTextClass(data.status);
  const canClick = Boolean(data.action && onAction);
  const handlePrimaryClick = () => {
    if (data.action && onAction) onAction(data.action.appId, data.action.route);
  };

  if (size === 'lg') {
    const secondary = data.secondaryMetrics ?? [];
    return (
      <div data-widget-size="lg" className="flex h-full min-h-0 flex-col justify-between text-foreground">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-control font-semibold text-foreground">{title}</span>
          {canClick && (
            <button
              type="button"
              onClick={handlePrimaryClick}
              className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-secondary/75 px-2 py-0.5 text-caption text-foreground hover:bg-secondary"
            >
              进入
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="my-2">
          <div className="flex items-baseline gap-1.5">
            <span className="text-display font-semibold leading-none tabular-nums text-foreground">
              {data.value}
            </span>
            {data.unit && <span className="text-supporting text-muted-foreground">{data.unit}</span>}
          </div>
          {data.delta && <div className={cn('mt-2 text-supporting font-medium', statusTone)}>{data.delta}</div>}
        </div>

        {secondary.length > 0 ? (
          <div className="grid grid-cols-2 gap-2">
            {secondary.slice(0, 4).map((metric, idx) => (
              <div key={idx} className="rounded-xl bg-secondary/55 px-2.5 py-2">
                <div className="truncate text-caption text-muted-foreground">{metric.label}</div>
                <div className={cn('mt-0.5 truncate text-body font-semibold tabular-nums', metric.tone ? toneTextClass(metric.tone) : 'text-foreground')}>
                  {metric.value}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl bg-secondary/55 px-3 py-2 text-caption text-muted-foreground">
            受控数据源实时同步
          </div>
        )}
      </div>
    );
  }

  if (size === 'md') {
    const secondary = data.secondaryMetrics ?? [];
    return (
      <div data-widget-size="md" className="flex h-full min-h-0 items-stretch justify-between gap-3 text-foreground">
        <div className="flex min-w-0 flex-1 flex-col justify-between">
          <div className="truncate text-caption font-medium text-muted-foreground">{title}</div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-display font-semibold leading-none tabular-nums text-foreground">
              {data.value}
            </span>
            {data.unit && <span className="text-caption text-muted-foreground">{data.unit}</span>}
          </div>
          {data.delta && <div className={cn('truncate text-caption font-medium', statusTone)}>{data.delta}</div>}
        </div>

        {secondary.length > 0 && (
          <div className="flex w-[124px] shrink-0 flex-col justify-center gap-1.5">
            {secondary.slice(0, 2).map((metric, idx) => (
              <div key={idx} className="rounded-xl bg-secondary/55 px-2.5 py-1.5">
                <div className="truncate text-caption text-muted-foreground">{metric.label}</div>
                <div className={cn('truncate text-supporting font-semibold tabular-nums', metric.tone ? toneTextClass(metric.tone) : 'text-foreground')}>
                  {metric.value}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div data-widget-size="sm" className="flex h-full min-h-0 flex-col justify-between text-foreground">
      <div className="flex items-center justify-between gap-1">
        <span className="truncate text-caption font-medium text-muted-foreground">{title}</span>
        {canClick && (
          <button
            type="button"
            aria-label={`打开 ${title}`}
            onClick={handlePrimaryClick}
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-secondary/70 text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="my-auto flex items-baseline gap-1">
        <span className="text-metric font-semibold leading-none tabular-nums text-foreground">
          {data.value}
        </span>
        {data.unit && <span className="truncate text-caption text-muted-foreground">{data.unit}</span>}
      </div>
      {data.delta && <div className={cn('truncate text-caption', statusTone)}>{data.delta}</div>}
    </div>
  );
};

const ListWidgetContent: React.FC<{
  data: WidgetListData;
  size: WidgetSize;
  viewConfig?: WidgetViewConfig;
  customTitle?: string;
  onAction?: (appId: string, route: string) => void;
}> = ({ data, size, viewConfig, customTitle, onAction }) => {
  const heading = customTitle || data.heading;
  const totalCount = data.totalCount ?? data.items.length;

  // Small (1×1) or explicit metric view projection: summary count + top item hint
  if (size === 'sm' || viewConfig?.renderer === 'metric') {
    const firstItem = data.items[0];
    return (
      <div data-widget-size={size} className="flex h-full min-h-0 flex-col justify-between text-foreground">
        <div className="flex items-center justify-between gap-1">
          <span className="truncate text-caption font-semibold text-muted-foreground">{heading}</span>
          {data.primaryAction && onAction && (
            <button
              type="button"
              aria-label={`打开 ${heading}`}
              onClick={() => onAction(data.primaryAction!.appId, data.primaryAction!.route)}
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-secondary/70 text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="my-auto flex items-baseline gap-1.5">
          <span className="text-metric font-semibold leading-none tabular-nums text-foreground">
            {totalCount}
          </span>
          <span className="text-caption text-muted-foreground">项</span>
        </div>
        <div className="truncate text-caption text-muted-foreground">
          {firstItem ? firstItem.title : data.summary || data.emptyText}
        </div>
      </div>
    );
  }

  const defaultLimit = size === 'lg' ? 6 : 3;
  const maxItems = viewConfig?.maxItems ?? defaultLimit;
  const visibleItems = data.items.slice(0, maxItems);
  const showDetails = size === 'lg' || Boolean(viewConfig?.showDetails);

  return (
    <div data-widget-size={size} className="flex h-full min-h-0 flex-col text-foreground">
      <div className="mb-2 flex shrink-0 items-center justify-between gap-2">
        <span className="truncate text-caption font-semibold text-foreground/90">{heading}</span>
        <span className="shrink-0 rounded-full bg-secondary/80 px-2 py-0.5 text-caption tabular-nums text-muted-foreground">
          {totalCount}
        </span>
      </div>

      {visibleItems.length === 0 ? (
        <div className="my-auto py-3 text-center text-caption text-muted-foreground">
          {data.emptyText}
        </div>
      ) : (
        <ul className="min-h-0 flex-1 space-y-1.5 overflow-hidden">
          {visibleItems.map((item) => {
            const inner = (
              <>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-foreground">{item.title}</div>
                  {showDetails && (item.subtitle || item.meta) && (
                    <div className="truncate text-caption text-muted-foreground">
                      {[item.subtitle, item.meta].filter(Boolean).join(' · ')}
                    </div>
                  )}
                </div>
                {item.badge && (
                  <span
                    className={cn(
                      'shrink-0 rounded-md px-1.5 py-0.5 text-caption font-medium',
                      tonePillClass(item.tone)
                    )}
                  >
                    {item.badge}
                  </span>
                )}
              </>
            );

            return (
              <li key={item.id}>
                {item.action && onAction ? (
                  <button
                    type="button"
                    onClick={() => onAction(item.action!.appId, item.action!.route)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg bg-secondary/65 px-2.5 py-1.5 text-left text-caption text-foreground transition-colors hover:bg-secondary"
                  >
                    {inner}
                  </button>
                ) : (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-secondary/55 px-2.5 py-1.5 text-caption text-foreground">
                    {inner}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

const TimelineWidgetContent: React.FC<{
  data: WidgetTimelineData;
  size: WidgetSize;
  viewConfig?: WidgetViewConfig;
  customTitle?: string;
  onAction?: (appId: string, route: string) => void;
}> = ({ data, size, viewConfig, customTitle, onAction }) => {
  const heading = customTitle || data.heading;

  if (size === 'sm') {
    const activeEvent =
      data.events.find((e) => e.state === 'active') ?? data.events[0];
    const doneCount = data.events.filter((e) => e.state === 'done').length;
    return (
      <div data-widget-size="sm" className="flex h-full min-h-0 flex-col justify-between text-foreground">
        <div className="truncate text-caption font-semibold text-muted-foreground">{heading}</div>
        <div className="my-auto">
          <div className="text-metric font-semibold leading-none tabular-nums text-foreground">
            {doneCount}/{data.events.length}
          </div>
          <div className="mt-1 truncate text-caption text-info">
            {activeEvent ? activeEvent.title : '运行正常'}
          </div>
        </div>
        <div className="truncate text-caption text-muted-foreground">
          {activeEvent?.timeLabel ?? '已就绪'}
        </div>
      </div>
    );
  }

  const maxItems = viewConfig?.maxItems ?? (size === 'lg' ? 6 : 3);
  const events = data.events.slice(0, maxItems);

  return (
    <div data-widget-size={size} className="flex h-full min-h-0 flex-col text-foreground">
      <div className="mb-2 flex shrink-0 items-center justify-between gap-2">
        <span className="truncate text-caption font-semibold text-foreground/90">{heading}</span>
        {data.summary && (
          <span className="truncate text-caption text-muted-foreground">{data.summary}</span>
        )}
      </div>
      <ol className="min-h-0 flex-1 space-y-2 overflow-hidden">
        {events.map((ev) => {
          const row = (
            <div className="flex w-full items-start gap-2 text-caption">
              {ev.state === 'done' ? (
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
              ) : (
                <Circle
                  className={cn(
                    'mt-0.5 h-3.5 w-3.5 shrink-0',
                    ev.state === 'active' ? 'text-info' : 'text-muted-foreground'
                  )}
                  aria-hidden="true"
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-foreground">{ev.title}</span>
                  <span className="shrink-0 font-mono text-caption text-muted-foreground">
                    {ev.timeLabel}
                  </span>
                </div>
                {ev.detail && size === 'lg' && (
                  <div className="mt-0.5 truncate text-caption text-muted-foreground">
                    {ev.detail}
                  </div>
                )}
              </div>
            </div>
          );

          return (
            <li key={ev.id}>
              {ev.action && onAction ? (
                <button
                  type="button"
                  onClick={() => onAction(ev.action!.appId, ev.action!.route)}
                  className="w-full rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-secondary/60"
                >
                  {row}
                </button>
              ) : (
                row
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
};

const ProgressWidgetContent: React.FC<{
  data: WidgetProgressData;
  size: WidgetSize;
  viewConfig?: WidgetViewConfig;
  customTitle?: string;
  onAction?: (appId: string, route: string) => void;
}> = ({ data, size, viewConfig, customTitle, onAction }) => {
  const title = customTitle || data.subject || data.heading;
  const pct = Math.max(0, Math.min(100, Math.round(data.percent)));
  const barTone = toneBarClass(data.status);
  const canOpen = Boolean(data.action && onAction);
  const openAction = () => {
    if (data.action && onAction) onAction(data.action.appId, data.action.route);
  };

  // Small (1×1): Overall completion rate + slim bar + overdue indicator
  if (size === 'sm') {
    return (
      <div
        data-widget-size="sm"
        data-testid="progress-view-sm"
        className="flex h-full min-h-0 flex-col justify-between text-foreground"
      >
        <div className="flex items-center justify-between gap-1">
          <span className="inline-flex min-w-0 items-center gap-1 truncate text-caption font-semibold text-muted-foreground">
            <Layers className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">{title}</span>
          </span>
        </div>

        <div className="my-auto">
          <div className="flex items-baseline gap-1">
            <span className="text-metric font-semibold leading-none tabular-nums text-foreground">
              {pct}%
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-foreground/10">
            <div className={cn('h-full rounded-full', barTone)} style={{ width: `${pct}%` }} />
          </div>
        </div>

        <div className="flex items-center justify-between gap-1 text-caption">
          <span className="truncate text-muted-foreground">{data.stage || data.heading}</span>
          {data.overdueCount > 0 && (
            <span className="shrink-0 font-medium text-warning tabular-nums">
              {data.overdueCount} 逾期
            </span>
          )}
        </div>
      </div>
    );
  }

  // Medium (2×1): Progress bar + current stage + summary + action jump
  if (size === 'md') {
    return (
      <div
        data-widget-size="md"
        data-testid="progress-view-md"
        className="flex h-full min-h-0 flex-col justify-between text-foreground"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span className="truncate text-control font-semibold text-foreground">{title}</span>
            </div>
            {data.stage && (
              <div className="mt-0.5 truncate text-caption text-muted-foreground">
                当前阶段：{data.stage}
              </div>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="text-section-title font-semibold tabular-nums text-foreground">
              {pct}%
            </span>
            {canOpen && (
              <button
                type="button"
                aria-label={`进入 ${title}`}
                onClick={openAction}
                className="flex h-6 w-6 items-center justify-center rounded-full bg-secondary/75 text-foreground hover:bg-secondary"
              >
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-foreground/10">
          <div className={cn('h-full rounded-full', barTone)} style={{ width: `${pct}%` }} />
        </div>

        <div className="flex items-center justify-between gap-2 text-caption">
          <span className="truncate text-muted-foreground">{data.summary || data.heading}</span>
          {data.overdueCount > 0 ? (
            <span className="shrink-0 rounded-full bg-warning-soft px-2 py-0.5 font-medium text-warning tabular-nums">
              逾期 {data.overdueCount}
            </span>
          ) : (
            <span className="shrink-0 rounded-full bg-success-soft px-2 py-0.5 font-medium text-success">
              进度正常
            </span>
          )}
        </div>
      </div>
    );
  }

  // Large (2×2): Overall progress + discipline/subtask breakdown + milestones + overdue badge
  const showBreakdown = viewConfig?.showBreakdown !== false && data.breakdown.length > 0;
  const showMilestones = viewConfig?.showMilestones !== false && data.milestones.length > 0;

  return (
    <div
      data-widget-size="lg"
      data-testid="progress-view-lg"
      className="flex h-full min-h-0 flex-col gap-2.5 text-foreground"
    >
      <div className="flex shrink-0 items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Layers className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate text-control font-semibold text-foreground">{title}</span>
          </div>
          <div className="mt-0.5 flex items-center gap-2 text-caption text-muted-foreground">
            {data.stage && <span>阶段：{data.stage}</span>}
            {data.overdueCount > 0 && (
              <span className="font-medium text-warning tabular-nums">
                · 逾期 {data.overdueCount} 项
              </span>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="text-section-title font-semibold tabular-nums text-foreground">
            {pct}%
          </span>
          {canOpen && (
            <button
              type="button"
              aria-label={`进入 ${title}`}
              onClick={openAction}
              className="flex h-6 w-6 items-center justify-center rounded-full bg-secondary/75 text-foreground hover:bg-secondary"
            >
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="h-2 shrink-0 w-full overflow-hidden rounded-full bg-foreground/10">
        <div className={cn('h-full rounded-full', barTone)} style={{ width: `${pct}%` }} />
      </div>

      {showBreakdown && (
        <div className="space-y-1.5">
          <div className="text-caption font-medium text-muted-foreground">分项 / 专业进度</div>
          {data.breakdown.slice(0, showMilestones ? 3 : 5).map((item) => {
            const subPct = Math.max(0, Math.min(100, Math.round(item.percent)));
            return (
              <div key={item.id} className="space-y-0.5">
                <div className="flex items-center justify-between gap-2 text-caption">
                  <span className="truncate font-medium text-foreground">{item.label}</span>
                  <span className="shrink-0 font-mono tabular-nums text-muted-foreground">
                    {item.detail ? `${item.detail} · ${subPct}%` : `${subPct}%`}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-foreground/10">
                  <div
                    className={cn('h-full rounded-full', toneBarClass(item.status))}
                    style={{ width: `${subPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showMilestones && (
        <div className="mt-auto space-y-1 border-t border-border/60 pt-2">
          <div className="text-caption font-medium text-muted-foreground">关键里程碑</div>
          {data.milestones.slice(0, 3).map((ms) => (
            <div key={ms.id} className="flex items-center justify-between gap-2 text-caption">
              <span className="inline-flex min-w-0 items-center gap-1.5">
                {ms.done ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                ) : (
                  <Circle
                    className={cn(
                      'h-3.5 w-3.5 shrink-0',
                      ms.overdue ? 'text-danger' : 'text-muted-foreground'
                    )}
                    aria-hidden="true"
                  />
                )}
                <span className="truncate text-foreground">{ms.title}</span>
              </span>
              <span
                className={cn(
                  'shrink-0 font-mono tabular-nums',
                  ms.done ? 'text-success' : ms.overdue ? 'text-danger' : 'text-muted-foreground'
                )}
              >
                {ms.dateLabel}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const FileListWidgetContent: React.FC<{
  data: WidgetFileListData;
  size: WidgetSize;
  viewConfig?: WidgetViewConfig;
  customTitle?: string;
  onAction?: (appId: string, route: string) => void;
}> = ({ data, size, viewConfig, customTitle, onAction }) => {
  const heading = customTitle || data.heading;

  // Small (1×1) or metric projection: recently accessed count + quick open
  if (size === 'sm' || viewConfig?.renderer === 'metric') {
    const topFile = data.files[0];
    return (
      <div
        data-widget-size={size}
        data-testid="file-list-view-sm"
        className="flex h-full min-h-0 flex-col justify-between text-foreground"
      >
        <div className="flex items-center justify-between gap-1">
          <span className="inline-flex items-center gap-1 truncate text-caption font-semibold text-muted-foreground">
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">{heading}</span>
          </span>
          {data.primaryAction && onAction && (
            <button
              type="button"
              aria-label={`打开 ${heading}`}
              onClick={() => onAction(data.primaryAction!.appId, data.primaryAction!.route)}
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-secondary/70 text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="my-auto flex items-baseline gap-1.5">
          <span className="text-metric font-semibold leading-none tabular-nums text-foreground">
            {data.totalCount}
          </span>
          <span className="text-caption text-muted-foreground">份文件</span>
        </div>
        <div className="truncate text-caption text-muted-foreground">
          {topFile ? topFile.name : data.summary || data.emptyText}
        </div>
      </div>
    );
  }

  const maxItems = viewConfig?.maxItems ?? (size === 'lg' ? 6 : 3);
  const visibleFiles = data.files.slice(0, maxItems);
  const showOwner = size === 'lg' && viewConfig?.showOwner !== false;
  const showModified = size === 'lg' && viewConfig?.showModifiedTime !== false;
  const showLocation = viewConfig?.showLocation !== false;

  return (
    <div
      data-widget-size={size}
      data-testid={`file-list-view-${size}`}
      className="flex h-full min-h-0 flex-col text-foreground"
    >
      <div className="mb-2 flex shrink-0 items-center justify-between gap-2">
        <span className="inline-flex min-w-0 items-center gap-1.5 text-caption font-semibold text-foreground/90">
          <FolderOpen className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span className="truncate">{heading}</span>
        </span>
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="rounded-full bg-secondary/80 px-2 py-0.5 text-caption tabular-nums text-muted-foreground">
            {data.totalCount}
          </span>
          {data.primaryAction && onAction && (
            <button
              type="button"
              aria-label={`查看全部 ${heading}`}
              onClick={() => onAction(data.primaryAction!.appId, data.primaryAction!.route)}
              className="flex h-5 w-5 items-center justify-center rounded-full bg-secondary/75 text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {visibleFiles.length === 0 ? (
        <div className="my-auto py-3 text-center text-caption text-muted-foreground">
          {data.emptyText}
        </div>
      ) : (
        <ul className="min-h-0 flex-1 space-y-1.5 overflow-hidden">
          {visibleFiles.map((file) => {
            const metaParts = [
              showLocation ? file.locationLabel : undefined,
              showOwner ? file.ownerLabel : undefined,
              showModified ? file.modifiedLabel || file.sizeLabel : undefined,
            ].filter(Boolean);
            const extLabel = file.extension
              ? file.extension.replace(/^\./, '').toUpperCase().slice(0, 4)
              : 'DOC';

            const rowContent = (
              <>
                <span className="flex h-6 w-8 shrink-0 items-center justify-center rounded-md bg-primary/12 font-mono text-caption font-semibold text-primary">
                  {extLabel}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-foreground">{file.name}</div>
                  {size === 'lg' && metaParts.length > 0 && (
                    <div className="truncate text-caption text-muted-foreground">
                      {metaParts.join(' · ')}
                    </div>
                  )}
                </div>
                {size === 'md' && file.locationLabel && (
                  <span className="max-w-[84px] shrink-0 truncate rounded-md bg-secondary px-1.5 py-0.5 text-caption text-muted-foreground">
                    {file.locationLabel}
                  </span>
                )}
              </>
            );

            return (
              <li key={file.id}>
                {file.action && onAction ? (
                  <button
                    type="button"
                    onClick={() => onAction(file.action!.appId, file.action!.route)}
                    className="flex w-full items-center gap-2 rounded-lg bg-secondary/65 px-2 py-1.5 text-left text-caption text-foreground transition-colors hover:bg-secondary"
                  >
                    {rowContent}
                  </button>
                ) : (
                  <div className="flex items-center gap-2 rounded-lg bg-secondary/55 px-2 py-1.5 text-caption text-foreground">
                    {rowContent}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

const ChartWidgetContent: React.FC<{
  data: WidgetChartData;
  size: WidgetSize;
  customTitle?: string;
  onAction?: (appId: string, route: string) => void;
}> = ({ data, size, customTitle, onAction }) => {
  const title = customTitle || data.heading;
  const values = data.points.map((p) => p.value);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const range = maxVal - minVal || 1;
  const svgW = size === 'sm' ? 120 : 220;
  const svgH = size === 'lg' ? 132 : 54;
  const padY = 6;
  const usableH = svgH - padY * 2;

  const polylinePoints = data.points
    .map((pt, idx) => {
      const x = (idx / Math.max(1, data.points.length - 1)) * svgW;
      const y = padY + usableH - ((pt.value - minVal) / range) * usableH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const chartSvg = (
    <svg
      viewBox={`0 0 ${svgW} ${svgH}`}
      className="h-full w-full overflow-visible text-primary"
      role="img"
      aria-label={`${title} 趋势图`}
    >
      {data.chartType === 'bar' ? (
        data.points.map((pt, idx) => {
          const slotW = svgW / data.points.length;
          const barW = Math.max(4, slotW * 0.6);
          const barH = Math.max(4, ((pt.value - minVal) / range) * usableH);
          const x = idx * slotW + (slotW - barW) / 2;
          const y = svgH - padY - barH;
          return (
            <rect
              key={idx}
              x={x}
              y={y}
              width={barW}
              height={barH}
              rx={3}
              fill="currentColor"
              opacity={idx === data.points.length - 1 ? 1 : 0.45}
            />
          );
        })
      ) : (
        <polyline
          fill="none"
          stroke="currentColor"
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polylinePoints}
        />
      )}
    </svg>
  );

  return (
    <div data-widget-size={size} className="flex h-full min-h-0 flex-col justify-between text-foreground">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex min-w-0 items-center gap-1 text-caption font-semibold text-muted-foreground">
          <TrendingUp className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span className="truncate">{title}</span>
        </span>
        {data.action && onAction && (
          <button
            type="button"
            aria-label={`查看 ${title}`}
            onClick={() => onAction(data.action!.appId, data.action!.route)}
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-secondary/70 text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className={cn('flex gap-3', size === 'md' ? 'items-end justify-between' : 'flex-col')}>
        <div>
          <div className="flex items-baseline gap-1">
            <span className="text-metric font-semibold leading-none tabular-nums text-foreground">
              {data.value}
            </span>
            {data.unit && <span className="text-caption text-muted-foreground">{data.unit}</span>}
          </div>
          {data.delta && (
            <div className={cn('mt-1 text-caption font-medium', toneTextClass(data.status))}>
              {data.delta}
            </div>
          )}
        </div>

        <div className={cn(size === 'lg' ? 'h-[140px] w-full' : size === 'md' ? 'h-[60px] w-[156px]' : 'h-[44px] w-full')}>
          {chartSvg}
        </div>
      </div>

      {size === 'lg' && (
        <div className="flex items-center justify-between text-caption text-muted-foreground">
          <span>{data.points[0]?.label}</span>
          <span>{data.points[data.points.length - 1]?.label}</span>
        </div>
      )}
    </div>
  );
};

const ActivityWidgetContent: React.FC<{
  data: WidgetActivityData;
  size: WidgetSize;
  viewConfig?: WidgetViewConfig;
  customTitle?: string;
  onAction?: (appId: string, route: string) => void;
}> = ({ data, size, viewConfig, customTitle, onAction }) => {
  const heading = customTitle || data.heading;
  const totalCount = data.totalCount ?? data.items.length;

  if (size === 'sm') {
    const latest = data.items[0];
    return (
      <div data-widget-size="sm" className="flex h-full min-h-0 flex-col justify-between text-foreground">
        <span className="inline-flex items-center gap-1 truncate text-caption font-semibold text-muted-foreground">
          <Activity className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span className="truncate">{heading}</span>
        </span>
        <div className="my-auto text-metric font-semibold leading-none tabular-nums text-foreground">
          {totalCount}
        </div>
        <div className="truncate text-caption text-muted-foreground">
          {latest ? `${latest.actor} · ${latest.title}` : data.emptyText}
        </div>
      </div>
    );
  }

  const maxItems = viewConfig?.maxItems ?? (size === 'lg' ? 6 : 3);
  const items = data.items.slice(0, maxItems);

  return (
    <div data-widget-size={size} className="flex h-full min-h-0 flex-col text-foreground">
      <div className="mb-2 flex shrink-0 items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 truncate text-caption font-semibold text-foreground/90">
          <Activity className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span className="truncate">{heading}</span>
        </span>
        <span className="rounded-full bg-secondary/80 px-2 py-0.5 text-caption tabular-nums text-muted-foreground">
          {totalCount}
        </span>
      </div>

      {items.length === 0 ? (
        <div className="my-auto text-center text-caption text-muted-foreground">{data.emptyText}</div>
      ) : (
        <ul className="min-h-0 flex-1 space-y-1.5 overflow-hidden">
          {items.map((entry) => {
            const inner = (
              <>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="shrink-0 font-semibold text-foreground">{entry.actor}</span>
                    <span className="truncate text-foreground/90">{entry.title}</span>
                  </div>
                  {size === 'lg' && entry.detail && (
                    <div className="truncate text-caption text-muted-foreground">{entry.detail}</div>
                  )}
                </div>
                <span className="shrink-0 font-mono text-caption text-muted-foreground">
                  {entry.timeLabel}
                </span>
              </>
            );
            return (
              <li key={entry.id}>
                {entry.action && onAction ? (
                  <button
                    type="button"
                    onClick={() => onAction(entry.action!.appId, entry.action!.route)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg bg-secondary/60 px-2.5 py-1.5 text-left text-caption hover:bg-secondary"
                  >
                    {inner}
                  </button>
                ) : (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-secondary/50 px-2.5 py-1.5 text-caption">
                    {inner}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

const QuickActionsWidgetContent: React.FC<{
  data: WidgetQuickActionsData;
  size: WidgetSize;
  customTitle?: string;
  onAction?: (appId: string, route: string) => void;
}> = ({ data, size, customTitle, onAction }) => {
  const heading = customTitle || data.heading;
  const maxItems = size === 'sm' ? 2 : size === 'md' ? 4 : 6;
  const actions = data.actions.slice(0, maxItems);

  return (
    <div data-widget-size={size} className="flex h-full min-h-0 flex-col text-foreground">
      <div className="mb-2 flex shrink-0 items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 truncate text-caption font-semibold text-foreground/90">
          <Zap className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span className="truncate">{heading}</span>
        </span>
      </div>
      <div
        className={cn(
          'grid min-h-0 flex-1 gap-1.5',
          size === 'sm' ? 'grid-cols-1' : 'grid-cols-2'
        )}
      >
        {actions.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onAction?.(item.action.appId, item.action.route)}
            className="flex flex-col justify-between rounded-xl bg-secondary/65 p-2 text-left text-caption transition-colors hover:bg-secondary"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="truncate font-semibold text-foreground">{item.label}</span>
              <FileText className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
            </div>
            {size === 'lg' && item.description && (
              <span className="mt-1 line-clamp-2 text-caption text-muted-foreground">
                {item.description}
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
};

export const WidgetInvalidFallback: React.FC<{ error: string }> = ({ error }) => (
  <div
    role="alert"
    data-testid="widget-invalid-fallback"
    className="flex items-start gap-2 rounded-xl bg-danger-soft p-2.5 text-caption text-danger"
  >
    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
    <div className="min-w-0">
      <div className="font-semibold">数据格式异常（已隔离）</div>
      <div className="mt-0.5 truncate text-caption opacity-80">{error}</div>
    </div>
  </div>
);

export const StandardWidgetRenderer: React.FC<StandardWidgetRendererProps> = ({
  data,
  size = 'md',
  viewConfig,
  customTitle,
  onAction,
}) => {
  switch (data.kind) {
    case 'metric':
      return (
        <MetricWidgetContent
          data={data}
          size={size}
          customTitle={customTitle}
          onAction={onAction}
        />
      );
    case 'list':
      return (
        <ListWidgetContent
          data={data}
          size={size}
          viewConfig={viewConfig}
          customTitle={customTitle}
          onAction={onAction}
        />
      );
    case 'timeline':
      return (
        <TimelineWidgetContent
          data={data}
          size={size}
          viewConfig={viewConfig}
          customTitle={customTitle}
          onAction={onAction}
        />
      );
    case 'progress':
      return (
        <ProgressWidgetContent
          data={data}
          size={size}
          viewConfig={viewConfig}
          customTitle={customTitle}
          onAction={onAction}
        />
      );
    case 'file-list':
      return (
        <FileListWidgetContent
          data={data}
          size={size}
          viewConfig={viewConfig}
          customTitle={customTitle}
          onAction={onAction}
        />
      );
    case 'chart':
      return (
        <ChartWidgetContent
          data={data}
          size={size}
          customTitle={customTitle}
          onAction={onAction}
        />
      );
    case 'activity':
      return (
        <ActivityWidgetContent
          data={data}
          size={size}
          viewConfig={viewConfig}
          customTitle={customTitle}
          onAction={onAction}
        />
      );
    case 'quick-actions':
      return (
        <QuickActionsWidgetContent
          data={data}
          size={size}
          customTitle={customTitle}
          onAction={onAction}
        />
      );
  }
};
