import { useCallback, useEffect, useRef, useState } from 'react';
import { SwhiApiError } from '@swhi/api-client';
import {
  createWorkspaceClient,
  type SdkUserSummary,
  type SpotlightCommandItem,
  type WorkspaceClient,
} from '@swhi/system-sdk';
import { bindWorkspaceTheme, shadcnAdapter } from '@swhi/system-theme-adapters';
import {
  describeDiagnosticsError,
  fetchDiagnosticsSession,
  logoutDiagnosticsSession,
  redeemDiagnosticsTicket,
  setDiagnosticsAuthIssueHandler,
  setDiagnosticsCsrfToken,
  setDiagnosticsReauthHandler,
  type DiagnosticsAuthenticatedSession,
} from './api';
import type { DiagnosticsView } from './utils';

const SPOTLIGHT_COMMANDS: SpotlightCommandItem[] = [
  {
    id: 'diag-connectivity',
    title: '分层链路自检',
    subtitle: '一键排查平台会话、企业令牌、上游 OpenAPI 与 BFF 转发状态',
    group: '网关与联调诊断',
    keywords: ['诊断', '自检', '链路', 'connectivity', '500', '502'],
    route: '/connectivity',
  },
  {
    id: 'diag-traces',
    title: '转发追踪流',
    subtitle: '查看最近代理请求与脱敏诊断回执，复制 Request ID',
    group: '网关与联调诊断',
    keywords: ['追踪', '日志', 'trace', 'request id', '转发'],
    route: '/traces',
  },
  {
    id: 'diag-probes',
    title: '白名单契约试调',
    subtitle: '安全试调只读 GET 与白名单 POST 查询接口',
    group: '网关与联调诊断',
    keywords: ['试调', '探针', 'probe', '接口', 'sw-pm'],
    route: '/probes',
  },
  {
    id: 'diag-permissions',
    title: '权限与契约核对',
    subtitle: '核对当前账号认证域、SDK 能力、应用授权与上游配置摘要',
    group: '网关与联调诊断',
    keywords: ['权限', '授权', 'config', 'sdk', 'grants'],
    route: '/permissions',
  },
];

export type DiagnosticsAuthStatus =
  | 'connecting'
  | 'authenticated'
  | 'disabled'
  | 'locked'
  | 'error'
  | 'not-embedded';

export interface DiagnosticsSessionState {
  status: DiagnosticsAuthStatus;
  message: string;
  session: DiagnosticsAuthenticatedSession | null;
  hostUser: SdkUserSummary | null;
  sdkCapabilities: string[];
  sdkVersion: number | null;
  client: WorkspaceClient | null;
  retry: () => void;
}

function parseRouteToView(rawRoute: string): DiagnosticsView {
  const clean = rawRoute.replace(/^#/, '').replace(/^\/+/, '').toLowerCase();
  if (clean.startsWith('traces')) return 'traces';
  if (clean.startsWith('probes')) return 'probes';
  if (clean.startsWith('permissions')) return 'permissions';
  return 'connectivity';
}

export function useDiagnosticsSession(
  onNavigate: (view: DiagnosticsView) => void
): DiagnosticsSessionState {
  const [status, setStatus] = useState<DiagnosticsAuthStatus>('connecting');
  const [message, setMessage] = useState('正在连接 InupediaOS 宿主并建立诊断会话…');
  const [session, setSession] = useState<DiagnosticsAuthenticatedSession | null>(null);
  const [hostUser, setHostUser] = useState<SdkUserSummary | null>(null);
  const [sdkCapabilities, setSdkCapabilities] = useState<string[]>([]);
  const [sdkVersion, setSdkVersion] = useState<number | null>(null);
  const [client, setClient] = useState<WorkspaceClient | null>(null);
  const [attempt, setAttempt] = useState(0);

  const onNavigateRef = useRef(onNavigate);
  useEffect(() => {
    onNavigateRef.current = onNavigate;
  }, [onNavigate]);

  const retry = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    const inIframe =
      typeof window !== 'undefined' && Boolean(window.parent) && window.parent !== window;
    if (!inIframe) {
      setStatus('not-embedded');
      setMessage('网关与联调诊断必须从 InupediaOS 桌面启动，以完成统一身份认证与权限隔离。');
      return;
    }

    let disposed = false;
    let workspace: WorkspaceClient | null = null;
    let unsubscribeTheme: (() => void) | null = null;
    let unsubscribeRoute: (() => void) | null = null;
    let unsubscribeUserUpdated: (() => void) | null = null;
    const abort = new AbortController();

    setStatus('connecting');
    setMessage('正在连接 InupediaOS 宿主并建立诊断会话…');
    setSession(null);
    setHostUser(null);
    setClient(null);
    setDiagnosticsCsrfToken('');

    const establishSession = async (
      activeClient: WorkspaceClient,
      hostUser: SdkUserSummary | null
    ): Promise<DiagnosticsAuthenticatedSession> => {
      const existing = await fetchDiagnosticsSession(abort.signal);
      if (existing.authenticated) {
        const identityMatches = Boolean(
          hostUser &&
            existing.user.id === hostUser.id &&
            existing.user.login === hostUser.login
        );
        if (identityMatches) {
          return existing;
        }
        await logoutDiagnosticsSession();
        if (abort.signal.aborted) throw new DOMException('aborted', 'AbortError');
      } else if (existing.locked) {
        throw new SwhiApiError({
          status: 423,
          code: 'SESSION_LOCKED',
          message: '桌面会话已锁屏',
        });
      }

      const issued = await activeClient.session.getLaunchTicket();
      if (abort.signal.aborted) throw new DOMException('aborted', 'AbortError');
      return await redeemDiagnosticsTicket(issued.ticket, abort.signal);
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
        setSdkCapabilities(bootInfo.capabilities);
        setSdkVersion(bootInfo.sdkProtocolVersion ?? 1);

        let resolvedHostUser: SdkUserSummary | null = null;
        if (bootInfo.capabilities.includes('session:summary')) {
          resolvedHostUser = await workspace.session.getUserSummary().catch(() => null);
          if (disposed) return;
          setHostUser(resolvedHostUser);
          unsubscribeUserUpdated =
            workspace.session.onUserUpdated?.((updated) => {
              if (disposed) return;
              resolvedHostUser = updated;
              setHostUser((prev) =>
                prev && prev.id === updated.id ? { ...prev, ...updated } : updated
              );
            }) ?? null;
        }

        unsubscribeTheme = bindWorkspaceTheme(workspace, { adapter: shadcnAdapter() });
        unsubscribeRoute = workspace.navigation.onOpenRoute((route) => {
          if (route) onNavigateRef.current(parseRouteToView(route));
        });
        void workspace.spotlight.setCommands(SPOTLIGHT_COMMANDS).catch(() => {});

        setDiagnosticsReauthHandler(async () => {
          if (disposed || !workspace) return false;
          const issued = await workspace.session.getLaunchTicket();
          const refreshed = await redeemDiagnosticsTicket(issued.ticket);
          if (!disposed) setSession(refreshed);
          return true;
        });

        setDiagnosticsAuthIssueHandler((issue) => {
          if (disposed) return;
          if (issue === 'locked') {
            setStatus('locked');
            setMessage('InupediaOS 桌面已锁屏，请解锁后点击重试继续诊断。');
          } else if (issue === 'disabled') {
            setStatus('disabled');
            setMessage('网关与联调诊断服务未开启（DIAGNOSTICS_ENABLED=false），请联系平台运维开启。');
          } else {
            setStatus('error');
            setMessage('诊断会话已失效，请重新连接。');
          }
        });

        const established = await establishSession(workspace, resolvedHostUser);
        if (disposed) return;
        setSession(established);
        setStatus('authenticated');
        setMessage('');

        if (bootInfo.initialRoute) {
          onNavigateRef.current(parseRouteToView(bootInfo.initialRoute));
        }
      } catch (error) {
        if (disposed || (error instanceof DOMException && error.name === 'AbortError')) return;
        if (error instanceof SwhiApiError && error.status === 404 && error.code === 'NOT_FOUND') {
          setStatus('disabled');
          setMessage('网关与联调诊断服务未开启（DIAGNOSTICS_ENABLED=false），请联系平台运维开启。');
          return;
        }
        if (error instanceof SwhiApiError && error.status === 423) {
          setStatus('locked');
          setMessage('InupediaOS 桌面会话已锁屏，请解锁后重试。');
          return;
        }
        setStatus('error');
        setMessage(describeDiagnosticsError(error));
      }
    };

    void boot();

    return () => {
      disposed = true;
      abort.abort();
      setDiagnosticsReauthHandler(null);
      setDiagnosticsAuthIssueHandler(null);
      unsubscribeTheme?.();
      unsubscribeRoute?.();
      unsubscribeUserUpdated?.();
      workspace?.dispose();
    };
  }, [attempt]);

  return {
    status,
    message,
    session,
    hostUser,
    sdkCapabilities,
    sdkVersion,
    client,
    retry,
  };
}
