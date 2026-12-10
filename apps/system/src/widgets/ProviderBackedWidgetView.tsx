import React, { useEffect, useRef, useState } from 'react';
import { WidgetDataSchema, type WidgetData, type WidgetDefinition } from '@swhi/system-contracts';
import { AlertTriangle, Loader2, RefreshCw } from '@swhi/system-ui/icons';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { PlatformApiError } from '../services/platform-api-client';
import { StandardDataWidgetView } from './WidgetRenderers';

export interface ProviderBackedWidgetViewProps {
  definition: WidgetDefinition;
  onAction?: (appId: string, route: string) => void;
  preview?: boolean;
}

export const ProviderBackedWidgetView: React.FC<ProviderBackedWidgetViewProps> = ({
  definition,
  onAction,
  preview = false,
}) => {
  const workspace = useWorkspace();
  const sessionEpoch = useWorkspaceSnapshot((s) => s.sessionEpoch);
  const session = useWorkspaceSnapshot((s) => s.session);
  const authenticated = session?.status === 'authenticated';
  const { id, source, rendererKind, dataProviderKey, refreshIntervalMs } = definition;
  const cacheKey = JSON.stringify([sessionEpoch, id, source, rendererKind, dataProviderKey]);
  const [result, setResult] = useState<{
    key: string;
    data: WidgetData | null;
    error: string | null;
  }>();
  const retry = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!authenticated) return;
    const controller = new AbortController();
    let timer: number | undefined;
    let running = false;

    const isCurrent = () => {
      const snapshot = workspace.getSnapshot();
      return !controller.signal.aborted && snapshot.sessionEpoch === sessionEpoch &&
        snapshot.session?.status === 'authenticated';
    };

    const fetchData = async () => {
      if (running || !isCurrent()) return;
      window.clearTimeout(timer);
      running = true;
      try {
        const res = await workspace.api.getWidgetData(id, controller.signal);
        const parsed = WidgetDataSchema.safeParse(res.data);
        if (res.widgetId !== id || res.source !== source ||
            !parsed.success || parsed.data.kind !== rendererKind) {
          throw new Error('小组件数据格式无效');
        }
        if (isCurrent()) setResult({ key: cacheKey, data: parsed.data, error: null });
      } catch (error) {
        if (isCurrent()) {
          const accessDenied = error instanceof PlatformApiError &&
            [401, 403, 404, 423].includes(error.status);
          setResult((previous) => ({
            key: cacheKey,
            data: !accessDenied && previous?.key === cacheKey ? previous.data : null,
            error: error instanceof Error ? error.message : '小组件数据加载失败',
          }));
        }
      } finally {
        running = false;
        if (!preview && isCurrent()) {
          timer = window.setTimeout(() => { void fetchData(); }, Math.max(15_000, refreshIntervalMs ?? 60_000));
        }
      }
    };

    retry.current = () => { void fetchData(); };
    void fetchData();

    return () => {
      retry.current = null;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [authenticated, cacheKey, id, preview, refreshIntervalMs, rendererKind, sessionEpoch, source, workspace]);

  if (!authenticated) return null;
  const current = result?.key === cacheKey ? result : undefined;
  if (!current) {
    return (
      <div className="flex h-full min-h-[72px] flex-col items-center justify-center gap-1.5 text-caption text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
        <span>加载「{definition.title}」…</span>
      </div>
    );
  }

  const retryButton = (
    <button
      type="button"
      onClick={() => retry.current?.()}
      className="inline-flex items-center gap-1 rounded-md bg-secondary/70 px-2 py-0.5 text-caption text-foreground hover:bg-secondary"
    >
      <RefreshCw className="h-2.5 w-2.5" />
      重试
    </button>
  );

  if (!current.data) {
    return (
      <div
        data-testid={`widget-provider-error-${id}`}
        className="flex h-full min-h-[72px] flex-col items-center justify-center gap-1.5 text-center text-caption text-warning"
      >
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <span className="font-medium">{definition.title}</span>
        <span className="text-caption opacity-80">{current.error}</span>
        {retryButton}
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-1">
      {current.error && (
        <div role="status" className="flex shrink-0 flex-wrap items-center gap-1 text-caption text-warning">
          <AlertTriangle className="h-3 w-3 shrink-0" />
          <span>刷新失败 · 旧数据 · 更新于 </span>
          <time dateTime={current.data.updatedAt}>
            {new Date(current.data.updatedAt).toLocaleString('zh-CN', { timeZone: session?.timezone })}
          </time>
          {retryButton}
        </div>
      )}
      <div className="min-h-0 flex-1">
        <StandardDataWidgetView rawData={current.data} onAction={onAction} />
      </div>
    </div>
  );
};
