import * as React from 'react';
import { AlertTriangle, Inbox, Loader2, ShieldOff } from 'lucide-react';
import { cn } from '../../lib/cn.js';
import { Button } from '../../ui/button';

export type AppViewState = 'empty' | 'loading' | 'error' | 'forbidden';

export interface StatePanelProps {
  state: AppViewState;
  title?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

const DEFAULTS: Record<AppViewState, { title: string; description: string }> = {
  loading: {
    title: '正在加载业务数据…',
    description: '正在从受控数据源拉取最新记录与权限范围。',
  },
  empty: {
    title: '暂无符合条件的记录',
    description: '可调整筛选条件或切换左侧集合视图。',
  },
  error: {
    title: '数据加载失败',
    description: '业务服务暂时不可用或返回异常，不会覆盖您已有数据。',
  },
  forbidden: {
    title: '当前账号无权访问此范围',
    description: '请确认当前项目/阶段授权或工作包任命范围，如需访问请联系项目设总或管理员。',
  },
};

/**
 * @deprecated Prefer `EmptyState` / `Empty` (`<Empty fill>`) from `@swhi/system-ui` inside `AppShell`.
 * Retained for App Factory templates and legacy layout compatibility.
 */
export const StatePanel: React.FC<StatePanelProps> = ({
  state,
  title,
  description,
  actionLabel,
  onAction,
  className,
}) => {
  const def = DEFAULTS[state];
  return (
    <div
      data-testid={`state-panel-${state}`}
      role={state === 'error' || state === 'forbidden' ? 'alert' : 'status'}
      className={cn(
        'flex h-full min-h-[260px] w-full flex-col items-center justify-center gap-3 p-8 text-center',
        className
      )}
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-border bg-muted/60 text-muted-foreground">
        {state === 'loading' && <Loader2 className="h-5 w-5 animate-spin text-primary" />}
        {state === 'empty' && <Inbox className="h-5 w-5" />}
        {state === 'error' && <AlertTriangle className="h-5 w-5 text-warning" />}
        {state === 'forbidden' && <ShieldOff className="h-5 w-5 text-destructive" />}
      </div>
      <div className="space-y-1">
        <div className="text-control font-semibold text-foreground">{title ?? def.title}</div>
        <p className="max-w-sm text-caption leading-relaxed text-muted-foreground">
          {description ?? def.description}
        </p>
      </div>
      {actionLabel && onAction && (
        <Button type="button" size="md" variant="outline" onClick={onAction} className="mt-1">
          {actionLabel}
        </Button>
      )}
    </div>
  );
};
