import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReleaseOperation } from '@swhi/app-factory-contracts';
import { fetchOperation, isAbortError, toFactoryError } from '../../api';
import { isActiveOperationStatus } from '../creations/status';

export function useReleaseOperation(
  latestOperation: ReleaseOperation | null,
  onSettled: (operation: ReleaseOperation) => void
): {
  operation: ReleaseOperation | null;
  active: boolean;
  error: Error | null;
  start: (operationId: string) => void;
  refresh: () => void;
} {
  const [startedId, setStartedId] = useState<string | null>(null);
  const [polledOperation, setPolledOperation] = useState<ReleaseOperation | null>(null);
  const [pollAttempt, setPollAttempt] = useState(0);
  const [error, setError] = useState<Error | null>(null);
  const settledRef = useRef<string | null>(null);
  const onSettledRef = useRef(onSettled);
  const operationId = startedId ?? latestOperation?.id ?? null;
  const operation = polledOperation?.id === operationId
    ? polledOperation
    : latestOperation?.id === operationId ? latestOperation : null;

  useEffect(() => {
    onSettledRef.current = onSettled;
  }, [onSettled]);

  const start = useCallback((nextOperationId: string) => {
    setStartedId(nextOperationId);
    setError(null);
  }, []);

  useEffect(() => {
    if (!operationId) return;

    let stopped = false;
    let inFlight = false;
    let timer: number | null = null;
    const controller = new AbortController();

    const schedule = (delayMs: number) => {
      if (stopped) return;
      timer = window.setTimeout(() => {
        void tick();
      }, delayMs);
    };

    const tick = async () => {
      if (stopped || inFlight) return;
      inFlight = true;
      try {
        const next = await fetchOperation(operationId, controller.signal);
        if (stopped) return;
        setPolledOperation(next);
        setError(null);
        if (!isActiveOperationStatus(next.status)) {
          if (settledRef.current !== operationId) {
            settledRef.current = operationId;
            onSettledRef.current(next);
          }
          return;
        }
        schedule(1500);
      } catch (caught) {
        if (!stopped && !isAbortError(caught)) {
          setError(toFactoryError(caught));
          schedule(2500);
        }
      } finally {
        inFlight = false;
      }
    };

    void tick();

    return () => {
      stopped = true;
      controller.abort();
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [operationId, pollAttempt]);

  const refresh = useCallback(() => {
    setPollAttempt((attempt) => attempt + 1);
  }, []);

  return {
    operation,
    active: Boolean(operationId) && (!operation || isActiveOperationStatus(operation.status)),
    error,
    start,
    refresh,
  };
}
