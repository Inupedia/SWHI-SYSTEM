import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  FilesIntentCancelPayload,
  FilesIntentResolvePayload,
  StorageLocation,
  WorkspaceContextRef,
} from '@swhi/system-contracts';
import {
  createWorkspaceClient,
  type SdkUserSummary,
  type WorkspaceClient,
} from '@swhi/system-sdk';
import {
  bindStandaloneTheme,
  bindWorkspaceTheme,
  shadcnAdapter,
} from '@swhi/system-theme-adapters';
import { checkFileSession, logoutFileSession, redeemFileLaunchTicket } from '../../api';
import {
  upsertFilesDirectoryAvatars,
  upsertFilesUserAvatar,
} from './files-user-avatars';
import { setActiveFilesWorkspaceSdk } from './files-sdk-bridge';
import type { LocalMountState } from '../../local-fs';
import { parseFilesIntentRoute, type FilesIntentRoute } from '../intents/files-intent';
import { resolveFilesRoute, type Directory } from '../navigator/useFilesNavigation';
import {
  buildFilesSpotlightCommands,
  createFilesSpotlightController,
} from '../spotlight/filesSpotlight';

export interface UseFilesSessionOptions {
  section: Directory;
  locations: StorageLocation[];
  locationsOwner?: string | null;
  currentLocation: StorageLocation | null;
  localMount: LocalMountState | undefined;
  onNavigate: (directory: Directory) => void;
  onIntentRoute?: (intent: FilesIntentRoute) => void;
  onOpenTransfers?: () => void;
  onCloseTransfers?: () => void;
  onOpenSearch?: () => void;
  onCloseSearch?: () => void;
  onSearchQuery?: (query: string) => void;
  onNotify: (message: string) => void;
}

export function useFilesSession({
  section,
  locations,
  locationsOwner,
  currentLocation,
  localMount,
  onNavigate,
  onIntentRoute,
  onOpenTransfers,
  onCloseTransfers,
  onOpenSearch,
  onCloseSearch,
  onSearchQuery,
  onNotify,
}: UseFilesSessionOptions) {
  const [authState, setAuthState] = useState<'connecting' | 'authenticated' | 'error'>('connecting');
  const [authMessage, setAuthMessage] = useState<string>('正在与 InupediaOS 建立受控文件会话…');
  const [userSummary, setUserSummary] = useState<SdkUserSummary | null>(null);
  const [hostConnected, setHostConnected] = useState(false);

  const sdkClientRef = useRef<WorkspaceClient | null>(null);
  const canPublishContextRef = useRef(false);
  const routeRequestRef = useRef<AbortController | null>(null);
  const authStateRef = useRef(authState);
  const userSummaryRef = useRef(userSummary);
  const locationsRef = useRef(locations);
  const navigateRef = useRef(onNavigate);
  const intentRouteRef = useRef(onIntentRoute);
  const openTransfersRef = useRef(onOpenTransfers);
  const closeTransfersRef = useRef(onCloseTransfers);
  const openSearchRef = useRef(onOpenSearch);
  const closeSearchRef = useRef(onCloseSearch);
  const searchQueryRef = useRef(onSearchQuery);
  const notifyRef = useRef(onNotify);

  const activeUserId = userSummary?.id ?? null;
  const scopedLocations = useMemo(
    () => (locationsOwner === undefined || locationsOwner === activeUserId ? locations : []),
    [locationsOwner, activeUserId, locations]
  );

  authStateRef.current = authState;
  userSummaryRef.current = userSummary;
  locationsRef.current = scopedLocations;

  useEffect(() => {
    navigateRef.current = onNavigate;
    intentRouteRef.current = onIntentRoute;
    openTransfersRef.current = onOpenTransfers;
    closeTransfersRef.current = onCloseTransfers;
    openSearchRef.current = onOpenSearch;
    closeSearchRef.current = onCloseSearch;
    searchQueryRef.current = onSearchQuery;
    notifyRef.current = onNotify;
  }, [
    onNavigate,
    onIntentRoute,
    onOpenTransfers,
    onCloseTransfers,
    onOpenSearch,
    onCloseSearch,
    onSearchQuery,
    onNotify,
  ]);

  const abortRouteRequest = useCallback(() => {
    routeRequestRef.current?.abort();
  }, []);

  // Establish @swhi/system-sdk connection + ADR-011 Launch Ticket BFF Auth + Appearance Sync + Spotlight V1
  useEffect(() => {
    const inIframe = typeof window !== 'undefined' && window.parent && window.parent !== window;

    const onKeyDown = (event: KeyboardEvent) => {
      if (
        !event.repeat &&
        !event.isComposing &&
        !event.altKey &&
        !event.shiftKey &&
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === 'k'
      ) {
        if (sdkClientRef.current) {
          event.preventDefault();
          event.stopPropagation();
          void sdkClientRef.current.spotlight.open().catch(() => {});
        }
      }
    };
    document.addEventListener('keydown', onKeyDown, true);

    const ac = new AbortController();
    let unsubTheme: (() => void) | null = null;
    let unsubRoute: (() => void) | null = null;
    let unsubUserUpdated: (() => void) | null = null;
    let unsubSpotlightExecute: (() => void) | null = null;
    let unsubSpotlightCancel: (() => void) | null = null;

    const spotlightController = createFilesSpotlightController({
      isAuthenticated: () =>
        authStateRef.current === 'authenticated' && Boolean(userSummaryRef.current?.id),
      getLocations: () => locationsRef.current,
      onNavigate: (directory) => navigateRef.current(directory),
      onSearchQuery: (query) => searchQueryRef.current?.(query),
      onOpenSearch: () => openSearchRef.current?.(),
      onCloseSearch: () => closeSearchRef.current?.(),
      onOpenTransfers: () => openTransfersRef.current?.(),
      onCloseTransfers: () => closeTransfersRef.current?.(),
    });

    const handleDeepLinkRoute = (route: string) => {
      routeRequestRef.current?.abort();
      const intent = parseFilesIntentRoute(route);
      if (intent) {
        if (!ac.signal.aborted) {
          intentRouteRef.current?.(intent);
        }
        return;
      }
      try {
        const parsedUrl = new URL(route, 'https://files.invalid');
        if (parsedUrl.pathname === '/transfers') {
          if (!ac.signal.aborted) openTransfersRef.current?.();
          return;
        }
        if (parsedUrl.pathname === '/view/search') {
          const q = parsedUrl.searchParams.get('q')?.trim() ?? '';
          if (!ac.signal.aborted) {
            if (q) searchQueryRef.current?.(q);
            else openSearchRef.current?.();
          }
          return;
        }
      } catch {
        // Fall through to standard route resolution
      }
      const request = new AbortController();
      routeRequestRef.current = request;
      void resolveFilesRoute(route, request.signal)
        .then((destination) => {
          if (destination && !ac.signal.aborted && !request.signal.aborted) {
            navigateRef.current(destination);
          }
        })
        .catch((error: unknown) => {
          if (!ac.signal.aborted && !request.signal.aborted) {
            notifyRef.current(error instanceof Error ? error.message : '无法打开文件链接');
          }
        });
    };

    const bootStandalone = async () => {
      unsubTheme = bindStandaloneTheme({ adapter: shadcnAdapter() });
      const existing = await checkFileSession();
      if (ac.signal.aborted) return;
      if (existing?.authenticated && existing.user) {
        setUserSummary({
          id: existing.user.id,
          displayName: existing.user.displayName,
          login: existing.user.login,
        });
        setAuthState('authenticated');
        handleDeepLinkRoute(window.location.pathname + window.location.search);
      } else {
        setUserSummary(null);
        setAuthState('error');
        setAuthMessage('请通过 InupediaOS 工作空间打开「文件」以完成统一身份认证。');
      }
    };

    if (!inIframe) {
      void bootStandalone();
    } else {
      createWorkspaceClient({ timeoutMs: 10_000, signal: ac.signal })
        .then(async (client) => {
          if (ac.signal.aborted) {
            client.dispose();
            return;
          }
          sdkClientRef.current = client;
          setActiveFilesWorkspaceSdk(client);
          setHostConnected(true);
          unsubSpotlightExecute = client.spotlight.onExecuteCommand((invocation) =>
            spotlightController.executeCommand(invocation)
          );
          unsubSpotlightCancel = client.spotlight.onCancelCommand((event) =>
            spotlightController.cancelCommand(event)
          );

          const boot = await client.app.getBootInfo();
          canPublishContextRef.current = boot.capabilities.includes('context:write');
          unsubTheme = bindWorkspaceTheme(client, {
            adapter: shadcnAdapter(),
          });
          const windowRoute = window.location.pathname + window.location.search;
          let pendingRoute =
            boot.initialRoute && boot.initialRoute !== '/'
              ? boot.initialRoute
              : parseFilesIntentRoute(windowRoute)
                ? windowRoute
                : boot.initialRoute;
          let routeReady = false;
          const activateRoute = () => {
            routeReady = true;
            if (pendingRoute && pendingRoute !== '/') handleDeepLinkRoute(pendingRoute);
          };
          unsubRoute = client.navigation.onOpenRoute((route) => {
            if (!route) return;
            pendingRoute = route;
            if (routeReady) handleDeepLinkRoute(route);
          });

          let hostUser: SdkUserSummary | null = null;
          if (boot.capabilities.includes('session:summary')) {
            hostUser = await client.session.getUserSummary().catch(() => null);
            unsubUserUpdated =
              client.session.onUserUpdated?.((updated) => {
                if (ac.signal.aborted) return;
                hostUser = updated;
                setUserSummary((prev) =>
                  prev && prev.id === updated.id ? { ...prev, ...updated } : updated
                );
              }) ?? null;
          }

          // ADR-011 + Identity Consistency Check (fast user switch defense)
          const existing = await checkFileSession();
          if (ac.signal.aborted) return;
          const identityMatches = Boolean(
            existing?.authenticated &&
              existing.user &&
              hostUser &&
              existing.user.id === hostUser.id &&
              existing.user.login === hostUser.login
          );
          if (identityMatches && existing?.user) {
            setUserSummary({
              id: existing.user.id,
              displayName: existing.user.displayName,
              login: existing.user.login,
              ...(hostUser?.enterpriseLogin ? { enterpriseLogin: hostUser.enterpriseLogin } : {}),
              ...(hostUser?.avatar !== undefined ? { avatar: hostUser.avatar } : {}),
              ...(hostUser?.avatarRevision !== undefined
                ? { avatarRevision: hostUser.avatarRevision }
                : {}),
            });
            setAuthState('authenticated');
            activateRoute();
            return;
          }

          if (existing?.authenticated) {
            void client.spotlight.setCommands([]).catch(() => {});
            await logoutFileSession();
            if (ac.signal.aborted) return;
          }

          const issued = await client.session.getLaunchTicket();
          if (ac.signal.aborted) return;
          const redeemed = await redeemFileLaunchTicket(issued.ticket);
          if (ac.signal.aborted) return;
          if (redeemed?.authenticated && redeemed.user) {
            setUserSummary({
              id: redeemed.user.id,
              displayName: redeemed.user.displayName,
              login: redeemed.user.login,
              ...(hostUser?.enterpriseLogin ? { enterpriseLogin: hostUser.enterpriseLogin } : {}),
              ...(hostUser?.avatar !== undefined ? { avatar: hostUser.avatar } : {}),
              ...(hostUser?.avatarRevision !== undefined
                ? { avatarRevision: hostUser.avatarRevision }
                : {}),
            });
            setAuthState('authenticated');
            activateRoute();
          } else {
            setUserSummary(null);
            void client.spotlight.setCommands([]).catch(() => {});
            setAuthState('error');
            setAuthMessage('文件服务统一认证兑换失败，请刷新或重新打开应用。');
          }
        })
        .catch(() => {
          if (!ac.signal.aborted) {
            setUserSummary(null);
            setAuthState('error');
            setAuthMessage('无法连接到系统桌面服务，请刷新后重试。');
          }
        });
    }

    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      ac.abort();
      routeRequestRef.current?.abort();
      spotlightController.reset();
      unsubTheme?.();
      unsubRoute?.();
      unsubUserUpdated?.();
      unsubSpotlightExecute?.();
      unsubSpotlightCancel?.();
      const client = sdkClientRef.current;
      canPublishContextRef.current = false;
      if (client) {
        if (client.isConnected()) {
          void client.spotlight.setCommands([]).catch(() => {});
          void client.window.setDirty(false).catch(() => {});
        }
        client.dispose();
        sdkClientRef.current = null;
      }
      setActiveFilesWorkspaceSdk(null);
      setHostConnected(false);
    };
  }, []);

  // Sync dynamic Window Title
  useEffect(() => {
    const client = sdkClientRef.current;
    if (!client || !hostConnected || authState !== 'authenticated') return;

    const titlePrefix =
      section.kind === 'local'
        ? localMount
          ? `本地电脑 · ${localMount.rootName}`
          : '本地电脑'
        : section.kind === 'smart'
          ? section.label
          : currentLocation?.name ?? '文件';
    void client.window.setTitle(`${titlePrefix} · 文件资源`).catch(() => {});
  }, [authState, hostConnected, section, currentLocation, localMount]);

  // Sync dynamic Spotlight V1 commands scoped to the authenticated user's authorized spaces;
  // immediately clear with setCommands([]) on logout, session expiry, or user switch.
  useEffect(() => {
    const client = sdkClientRef.current;
    if (!client || !hostConnected) return;

    if (authState !== 'authenticated' || !activeUserId) {
      void client.spotlight.setCommands([]).catch(() => {});
      return;
    }

    const commands = buildFilesSpotlightCommands(scopedLocations);
    void client.spotlight.setCommands(commands).catch(() => {});
  }, [authState, activeUserId, hostConnected, scopedLocations]);

  // Explicit command clear when switching user identity so zero previous-user space names leak
  const prevSpotlightUserRef = useRef<string | null>(null);
  useEffect(() => {
    const client = sdkClientRef.current;
    if (
      prevSpotlightUserRef.current !== null &&
      prevSpotlightUserRef.current !== activeUserId &&
      client?.isConnected()
    ) {
      void client.spotlight.setCommands([]).catch(() => {});
    }
    prevSpotlightUserRef.current = activeUserId;
  }, [activeUserId]);

  useEffect(() => {
    if (!userSummary) return;
    upsertFilesUserAvatar(
      [userSummary.id, userSummary.login, userSummary.enterpriseLogin],
      userSummary.avatar ?? null
    );
  }, [userSummary]);

  useEffect(() => {
    if (!hostConnected) return;
    const client = sdkClientRef.current;
    if (!client || !client.isConnected() || !client.collaboration) return;
    let active = true;
    void client.collaboration
      .searchResources({ query: '', types: ['user'], limit: 100 })
      .then((res) => {
        if (!active || !res?.items) return;
        upsertFilesDirectoryAvatars(
          res.items.map((item) => ({
            id: item.ref.id,
            login: typeof item.metadata?.login === 'string' ? item.metadata.login : null,
            enterpriseLogin:
              typeof item.metadata?.enterpriseLogin === 'string'
                ? item.metadata.enterpriseLogin
                : null,
            avatar: item.metadata?.avatar,
          }))
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [hostConnected, userSummary?.avatarRevision]);

  const setWindowDirty = useCallback((dirty: boolean, reason?: string) => {
    const client = sdkClientRef.current;
    if (!client || !client.isConnected()) return;
    void client.window.setDirty(dirty, reason).catch(() => {});
  }, []);

  const resolveIntent = useCallback(async (payload: FilesIntentResolvePayload) => {
    const client = sdkClientRef.current;
    if (!client) {
      throw new Error('未连接到系统工作空间宿主，无法回传选择结果');
    }
    await client.files.resolveIntent(payload);
  }, []);

  const cancelIntent = useCallback(async (payload: FilesIntentCancelPayload) => {
    const client = sdkClientRef.current;
    if (!client) return;
    await client.files.cancelIntent(payload);
  }, []);

  const openApp = useCallback(async (appId: string, route?: string) => {
    const client = sdkClientRef.current;
    if (!client) return false;
    await client.navigation.openApp({ appId, ...(route ? { route } : {}) });
    return true;
  }, []);

  const publishWorkspaceContext = useCallback((ctx: WorkspaceContextRef | null) => {
    const client = sdkClientRef.current;
    if (!client || !client.isConnected() || !canPublishContextRef.current) return;
    void (ctx ? client.context.publish(ctx) : client.context.clear()).catch(() => {});
  }, []);

  return {
    authState,
    authMessage,
    userSummary,
    sdkClientRef,
    hostConnected,
    abortRouteRequest,
    setWindowDirty,
    resolveIntent,
    cancelIntent,
    openApp,
    publishWorkspaceContext,
  };
}
