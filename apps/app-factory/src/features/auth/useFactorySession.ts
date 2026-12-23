import { useCallback, useEffect, useRef, useState } from 'react';
import type { SessionResponse } from '@swhi/app-factory-contracts';
import {
  createWorkspaceClient,
  type SdkUserSummary,
  type SpotlightCommandItem,
  type WorkspaceClient,
} from '@swhi/system-sdk';
import { bindWorkspaceTheme, shadcnAdapter } from '@swhi/system-theme-adapters';
import {
  describeFactoryError,
  exchangeFactoryTicket,
  fetchFactorySession,
  FactoryApiError,
  logoutFactorySession,
  setFactoryAuthIssueHandler,
  setFactoryCsrfToken,
  setFactoryReauthHandler,
  toFactoryError,
} from '../../api';
import { parseFactoryRoute, type FactoryRoute } from '../creations/routes';

const SPOTLIGHT_COMMANDS: SpotlightCommandItem[] = [
  {
    id: 'factory-create',
    title: '创建应用',
    subtitle: '描述需求，由应用工厂生成原生应用',
    group: '应用工厂',
    keywords: ['创建', '应用', '需求', 'factory'],
    route: '/create',
  },
  {
    id: 'factory-apps',
    title: '我的应用',
    subtitle: '查看生成任务、试用、版本与发布',
    group: '应用工厂',
    keywords: ['我的应用', '版本', '安装', 'factory'],
    route: '/apps',
  },
];

export type FactoryAuthStatus =
  | 'connecting'
  | 'authenticated'
  | 'error'
  | 'locked'
  | 'not-embedded';

export interface UseFactorySessionOptions {
  onRoute: (route: FactoryRoute) => void;
}

export interface FactorySessionController {
  status: FactoryAuthStatus;
  message: string;
  session: SessionResponse | null;
  user: SdkUserSummary | null;
  client: WorkspaceClient | null;
  retry: () => void;
}

function userFromSession(
  session: SessionResponse,
  hostUser: SdkUserSummary | null = null
): SdkUserSummary | null {
  if (!session.user) return null;
  return {
    id: session.user.id,
    login: session.user.login,
    displayName: session.user.displayName,
    ...(hostUser?.enterpriseLogin ? { enterpriseLogin: hostUser.enterpriseLogin } : {}),
    ...(hostUser?.avatar !== undefined ? { avatar: hostUser.avatar } : {}),
    ...(hostUser?.avatarRevision !== undefined
      ? { avatarRevision: hostUser.avatarRevision }
      : {}),
  };
}

export function useFactorySession({ onRoute }: UseFactorySessionOptions): FactorySessionController {
  const [status, setStatus] = useState<FactoryAuthStatus>('connecting');
  const [message, setMessage] = useState('正在连接 InupediaOS…');
  const [session, setSession] = useState<SessionResponse | null>(null);
  const [user, setUser] = useState<SdkUserSummary | null>(null);
  const [client, setClient] = useState<WorkspaceClient | null>(null);
  const [attempt, setAttempt] = useState(0);

  const onRouteRef = useRef(onRoute);
  const initialRouteAppliedRef = useRef(false);
  useEffect(() => {
    onRouteRef.current = onRoute;
  }, [onRoute]);

  const retry = useCallback(() => {
    setAttempt((current) => current + 1);
  }, []);

  useEffect(() => {
    const inIframe =
      typeof window !== 'undefined' && Boolean(window.parent) && window.parent !== window;
    if (!inIframe) {
      setStatus('not-embedded');
      setMessage('应用工厂必须从 InupediaOS 启动台打开，才能完成统一身份认证与窗口集成。');
      return;
    }

    let disposed = false;
    let workspace: WorkspaceClient | null = null;
    let unsubscribeTheme: (() => void) | null = null;
    let unsubscribeRoute: (() => void) | null = null;
    let unsubscribeUserUpdated: (() => void) | null = null;
    const abort = new AbortController();

    setStatus('connecting');
    setMessage('正在连接 InupediaOS…');
    setSession(null);
    setUser(null);
    setClient(null);
    setFactoryCsrfToken('');

    const establishSession = async (
      activeClient: WorkspaceClient,
      hostUser: SdkUserSummary | null
    ): Promise<SessionResponse> => {
      const existing = await fetchFactorySession(abort.signal);
      if (existing && !existing.enabled) {
        throw new Error('应用工厂服务当前未启用，请联系系统管理员。');
      }
      const identityMatches = Boolean(
        existing?.authenticated &&
          existing.user &&
          hostUser &&
          existing.user.id === hostUser.id &&
          existing.user.login === hostUser.login
      );
      if (identityMatches && existing?.user) {
        setFactoryCsrfToken(existing.csrfToken);
        return existing;
      }

      if (existing?.authenticated) {
        await logoutFactorySession();
        if (abort.signal.aborted) throw new DOMException('aborted', 'AbortError');
      }

      const issued = await activeClient.session.getLaunchTicket();
      if (abort.signal.aborted) throw new DOMException('aborted', 'AbortError');
      const exchanged = await exchangeFactoryTicket(issued.ticket);
      if (!exchanged.authenticated || !exchanged.user) {
        throw new Error('应用工厂身份兑换失败，请刷新或从 InupediaOS 启动台重新打开。');
      }
      if (!exchanged.enabled) {
        throw new Error('应用工厂服务当前未启用，请联系系统管理员。');
      }
      return exchanged;
    };

    const boot = async () => {
      try {
        workspace = await createWorkspaceClient({ timeoutMs: 10_000, signal: abort.signal });
        if (disposed) {
          workspace.dispose();
          return;
        }
        setClient(workspace);

        const bootInfo = await workspace.app.getBootInfo();
        if (disposed) return;

        let hostUser: SdkUserSummary | null = null;
        if (bootInfo.capabilities.includes('session:summary')) {
          hostUser = await workspace.session.getUserSummary().catch(() => null);
          if (disposed) return;
          unsubscribeUserUpdated =
            workspace.session.onUserUpdated?.((updated) => {
              if (disposed) return;
              hostUser = updated;
              setUser((prev) =>
                prev && prev.id === updated.id ? { ...prev, ...updated } : updated
              );
            }) ?? null;
        }

        unsubscribeTheme = bindWorkspaceTheme(workspace, { adapter: shadcnAdapter() });
        unsubscribeRoute = workspace.navigation.onOpenRoute((route) => {
          if (route) onRouteRef.current(parseFactoryRoute(route));
        });
        void workspace.spotlight.setCommands(SPOTLIGHT_COMMANDS).catch(() => {});

        setFactoryReauthHandler(async () => {
          if (disposed || !workspace) return false;
          try {
            const latestHostUser = bootInfo.capabilities.includes('session:summary')
              ? await workspace.session.getUserSummary().catch(() => hostUser)
              : hostUser;
            const issued = await workspace.session.getLaunchTicket();
            if (disposed) return false;
            const exchanged = await exchangeFactoryTicket(issued.ticket);
            if (disposed) return false;
            if (!exchanged.authenticated || !exchanged.user || !exchanged.enabled) return false;
            hostUser = latestHostUser;
            setSession(exchanged);
            setUser(userFromSession(exchanged, hostUser));
            setStatus('authenticated');
            setMessage('');
            return true;
          } catch (error) {
            if (error instanceof FactoryApiError && error.status === 423) {
              setStatus('locked');
              setMessage('系统已锁定，请先在 InupediaOS 中解锁，然后重新打开应用工厂。');
            } else {
              setStatus('error');
              setMessage(describeFactoryError(error));
            }
            throw error;
          }
        });

        setFactoryAuthIssueHandler((issue) => {
          if (disposed) return;
          if (issue === 'locked') {
            setStatus('locked');
            setMessage('系统已锁定，请先在 InupediaOS 中解锁，然后重新打开应用工厂。');
          } else {
            setStatus('error');
            setMessage('登录会话已失效，请从 InupediaOS 启动台重新打开应用工厂。');
          }
        });

        const activeSession = await establishSession(workspace, hostUser);
        if (disposed) return;
        setSession(activeSession);
        setUser(userFromSession(activeSession, hostUser));
        setStatus('authenticated');
        setMessage('');
        if (!initialRouteAppliedRef.current) {
          initialRouteAppliedRef.current = true;
          onRouteRef.current(parseFactoryRoute(bootInfo.initialRoute));
        }
      } catch (error) {
        if (disposed || abort.signal.aborted) return;
        if (error instanceof FactoryApiError && error.status === 423) {
          setStatus('locked');
          setMessage('系统已锁定，请先在 InupediaOS 中解锁，然后重新打开应用工厂。');
          return;
        }
        setStatus('error');
        setMessage(
          workspace
            ? describeFactoryError(toFactoryError(error))
            : '无法与 InupediaOS 建立受控连接。请从启动台重新打开应用工厂。'
        );
      }
    };

    void boot();

    return () => {
      disposed = true;
      abort.abort();
      setFactoryReauthHandler(null);
      setFactoryAuthIssueHandler(null);
      unsubscribeTheme?.();
      unsubscribeRoute?.();
      unsubscribeUserUpdated?.();
      workspace?.dispose();
    };
  }, [attempt]);

  return { status, message, session, user, client, retry };
}
