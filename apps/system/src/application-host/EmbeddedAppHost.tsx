import React, { useEffect, useRef, useState } from 'react';
import { RPC_PROTOCOL, RPC_VERSION, type GrantedApp, type WindowInstance } from '@swhi/system-contracts';
import { Button } from '@swhi/system-ui';
import { AlertCircle, Loader2, RotateCcw } from 'lucide-react';
import { useSystemCore } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { HostRpcBridge } from './host-rpc-bridge';

export interface EmbeddedAppHostProps {
  win: WindowInstance;
  grantedApp: GrantedApp;
}

function buildIframeSrc(entry: string, route: string): string {
  const url = new URL(entry);
  if (route && route !== '/') {
    // Preserve entry path while passing initial route cleanly via query without breaking origin
    url.searchParams.set('swhi_route', route);
  }
  return url.toString();
}

function buildSandboxAttribute(grantedApp: GrantedApp): string {
  const tokens = ['allow-scripts'];
  if (grantedApp.manifest.sandbox.allowForms) {
    tokens.push('allow-forms');
  }
  // allow-same-origin is permitted ONLY when explicitly audited in manifest AND app is cross-origin
  // from the Host (so same-origin policy still isolates the app from Host cookies/DOM, plan.md §9.4).
  const entryOrigin = new URL(grantedApp.manifest.entry).origin;
  const hostOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  if (grantedApp.manifest.sandbox.allowSameOrigin && entryOrigin !== hostOrigin) {
    tokens.push('allow-same-origin');
  }
  // Explicitly NEVER enable allow-top-navigation, allow-popups, allow-downloads by default (plan.md §9.4)
  return tokens.join(' ');
}

export const EmbeddedAppHost: React.FC<EmbeddedAppHostProps> = ({ win, grantedApp }) => {
  const core = useSystemCore();
  const workspace = useWorkspace();
  const resolvedTheme = useWorkspaceSnapshot((s) => s.resolvedTheme);
  const reduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const user = useWorkspaceSnapshot((s) => s.session?.user ?? null);

  const [mountKey, setMountKey] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const bridgeRef = useRef<HostRpcBridge | null>(null);
  const initialRouteRef = useRef(win.route);
  const lastStatusRef = useRef(win.status);

  // Re-mount iframe with fresh nonce when retryApp transitions failed -> loading
  useEffect(() => {
    if (lastStatusRef.current === 'failed' && win.status === 'loading') {
      initialRouteRef.current = win.route;
      setMountKey((k) => k + 1);
    }
    lastStatusRef.current = win.status;
  }, [win.status, win.route]);

  // Create & tear down per-mount HostRpcBridge
  useEffect(() => {
    const bridge = new HostRpcBridge({
      grantedApp,
      instanceId: win.instanceId,
      windowId: win.id,
      handshakeTimeoutMs: 10_000,
      handlers: {
        getTheme: () => {
          const snap = workspace.getSnapshot();
          return {
            resolvedTheme: snap.resolvedTheme,
            reducedMotion: snap.preferences.accessibility.reduceMotion,
          };
        },
        getUserSummary: () => {
          const u = workspace.getSnapshot().session?.user;
          if (!u) return null;
          return { id: u.id, displayName: u.displayName, login: u.login };
        },
        getCurrentRoute: () => core.getState().windows[win.id]?.route ?? '/',
        onReady: () => {
          core.markAppReady(win.instanceId);
        },
        onHandshakeFailed: (code, message) => {
          core.markAppFailed(win.instanceId, code, message);
        },
        onSetTitle: (title) => {
          core.setWindowTitle(win.id, title);
        },
        onRequestClose: () => {
          core.closeWindow(win.id);
        },
        onMinimize: () => {
          core.minimizeWindow(win.id);
        },
        onFocus: () => {
          core.focusWindow(win.id);
        },
        onSetDirty: (dirty) => {
          core.setWindowDirty(win.id, dirty);
        },
        onCreateNotification: async (input) => {
          const created = await workspace.createNotification({
            sourceAppId: grantedApp.manifest.id,
            title: input.title,
            body: input.body,
            action: input.route
              ? {
                  kind: 'open-app',
                  appId: grantedApp.manifest.id,
                  route: input.route,
                  label: '查看详情',
                }
              : undefined,
          });
          return { id: created.id };
        },
        onPublishContext: (context) => {
          core.publishContext(win.id, context);
        },
      },
    });
    bridgeRef.current = bridge;
    bridge.armHandshakeTimeout();

    // Listen for iframe SDK handshake:ready signal, strictly validating source & allowedOrigins
    const onWindowMessage = (event: MessageEvent) => {
      const iframeWin = iframeRef.current?.contentWindow;
      if (!iframeWin || bridge.isDisposed() || bridge.hasInitiatedHandshake()) return;
      if (!bridge.validateWindowMessageSource(event.source, iframeWin, event.origin)) return;
      const data = event.data as { protocol?: string; version?: number; kind?: string } | null;
      if (
        data &&
        data.protocol === RPC_PROTOCOL &&
        data.version === RPC_VERSION &&
        data.kind === 'handshake:ready'
      ) {
        try {
          bridge.initiateHandshake(iframeWin);
        } catch (err) {
          core.markAppFailed(
            win.instanceId,
            'INTERNAL',
            err instanceof Error ? err.message : '握手初始化失败'
          );
        }
      }
    };
    window.addEventListener('message', onWindowMessage);

    const unsubRoute = core.events.on('window.routeChanged', (evt) => {
      if (evt.windowId === win.id) {
        bridge.sendEvent('navigation.openRoute', { route: evt.route });
      }
    });

    return () => {
      window.removeEventListener('message', onWindowMessage);
      unsubRoute();
      bridge.dispose();
      if (bridgeRef.current === bridge) {
        bridgeRef.current = null;
      }
    };
  }, [grantedApp, win.instanceId, win.id, core, workspace, mountKey]);

  // Push live theme changes over dedicated MessagePort
  useEffect(() => {
    bridgeRef.current?.sendEvent('theme.changed', {
      resolvedTheme,
      reducedMotion: reduceMotion,
    });
  }, [resolvedTheme, reduceMotion]);

  // Revoke bridge immediately if user logs out
  useEffect(() => {
    if (!user) {
      bridgeRef.current?.dispose();
    }
  }, [user]);

  const handleIframeLoad = () => {
    const bridge = bridgeRef.current;
    if (!bridge || bridge.isDisposed()) return;
    bridge.armHandshakeTimeout();
  };

  if (win.status === 'failed') {
    return (
      <div
        data-testid={`app-host-failed-${grantedApp.manifest.id}`}
        className="flex h-full w-full flex-col items-center justify-center gap-3 bg-background p-6 text-center text-foreground"
      >
        <AlertCircle className="h-8 w-8 text-destructive" aria-hidden="true" />
        <div className="text-sm font-semibold">「{grantedApp.manifest.name}」未能正常就绪</div>
        <p className="max-w-md text-xs text-muted-foreground">
          {win.errorMessage ?? '应用加载或 SDK 握手失败，桌面与其他窗口不受影响。'}
        </p>
        <div className="mt-1 flex gap-2">
          <Button
            size="sm"
            data-testid={`app-host-retry-${grantedApp.manifest.id}`}
            onClick={() => core.retryApp(win.instanceId)}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            重试加载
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

  return (
    <div className="relative h-full w-full">
      {win.status === 'loading' && (
        <div
          data-testid={`app-host-loading-${grantedApp.manifest.id}`}
          className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-background/95 text-muted-foreground"
        >
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          <span className="text-xs">正在与「{grantedApp.manifest.name}」建立受控连接…</span>
        </div>
      )}

      <iframe
        key={mountKey}
        ref={iframeRef}
        title={grantedApp.manifest.name}
        data-testid={`app-host-iframe-${grantedApp.manifest.id}`}
        src={buildIframeSrc(grantedApp.manifest.entry, initialRouteRef.current)}
        sandbox={buildSandboxAttribute(grantedApp)}
        referrerPolicy="no-referrer"
        onLoad={handleIframeLoad}
        className="h-full w-full border-0 bg-background"
      />
    </div>
  );
};
