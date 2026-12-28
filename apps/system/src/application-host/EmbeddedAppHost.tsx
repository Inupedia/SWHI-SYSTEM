import React, { useEffect, useRef, useState } from 'react';
import {
  RPC_PROTOCOL,
  RPC_VERSION,
  type GrantedApp,
  type WindowInstance,
} from '@swhi/system-contracts';
import { Lock } from '@swhi/system-ui/icons';
import { useSystemCore } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import {
  registerSpotlightWindowExecutor,
  unregisterSpotlightWindowExecutor,
} from '../spotlight/command-dispatcher';
import {
  registerClientAiToolExecutor,
  unregisterClientAiToolExecutor,
} from '../spotlight/client-ai-tool-registry';
import {
  registerClipboardWindowTarget,
  unregisterClipboardWindowTarget,
} from '../clipboard/clipboard-target-registry';
import {
  registerContextMenuWindowTarget,
  unregisterContextMenuWindowTarget,
} from '../context-menu/context-menu-coordinator';
import {
  HostRpcBridge,
  resolveHandshakeReadyAction,
  resolveIframeLoadTransition,
} from './host-rpc-bridge';
import {
  buildIframeAllowAttribute,
  buildIframeSrc,
  buildSandboxAttribute,
} from './iframe-sandbox';
import { AppLaunchSplash, renderEmbeddedAppGuardState } from './EmbeddedAppStates';
import { useEmbeddedAppBridgeSync } from './useEmbeddedAppBridgeSync';
import { useEmbeddedAppSync } from './useEmbeddedAppSync';
import { buildEmbeddedAppBridgeHandlers } from './useEmbeddedAppRpcHandlers';

export interface EmbeddedAppHostProps {
  win: WindowInstance;
  grantedApp: GrantedApp;
}

const HOST_BOOT_NONCE = String(Date.now());

export const EmbeddedAppHost: React.FC<EmbeddedAppHostProps> = ({ win, grantedApp }) => {
  const core = useSystemCore();
  const workspace = useWorkspace();
  const themeSnapshot = useWorkspaceSnapshot((s) => s.themeSnapshot);
  const sessionStatus = useWorkspaceSnapshot((s) => s.session?.status ?? null);
  const sessionEpoch = useWorkspaceSnapshot((s) => s.sessionEpoch);
  const user = useWorkspaceSnapshot((s) => s.session?.user ?? null);

  const [accessEntries, setAccessEntries] = useState<Record<string, { entry: string }>>({});
  const [accessLoading, setAccessLoading] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [accessRetry, setAccessRetry] = useState(0);
  const accessKeyRef = useRef<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const bridgeRef = useRef<HostRpcBridge | null>(null);
  const grantedAppRef = useRef(grantedApp);
  grantedAppRef.current = grantedApp;
  const generationRef = useRef(0);
  // Tracks whether the current bridge generation has already observed its document `load` event.
  // - Initial mount (Order B: fast handshake before load): first `onLoad` sees `false` -> probes liveness (new SDK) or marks UNVERIFIED (legacy SDK).
  // - Subsequent reload without `handshake:ready`: `onLoad` sees `true` -> confirms DISCONNECTED, clears dynamic commands & rotates bridge token.
  const loadSeenForCurrentBridgeRef = useRef(false);
  const resetBridgeForDisconnectedRef = useRef<(() => void) | null>(null);

  const grantedCapabilitiesKey = [...grantedApp.grantedCapabilities].sort().join(',');
  const appConfigKey = `${grantedApp.manifest.id}@rev:${grantedApp.revision}@caps:${grantedCapabilitiesKey}@trust:${grantedApp.manifest.trustMode}`;
  const seenConfigKeysRef = useRef<string[]>([appConfigKey]);
  let configVersion = seenConfigKeysRef.current.indexOf(appConfigKey);
  if (configVersion === -1) {
    seenConfigKeysRef.current.push(appConfigKey);
    configVersion = seenConfigKeysRef.current.length - 1;
  }

  // Synchronously derive mountKey from Core's monotonic `mountVersion` + config version so
  // failed/unloaded recovery renders the new iframe key on the VERY FIRST render (single HTTP GET,
  // eliminating double-GET remounts). Benign catalog refreshes with identical config keep the live port.
  const coreMountVersion = win.mountVersion ?? 0;
  const mountKey = configVersion === 0 ? `${sessionEpoch}-${coreMountVersion}` : `${sessionEpoch}-${coreMountVersion}-${configVersion}`;
  const initialRouteRef = useRef(win.route);
  const lastMountKeyRef = useRef(mountKey);
  if (lastMountKeyRef.current !== mountKey) {
    lastMountKeyRef.current = mountKey;
    initialRouteRef.current = win.route;
  }

  const entryOrigin = new URL(grantedApp.manifest.entry).origin;
  const hostOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const isSameOriginConflict =
    grantedApp.manifest.trustMode === 'trusted_internal' && entryOrigin === hostOrigin;

  const isUnloaded = win.runtimeState === 'unloaded';

  // Generated apps receive a short-lived gateway entry from the trusted backend.
  // It is kept only in memory and never persisted; the iframe is not mounted until
  // the exact-origin entry has been validated by the WorkspaceController.
  const requiresAccessEntry = grantedApp.manifest.id.startsWith('factory.generated.');
  const accessKey = `${grantedApp.manifest.id}@${grantedApp.revision}@${sessionEpoch}`;
  const accessEntry =
    requiresAccessEntry && accessKeyRef.current === accessKey
      ? accessEntries[grantedApp.manifest.id]?.entry
      : undefined;
  const accessReady = !requiresAccessEntry || Boolean(accessEntry);

  useEffect(() => {
    if (!requiresAccessEntry || isUnloaded) return;
    const appId = grantedApp.manifest.id;
    let cancelled = false;

    setAccessLoading(true);
    setAccessError(null);
    workspace
      .getAppAccessEntry(appId)
      .then(({ entry }) => {
        if (cancelled || workspace.getSnapshot().sessionEpoch !== sessionEpoch) return;
        accessKeyRef.current = accessKey;
        setAccessEntries((prev) => ({ ...prev, [appId]: { entry } }));
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setAccessError(err instanceof Error ? err.message : '无法获取应用访问凭证');
      })
      .finally(() => {
        if (!cancelled) setAccessLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    requiresAccessEntry,
    isUnloaded,
    accessKey,
    accessRetry,
    sessionEpoch,
    workspace,
    grantedApp.manifest.id,
  ]);

  // A suspended generated-app window must fetch a fresh gateway entry on resume.
  useEffect(() => {
    if (isUnloaded) accessKeyRef.current = null;
  }, [isUnloaded]);

  // Create & tear down per-mount HostRpcBridge, supporting seamless iframe reload re-handshake via Window Generation (P0-04)
  useEffect(() => {
    const activeApp = grantedAppRef.current;
    if (
      isUnloaded ||
      !accessReady ||
      activeApp.manifest.trustMode !== 'trusted_internal' ||
      isSameOriginConflict
    ) {
      return;
    }

    const createBridgeForGeneration = (opts?: {
      loadAlreadyObserved?: boolean;
      initialState?: 'STARTING' | 'DISCONNECTED';
    }): HostRpcBridge => {
      const currentApp = grantedAppRef.current;
      if (bridgeRef.current) {
        const previousToken = bridgeRef.current.bridgeToken;
        bridgeRef.current.dispose();
        unregisterSpotlightWindowExecutor(win.id, previousToken);
        unregisterContextMenuWindowTarget(win.id, previousToken);
        core.clearWindowCommands(win.id);
        workspace.filesIntentRouter.cancelByCallerInstance(win.instanceId, 'iframe_reloaded');
      }
      generationRef.current += 1;
      loadSeenForCurrentBridgeRef.current = opts?.loadAlreadyObserved ?? false;
      const capturedGeneration = generationRef.current;
      const capturedEpoch = workspace.getSnapshot().sessionEpoch;

      const isStale = () =>
        generationRef.current !== capturedGeneration ||
        workspace.getSnapshot().sessionEpoch !== capturedEpoch;

      let createdBridge: HostRpcBridge | null = null;
      const bridge = new HostRpcBridge({
        grantedApp: currentApp,
        instanceId: win.instanceId,
        windowId: win.id,
        generation: capturedGeneration,
        sessionEpoch: capturedEpoch,
        initialState: opts?.initialState ?? 'STARTING',
        handshakeTimeoutMs: 25_000,
        handlers: buildEmbeddedAppBridgeHandlers({
          core,
          workspace,
          windowId: win.id,
          instanceId: win.instanceId,
          currentApp,
          isStale,
          getBridge: () => createdBridge,
          getActiveBridgeRef: () => bridgeRef.current,
          onMarkLoadSeen: () => {
            loadSeenForCurrentBridgeRef.current = true;
          },
          onConfirmedDisconnectedReset: () => {
            resetBridgeForDisconnectedRef.current?.();
          },
        }),
      });
      createdBridge = bridge;

      if (workspace.getSnapshot().session?.status === 'locked') {
        bridge.setFrozen(true);
      }

      bridgeRef.current = bridge;
      registerSpotlightWindowExecutor(
        win.id,
        win.instanceId,
        capturedGeneration,
        (invocation, execOpts) => bridge.invokeSpotlightCommand(invocation, execOpts),
        bridge.bridgeToken,
        {
          getConnectionState: () => bridge.getConnectionState(),
          waitForProbeSettlement: (waitOpts) => bridge.waitForProbeSettlement(waitOpts),
          deliverUnverifiedRoute: (route) =>
            bridge.sendEvent('navigation.openRoute', { route }, { allowUnverified: true }),
        }
      );
      registerClientAiToolExecutor(
        currentApp.manifest.id,
        win.id,
        (inv, t) => bridge.invokeClientAiTool(inv, t),
        () => bridge.isClientAiToolReady()
      );
      registerClipboardWindowTarget(win.id, {
        token: bridge.bridgeToken,
        focusIframe: () => iframeRef.current?.focus({ preventScroll: true }),
        sendPaste: (payload) => bridge.sendEvent('clipboard.pasteText', payload),
        sendDragState: (payload) => bridge.sendEvent('clipboard.dragStateChanged', payload),
      });
      registerContextMenuWindowTarget(win.id, {
        token: bridge.bridgeToken,
        grantedApp: currentApp,
        getIframeElement: () => iframeRef.current,
        focusIframe: () => iframeRef.current?.focus({ preventScroll: true }),
        sendAction: (payload) => bridge.sendEvent('contextMenu.action', payload),
        sendDismissLocal: () => bridge.sendEvent('contextMenu.dismissLocal', {}),
      });
      bridge.armHandshakeTimeout();
      return bridge;
    };

    resetBridgeForDisconnectedRef.current = () => {
      createBridgeForGeneration({ loadAlreadyObserved: true, initialState: 'DISCONNECTED' });
    };

    createBridgeForGeneration({ loadAlreadyObserved: false, initialState: 'STARTING' });

    // Listen for iframe SDK handshake:ready signal — handles BOTH initial mount AND iframe internal reloads (P0-04)!
    const onWindowMessage = (event: MessageEvent) => {
      const iframeWin = iframeRef.current?.contentWindow;
      const current = bridgeRef.current;
      if (!iframeWin || !current) return;
      if (!current.validateWindowMessageSource(event.source, iframeWin, event.origin)) return;

      const data = event.data as {
        protocol?: string;
        version?: number;
        kind?: string;
        clientConnectionId?: string;
      } | null;
      if (
        !data ||
        data.protocol !== RPC_PROTOCOL ||
        data.version !== RPC_VERSION ||
        data.kind !== 'handshake:ready'
      ) {
        return;
      }

      const incomingConnectionId =
        typeof data.clientConnectionId === 'string' &&
        data.clientConnectionId.trim().length > 0 &&
        data.clientConnectionId.length <= 128
          ? data.clientConnectionId
          : undefined;

      const action = resolveHandshakeReadyAction({
        bridgeDisposed: current.isDisposed(),
        handshakeComplete: current.isHandshakeComplete(),
        handshakeInitiated: current.hasInitiatedHandshake(),
        connectionState: current.getConnectionState(),
        currentConnectionId: current.getClientConnectionId(),
        incomingConnectionId,
      });
      if (action === 'ignore_duplicate') {
        return;
      }

      const activeBridge =
        action === 'rotate_bridge'
          ? createBridgeForGeneration({ loadAlreadyObserved: false, initialState: 'STARTING' })
          : current;

      try {
        activeBridge.initiateHandshake(iframeWin, incomingConnectionId);
      } catch (err) {
        core.markAppFailed(
          win.instanceId,
          'INTERNAL',
          err instanceof Error ? err.message : '握手初始化失败'
        );
      }
    };
    window.addEventListener('message', onWindowMessage);

    const unsubRoute = core.events.on('window.routeChanged', (evt) => {
      if (evt.windowId === win.id) {
        bridgeRef.current?.sendEvent('navigation.openRoute', { route: evt.route });
      }
    });

    return () => {
      window.removeEventListener('message', onWindowMessage);
      unsubRoute();
      resetBridgeForDisconnectedRef.current = null;
      loadSeenForCurrentBridgeRef.current = false;
      const previousToken = bridgeRef.current?.bridgeToken;
      unregisterSpotlightWindowExecutor(win.id, previousToken ?? generationRef.current);
      unregisterClipboardWindowTarget(win.id, previousToken ?? generationRef.current);
      unregisterContextMenuWindowTarget(win.id, previousToken ?? generationRef.current);
      unregisterClientAiToolExecutor(win.id);
      core.clearWindowCommands(win.id);
      workspace.filesIntentRouter.cancelByCallerInstance(win.instanceId, 'iframe_unmounted');
      generationRef.current += 1;
      bridgeRef.current?.dispose();
      bridgeRef.current = null;
    };
  }, [appConfigKey, win.instanceId, win.id, core, workspace, mountKey, sessionEpoch, isSameOriginConflict, isUnloaded, accessReady]);

  useEmbeddedAppBridgeSync({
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
  });

  useEmbeddedAppSync({
    core,
    workspace,
    win,
    isUnloaded,
    bridgeRef,
    sessionStatus,
  });

  const handleIframeLoad = () => {
    const bridge = bridgeRef.current;
    if (!bridge) return;
    const transition = resolveIframeLoadTransition({
      loadSeenForCurrentBridge: loadSeenForCurrentBridgeRef.current,
      connectionState: bridge.getConnectionState(),
      supportsLivenessPing: bridge.supportsLivenessPing(),
    });
    if (transition === 'mark_disconnected') {
      if (bridge.getConnectionState() === 'DISCONNECTED') {
        bridge.armHandshakeTimeout();
      } else {
        bridge.markDisconnected();
      }
      return;
    }
    if (transition === 'probe_liveness') {
      // Unknown first `load` on an already-handshaked new-SDK bridge:
      // two-phase bounded liveness probe (400ms PROBING -> +900ms UNRESPONSIVE -> DISCONNECTED).
      void bridge.startLivenessProbe();
      return;
    }
    if (transition === 'mark_unverified') {
      // Legacy SDK without liveness ping: keep port & dynamic commands alive while surfacing UNVERIFIED
      // so Host never closes Spotlight pretending navigation succeeded on an interrupted load.
      loadSeenForCurrentBridgeRef.current = true;
      bridge.markUnverified();
      return;
    }
    loadSeenForCurrentBridgeRef.current = true;
    bridge.armHandshakeTimeout();
  };

  const guardView = renderEmbeddedAppGuardState({
    win,
    grantedApp,
    isSameOriginConflict,
    isUnloaded,
    requiresAccessEntry,
    accessError,
    accessLoading,
    accessEntry,
    core,
    onRetryAccess: () => setAccessRetry((value) => value + 1),
  });
  if (guardView) {
    return guardView;
  }

  return (
    <div className="relative h-full w-full">
      {sessionStatus === 'locked' && (
        <div
          data-testid={`app-host-frozen-${grantedApp.manifest.id}`}
          className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-background/90 text-muted-foreground backdrop-blur-md"
        >
          <Lock className="h-5 w-5" />
          <span className="text-supporting">会话已锁屏，应用通信已冻结</span>
        </div>
      )}

      {win.status === 'loading' && (
        <AppLaunchSplash
          key="launch-splash"
          app={grantedApp}
          testId={`app-host-loading-${grantedApp.manifest.id}`}
          message="正在建立受控连接…"
        />
      )}

      <iframe
        key={mountKey}
        ref={iframeRef}
        title={grantedApp.manifest.name}
        data-testid={`app-host-iframe-${grantedApp.manifest.id}`}
        src={buildIframeSrc(
          accessEntry ?? grantedApp.manifest.entry,
          initialRouteRef.current,
          requiresAccessEntry ? undefined : `${HOST_BOOT_NONCE}-${mountKey}`
        )}
        sandbox={buildSandboxAttribute(grantedApp)}
        allow={buildIframeAllowAttribute(grantedApp)}
        referrerPolicy="no-referrer"
        onLoad={handleIframeLoad}
        className="h-full w-full border-0 bg-transparent"
      />
    </div>
  );
};
