import { useCallback, useEffect, useRef, useState } from 'react';
import type { JobEvent } from '@swhi/app-factory-contracts';
import {
  cancelJob,
  fetchCreation,
  fetchJob,
  fetchJobEvents,
  isAbortError,
  newIdempotencyKey,
  toFactoryError,
  type FactoryCreationDetail,
  type FactoryJobSnapshot,
} from '../../api';
import { isActiveJobStatus } from './status';

const POLL_INTERVAL_MS = 1500;

export interface CreationDetailController {
  creation: FactoryCreationDetail | null;
  job: FactoryJobSnapshot | null;
  events: JobEvent[];
  loading: boolean;
  error: Error | null;
  pollError: Error | null;
  cancelling: boolean;
  cancelError: Error | null;
  refresh: () => void;
  cancel: () => void;
}

function mergeEvents(previous: JobEvent[], incoming: JobEvent[]): JobEvent[] {
  const seen = new Set(previous.map((event) => event.seq));
  const merged = [...previous];
  for (const event of incoming) {
    if (!seen.has(event.seq)) {
      seen.add(event.seq);
      merged.push(event);
    }
  }
  merged.sort((left, right) => left.seq - right.seq);
  return merged.slice(-200);
}

/**
 * Loads one creation and its current job. While the job is queued, running or
 * cancelling it polls every 1.5s, refreshes the creation, and pulls event pages
 * with an `after` cursor. A `resyncRequired` page restarts the cursor at zero.
 */
export function useCreationDetail(
  creationId: string | null,
  enabled: boolean
): CreationDetailController {
  const [creation, setCreation] = useState<FactoryCreationDetail | null>(null);
  const [job, setJob] = useState<FactoryJobSnapshot | null>(null);
  const [events, setEvents] = useState<JobEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [pollError, setPollError] = useState<Error | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<Error | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const cursorRef = useRef(0);
  const loadedIdRef = useRef<string | null>(null);
  const activeCreationRef = useRef<string | null>(null);

  useEffect(() => {
    activeCreationRef.current = creationId;
  }, [creationId]);

  useEffect(() => {
    if (!enabled || !creationId) {
      loadedIdRef.current = null;
      setCreation(null);
      setJob(null);
      setEvents([]);
      setLoading(false);
      setError(null);
      setPollError(null);
      setCancelError(null);
      setCancelling(false);
      cursorRef.current = 0;
      return;
    }

    let disposed = false;
    const controller = new AbortController();
    if (loadedIdRef.current !== creationId) {
      loadedIdRef.current = creationId;
      setCreation(null);
      setJob(null);
      setEvents([]);
      setCancelError(null);
      setCancelling(false);
      cursorRef.current = 0;
    }
    setLoading(true);
    setError(null);

    const load = async () => {
      const detail = await fetchCreation(creationId, controller.signal);
      if (disposed) return;
      setCreation(detail);

      const jobId = detail.activeJob?.id ?? detail.latestJob?.id ?? null;
      if (!jobId) {
        setJob(null);
        setEvents([]);
        cursorRef.current = 0;
        return;
      }
      const [snapshot, page] = await Promise.all([
        fetchJob(jobId, controller.signal),
        fetchJobEvents(jobId, 0, controller.signal),
      ]);
      if (disposed) return;
      setJob(snapshot);
      setEvents(page.events);
      cursorRef.current = page.nextAfter;
      setPollError(null);
    };

    void load()
      .catch((caught) => {
        if (!disposed && !isAbortError(caught)) setError(toFactoryError(caught));
      })
      .finally(() => {
        if (!disposed) setLoading(false);
      });

    return () => {
      disposed = true;
      controller.abort();
    };
  }, [creationId, enabled, reloadKey]);

  const jobId = job?.id ?? null;
  const jobStatus = job?.status ?? null;

  useEffect(() => {
    if (!enabled || !creationId || !jobId || !isActiveJobStatus(jobStatus)) return;

    let stopped = false;
    let inFlight = false;
    const controller = new AbortController();

    const poll = async () => {
      if (stopped || inFlight) return;
      inFlight = true;
      try {
        const detail = await fetchCreation(creationId, controller.signal);
        if (stopped) return;
        setCreation(detail);

        const nextJobId = detail.activeJob?.id ?? detail.latestJob?.id ?? jobId;
        const snapshot = await fetchJob(nextJobId, controller.signal);
        if (stopped) return;
        setJob(snapshot);
        if (snapshot.id !== jobId) {
          cursorRef.current = 0;
          setEvents([]);
        }

        const page = await fetchJobEvents(snapshot.id, cursorRef.current, controller.signal);
        if (stopped) return;
        if (page.resyncRequired) {
          const fullPage = await fetchJobEvents(snapshot.id, 0, controller.signal);
          if (stopped) return;
          setEvents(fullPage.events);
          cursorRef.current = fullPage.nextAfter;
        } else if (page.events.length > 0) {
          setEvents((previous) => mergeEvents(previous, page.events));
          cursorRef.current = page.nextAfter;
        }
        setPollError(null);
      } catch (caught) {
        if (!stopped && !isAbortError(caught)) setPollError(toFactoryError(caught));
      } finally {
        inFlight = false;
      }
    };

    const timer = window.setInterval(() => {
      void poll();
    }, POLL_INTERVAL_MS);

    return () => {
      stopped = true;
      controller.abort();
      window.clearInterval(timer);
    };
  }, [creationId, enabled, jobId, jobStatus]);

  const refresh = useCallback(() => {
    setReloadKey((current) => current + 1);
  }, []);

  const cancel = useCallback(() => {
    if (!creationId || !jobId || cancelling) return;
    setCancelling(true);
    setCancelError(null);
    void (async () => {
      try {
        await cancelJob(jobId, newIdempotencyKey());
        if (activeCreationRef.current !== creationId) return;
        try {
          const snapshot = await fetchJob(jobId);
          if (activeCreationRef.current === creationId) setJob(snapshot);
        } catch {
          // Polling will pick up the cancelling state.
        }
        try {
          const detail = await fetchCreation(creationId);
          if (activeCreationRef.current === creationId) setCreation(detail);
        } catch {
          // Polling will pick up the refreshed creation.
        }
      } catch (caught) {
        if (activeCreationRef.current === creationId) setCancelError(toFactoryError(caught));
      } finally {
        setCancelling(false);
      }
    })();
  }, [cancelling, creationId, jobId]);

  return {
    creation,
    job,
    events,
    loading,
    error,
    pollError,
    cancelling,
    cancelError,
    refresh,
    cancel,
  };
}
