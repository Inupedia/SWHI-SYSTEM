import { useEffect, useRef, type RefObject } from 'react';
import type {
  SyncInvalidationEvent,
  SyncTopic,
  WindowInstance,
} from '@swhi/system-contracts';
import type { SystemCore } from '@swhi/system-core';
import type { useWorkspace } from '../bindings/useWorkspace';
import type { HostRpcBridge } from './host-rpc-bridge';

export function useEmbeddedAppSync(params: {
  core: SystemCore;
  workspace: ReturnType<typeof useWorkspace>;
  win: WindowInstance;
  isUnloaded: boolean;
  bridgeRef: RefObject<HostRpcBridge | null>;
  sessionStatus: string | null;
}): void {
  const { core, workspace, win, isUnloaded, bridgeRef, sessionStatus } = params;
  const pendingByTopicRef = useRef<Map<SyncTopic, SyncInvalidationEvent>>(new Map());
  const runtimeStateRef = useRef(win.runtimeState);
  runtimeStateRef.current = win.runtimeState;
  const sessionStatusRef = useRef(sessionStatus);
  sessionStatusRef.current = sessionStatus;

  // 1. Track real desktop window focus transitions (distinct from minimize/restore `runtimeState`)
  useEffect(() => {
    if (isUnloaded) return;
    const computeFocused = () => {
      const st = core.getState();
      return st.focusedWindowId === win.id && st.activeOverlay === 'none';
    };
    let prevFocused = computeFocused();

    return core.store.subscribe((st) => {
      const nextFocused = st.focusedWindowId === win.id && st.activeOverlay === 'none';
      if (nextFocused === prevFocused) return;
      prevFocused = nextFocused;
      if (runtimeStateRef.current === 'idle' || sessionStatusRef.current !== 'authenticated') {
        return;
      }
      bridgeRef.current?.sendEvent('window.focusChanged', { focused: nextFocused });
    });
  }, [core, win.id, isUnloaded, bridgeRef]);

  // 2. Fan out cross-app invalidation signals:
  //    - Visible (`active`) windows receive immediately (0ms), even if side-by-side unfocused.
  //    - Minimized (`idle`) or locked windows coalesce by `topic` and flush once on resume.
  useEffect(() => {
    if (isUnloaded || typeof workspace.sync?.subscribe !== 'function') {
      pendingByTopicRef.current.clear();
      return;
    }

    return workspace.sync.subscribe((event, meta) => {
      if (meta.sourceWindowId === win.id) {
        return;
      }
      if (
        runtimeStateRef.current !== 'active' ||
        sessionStatusRef.current !== 'authenticated' ||
        !bridgeRef.current
      ) {
        pendingByTopicRef.current.set(event.topic, event);
        return;
      }
      bridgeRef.current.sendEvent('sync.invalidated', event);
    });
  }, [workspace, win.id, isUnloaded, bridgeRef]);

  // 3. Flush coalesced invalidations when an `idle` or previously locked window resumes active state
  useEffect(() => {
    if (
      isUnloaded ||
      win.runtimeState !== 'active' ||
      sessionStatus !== 'authenticated' ||
      !bridgeRef.current ||
      pendingByTopicRef.current.size === 0
    ) {
      return;
    }
    const queued = Array.from(pendingByTopicRef.current.values());
    pendingByTopicRef.current.clear();
    for (const event of queued) {
      bridgeRef.current.sendEvent('sync.invalidated', event);
    }
  }, [win.runtimeState, sessionStatus, isUnloaded, bridgeRef]);
}
