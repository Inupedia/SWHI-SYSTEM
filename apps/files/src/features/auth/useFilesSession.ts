import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  FilesIntentCancelPayload,
  FilesIntentResolvePayload,
  StorageLocation,
} from '@swhi/system-contracts';
import {
  createWorkspaceClient,
  type SdkUserSummary,
  type SpotlightCommandItem,
  type WorkspaceClient,
} from '@swhi/system-sdk';
import {
  bindStandaloneTheme,
  bindWorkspaceTheme,
  shadcnAdapter,
} from '@swhi/system-theme-adapters';
import { checkFileSession, logoutFileSession, redeemFileLaunchTicket } from '../../api';
import type { LocalMountState } from '../../local-fs';
import { parseFilesIntentRoute, type FilesIntentRoute } from '../intents/files-intent';
import { resolveFilesRoute, type Directory } from '../navigator/useFilesNavigation';

const SPOTLIGHT_COMMANDS: SpotlightCommandItem[] = [
  { id: 'files-personal', title: '我的文件', subtitle: '个人文件空间', group: '文件空间', keywords: ['文件', 'personal', '我的文件'], route: '/location/space.personal' },
  { id: 'files-project', title: '项目空间', subtitle: '工程项目关联文件', group: '文件空间', keywords: ['项目', 'project', '工程'], route: '/location/space.project' },
  { id: 'files-nas', title: '企业 NAS（只读）', subtitle: '公司共享资料与设计档案', group: '存储位置', keywords: ['nas', '共享盘', '设计资料'], route: '/location/loc.nas.enterprise' },
  { id: 'files-local', title: '本地电脑目录', subtitle: '授权浏览本地文件（原件不上传）', group: '存储位置', keywords: ['本地', 'local', '电脑'], route: '/local' },
  { id: 'files-favorites', title: '收藏的文件', subtitle: '跨空间快捷收藏夹', group: '常用位置', keywords: ['收藏', 'star', 'favorites'], route: '/view/favorites' },
  { id: 'files-shared', title: '与我共享', subtitle: '同事共享的文件资源', group: '常用位置', keywords: ['共享', 'shared'], route: '/view/shared' },
  { id: 'files-trash', title: '回收站', subtitle: '恢复或清理已删除文件', group: '常用位置', keywords: ['回收站', 'trash'], route: '/view/trash' },
];

export interface UseFilesSessionOptions {
  section: Directory;
  currentLocation: StorageLocation | null;
  localMount: LocalMountState | undefined;
  onNavigate: (directory: Directory) => void;
  onIntentRoute?: (intent: FilesIntentRoute) => void;
  onNotify: (message: string) => void;
}

export function useFilesSession({
  section,
  currentLocation,
  localMount,
  onNavigate,
  onIntentRoute,
  onNotify,
}: UseFilesSessionOptions) {
  const [authState, setAuthState] = useState<'connecting' | 'authenticated' | 'error'>('connecting');
  const [authMessage, setAuthMessage] = useState<string>('正在与 InupediaOS 建立受控文件会话…');
  const [userSummary, setUserSummary] = useState<SdkUserSummary | null>(null);

  const sdkClientRef = useRef<WorkspaceClient | null>(null);
  const routeRequestRef = useRef<AbortController | null>(null);
  const navigateRef = useRef(onNavigate);
  const intentRouteRef = useRef(onIntentRoute);
  const notifyRef = useRef(onNotify);
  useEffect(() => {
    navigateRef.current = onNavigate;
    intentRouteRef.current = onIntentRoute;
    notifyRef.current = onNotify;
  }, [onNavigate, onIntentRoute, onNotify]);

  const abortRouteRequest = useCallback(() => {
    routeRequestRef.current?.abort();
  }, []);

  // Establish @swhi/system-sdk connection + ADR-011 Launch Ticket BFF Auth + Appearance Sync + Cmd+K forwarding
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

    const handleDeepLinkRoute = (route: string) => {
      routeRequestRef.current?.abort();
      const intent = parseFilesIntentRoute(route);
      if (intent) {
        if (!ac.signal.aborted) {
          intentRouteRef.current?.(intent);
        }
        return;
      }
      const request = new AbortController();
      routeRequestRef.current = request;
      void resolveFilesRoute(route, request.signal).then((destination) => {
        if (destination && !ac.signal.aborted && !request.signal.aborted) {
          navigateRef.current(destination);
        }
      }).catch((error: unknown) => {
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
          const boot = await client.app.getBootInfo();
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
            });
            setAuthState('authenticated');
            activateRoute();
            return;
          }

          if (existing?.authenticated) {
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
            });
            setAuthState('authenticated');
            activateRoute();
          } else {
            setAuthState('error');
            setAuthMessage('文件服务统一认证兑换失败，请刷新或重新打开应用。');
          }
        })
        .catch(() => {
          if (!ac.signal.aborted) {
            setAuthState('error');
            setAuthMessage('无法连接到系统桌面服务，请刷新后重试。');
          }
        });
    }

    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      ac.abort();
      routeRequestRef.current?.abort();
      unsubTheme?.();
      unsubRoute?.();
      sdkClientRef.current?.dispose();
      sdkClientRef.current = null;
    };
  }, []);

  // Sync dynamic Window Title & System Spotlight commands
  useEffect(() => {
    const client = sdkClientRef.current;
    if (!client || authState !== 'authenticated') return;

    const titlePrefix =
      section.kind === 'local'
        ? localMount
          ? `本地电脑 · ${localMount.rootName}`
          : '本地电脑'
        : section.kind === 'smart'
          ? section.label
          : currentLocation?.name ?? '文件';
    void client.window.setTitle(`${titlePrefix} · 文件资源`).catch(() => {});
    void client.spotlight.setCommands(SPOTLIGHT_COMMANDS).catch(() => {});
  }, [authState, section, currentLocation, localMount]);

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

  return {
    authState,
    authMessage,
    userSummary,
    abortRouteRequest,
    resolveIntent,
    cancelIntent,
  };
}
