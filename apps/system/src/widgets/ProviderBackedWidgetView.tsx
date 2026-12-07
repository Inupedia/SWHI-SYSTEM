import React, { useCallback, useEffect, useState } from 'react';
import type { WidgetDefinition } from '@swhi/system-contracts';
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { StandardDataWidgetView } from './WidgetRenderers';

export interface ProviderBackedWidgetViewProps {
  definition: WidgetDefinition;
  onAction?: (appId: string, route: string) => void;
}

/**
 * Fetches live widget payload from the Platform API controlled backend provider
 * (`GET /api/v1/me/widgets/:widgetId/data`) without requiring the owning app window
 * to be opened (P1-02, ADR-012).
 */
export const ProviderBackedWidgetView: React.FC<ProviderBackedWidgetViewProps> = ({
  definition,
  onAction,
}) => {
  const workspace = useWorkspace();
  const sessionEpoch = useWorkspaceSnapshot((s) => s.sessionEpoch);
  const sessionStatus = useWorkspaceSnapshot((s) => s.session?.status ?? null);

  const [rawData, setRawData] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(
    async (signal?: AbortSignal) => {
      if (workspace.getSnapshot().session?.status !== 'authenticated') return;
      const capturedEpoch = workspace.getSnapshot().sessionEpoch;
      try {
        const res = await workspace.api.getWidgetData(definition.id, signal);
        if (signal?.aborted || workspace.getSnapshot().sessionEpoch !== capturedEpoch) return;
        setRawData(res.data);
        setError(null);
      } catch (err) {
        if (signal?.aborted || workspace.getSnapshot().sessionEpoch !== capturedEpoch) return;
        setError(err instanceof Error ? err.message : '小组件数据加载失败');
      } finally {
        if (!signal?.aborted && workspace.getSnapshot().sessionEpoch === capturedEpoch) {
          setLoading(false);
        }
      }
    },
    [workspace, definition.id]
  );

  useEffect(() => {
    if (sessionStatus !== 'authenticated') return;
    const ac = new AbortController();
    setLoading(true);
    void fetchData(ac.signal);

    const intervalMs = Math.max(15_000, definition.refreshIntervalMs ?? 60_000);
    const timer = window.setInterval(() => {
      void fetchData();
    }, intervalMs);

    return () => {
      ac.abort();
      window.clearInterval(timer);
    };
  }, [fetchData, definition.refreshIntervalMs, sessionEpoch, sessionStatus]);

  if (loading && rawData === null) {
    return (
      <div className="flex h-full min-h-[72px] flex-col items-center justify-center gap-1.5 text-xs text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
        <span>加载「{definition.title}」…</span>
      </div>
    );
  }

  if (error && rawData === null) {
    return (
      <div
        data-testid={`widget-provider-error-${definition.id}`}
        className="flex h-full min-h-[72px] flex-col items-center justify-center gap-1.5 text-center text-xs text-amber-600 dark:text-amber-300"
      >
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <span className="font-medium">{definition.title}</span>
        <span className="text-[11px] opacity-80">{error}</span>
        <button
          type="button"
          onClick={() => void fetchData()}
          className="mt-0.5 inline-flex items-center gap-1 rounded-md bg-secondary/70 px-2 py-0.5 text-[10px] text-foreground hover:bg-secondary"
        >
          <RefreshCw className="h-2.5 w-2.5" />
          重试
        </button>
      </div>
    );
  }

  return <StandardDataWidgetView rawData={rawData} onAction={onAction} />;
};
