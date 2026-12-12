import { useCallback, useEffect, useRef, useState } from 'react';
import type { CreationSummary } from '@swhi/app-factory-contracts';
import { fetchCreations, isAbortError, toFactoryError } from '../../api';
import { isActiveJobStatus } from './status';

function mergeCreations(
  existing: CreationSummary[],
  incoming: CreationSummary[],
  mode: 'prepend' | 'append'
): CreationSummary[] {
  const byId = new Map<string, CreationSummary>();
  if (mode === 'prepend') {
    for (const item of incoming) byId.set(item.id, item);
    for (const item of existing) {
      if (!byId.has(item.id)) byId.set(item.id, item);
    }
  } else {
    for (const item of existing) byId.set(item.id, item);
    for (const item of incoming) byId.set(item.id, item);
  }
  return [...byId.values()];
}

export function useCreations(enabled: boolean): {
  creations: CreationSummary[];
  loading: boolean;
  refreshing: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: Error | null;
  refresh: (options?: { background?: boolean }) => Promise<void>;
  loadMore: () => Promise<void>;
} {
  const [creations, setCreations] = useState<CreationSummary[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const loadMoreAbortRef = useRef<AbortController | null>(null);
  const hasLoadedRef = useRef(false);

  const refresh = useCallback(async (options?: { background?: boolean }) => {
    if (!enabled) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const isInitial = !hasLoadedRef.current && !options?.background;
    if (isInitial) setLoading(true);
    else setRefreshing(true);
    try {
      const response = await fetchCreations({ limit: 30, signal: controller.signal });
      if (controller.signal.aborted) return;
      setCreations((current) => {
        if (options?.background && current.length > response.creations.length) {
          return mergeCreations(current, response.creations, 'prepend');
        }
        return response.creations;
      });
      setNextCursor((current) =>
        options?.background && current !== null ? current : (response.nextCursor ?? null)
      );
      hasLoadedRef.current = true;
      setHasLoaded(true);
      setError(null);
    } catch (caught) {
      if (controller.signal.aborted || isAbortError(caught)) return;
      setError(toFactoryError(caught));
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [enabled]);

  const loadMore = useCallback(async () => {
    if (!enabled || !nextCursor || loadingMore) return;
    loadMoreAbortRef.current?.abort();
    const controller = new AbortController();
    loadMoreAbortRef.current = controller;
    setLoadingMore(true);
    try {
      const response = await fetchCreations({
        limit: 30,
        cursor: nextCursor,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setCreations((current) => mergeCreations(current, response.creations, 'append'));
      setNextCursor(response.nextCursor ?? null);
      setError(null);
    } catch (caught) {
      if (controller.signal.aborted || isAbortError(caught)) return;
      setError(toFactoryError(caught));
    } finally {
      if (!controller.signal.aborted) setLoadingMore(false);
    }
  }, [enabled, loadingMore, nextCursor]);

  useEffect(() => {
    if (!enabled) {
      abortRef.current?.abort();
      loadMoreAbortRef.current?.abort();
      hasLoadedRef.current = false;
      setHasLoaded(false);
      setCreations([]);
      setNextCursor(null);
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
      setError(null);
      return;
    }
    void refresh();
    return () => {
      abortRef.current?.abort();
      loadMoreAbortRef.current?.abort();
    };
  }, [enabled, refresh]);

  const hasActiveCreations = creations.some((creation) => isActiveJobStatus(creation.activeJob?.status));
  useEffect(() => {
    if (!enabled || !hasActiveCreations || loading || refreshing) return;
    const timer = window.setTimeout(() => void refresh({ background: true }), 5_000);
    return () => window.clearTimeout(timer);
  }, [enabled, hasActiveCreations, loading, refreshing, refresh]);

  return {
    creations,
    loading: loading || (!hasLoaded && enabled && !error),
    refreshing,
    loadingMore,
    hasMore: Boolean(nextCursor),
    error,
    refresh,
    loadMore,
  };
}
