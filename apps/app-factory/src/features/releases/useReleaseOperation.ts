import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReleaseOperation } from '@swhi/app-factory-contracts';
import { FactoryApiError, fetchOperation, isAbortError, toFactoryError } from '../../api';
import { isActiveOperationStatus } from '../creations/status';

const MAX_TRANSIENT_RETRIES = 5;

function isNonRecoverableOperationError(error: unknown): boolean {
  return error instanceof FactoryApiError && [400, 403, 404].includes(error.status);
}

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
  const [pollingStopped, setPollingStopped] = useState(false);

  // Seed settledRef with already-terminal historical operation on mount so we never
  // fire a false "发布完成" banner / refreshCatalog when opening an existing app.
  const settledRef = useRef<string | null>(
    latestOperation && !isActiveOperationStatus(latestOperation.status) ? latestOperation.id : null
  );
  const onSettledRef = useRef(onSettled);

  const operationId = startedId ?? latestOperation?.id ?? null;
  const operation = polledOperation?.id === operationId
    ? polledOperation
    : latestOperation?.id === operationId
      ? latestOperation
      : null;

  useEffect(() => {
    onSettledRef.current = onSettled;
  }, [onSettled]);

  // Clear startedId if the server detail has already caught up with this operation in terminal state
  // or moved past it to a newer operation.
  useEffect(() => {
    if (!startedId || !latestOperation) return;
    if (latestOperation.id === startedId && !isActiveOperationStatus(latestOperation.status)) {
      setStartedId(null);
    }
  }, [startedId, latestOperation]);

  const start = useCallback((nextOperationId: string) => {
    setStartedId(nextOperationId);
    setPolledOperation(null);
    setError(null);
    setPollingStopped(false);
  }, []);

  const isHistoricalTerminal =
    startedId === null &&
    Boolean(latestOperation) &&
    latestOperation?.id === operationId &&
    !isActiveOperationStatus(latestOperation.status);

  useEffect(() => {
    if (!operationId) return;
    if (isHistoricalTerminal) {
      settledRef.current = operationId;
      setPollingStopped(false);
      return;
    }

    let stopped = false;
    let inFlight = false;
    let timer: number | null = null;
    let consecutiveErrors = 0;
    const controller = new AbortController();
    setPollingStopped(false);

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
        consecutiveErrors = 0;
        if (!isActiveOperationStatus(next.status)) {
          if (settledRef.current !== operationId) {
            settledRef.current = operationId;
            onSettledRef.current(next);
          }
          setStartedId((current) => (current === operationId ? null : current));
          return;
        }
        schedule(1500);
      } catch (caught) {
        if (!stopped && !isAbortError(caught)) {
          setError(toFactoryError(caught));
          if (isNonRecoverableOperationError(caught)) {
            setPollingStopped(true);
            setStartedId((current) => (current === operationId ? null : current));
            return;
          }
          consecutiveErrors += 1;
          if (consecutiveErrors >= MAX_TRANSIENT_RETRIES) {
            setPollingStopped(true);
            return;
          }
          schedule(Math.min(10_000, 2500 * Math.pow(2, consecutiveErrors - 1)));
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
  }, [operationId, pollAttempt, isHistoricalTerminal]);

  const refresh = useCallback(() => {
    setError(null);
    setPollingStopped(false);
    setPollAttempt((attempt) => attempt + 1);
  }, []);

  return {
    operation,
    active:
      !pollingStopped &&
      Boolean(operationId) &&
      (!operation || isActiveOperationStatus(operation.status)),
    error,
    start,
    refresh,
  };
}
