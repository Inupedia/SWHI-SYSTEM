import { useCallback, useEffect, useRef, useState } from 'react';
import type { SdkUserSummary } from '@swhi/system-contracts';
import { createWorkspaceClient, type WorkspaceClient } from '@swhi/system-sdk';
import {
  bindStandaloneTheme,
  bindWorkspaceTheme,
  shadcnAdapter,
} from '@swhi/system-theme-adapters';
import {
  getAuthSession,
  MessageApiError,
  redeemLaunchTicket,
  type MessageAuthSession,
} from './api';

export type BootState = 'loading' | 'ready' | 'locked' | 'error';

export function useMessageSessionBootstrap(params: {
  onOpenNewDialog: () => void;
  onOpenRoute?: (route: string) => void;
  onWindowBecameActive: () => void;
  onSessionReady: () => Promise<void>;
}) {
  const sdkRef = useRef<WorkspaceClient | null>(null);
  const themeUnsubRef = useRef<(() => void) | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const initPromiseRef = useRef<Promise<void> | null>(null);
  const sessionEpochRef = useRef(0);
  const windowActiveRef = useRef(true);
  const callbacksRef = useRef(params);
  callbacksRef.current = params;

  const [bootState, setBootState] = useState<BootState>('loading');
  const [bootError, setBootError] = useState<string | null>(null);
  const [authSession, setAuthSession] = useState<MessageAuthSession | null>(null);
  const [hostUser, setHostUser] = useState<SdkUserSummary | null>(null);

  const bootstrapSession = useCallback(async () => {
    if (initPromiseRef.current) return initPromiseRef.current;
    const epoch = ++sessionEpochRef.current;
    setBootState('loading');
    setBootError(null);

    const run = (async () => {
      try {
        let sdk = sdkRef.current;
        if (!sdk && window.parent !== window) {
          const ac = new AbortController();
          abortRef.current?.abort();
          abortRef.current = ac;
          const created = await createWorkspaceClient({ signal: ac.signal });
          if (!mountedRef.current || ac.signal.aborted || epoch !== sessionEpochRef.current) {
            created.dispose();
            return;
          }
          sdk = created;
          sdkRef.current = sdk;
          themeUnsubRef.current?.();
          themeUnsubRef.current = bindWorkspaceTheme(sdk, { adapter: shadcnAdapter() });
          sdk.lifecycle.onStateChange((state) => {
            windowActiveRef.current = state === 'active';
            if (state === 'active') callbacksRef.current.onWindowBecameActive();
          });
          sdk.navigation.onOpenRoute((route) => {
            callbacksRef.current.onOpenRoute?.(route);
          });
          void sdk.app
            .getBootInfo()
            .then((info) => {
              if (info.initialRoute && info.initialRoute !== '/') {
                callbacksRef.current.onOpenRoute?.(info.initialRoute);
              }
            })
            .catch(() => {});
          sdk.session.onUserUpdated?.((updated) => {
            setHostUser((prev) =>
              prev && prev.id === updated.id ? { ...prev, ...updated } : updated
            );
          });
          void sdk.session
            .getUserSummary()
            .then((summary) => {
              setHostUser(summary);
            })
            .catch(() => {});
          sdk.spotlight.onExecuteCommand((invocation) => {
            if (invocation.commandId === 'message.new-conversation') {
              callbacksRef.current.onOpenNewDialog();
              return { status: 'accepted', message: '已打开新建会话窗口' };
            }
            return { status: 'rejected', code: 'REJECTED', message: '未知命令' };
          });
          await sdk.spotlight
            .setCommands([
              {
                id: 'message.new-conversation',
                title: '新建协作会话',
                subtitle: '在即时通讯中发起单聊或专业群聊',
                mode: 'navigate',
                route: '/new',
                keywords: ['消息', '会话', '群聊', 'message', 'IM'],
              },
            ])
            .catch(() => {});
        }

        if (!mountedRef.current || epoch !== sessionEpochRef.current) return;

        let session: MessageAuthSession | null = null;
        try {
          session = await getAuthSession();
        } catch (err) {
          if (!mountedRef.current || epoch !== sessionEpochRef.current) return;
          if (err instanceof MessageApiError && err.status === 423) {
            setBootState('locked');
            return;
          }
          if (sdk) {
            const ticket = await sdk.session.getLaunchTicket();
            if (!mountedRef.current || epoch !== sessionEpochRef.current) return;
            session = await redeemLaunchTicket(ticket.ticket);
          } else {
            throw err;
          }
        }

        if (!mountedRef.current || epoch !== sessionEpochRef.current) return;
        setAuthSession(session);
        setBootState('ready');
        await callbacksRef.current.onSessionReady();
      } catch (err) {
        if (!mountedRef.current || epoch !== sessionEpochRef.current) return;
        setBootError(err instanceof Error ? err.message : '初始化即时通讯会话失败');
        setBootState('error');
      } finally {
        if (epoch === sessionEpochRef.current) {
          initPromiseRef.current = null;
        }
      }
    })();

    initPromiseRef.current = run;
    return run;
  }, []);

  // Standalone appearance binding lives in its own effect so StrictMode remounts cleanly re-apply tokens.
  useEffect(() => {
    if (typeof window === 'undefined' || window.parent !== window) return;
    return bindStandaloneTheme({ adapter: shadcnAdapter() });
  }, []);

  // Forward Cmd/Ctrl+K inside Message directly to unified SWHI System Spotlight
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        !event.repeat &&
        !event.isComposing &&
        !event.altKey &&
        !event.shiftKey &&
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === 'k'
      ) {
        if (sdkRef.current) {
          event.preventDefault();
          event.stopPropagation();
          void sdkRef.current.spotlight.open().catch(() => {});
        }
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void bootstrapSession();
    return () => {
      mountedRef.current = false;
      sessionEpochRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
      initPromiseRef.current = null;
      themeUnsubRef.current?.();
      themeUnsubRef.current = null;
      sdkRef.current?.dispose();
      sdkRef.current = null;
    };
  }, [bootstrapSession]);

  return {
    sdkRef,
    sessionEpochRef,
    windowActiveRef,
    bootState,
    setBootState,
    bootError,
    setBootError,
    authSession,
    hostUser,
    bootstrapSession,
  };
}
