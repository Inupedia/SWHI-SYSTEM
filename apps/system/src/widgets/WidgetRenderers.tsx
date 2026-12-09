import React, { useEffect, useState } from 'react';
import { AlertTriangle, Calendar as CalendarIcon, CheckCircle2, Circle, Clock } from '@swhi/system-ui/icons';
import { validateWidgetData } from './widget-registry';

export const ClockWidgetView: React.FC<{ timezone: string }> = ({ timezone }) => {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const hm = now.toLocaleTimeString('zh-CN', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const sec = now.toLocaleTimeString('zh-CN', {
    timeZone: timezone,
    second: '2-digit',
  });
  const dateText = now.toLocaleDateString('zh-CN', {
    timeZone: timezone,
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });

  return (
    <div className="flex flex-col justify-between text-foreground">
      <div className="flex items-center justify-between gap-1 text-caption font-medium text-muted-foreground">
        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          时钟
        </span>
        <span className="truncate font-mono text-caption opacity-80">{timezone}</span>
      </div>
      <div className="mt-2 flex items-baseline gap-1.5">
        <span className="text-display font-light tabular-nums text-foreground">{hm}</span>
        <span className="font-mono text-caption text-muted-foreground tabular-nums">:{sec.replace(/\D/g, '').padStart(2, '0')}</span>
      </div>
      <div className="mt-1 text-caption text-muted-foreground">{dateText}</div>
    </div>
  );
};

export const CalendarWidgetView: React.FC<{ timezone: string }> = ({ timezone }) => {
  const now = new Date();
  const year = Number(
    now.toLocaleDateString('en-CA', { timeZone: timezone, year: 'numeric' })
  );
  const monthIdx =
    Number(now.toLocaleDateString('en-CA', { timeZone: timezone, month: 'numeric' })) - 1;
  const today = Number(now.toLocaleDateString('en-CA', { timeZone: timezone, day: 'numeric' }));

  const firstDayOfWeek = new Date(year, monthIdx, 1).getDay();
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const monthLabel = now.toLocaleDateString('zh-CN', {
    timeZone: timezone,
    year: 'numeric',
    month: 'long',
  });

  const cells: Array<number | null> = [];
  for (let i = 0; i < firstDayOfWeek; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  return (
    <div className="text-foreground">
      <div className="mb-2 flex items-center justify-between text-caption font-semibold">
        <span className="inline-flex items-center gap-1.5 text-primary">
          <CalendarIcon className="h-3.5 w-3.5" aria-hidden="true" />
          {monthLabel}
        </span>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center text-caption text-muted-foreground">
        {['日', '一', '二', '三', '四', '五', '六'].map((d) => (
          <div key={d} className="py-0.5">
            {d}
          </div>
        ))}
      </div>
      <div className="mt-0.5 grid grid-cols-7 gap-0.5 text-center text-caption tabular-nums">
        {cells.map((day, idx) => (
          <div
            key={idx}
            className={`flex h-5 items-center justify-center rounded-full ${
              day === today
                ? 'bg-primary font-semibold text-primary-foreground'
                : day
                  ? 'text-foreground/90'
                  : ''
            }`}
          >
            {day ?? ''}
          </div>
        ))}
      </div>
    </div>
  );
};

export const StandardDataWidgetView: React.FC<{
  rawData: unknown;
  onAction?: (appId: string, route: string) => void;
}> = ({ rawData, onAction }) => {
  const checked = validateWidgetData(rawData);
  if (!checked.ok) {
    return (
      <div
        role="alert"
        data-testid="widget-invalid-fallback"
        className="flex items-start gap-2 rounded-xl bg-danger-soft p-2.5 text-caption text-danger"
      >
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
        <div>
          <div className="font-semibold">数据格式异常（已隔离）</div>
          <div className="mt-0.5 text-caption opacity-80">{checked.error}</div>
        </div>
      </div>
    );
  }

  const data = checked.data;

  if (data.kind === 'metric') {
    const statusTone =
      data.status === 'positive'
        ? 'text-success'
        : data.status === 'warning'
          ? 'text-warning'
          : data.status === 'danger'
            ? 'text-danger'
            : 'text-info';
    return (
      <div className="text-foreground">
        <div className="text-caption font-medium text-muted-foreground">{data.headline}</div>
        <div className="mt-2 flex items-baseline gap-1.5">
          <span className="text-metric font-semibold tabular-nums text-foreground">
            {data.value}
          </span>
          {data.unit && <span className="text-caption text-muted-foreground">{data.unit}</span>}
        </div>
        {data.delta && <div className={`mt-1 text-caption ${statusTone}`}>{data.delta}</div>}
      </div>
    );
  }

  if (data.kind === 'list') {
    return (
      <div className="text-foreground">
        <div className="mb-2 text-caption font-semibold text-foreground/90">{data.heading}</div>
        {data.items.length === 0 ? (
          <div className="py-3 text-center text-caption text-muted-foreground">{data.emptyText}</div>
        ) : (
          <ul className="space-y-1.5">
            {data.items.map((item) => (
              <li key={item.id}>
                {item.action && onAction ? (
                  <button
                    type="button"
                    onClick={() => onAction(item.action!.appId, item.action!.route)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg bg-secondary/70 px-2.5 py-1.5 text-left text-caption text-foreground hover:bg-secondary"
                  >
                    <span className="truncate font-medium">{item.title}</span>
                    {item.badge && (
                      <span className="shrink-0 rounded bg-primary/20 px-1.5 py-0.5 text-caption text-primary">
                        {item.badge}
                      </span>
                    )}
                  </button>
                ) : (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-secondary/60 px-2.5 py-1.5 text-caption text-foreground">
                    <div className="min-w-0">
                      <div className="truncate font-medium">{item.title}</div>
                      {item.subtitle && (
                        <div className="truncate text-caption text-muted-foreground">{item.subtitle}</div>
                      )}
                    </div>
                    {item.badge && (
                      <span className="shrink-0 rounded bg-primary/20 px-1.5 py-0.5 text-caption text-primary">
                        {item.badge}
                      </span>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  // Timeline renderer
  return (
    <div className="text-foreground">
      <div className="mb-2 text-caption font-semibold text-foreground/90">{data.heading}</div>
      <ol className="space-y-2">
        {data.events.map((ev) => (
          <li key={ev.id} className="flex items-start gap-2 text-caption">
            {ev.state === 'done' ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
            ) : (
              <Circle
                className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                  ev.state === 'active' ? 'text-info' : 'text-muted-foreground'
                }`}
              />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-medium text-foreground">{ev.title}</span>
                <span className="shrink-0 font-mono text-caption text-muted-foreground">{ev.timeLabel}</span>
              </div>
              {ev.detail && <div className="truncate text-caption text-muted-foreground">{ev.detail}</div>}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
};
