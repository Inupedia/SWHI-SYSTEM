import React, { useEffect, useRef, useState } from 'react';
import {
  RPC_PROTOCOL,
  RPC_VERSION,
  isAllowedFileActionAppId,
  type GrantedApp,
  type WindowInstance,
} from '@swhi/system-contracts';
import { AppIcon, Button } from '@swhi/system-ui';
import { AlertCircle, ExternalLink, Loader2, Lock, RotateCcw } from '@swhi/system-ui/icons';
import { useSystemCore } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import {
  notifySpotlightBridgeStateChanged,
  registerSpotlightWindowExecutor,
  unregisterSpotlightWindowExecutor,
} from '../spotlight/command-dispatcher';
import {
  HostRpcBridge,
  resolveHandshakeReadyAction,
  resolveIframeLoadTransition,
} from './host-rpc-bridge';
import { FilesIntentError } from './files-intent-router';

export interface EmbeddedAppHostProps {
  win: WindowInstance;
  grantedApp: GrantedApp;
}

const HOST_BOOT_NONCE = String(Date.now());

function buildIframeSrc(entry: string, route: string, cacheBust?: string): string {
  const url = new URL(entry);
  if (route && route !== '/') {
    // Preserve entry path while passing initial route cleanly via query without breaking origin
    url.searchParams.set('swhi_route', route);
  }
  if (cacheBust) {
    url.searchParams.set('_swhi_v', cacheBust);
  }
  return url.toString();
}

function buildSandboxAttribute(grantedApp: GrantedApp): string {
  const tokens = ['allow-scripts'];
  if (grantedApp.manifest.sandbox.allowForms) {
    tokens.push('allow-forms');
  }
  // P0-03: allow-same-origin is permitted ONLY for audited `trusted_internal` cross-origin apps
  // (browser SOP still isolates cross-origin iframe from Host cookies/DOM).
  const entryOrigin = new URL(grantedApp.manifest.entry).origin;
  const hostOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  if (
    grantedApp.manifest.trustMode === 'trusted_internal' &&
    grantedApp.manifest.sandbox.allowSameOrigin &&
    entryOrigin !== hostOrigin
  ) {
    tokens.push('allow-same-origin');
    if (isAllowedFileActionAppId(grantedApp.manifest.id) && grantedApp.manifest.sandbox.allowFileActions) {
      tokens.push('allow-downloads', 'allow-modals');
    }
  }
  // Navigation and popups remain blocked. Downloads and print are explicitly enabled by the audited Files manifest.
  return tokens.join(' ');
}

/**
 * Single launch splash for both launch phases (access credential -> controlled connection).
 * Both phases render it with the same key at the same tree position, so the app icon stays put
 * and only the status line changes. It fades in after 150ms so fast launches never flash, and
 * paints an opaque surface tinted like the window glass so the blank iframe never shows through.
 */
const AppLaunchSplash: React.FC<{ app: GrantedApp; message: string; testId: string }> = ({
  app,
  message,
  testId,
}) => (
  <div
    data-testid={testId}
    role="status"
    aria-live="polite"
    className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 p-6 text-center motion-safe:animate-[swhi-splash-in_220ms_ease-out_150ms_both]"
    style={{
      background: 'var(--swhi-window-surface)',
    }}
  >
    <AppIcon
      icon={app.manifest.icon}
      name={app.manifest.name}
      size={56}
      accentColor={app.manifest.accentColor}
    />
    <div className="text-control font-semibold text-foreground">{app.manifest.name}</div>
    <span className="inline-flex items-center gap-1.5 text-supporting text-muted-foreground">
      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
      <span key={message} className="motion-safe:animate-[swhi-splash-in_180ms_ease-out_both]">
        {message}
      </span>
    </span>
  </div>
);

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

      const bridge = new HostRpcBridge({
        grantedApp: currentApp,
        instanceId: win.instanceId,
        windowId: win.id,
        generation: capturedGeneration,
        sessionEpoch: capturedEpoch,
        initialState: opts?.initialState ?? 'STARTING',
        handshakeTimeoutMs: 25_000,
        handlers: {
          getTheme: () => workspace.getThemePayloadForApp(currentApp.manifest),
          getUserSummary: () => {
            if (isStale()) return null;
            const snap = workspace.getSnapshot();
            if (snap.session?.status !== 'authenticated' || !snap.session.user) return null;
            const u = snap.session.user;
            return {
              id: u.id,
              displayName: u.displayName,
              login: u.login,
              ...(u.enterpriseLogin ? { enterpriseLogin: u.enterpriseLogin } : {}),
              ...(u.avatar !== undefined ? { avatar: u.avatar } : {}),
              ...(u.avatarRevision !== undefined ? { avatarRevision: u.avatarRevision } : {}),
            };
          },
          getLaunchTicket: async () => {
            if (isStale()) {
              throw new Error('Stale window generation or session epoch');
            }
            return workspace.createLaunchTicket(currentApp.manifest.id);
          },
          getCurrentRoute: () => core.getState().windows[win.id]?.route ?? '/',
          onReady: () => {
            if (isStale()) return;
            core.markAppReady(win.instanceId);
          },
          onHandshakeFailed: (code, message) => {
            if (isStale()) return;
            core.markAppFailed(win.instanceId, code, message);
          },
          onSetTitle: (title) => {
            if (isStale()) return;
            core.setWindowTitle(win.id, title);
          },
          onRequestClose: () => {
            if (isStale()) return;
            window.dispatchEvent(
              new CustomEvent('swhi-window-action', { detail: { id: win.id, action: 'close' } })
            );
          },
          onMinimize: () => {
            if (isStale()) return;
            core.minimizeWindow(win.id);
          },
          onFocus: () => {
            if (isStale()) return;
            core.focusWindow(win.id);
          },
          onSetDirty: (dirty) => {
            if (isStale()) return;
            core.setWindowDirty(win.id, dirty);
          },
          onCreateNotification: async (input) => {
            if (isStale()) {
              throw new Error('Stale window generation or session epoch');
            }
            const created = await workspace.createNotification({
              sourceAppId: currentApp.manifest.id,
              title: input.title,
              body: input.body,
              action: input.route
                ? {
                    kind: 'open-app',
                    appId: currentApp.manifest.id,
                    route: input.route,
                    label: '查看详情',
                  }
                : undefined,
            });
            return { id: created.id };
          },
          onPublishContext: (context) => {
            if (isStale()) return;
            core.publishContext(win.id, context);
          },
          onSetSpotlightCommands: (commands) => {
            if (isStale()) return;
            core.setWindowCommands(win.id, commands);
          },
          onOpenSpotlight: () => {
            if (isStale()) return;
            core.setOverlay('spotlight');
          },
          onOpenApp: ({ appId, route }) => {
            if (isStale()) throw new Error('Stale window generation or session epoch');
            const res = workspace.openDeepLink(appId, route ?? '/');
            if (!res.ok) throw new Error(res.error ?? '无法打开目标应用');
          },
          onGetAiAvailability: () => {
            if (isStale()) throw new Error('Stale window generation or session epoch');
            return workspace.api.getAiAvailability(currentApp.manifest.id);
          },
          onConnectionStateChange: () => {
            if (isStale()) return;
            notifySpotlightBridgeStateChanged(win.id, bridge.bridgeToken);
          },
          onLivenessRecovered: () => {
            if (isStale() || bridgeRef.current !== bridge || bridge.isDisposed()) return;
            loadSeenForCurrentBridgeRef.current = true;
          },
          onConfirmedDisconnected: () => {
            if (isStale() || bridgeRef.current !== bridge || bridge.isDisposed()) return;
            workspace.filesIntentRouter.cancelByCallerInstance(win.instanceId, 'iframe_disconnected');
            resetBridgeForDisconnectedRef.current?.();
          },
          onFactoryRefreshCatalog: async () => {
            if (isStale()) {
              throw new Error('Stale window generation or session epoch');
            }
            await workspace.refreshCatalog();
          },
          onFactoryOpenPreview: async ({ previewId }) => {
            if (isStale()) {
              throw new Error('Stale window generation or session epoch');
            }
            await workspace.openPreview(previewId);
          },
          onFilesPick: async (input) => {
            if (isStale()) {
              throw new FilesIntentError('DISCONNECTED', 'Stale window generation or session epoch');
            }
            return workspace.filesIntentRouter.startPick(
              {
                callerAppId: currentApp.manifest.id,
                callerInstanceId: win.instanceId,
              },
              input
            );
          },
          onFilesOpen: ({ ref }) => {
            if (isStale()) {
              throw new FilesIntentError('DISCONNECTED', 'Stale window generation or session epoch');
            }
            workspace.filesIntentRouter.openReference('open', ref);
          },
          onFilesPreview: ({ ref }) => {
            if (isStale()) {
              throw new FilesIntentError('DISCONNECTED', 'Stale window generation or session epoch');
            }
            workspace.filesIntentRouter.openReference('preview', ref);
          },
          onFilesReveal: ({ ref }) => {
            if (isStale()) {
              throw new FilesIntentError('DISCONNECTED', 'Stale window generation or session epoch');
            }
            workspace.filesIntentRouter.openReference('reveal', ref);
          },
          onFilesIntentResolve: (payload) => {
            if (isStale()) {
              throw new FilesIntentError('DISCONNECTED', 'Stale window generation or session epoch');
            }
            workspace.filesIntentRouter.resolvePickIntent(currentApp.manifest.id, payload);
          },
          onFilesIntentCancel: (payload) => {
            if (isStale()) {
              throw new FilesIntentError('DISCONNECTED', 'Stale window generation or session epoch');
            }
            workspace.filesIntentRouter.cancelPickIntent(currentApp.manifest.id, payload);
          },
        },
      });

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
      core.clearWindowCommands(win.id);
      workspace.filesIntentRouter.cancelByCallerInstance(win.instanceId, 'iframe_unmounted');
      generationRef.current += 1;
      bridgeRef.current?.dispose();
      bridgeRef.current = null;
    };
  }, [appConfigKey, win.instanceId, win.id, core, workspace, mountKey, sessionEpoch, isSameOriginConflict, isUnloaded, accessReady]);

  // Notify live iframe when runtime state shifts between active <-> idle.
  // Fix 4: Automatic 5-min unload is intentionally disabled until full app draft persistence / dirty-state
  // contracts are in place so unpersisted form/workspace state is never silently dropped while minimized.
  // Users can still manually unload clean windows via Dock right-click ("挂起释放内存").
  useEffect(() => {
    if (win.runtimeState === 'active' || win.runtimeState === 'idle') {
      bridgeRef.current?.sendEvent('lifecycle.stateChanged', { state: win.runtimeState });
      // Sync latest theme & user profile snapshot when an idle/hidden app returns to active foreground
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
          const u = snap.session.user;
          bridgeRef.current?.sendEvent('session.userUpdated', {
            id: u.id,
            displayName: u.displayName,
            login: u.login,
            ...(u.enterpriseLogin ? { enterpriseLogin: u.enterpriseLogin } : {}),
            ...(u.avatar !== undefined ? { avatar: u.avatar } : {}),
            ...(u.avatarRevision !== undefined ? { avatarRevision: u.avatarRevision } : {}),
          });
        }
      }
    }
  }, [win.runtimeState, workspace]);

  // Push host-resolved theme snapshot over dedicated MessagePort (never remounts iframe)
  useEffect(() => {
    if (win.runtimeState === 'idle') return;
    bridgeRef.current?.sendEvent(
      'theme.changed',
      workspace.getThemePayloadForApp(grantedAppRef.current.manifest)
    );
  }, [themeSnapshot, workspace, win.runtimeState]);

  // Push updated user profile (e.g. avatar changes) over dedicated MessagePort without remounting iframe
  useEffect(() => {
    if (
      win.runtimeState === 'idle' ||
      sessionStatus !== 'authenticated' ||
      !user ||
      !grantedAppRef.current.grantedCapabilities.includes('session:summary')
    ) {
      return;
    }
    bridgeRef.current?.sendEvent('session.userUpdated', {
      id: user.id,
      displayName: user.displayName,
      login: user.login,
      ...(user.enterpriseLogin ? { enterpriseLogin: user.enterpriseLogin } : {}),
      ...(user.avatar !== undefined ? { avatar: user.avatar } : {}),
      ...(user.avatarRevision !== undefined ? { avatarRevision: user.avatarRevision } : {}),
    });
  }, [user, sessionStatus, win.runtimeState]);

  // P0-04: Freeze bridge on Lock Screen, unfreeze on authenticated unlock, permanently dispose on logout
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
  }, [user, sessionStatus]);

  // Focus this window automatically if browser focus moves from host chrome straight into its iframe
  useEffect(() => {
    if (isUnloaded || win.mode === 'minimized') return;
    const onWindowBlur = () => {
      if (iframeRef.current && document.activeElement === iframeRef.current) {
        core.focusWindow(win.id);
      }
    };
    window.addEventListener('blur', onWindowBlur);
    return () => window.removeEventListener('blur', onWindowBlur);
  }, [core, win.id, win.mode, isUnloaded]);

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

  // P0-03: External Link trust mode (no iframe, no SDK bridge, safe noopener/noreferrer launch)
  if (grantedApp.manifest.trustMode === 'external_link') {
    return (
      <div
        data-testid={`app-host-external-${grantedApp.manifest.id}`}
        className="flex h-full w-full flex-col items-center justify-center gap-3 bg-background p-6 text-center text-foreground"
      >
        <ExternalLink className="h-8 w-8 text-primary" aria-hidden="true" />
        <div className="text-section-title font-semibold">{grantedApp.manifest.name}</div>
        <p className="max-w-md text-supporting text-muted-foreground">
          该应用配置为独立外部链接模式（external_link），不嵌入工作空间 iframe，也不建立 SDK 通信。
        </p>
        <Button
          size="sm"
          onClick={() => window.open(grantedApp.manifest.entry, '_blank', 'noopener,noreferrer')}
        >
          <ExternalLink className="h-3.5 w-3.5" />
          在新标签页打开
        </Button>
      </div>
    );
  }

  // P0-03: Fail closed on unsupported trustMode or unsafe same-origin embedding
  if (grantedApp.manifest.trustMode !== 'trusted_internal' || isSameOriginConflict) {
    return (
      <div
        data-testid={`app-host-unsupported-${grantedApp.manifest.id}`}
        className="flex h-full w-full flex-col items-center justify-center gap-3 bg-background p-6 text-center text-foreground"
      >
        <AlertCircle className="h-8 w-8 text-destructive" aria-hidden="true" />
        <div className="text-section-title font-semibold">无法以当前安全策略启动「{grantedApp.manifest.name}」</div>
        <p className="max-w-md text-supporting text-muted-foreground">
          {isSameOriginConflict
            ? '受信任内部应用必须部署在独立 Origin，禁止与桌面宿主同源加载（防止绕过 iframe 沙箱隔离）。'
            : `当前阶段不支持 trustMode="${grantedApp.manifest.trustMode}"。`}
        </p>
      </div>
    );
  }

  if (win.status === 'failed') {
    return (
      <div
        data-testid={`app-host-failed-${grantedApp.manifest.id}`}
        className="flex h-full w-full flex-col items-center justify-center gap-3 bg-background p-6 text-center text-foreground"
      >
        <AlertCircle className="h-8 w-8 text-destructive" aria-hidden="true" />
        <div className="text-section-title font-semibold">「{grantedApp.manifest.name}」未能正常就绪</div>
        <p className="max-w-md text-supporting text-muted-foreground">
          {win.errorMessage ?? '应用加载或 SDK 握手失败，桌面与其他窗口不受影响。'}
        </p>
        <div className="mt-1 flex gap-2">
          <Button
            size="sm"
            data-testid={`app-host-retry-${grantedApp.manifest.id}`}
            onClick={() => core.retryApp(win.instanceId, { force: true })}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {win.dirty ? '放弃未保存状态并重试加载' : '重试加载'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => core.closeWindow(win.id, { force: true })}
          >
            关闭窗口
          </Button>
        </div>
      </div>
    );
  }

  if (isUnloaded) {
    return (
      <div
        data-testid={`app-host-unloaded-${grantedApp.manifest.id}`}
        className="flex h-full w-full flex-col items-center justify-center gap-3 bg-background p-6 text-center text-muted-foreground"
      >
        <span className="max-w-md text-supporting">
          「{grantedApp.manifest.name}」已挂起释放内存，恢复后将按当前路径重新加载
        </span>
        <Button size="sm" onClick={() => core.restoreWindow(win.id)}>
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          立即恢复
        </Button>
      </div>
    );
  }

  if (requiresAccessEntry && accessError) {
    return (
      <div
        data-testid={`app-host-access-error-${grantedApp.manifest.id}`}
        className="flex h-full w-full flex-col items-center justify-center gap-3 bg-background p-6 text-center text-foreground"
      >
        <AlertCircle className="h-8 w-8 text-destructive" aria-hidden="true" />
        <div className="text-section-title font-semibold">无法打开「{grantedApp.manifest.name}」</div>
        <p className="max-w-md text-supporting text-muted-foreground">{accessError}</p>
        <div className="mt-1 flex gap-2">
          <Button
            size="sm"
            data-testid={`app-host-access-retry-${grantedApp.manifest.id}`}
            onClick={() => setAccessRetry((value) => value + 1)}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            重试获取访问凭证
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => core.closeWindow(win.id, { force: true })}
          >
            关闭窗口
          </Button>
        </div>
      </div>
    );
  }

  if (requiresAccessEntry && (accessLoading || !accessEntry)) {
    return (
      <div className="relative h-full w-full">
        <AppLaunchSplash
          key="launch-splash"
          app={grantedApp}
          testId={`app-host-access-loading-${grantedApp.manifest.id}`}
          message="正在获取受信任访问凭证…"
        />
      </div>
    );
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
        allow={
          grantedApp.manifest.id.startsWith('factory.generated.') ||
          grantedApp.manifest.id.startsWith('factory.preview.')
            ? 'clipboard-write'
            : undefined
        }
        referrerPolicy="no-referrer"
        onLoad={handleIframeLoad}
        className="h-full w-full border-0 bg-transparent"
      />
    </div>
  );
};
