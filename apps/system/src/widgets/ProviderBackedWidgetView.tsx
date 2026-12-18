import React, { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import type { WidgetDefinition, WidgetSize } from '@swhi/system-contracts';
import { AlertTriangle, Loader2, RefreshCw } from '@swhi/system-ui/icons';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { buildWidgetDataCacheKey, getWidgetDataStore } from './widget-data-store';
import { StandardDataWidgetView } from './WidgetRenderers';

export interface ProviderBackedWidgetViewProps {
  definition: WidgetDefinition;
  size?: WidgetSize;
  config?: Record<string, string | number | boolean>;
  onAction?: (appId: string, route: string) => void;
  preview?: boolean;
}

export const ProviderBackedWidgetView: React.FC<ProviderBackedWidgetViewProps> = ({
  definition,
  size,
  config,
  onAction,
  preview = false,
}) => {
  const workspace = useWorkspace();
  const sessionEpoch = useWorkspaceSnapshot((s) => s.sessionEpoch);
  const session = useWorkspaceSnapshot((s) => s.session);
  const authenticated = session?.status === 'authenticated';
  const effectiveSize = size ?? definition.defaultSize;
  const store = useMemo(() => getWidgetDataStore(workspace), [workspace]);

  const cacheKey = useMemo(
    () => buildWidgetDataCacheKey(sessionEpoch, definition, config),
    [sessionEpoch, definition, config]
  );

  useEffect(() => {
    if (!authenticated) return;
    return store.retain({
      sessionEpoch,
      definition,
      config,
      preview,
    });
  }, [authenticated, config, definition, preview, sessionEpoch, store]);

  const subscribe = useCallback(
    (onStoreChange: () => void) => store.subscribe(cacheKey, onStoreChange),
    [cacheKey, store]
  );
  const getSnapshot = useCallback(() => store.getSnapshot(cacheKey), [cacheKey, store]);

  const current = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  const handleRetry = useCallback(() => {
    store.refresh({
      sessionEpoch,
      definition,
      config,
      preview,
    });
  }, [config, definition, preview, sessionEpoch, store]);

  if (!authenticated) return null;

  if (!current || (current.status === 'loading' && !current.data)) {
    return (
      <div className="flex h-full min-h-[72px] flex-col items-center justify-center gap-1.5 text-caption text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
        <span className="truncate">加载「{definition.title}」…</span>
      </div>
    );
  }

  const retryButton = (
    <button
      type="button"
      onClick={handleRetry}
      className="inline-flex items-center gap-1 rounded-md bg-secondary/70 px-2 py-0.5 text-caption text-foreground hover:bg-secondary"
    >
      <RefreshCw className="h-2.5 w-2.5" aria-hidden="true" />
      重试
    </button>
  );

  if (!current.data) {
    return (
      <div
        data-testid={`widget-provider-error-${definition.id}`}
        className="flex h-full min-h-[72px] flex-col items-center justify-center gap-1.5 text-center text-caption text-warning"
      >
        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="truncate font-medium">{definition.title}</span>
        <span className="line-clamp-2 text-caption opacity-80">{current.error}</span>
        {retryButton}
      </div>
    );
  }

  const customTitle =
    typeof config?.label === 'string' && config.label.trim().length > 0
      ? config.label.trim()
      : undefined;

  return (
    <div className="flex h-full min-h-0 flex-col gap-1">
      {current.error && (
        <div role="status" className="flex shrink-0 flex-wrap items-center gap-1 text-caption text-warning">
          <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>刷新失败 · 旧数据 · </span>
          <time dateTime={current.data.updatedAt}>
            {new Date(current.data.updatedAt).toLocaleString('zh-CN', { timeZone: session?.timezone })}
          </time>
          {retryButton}
        </div>
      )}
      <div className="min-h-0 flex-1">
        <StandardDataWidgetView
          rawData={current.data}
          size={effectiveSize}
          viewConfig={definition.views?.[effectiveSize]}
          customTitle={customTitle}
          onAction={onAction}
        />
      </div>
    </div>
  );
};
