import { useEffect, type RefObject } from 'react';
import type {
  GrantedApp,
  SdkActiveBusinessContext,
  WindowInstance,
} from '@swhi/system-contracts';
import type { ActiveContextRecord, SystemCore, SystemState } from '@swhi/system-core';
import type { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import type { HostRpcBridge } from './host-rpc-bridge';
import { buildSdkUserUpdatedPayload } from './iframe-sandbox';

export function toSdkActiveBusinessContext(
  state: SystemState,
  record: ActiveContextRecord | null | undefined
): SdkActiveBusinessContext {
  if (!record) return null;
  const appEntry = state.catalog[record.appId];
  if (!appEntry?.enabled) return null;
  return {
    appId: record.appId,
    appName: appEntry.manifest.name,
    windowId: record.windowId,
    context: record.context,
    publishedAt: record.publishedAt,
  };
}

export function useEmbeddedAppBridgeSync(params: {
  core: SystemCore;
  workspace: ReturnType<typeof useWorkspace>;
  win: WindowInstance;
  isUnloaded: boolean;
  iframeRef: RefObject<HTMLIFrameElement | null>;
  bridgeRef: RefObject<HostRpcBridge | null>;
  grantedAppRef: RefObject<GrantedApp>;
  themeSnapshot: ReturnType<typeof useWorkspaceSnapshot>;
  sessionStatus: string | null;
  user: Parameters<typeof buildSdkUserUpdatedPayload>[0] | null;
}): void {
  const {
    core,
    workspace,
    win,
    isUnloaded,
    iframeRef,
    bridgeRef,
    grantedAppRef,
    themeSnapshot,
    sessionStatus,
    user,
  } = params;

  useEffect(() => {
    if (win.runtimeState === 'active' || win.runtimeState === 'idle') {
      bridgeRef.current?.sendEvent('lifecycle.stateChanged', { state: win.runtimeState });
      if (win.runtimeState === 'active') {
        bridgeRef.current?.sendEvent(
          'theme.changed',
          workspace.getThemePayloadForApp(grantedAppRef.current.manifest)
        );
        const snap = workspace.getSnapshot();
        if (
          snap.session?.status === 'authenticated' &&
          snap.session.user &&
          grantedAppRef.current.grantedCapabilities.includes('session:summary')
        ) {
          bridgeRef.current?.sendEvent(
            'session.userUpdated',
            buildSdkUserUpdatedPayload(snap.session.user)
          );
        }
        if (grantedAppRef.current.grantedCapabilities.includes('context:read')) {
          const currentState = core.getState();
          bridgeRef.current?.sendEvent(
            'context.businessChanged',
            toSdkActiveBusinessContext(currentState, currentState.lastBusinessContext)
          );
        }
      }
    }
  }, [core, win.runtimeState, workspace, bridgeRef, grantedAppRef]);

  useEffect(() => {
    if (win.runtimeState === 'idle') return;
    bridgeRef.current?.sendEvent(
      'theme.changed',
      workspace.getThemePayloadForApp(grantedAppRef.current.manifest)
    );
  }, [themeSnapshot, workspace, win.runtimeState, bridgeRef, grantedAppRef]);

  useEffect(() => {
    if (
      win.runtimeState === 'idle' ||
      sessionStatus !== 'authenticated' ||
      !user ||
      !grantedAppRef.current.grantedCapabilities.includes('session:summary')
    ) {
      return;
    }
    bridgeRef.current?.sendEvent(
      'session.userUpdated',
      buildSdkUserUpdatedPayload(
        user as Parameters<typeof buildSdkUserUpdatedPayload>[0]
      )
    );
  }, [user, sessionStatus, win.runtimeState, bridgeRef, grantedAppRef]);

  useEffect(() => {
    if (isUnloaded) return;
    let prevRef = core.getState().lastBusinessContext ?? null;
    return core.store.subscribe((nextState) => {
      const nextRef = nextState.lastBusinessContext ?? null;
      if (nextRef === prevRef) return;
      prevRef = nextRef;
      if (
        win.runtimeState === 'idle' ||
        !grantedAppRef.current.grantedCapabilities.includes('context:read')
      ) {
        return;
      }
      bridgeRef.current?.sendEvent(
        'context.businessChanged',
        toSdkActiveBusinessContext(nextState, nextRef)
      );
    });
  }, [core, isUnloaded, win.runtimeState, bridgeRef, grantedAppRef]);

  useEffect(() => {
    const bridge = bridgeRef.current;
    if (!bridge) return;
    if (!user || sessionStatus === 'unauthenticated') {
      bridge.dispose();
    } else if (sessionStatus === 'locked') {
      bridge.setFrozen(true);
    } else if (sessionStatus === 'authenticated') {
      bridge.setFrozen(false);
    }
  }, [user, sessionStatus, bridgeRef]);

  useEffect(() => {
    if (isUnloaded || win.mode === 'minimized') return;
    const onWindowBlur = () => {
      if (iframeRef.current && document.activeElement === iframeRef.current) {
        core.focusWindow(win.id);
      }
    };
    window.addEventListener('blur', onWindowBlur);
    return () => window.removeEventListener('blur', onWindowBlur);
  }, [core, win.id, win.mode, isUnloaded, iframeRef]);
}
