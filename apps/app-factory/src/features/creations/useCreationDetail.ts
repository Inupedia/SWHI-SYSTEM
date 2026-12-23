import { useCallback, useEffect, useRef, useState } from 'react';
import type { JobEvent } from '@swhi/app-factory-contracts';
import {
  cancelJob,
  FactoryApiError,
  fetchCreation,
  fetchJob,
  fetchJobEventsToTail,
  isAbortError,
  newIdempotencyKey,
  toFactoryError,
  type FactoryCreationDetail,
  type FactoryJobSnapshot,
} from '../../api';
import { isActiveJobStatus } from './status';

const POLL_INTERVAL_MS = 1500;
const MAX_POLL_BACKOFF_MS = 10_000;
const MAX_STORED_EVENTS = 500;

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
  return merged.slice(-MAX_STORED_EVENTS);
}

function isNonRecoverablePollError(error: unknown): boolean {
  return error instanceof FactoryApiError && [400, 403, 404].includes(error.status);
}

/**
 * Loads one creation and its current job. While the job is queued, running or
 * cancelling it polls with backoff, paginates event pages to the tail using an
 * `after` cursor, and commits a final creation + job + events snapshot on
 * terminal transitions without aborting mid-flight polls on active status shifts.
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
  const [cancellingJobId, setCancellingJobId] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<Error | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const cursorRef = useRef(0);
  const loadedIdRef = useRef<string | null>(null);
  const activeCreationRef = useRef<string | null>(null);
  const cancelKeyRef = useRef<{ jobId: string; key: string } | null>(null);
  const cacheRef = useRef(
    new Map<
      string,
      {
        creation: FactoryCreationDetail;
        job: FactoryJobSnapshot | null;
        events: JobEvent[];
        cursor: number;
      }
    >()
  );

  useEffect(() => {
    activeCreationRef.current = creationId;
  }, [creationId]);

  useEffect(() => {
    if (!enabled) {
      cacheRef.current.clear();
    }
    if (!enabled || !creationId) {
      loadedIdRef.current = null;
      setCreation(null);
      setJob(null);
      setEvents([]);
      setLoading(false);
      setError(null);
      setPollError(null);
      setCancelError(null);
      setCancellingJobId(null);
      cursorRef.current = 0;
      return;
    }

    let disposed = false;
    const controller = new AbortController();
    if (loadedIdRef.current !== creationId) {
      loadedIdRef.current = creationId;
      const cached = cacheRef.current.get(creationId);
      if (cached) {
        setCreation(cached.creation);
        setJob(cached.job);
        setEvents(cached.events);
        cursorRef.current = cached.cursor;
      } else {
        setCreation(null);
        setJob(null);
        setEvents([]);
        cursorRef.current = 0;
      }
      setCancelError(null);
      setCancellingJobId(null);
    }
    setLoading(true);
    setError(null);

    const load = async () => {
      const detail = await fetchCreation(creationId, controller.signal);
      if (disposed) return;

      const targetJobId = detail.activeJob?.id ?? detail.latestJob?.id ?? null;
      if (!targetJobId) {
        cacheRef.current.set(creationId, { creation: detail, job: null, events: [], cursor: 0 });
        setCreation(detail);
        setJob(null);
        setEvents([]);
        cursorRef.current = 0;
        setPollError(null);
        return;
      }
      const [snapshot, page] = await Promise.all([
        fetchJob(targetJobId, controller.signal),
        fetchJobEventsToTail(targetJobId, 0, controller.signal),
      ]);
      if (disposed) return;
      const slicedEvents = page.events.slice(-MAX_STORED_EVENTS);
      cacheRef.current.set(creationId, {
        creation: detail,
        job: snapshot,
        events: slicedEvents,
        cursor: page.nextAfter,
      });
      setCreation(detail);
      setJob(snapshot);
      setEvents(slicedEvents);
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
  const jobActive = isActiveJobStatus(job?.status ?? null);

  useEffect(() => {
    if (!enabled || !creationId || !jobId || !jobActive) return;

    let stopped = false;
    let inFlight = false;
    let timer: number | null = null;
    let consecutiveErrors = 0;
    const controller = new AbortController();

    const schedule = (delayMs: number) => {
      if (stopped) return;
      timer = window.setTimeout(() => {
        void poll();
      }, delayMs);
    };

    const poll = async () => {
      if (stopped || inFlight) return;
      inFlight = true;
      try {
        const snapshot = await fetchJob(jobId, controller.signal);
        if (stopped) return;

        let eventPage = await fetchJobEventsToTail(snapshot.id, cursorRef.current, controller.signal);
        if (stopped) return;
        let replaceEvents = false;
        if (eventPage.resyncRequired) {
          eventPage = await fetchJobEventsToTail(snapshot.id, 0, controller.signal);
          if (stopped) return;
          replaceEvents = true;
        }

        // Fetch creation after job snapshot so terminal state & newly approved versions stay consistent.
        const detail = await fetchCreation(creationId, controller.signal);
        if (stopped) return;

        const latestJobId = detail.activeJob?.id ?? detail.latestJob?.id ?? snapshot.id;
        if (latestJobId !== snapshot.id) {
          const [nextSnapshot, nextEvents] = await Promise.all([
            fetchJob(latestJobId, controller.signal),
            fetchJobEventsToTail(latestJobId, 0, controller.signal),
          ]);
          if (stopped) return;
          setCreation(detail);
          setJob(nextSnapshot);
          setEvents(nextEvents.events.slice(-MAX_STORED_EVENTS));
          cursorRef.current = nextEvents.nextAfter;
          setPollError(null);
          consecutiveErrors = 0;
          if (isActiveJobStatus(nextSnapshot.status)) schedule(POLL_INTERVAL_MS);
          return;
        }

        setCreation(detail);
        setJob(snapshot);
        if (replaceEvents) {
          setEvents(eventPage.events.slice(-MAX_STORED_EVENTS));
        } else if (eventPage.events.length > 0) {
          setEvents((previous) => mergeEvents(previous, eventPage.events));
        }
        cursorRef.current = Math.max(cursorRef.current, eventPage.nextAfter);
        setPollError(null);
        consecutiveErrors = 0;

        if (isActiveJobStatus(snapshot.status)) {
          schedule(POLL_INTERVAL_MS);
        }
      } catch (caught) {
        if (!stopped && !isAbortError(caught)) {
          const err = toFactoryError(caught);
          setPollError(err);
          if (isNonRecoverablePollError(caught)) {
            return;
          }
          consecutiveErrors += 1;
          const delay = Math.min(
            MAX_POLL_BACKOFF_MS,
            POLL_INTERVAL_MS * Math.pow(2, Math.min(consecutiveErrors, 3))
          );
          schedule(delay);
        }
      } finally {
        inFlight = false;
      }
    };

    schedule(POLL_INTERVAL_MS);

    return () => {
      stopped = true;
      controller.abort();
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [creationId, enabled, jobId, jobActive]);

  const refresh = useCallback(() => {
    setReloadKey((current) => current + 1);
  }, []);

  const cancelling = Boolean(jobId && cancellingJobId === jobId);

  const cancel = useCallback(() => {
    if (!creationId || !jobId || cancellingJobId === jobId) return;
    setCancellingJobId(jobId);
    setCancelError(null);
    const key =
      cancelKeyRef.current?.jobId === jobId ? cancelKeyRef.current.key : newIdempotencyKey();
    cancelKeyRef.current = { jobId, key };

    void (async () => {
      try {
        await cancelJob(jobId, key);
        cancelKeyRef.current = null;
        if (activeCreationRef.current !== creationId) return;
        const [snapshot, detail] = await Promise.all([
          fetchJob(jobId).catch(() => null),
          fetchCreation(creationId).catch(() => null),
        ]);
        if (activeCreationRef.current !== creationId) return;
        if (snapshot) setJob(snapshot);
        if (detail) setCreation(detail);
      } catch (caught) {
        if (activeCreationRef.current === creationId) setCancelError(toFactoryError(caught));
      } finally {
        setCancellingJobId((current) => (current === jobId ? null : current));
      }
    })();
  }, [cancellingJobId, creationId, jobId]);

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
