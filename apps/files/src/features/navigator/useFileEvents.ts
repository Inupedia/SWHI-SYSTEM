import { useEffect, useRef, useState } from 'react';
import { subscribeWorkspaceSync, type WorkspaceClient } from '@swhi/system-sdk';
import {
  getActiveFilesWorkspaceSdk,
  subscribeFilesWorkspaceSdk,
} from '../auth/files-sdk-bridge';
import type { Directory } from './useFilesNavigation';

export interface NodeChangedWireEvent {
  type: 'node.changed';
  locationId: string;
  parentId: string | null;
  nodeId: string;
  action: string;
  at: string;
}

export interface FileEventsOptions {
  /** Subscribe only when authenticated and viewing a server-backed space or smart view. */
  enabled: boolean;
  /** Authenticated user ID; changing or clearing immediately closes the SSE stream. */
  owner: string | null;
  /** Currently active directory or smart view used to scope invalidation events. */
  section: Directory;
  /** Directory invalidation callback (never drives business approval/submission state). */
  onInvalidate: () => void;
  /** Debounce window (ms) for coalescing burst events (defaults to 250ms). */
  debounceMs?: number;
  /** Minimum interval (ms) before a healthy-SSE window focus triggers a full directory refetch. */
  focusCooldownMs?: number;
  /** Optional custom EventSource factory for deterministic testing. */
  createEventSource?: (url: string) => EventSource;
}

export const DEFAULT_FILE_EVENTS_DEBOUNCE_MS = 250;
export const DEFAULT_FILE_EVENTS_FOCUS_COOLDOWN_MS = 15_000;

export function parseNodeChangedEventData(raw: string): NodeChangedWireEvent | null {
  try {
    const parsed = JSON.parse(raw) as Partial<NodeChangedWireEvent> | null;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.type !== 'node.changed' ||
      typeof parsed.locationId !== 'string' ||
      !parsed.locationId
    ) {
      return null;
    }
    return {
      type: 'node.changed',
      locationId: parsed.locationId,
      parentId: typeof parsed.parentId === 'string' ? parsed.parentId : null,
      nodeId: typeof parsed.nodeId === 'string' ? parsed.nodeId : '',
      action: typeof parsed.action === 'string' ? parsed.action : '',
      at: typeof parsed.at === 'string' ? parsed.at : '',
    };
  } catch {
    return null;
  }
}

export function shouldInvalidateForNodeEvent(
  event: NodeChangedWireEvent,
  section: Directory
): boolean {
  if (section.kind === 'local') return false;
  if (section.kind === 'location') {
    return event.locationId === section.locationId;
  }
  if (section.view === 'search' && section.filters?.locationId) {
    return event.locationId === section.filters.locationId;
  }
  return true;
}

/**
 * Lightweight SSE directory cache invalidation listener (`GET /api/v1/events`).
 * - Subscribes when authenticated on a server-backed view (never on local browser mounts).
 * - Coalesces `node.changed` invalidations matching the active `locationId` (or smart view) with a 250ms debounce.
 * - Reconciles the current directory after SSE reconnection, `visibilitychange` (visible), or window `focus`.
 * - Immediately calls `EventSource.close()` and clears timers on logout, account switch, lock, or unmount.
 */
export function useFileEvents({
  enabled,
  owner,
  section,
  onInvalidate,
  debounceMs = DEFAULT_FILE_EVENTS_DEBOUNCE_MS,
  focusCooldownMs = DEFAULT_FILE_EVENTS_FOCUS_COOLDOWN_MS,
  createEventSource,
}: FileEventsOptions): void {
  const sectionRef = useRef(section);
  const invalidateRef = useRef(onInvalidate);
  sectionRef.current = section;
  invalidateRef.current = onInvalidate;
  const [sdk, setSdk] = useState<WorkspaceClient | null>(() => getActiveFilesWorkspaceSdk());

  useEffect(() => subscribeFilesWorkspaceSdk(setSdk), []);

  const isServerView = section.kind !== 'local';
  const active = enabled && Boolean(owner) && isServerView;

  useEffect(() => {
    if (!active || typeof window === 'undefined') return;

    let closed = false;
    let debounceTimer: number | undefined;
    let disconnected = false;
    let lastReconciledAt = Date.now();

    const scheduleRefresh = () => {
      if (closed) return;
      lastReconciledAt = Date.now();
      window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        debounceTimer = undefined;
        if (!closed) {
          invalidateRef.current();
        }
      }, debounceMs);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        scheduleRefresh();
      }
    };

    const handleFocus = () => {
      // Avoid redundant directory refetches every time the user drags the desktop window titlebar
      // and clicks back into Files while SSE is connected and recently synchronized.
      if (!disconnected && Date.now() - lastReconciledAt < focusCooldownMs) {
        return;
      }
      scheduleRefresh();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);
    const unsubHostSync = subscribeWorkspaceSync({
      client: sdk,
      topics: ['files.space.changed', 'pm.project.changed'],
      focusStaleMs: focusCooldownMs,
      onRevalidate: () => {
        scheduleRefresh();
      },
    });

    let es: EventSource | null = null;
    const factory =
      createEventSource ??
      (typeof EventSource !== 'undefined'
        ? (url: string) => new EventSource(url, { withCredentials: true })
        : null);

    if (factory) {
      es = factory('/api/v1/events');

      const handleNodeChanged = (event: Event) => {
        const data = (event as MessageEvent<string>).data;
        if (typeof data !== 'string') return;
        const parsed = parseNodeChangedEventData(data);
        if (!parsed) return;
        if (shouldInvalidateForNodeEvent(parsed, sectionRef.current)) {
          scheduleRefresh();
        }
      };

      const handleReconnected = () => {
        if (disconnected) {
          disconnected = false;
          scheduleRefresh();
        }
      };

      const handleError = () => {
        disconnected = true;
      };

      es.addEventListener('node.changed', handleNodeChanged);
      es.addEventListener('keep-alive', handleReconnected);
      es.addEventListener('open', handleReconnected);
      es.addEventListener('error', handleError);

      return () => {
        closed = true;
        window.clearTimeout(debounceTimer);
        unsubHostSync();
        document.removeEventListener('visibilitychange', handleVisibilityChange);
        window.removeEventListener('focus', handleFocus);
        es?.removeEventListener('node.changed', handleNodeChanged);
        es?.removeEventListener('keep-alive', handleReconnected);
        es?.removeEventListener('open', handleReconnected);
        es?.removeEventListener('error', handleError);
        es?.close();
      };
    }

    return () => {
      closed = true;
      window.clearTimeout(debounceTimer);
      unsubHostSync();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
    };
  }, [active, createEventSource, debounceMs, focusCooldownMs, owner, sdk]);
}
