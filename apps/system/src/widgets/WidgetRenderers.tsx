import React, { useEffect, useState } from 'react';
import { AlertTriangle, Calendar as CalendarIcon, CheckCircle2, Circle, Clock } from 'lucide-react';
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
    <div className="flex flex-col justify-between">
      <div className="flex items-center justify-between text-[11px] font-medium text-white/70">
        <span className="inline-flex items-center gap-1">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          系统时钟
        </span>
        <span className="font-mono text-[10px] opacity-75">{timezone}</span>
      </div>
      <div className="mt-2 flex items-baseline gap-1.5">
        <span className="text-4xl font-light tracking-tight tabular-nums text-white">{hm}</span>
        <span className="text-xs font-mono text-white/60 tabular-nums">:{sec.replace(/\D/g, '').padStart(2, '0')}</span>
      </div>
      <div className="mt-1 text-xs text-white/75">{dateText}</div>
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
    <div>
      <div className="mb-2 flex items-center justify-between text-xs font-semibold text-white">
        <span className="inline-flex items-center gap-1.5 text-rose-300">
          <CalendarIcon className="h-3.5 w-3.5" aria-hidden="true" />
          {monthLabel}
        </span>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] text-white/55">
        {['日', '一', '二', '三', '四', '五', '六'].map((d) => (
          <div key={d} className="py-0.5">
            {d}
          </div>
        ))}
      </div>
      <div className="mt-0.5 grid grid-cols-7 gap-0.5 text-center text-[11px] tabular-nums">
        {cells.map((day, idx) => (
          <div
            key={idx}
            className={`flex h-5 items-center justify-center rounded-full ${
              day === today
                ? 'bg-rose-500 font-semibold text-white'
                : day
                  ? 'text-white/85'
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
        className="flex items-start gap-2 rounded-xl bg-red-500/15 p-2.5 text-xs text-red-100"
      >
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-300" />
        <div>
          <div className="font-semibold">数据格式异常（已隔离）</div>
          <div className="mt-0.5 text-[11px] opacity-80">{checked.error}</div>
        </div>
      </div>
    );
  }

  const data = checked.data;

  if (data.kind === 'metric') {
    const statusTone =
      data.status === 'positive'
        ? 'text-emerald-300'
        : data.status === 'warning'
          ? 'text-amber-300'
          : data.status === 'danger'
            ? 'text-rose-300'
            : 'text-sky-300';
    return (
      <div>
        <div className="text-[11px] font-medium text-white/70">{data.headline}</div>
        <div className="mt-2 flex items-baseline gap-1.5">
          <span className="text-3xl font-semibold tracking-tight text-white tabular-nums">
            {data.value}
          </span>
          {data.unit && <span className="text-xs text-white/70">{data.unit}</span>}
        </div>
        {data.delta && <div className={`mt-1 text-xs ${statusTone}`}>{data.delta}</div>}
      </div>
    );
  }

  if (data.kind === 'list') {
    return (
      <div>
        <div className="mb-2 text-xs font-semibold text-white/85">{data.heading}</div>
        {data.items.length === 0 ? (
          <div className="py-3 text-center text-xs text-white/55">{data.emptyText}</div>
        ) : (
          <ul className="space-y-1.5">
            {data.items.map((item) => (
              <li key={item.id}>
                {item.action && onAction ? (
                  <button
                    type="button"
                    onClick={() => onAction(item.action!.appId, item.action!.route)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg bg-white/10 px-2.5 py-1.5 text-left text-xs text-white hover:bg-white/20"
                  >
                    <span className="truncate font-medium">{item.title}</span>
                    {item.badge && (
                      <span className="shrink-0 rounded bg-white/15 px-1.5 py-0.5 text-[10px]">
                        {item.badge}
                      </span>
                    )}
                  </button>
                ) : (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-white/8 px-2.5 py-1.5 text-xs text-white">
                    <div className="min-w-0">
                      <div className="truncate font-medium">{item.title}</div>
                      {item.subtitle && (
                        <div className="truncate text-[11px] text-white/65">{item.subtitle}</div>
                      )}
                    </div>
                    {item.badge && (
                      <span className="shrink-0 rounded bg-white/15 px-1.5 py-0.5 text-[10px]">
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
    <div>
      <div className="mb-2 text-xs font-semibold text-white/85">{data.heading}</div>
      <ol className="space-y-2">
        {data.events.map((ev) => (
          <li key={ev.id} className="flex items-start gap-2 text-xs">
            {ev.state === 'done' ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
            ) : (
              <Circle
                className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                  ev.state === 'active' ? 'text-sky-400' : 'text-white/40'
                }`}
              />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-medium text-white">{ev.title}</span>
                <span className="shrink-0 font-mono text-[10px] text-white/55">{ev.timeLabel}</span>
              </div>
              {ev.detail && <div className="truncate text-[11px] text-white/65">{ev.detail}</div>}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
};
