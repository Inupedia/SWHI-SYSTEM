import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReleaseOperation } from '@swhi/app-factory-contracts';
import { fetchOperation, isAbortError, toFactoryError } from '../../api';
import { isActiveOperationStatus } from '../creations/status';

export function useReleaseOperation(onSettled: (operation: ReleaseOperation) => void): {
  operation: ReleaseOperation | null;
  active: boolean;
  error: Error | null;
  start: (operationId: string) => void;
  refresh: () => void;
} {
  const [operationId, setOperationId] = useState<string | null>(null);
  const [operation, setOperation] = useState<ReleaseOperation | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const settledRef = useRef(false);
  const onSettledRef = useRef(onSettled);

  useEffect(() => {
    onSettledRef.current = onSettled;
  }, [onSettled]);

  const start = useCallback((nextOperationId: string) => {
    settledRef.current = false;
    setOperationId(nextOperationId);
    setOperation(null);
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
        setOperation(next);
        setError(null);
        if (!isActiveOperationStatus(next.status)) {
          if (!settledRef.current) {
            settledRef.current = true;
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
  }, [operationId]);

  const refresh = useCallback(() => {
    if (!operationId) return;
    void fetchOperation(operationId)
      .then((next) => {
        setOperation(next);
        setError(null);
      })
      .catch((caught) => {
        setError(toFactoryError(caught));
      });
  }, [operationId]);

  return {
    operation,
    active: Boolean(operationId) && (!operation || isActiveOperationStatus(operation.status)),
    error,
    start,
    refresh,
  };
}
