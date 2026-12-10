import { useCallback, useEffect, useRef, useState } from 'react';
import type { CreationSummary } from '@swhi/app-factory-contracts';
import { fetchCreations, isAbortError, toFactoryError } from '../../api';

export function useCreations(enabled: boolean): {
  creations: CreationSummary[];
  loading: boolean;
  error: Error | null;
  refresh: () => Promise<void>;
} {
  const [creations, setCreations] = useState<CreationSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    try {
      const response = await fetchCreations({ limit: 30, signal: controller.signal });
      if (controller.signal.aborted) return;
      setCreations(response.creations);
      setError(null);
    } catch (caught) {
      if (controller.signal.aborted || isAbortError(caught)) return;
      setError(toFactoryError(caught));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      abortRef.current?.abort();
      setCreations([]);
      setLoading(false);
      setError(null);
      return;
    }
    void refresh();
    return () => abortRef.current?.abort();
  }, [enabled, refresh]);

  return { creations, loading, error, refresh };
}
