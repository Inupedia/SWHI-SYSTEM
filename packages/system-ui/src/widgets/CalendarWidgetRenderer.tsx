import * as React from 'react';
import { ArrowUpRight, Calendar as CalendarIcon } from 'lucide-react';
import type { WidgetSize } from '@swhi/system-contracts';
import { cn } from '../lib/cn';

export interface CalendarWidgetTodoItem {
  id: string;
  title: string;
  dueAt: string | null;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  sourceLabel?: string;
  deepLink?: {
    appId: string;
    route: string;
  };
}

export interface CalendarWidgetRendererProps {
  timezone: string;
  size?: WidgetSize;
  todos?: readonly CalendarWidgetTodoItem[];
  onAction?: (appId: string, route: string) => void;
}

function getIsoWeekNumber(year: number, monthIdx: number, day: number): number {
  const date = new Date(Date.UTC(year, monthIdx, day));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  return Math.ceil(((date.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
}

function formatDateKey(year: number, monthIdx: number, day: number): string {
  return `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function toTimezoneDayKey(iso: string, timezone: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('en-CA', { timeZone: timezone });
}

function hasUrgentOrOverdue(
  items: readonly CalendarWidgetTodoItem[],
  dayKey: string,
  todayKey: string
): boolean {
  if (dayKey < todayKey) return true;
  return items.some((item) => item.priority === 'urgent' || item.priority === 'high');
}

export const CalendarWidgetRenderer: React.FC<CalendarWidgetRendererProps> = ({
  timezone,
  size = 'sm',
  todos = [],
  onAction,
}) => {
  const now = new Date();
  const year = Number(now.toLocaleDateString('en-CA', { timeZone: timezone, year: 'numeric' }));
  const monthIdx =
    Number(now.toLocaleDateString('en-CA', { timeZone: timezone, month: 'numeric' })) - 1;
  const today = Number(now.toLocaleDateString('en-CA', { timeZone: timezone, day: 'numeric' }));
  const todayKey = formatDateKey(year, monthIdx, today);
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

  const [selectedDayKey, setSelectedDayKey] = React.useState<string>(todayKey);

  const { todosByDay, overdueTodos } = React.useMemo(() => {
    const byDay = new Map<string, CalendarWidgetTodoItem[]>();
    const overdue: CalendarWidgetTodoItem[] = [];
    for (const todo of todos) {
      if (!todo.dueAt) continue;
      const key = toTimezoneDayKey(todo.dueAt, timezone);
      if (!key) continue;
      const bucket = byDay.get(key) ?? [];
      bucket.push(todo);
      byDay.set(key, bucket);
      if (key < todayKey) overdue.push(todo);
    }
    return { todosByDay: byDay, overdueTodos: overdue };
  }, [timezone, todayKey, todos]);

  const todayTodos = todosByDay.get(todayKey) ?? [];
  const activeDayKey = selectedDayKey;
  const activeDayTodos = todosByDay.get(activeDayKey) ?? [];

  const openTodo = (todo: CalendarWidgetTodoItem | undefined) => {
    if (todo?.deepLink && onAction) {
      onAction(todo.deepLink.appId, todo.deepLink.route);
    }
  };

  // Small (1×1): Crisp current date focal card + today/overdue todo badge
  if (size === 'sm') {
    const smFeatured = todayTodos[0] ?? overdueTodos[0];
    const smTodoLabel =
      todayTodos.length > 0
        ? `今日 ${todayTodos.length} 项待办`
        : overdueTodos.length > 0
          ? `${overdueTodos.length} 项逾期`
          : null;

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

        <div className="flex items-center justify-between gap-1 text-caption text-muted-foreground">
          {smTodoLabel && smFeatured?.deepLink && onAction ? (
            <button
              type="button"
              data-ui-surface="custom-trigger"
              data-testid="calendar-sm-todo-chip"
              onClick={() => openTodo(smFeatured)}
              className={cn(
                'inline-flex max-w-full items-center gap-1 truncate rounded-md px-1.5 py-0.5 font-medium transition-colors',
                overdueTodos.length > 0 && todayTodos.length === 0
                  ? 'bg-danger-soft text-danger hover:bg-danger/15'
                  : 'bg-primary/12 text-primary hover:bg-primary/20'
              )}
            >
              <span className="truncate tabular-nums">{smTodoLabel}</span>
              <ArrowUpRight className="size-3 shrink-0" aria-hidden="true" />
            </button>
          ) : (
            <>
              <span>{year} 年</span>
              <span className="rounded-md bg-secondary/75 px-1.5 py-0.5 tabular-nums">
                第 {weekNumber} 周
              </span>
            </>
          )}
        </div>
      </div>
    );
  }

  // Medium (2×1): This week overview (today card on left + 7-day week strip with todo dots)
  if (size === 'md') {
    const weekStart = new Date(year, monthIdx, today - todayDow);
    const weekDays = Array.from({ length: 7 }, (_, offset) => {
      const d = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + offset);
      const dayKey = formatDateKey(d.getFullYear(), d.getMonth(), d.getDate());
      const dayTodos = todosByDay.get(dayKey) ?? [];
      return {
        key: dayKey,
        label: ['日', '一', '二', '三', '四', '五', '六'][offset]!,
        day: d.getDate(),
        isToday: dayKey === todayKey,
        isSelected: dayKey === activeDayKey,
        isWeekend: offset === 0 || offset === 6,
        todoCount: dayTodos.length,
        urgent: dayTodos.length > 0 && hasUrgentOrOverdue(dayTodos, dayKey, todayKey),
      };
    });
    const remainingDays = Math.max(0, daysInMonth - today);
    const activeLeadTodo = activeDayTodos[0];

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
          <div className="truncate text-caption text-muted-foreground">
            {todayTodos.length > 0 ? `今日 ${todayTodos.length} 项待办` : monthShort}
          </div>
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
            {weekDays.map((entry) => (
              <button
                key={entry.key}
                type="button"
                data-ui-surface="custom-trigger"
                data-calendar-day={entry.key}
                data-has-todos={entry.todoCount > 0 ? 'true' : undefined}
                onClick={() => setSelectedDayKey(entry.key)}
                className="flex flex-col items-center gap-0.5 rounded-lg py-0.5 transition-colors hover:bg-secondary/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="text-caption text-muted-foreground">{entry.label}</span>
                <span
                  className={cn(
                    'flex h-6 w-6 items-center justify-center rounded-full text-caption tabular-nums',
                    entry.isToday
                      ? 'bg-primary font-semibold text-primary-foreground'
                      : entry.isSelected
                        ? 'bg-primary/18 font-semibold text-primary ring-1 ring-primary/40'
                        : entry.isWeekend
                          ? 'text-muted-foreground'
                          : 'bg-secondary/60 text-foreground'
                  )}
                >
                  {entry.day}
                </span>
                <span
                  aria-hidden="true"
                  className={cn(
                    'h-1 w-1 rounded-full',
                    entry.todoCount === 0
                      ? 'bg-transparent'
                      : entry.urgent
                        ? 'bg-danger'
                        : 'bg-primary'
                  )}
                />
              </button>
            ))}
          </div>

          {activeLeadTodo ? (
            <button
              type="button"
              data-ui-surface="custom-trigger"
              data-testid="calendar-md-agenda-item"
              onClick={() => openTodo(activeLeadTodo)}
              disabled={!activeLeadTodo.deepLink || !onAction}
              className="flex min-w-0 items-center justify-between gap-1.5 rounded-lg bg-secondary/55 px-2 py-1 text-left text-caption transition-colors hover:bg-secondary disabled:cursor-default"
            >
              <span className="truncate font-medium text-foreground">
                {activeLeadTodo.title}
              </span>
              <span className="inline-flex shrink-0 items-center gap-0.5 tabular-nums text-primary">
                {activeDayTodos.length > 1 ? `+${activeDayTodos.length - 1}` : null}
                {activeLeadTodo.deepLink && onAction ? (
                  <ArrowUpRight className="size-3" aria-hidden="true" />
                ) : null}
              </span>
            </button>
          ) : (
            <div className="flex items-center justify-between text-caption text-muted-foreground">
              <span>今日 · {monthYearLabel}</span>
              <span className="tabular-nums">本月余 {remainingDays} 天</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Large (2×2): Spacious full month grid with todo markers + interactive selected-day agenda footer
  const firstDayOfWeek = new Date(year, monthIdx, 1).getDay();
  const cells: Array<number | null> = [];
  for (let i = 0; i < firstDayOfWeek; i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) cells.push(d);

  const selectedDayParts = activeDayKey.split('-');
  const selectedDayNum = Number(selectedDayParts[2] ?? today);
  const selectedDayPrefix =
    activeDayKey === todayKey ? '今日' : `${Number(selectedDayParts[1] ?? monthIdx + 1)}月${selectedDayNum}日`;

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
            <div key={d} className="py-0.5">
              {d}
            </div>
          ))}
        </div>
        <div className="mt-0.5 grid grid-cols-7 gap-0.5 text-center text-supporting tabular-nums">
          {cells.map((day, idx) => {
            if (!day) return <div key={idx} className="h-7" />;
            const dayKey = formatDateKey(year, monthIdx, day);
            const dayTodos = todosByDay.get(dayKey) ?? [];
            const isWeekend = idx % 7 === 0 || idx % 7 === 6;
            const isTodayCell = dayKey === todayKey;
            const isSelectedCell = dayKey === activeDayKey;
            const isUrgent = dayTodos.length > 0 && hasUrgentOrOverdue(dayTodos, dayKey, todayKey);
            return (
              <button
                key={dayKey}
                type="button"
                data-ui-surface="custom-trigger"
                data-calendar-day={dayKey}
                data-has-todos={dayTodos.length > 0 ? 'true' : undefined}
                onClick={() => setSelectedDayKey(dayKey)}
                className={cn(
                  'mx-auto flex h-7 w-7 flex-col items-center justify-center rounded-full leading-none transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                  isTodayCell
                    ? 'bg-primary font-semibold text-primary-foreground shadow-sm'
                    : isSelectedCell
                      ? 'bg-primary/18 font-semibold text-primary ring-1 ring-primary/40'
                      : isWeekend
                        ? 'text-muted-foreground hover:bg-secondary/60'
                        : 'text-foreground/90 hover:bg-secondary/60'
                )}
              >
                <span>{day}</span>
                {dayTodos.length > 0 ? (
                  <span
                    aria-hidden="true"
                    className={cn(
                      'mt-0.5 h-1 w-1 rounded-full',
                      isTodayCell
                        ? 'bg-primary-foreground'
                        : isUrgent
                          ? 'bg-danger'
                          : 'bg-primary'
                    )}
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {activeDayTodos.length > 0 ? (
        <div
          data-testid="calendar-lg-agenda"
          className="space-y-1 rounded-xl bg-secondary/55 px-2.5 py-1.5 text-caption"
        >
          {activeDayTodos.slice(0, 2).map((todo) => (
            <button
              key={todo.id}
              type="button"
              data-ui-surface="custom-trigger"
              onClick={() => openTodo(todo)}
              disabled={!todo.deepLink || !onAction}
              className="flex w-full min-w-0 items-center justify-between gap-2 rounded-md px-1 py-0.5 text-left transition-colors hover:bg-background/60 disabled:cursor-default"
            >
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={cn(
                    'size-1.5 shrink-0 rounded-full',
                    todo.priority === 'urgent' || activeDayKey < todayKey
                      ? 'bg-danger'
                      : todo.priority === 'high'
                        ? 'bg-warning'
                        : 'bg-primary'
                  )}
                />
                <span className="truncate font-medium text-foreground">{todo.title}</span>
              </span>
              {todo.deepLink && onAction ? (
                <ArrowUpRight className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
              ) : null}
            </button>
          ))}
          {activeDayTodos.length > 2 ? (
            <div className="px-1 text-right text-caption tabular-nums text-muted-foreground">
              {selectedDayPrefix}共 {activeDayTodos.length} 项待办
            </div>
          ) : null}
        </div>
      ) : (
        <div className="flex items-center justify-between rounded-xl bg-secondary/55 px-3 py-2 text-caption">
          <span className="font-medium text-foreground">
            {activeDayKey === todayKey
              ? `今日 ${monthShort}${today}日 · ${weekdayLong}`
              : `${selectedDayPrefix} · 暂无截止待办`}
          </span>
          <span className="tabular-nums text-muted-foreground">
            {today}/{daysInMonth}
          </span>
        </div>
      )}
    </div>
  );
};
