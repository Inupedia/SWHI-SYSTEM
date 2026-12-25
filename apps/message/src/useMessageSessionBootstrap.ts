import { useCallback, useEffect, useRef, useState } from 'react';
import type { SdkUserSummary } from '@swhi/system-contracts';
import { createWorkspaceClient, type WorkspaceClient } from '@swhi/system-sdk';
import {
  bindStandaloneTheme,
  bindWorkspaceTheme,
  shadcnAdapter,
} from '@swhi/system-theme-adapters';
import { setActiveMessageWorkspaceSdk } from './agent-actions-client';
import {
  getAuthSession,
  logoutMessageSession,
  MessageApiError,
  redeemLaunchTicket,
  type MessageAuthSession,
} from './api';

export type BootState = 'loading' | 'ready' | 'locked' | 'error';

export function useMessageSessionBootstrap(params: {
  onOpenRoute?: (route: string) => void;
  onWindowBecameActive: () => void;
  onSessionReady: () => Promise<void>;
  onSessionReset?: () => void;
}) {
  const sdkRef = useRef<WorkspaceClient | null>(null);
  const [sdkConnected, setSdkConnected] = useState(false);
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
  const authSessionRef = useRef<MessageAuthSession | null>(null);
  authSessionRef.current = authSession;
  const [hostUser, setHostUser] = useState<SdkUserSummary | null>(null);
  const bootstrapRef = useRef<() => Promise<void>>(async () => {});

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
          setActiveMessageWorkspaceSdk(sdk);
          setSdkConnected(true);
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
            const activeUserId = authSessionRef.current?.user.id;
            if (activeUserId && activeUserId !== updated.id) {
              setAuthSession(null);
              callbacksRef.current.onSessionReset?.();
              void bootstrapRef.current();
            }
          });
        }

        if (!mountedRef.current || epoch !== sessionEpochRef.current) return;

        // Always resolve the authoritative Host user identity BEFORE checking the
        // business cookie so fast user switches can never reuse a previous user's session.
        let resolvedHostUser: SdkUserSummary | null = null;
        if (sdk) {
          resolvedHostUser = await sdk.session.getUserSummary().catch(() => null);
          if (!mountedRef.current || epoch !== sessionEpochRef.current) return;
          setHostUser(resolvedHostUser);
        }

        let session: MessageAuthSession | null = null;
        let existing: MessageAuthSession | null = null;
        try {
          existing = await getAuthSession({ forceVerify: true });
        } catch (err) {
          if (!mountedRef.current || epoch !== sessionEpochRef.current) return;
          if (err instanceof MessageApiError && err.status === 423) {
            setBootState('locked');
            return;
          }
          if (!sdk) throw err;
        }

        if (!mountedRef.current || epoch !== sessionEpochRef.current) return;

        if (sdk) {
          const identityMatches = Boolean(
            existing?.authenticated &&
              existing.user &&
              resolvedHostUser &&
              existing.user.id === resolvedHostUser.id &&
              existing.user.login === resolvedHostUser.login
          );
          if (identityMatches && existing) {
            session = existing;
          } else {
            if (existing?.authenticated) {
              callbacksRef.current.onSessionReset?.();
              await logoutMessageSession();
              if (!mountedRef.current || epoch !== sessionEpochRef.current) return;
            }
            const ticket = await sdk.session.getLaunchTicket();
            if (!mountedRef.current || epoch !== sessionEpochRef.current) return;
            session = await redeemLaunchTicket(ticket.ticket);
          }
        } else {
          session = existing;
        }

        if (!mountedRef.current || epoch !== sessionEpochRef.current) return;
        if (authSessionRef.current && session && authSessionRef.current.user.id !== session.user.id) {
          callbacksRef.current.onSessionReset?.();
        }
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
  bootstrapRef.current = bootstrapSession;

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
      setActiveMessageWorkspaceSdk(null);
      setSdkConnected(false);
    };
  }, [bootstrapSession]);

  return {
    sdkRef,
    sdkConnected,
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
