import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppShell,
  AppShellNavGroup,
  AppShellNavItem,
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
  Button,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyState,
  EmptyTitle,
  Spinner,
  StageTransition,
} from '@swhi/system-ui';
import {
  Activity,
  Lock,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Wrench,
} from '@swhi/system-ui/icons';
import {
  describeDiagnosticsError,
  fetchDiagnosticsOverview,
  runConnectivityCheck,
  type DiagnosticsConnectivityResponse,
  type DiagnosticsOverviewResponse,
  type DiagnosticsTraceItem,
} from './api';
import { ConnectivityPanel } from './features/ConnectivityPanel';
import { PermissionsPanel } from './features/PermissionsPanel';
import { ProbePanel } from './features/ProbePanel';
import { TracesPanel } from './features/TracesPanel';
import {
  useDiagnosticsSession,
  type DiagnosticsAuthStatus,
} from './useDiagnosticsSession';
import { VIEW_META, type DiagnosticsView } from './utils';

function GateScreen({
  status,
  message,
  onRetry,
}: {
  status: Exclude<DiagnosticsAuthStatus, 'authenticated'>;
  message: string;
  onRetry: () => void;
}) {
  const title =
    status === 'connecting'
      ? '正在建立安全诊断会话'
      : status === 'not-embedded'
        ? '请从 InupediaOS 桌面启动'
        : status === 'disabled'
          ? '诊断服务未启用'
          : status === 'locked'
            ? '桌面会话已锁屏'
            : '诊断会话连接失败';

  return (
    <div className="flex h-full items-center justify-center p-6">
      <EmptyState>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            {status === 'connecting' ? (
              <Spinner />
            ) : status === 'locked' ? (
              <Lock size={22} aria-hidden="true" />
            ) : (
              <ShieldAlert size={22} aria-hidden="true" />
            )}
          </EmptyMedia>
          <EmptyTitle>{title}</EmptyTitle>
          <EmptyDescription>{message}</EmptyDescription>
        </EmptyHeader>
        {status !== 'connecting' && status !== 'not-embedded' ? (
          <EmptyContent>
            <Button onClick={onRetry} data-testid="diagnostics-retry-btn">
              重新连接
            </Button>
          </EmptyContent>
        ) : null}
      </EmptyState>
    </div>
  );
}

export function App() {
  const [view, setView] = useState<DiagnosticsView>('connectivity');
  const [overview, setOverview] = useState<DiagnosticsOverviewResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [connectivity, setConnectivity] = useState<DiagnosticsConnectivityResponse | null>(null);
  const [connectivityRunning, setConnectivityRunning] = useState(false);
  const [connectivityError, setConnectivityError] = useState<string | null>(null);
  const [probeDraft, setProbeDraft] = useState<{ method: 'GET' | 'POST'; extPath: string } | null>(
    null
  );
  const autoCheckedRef = useRef(false);

  const handleNavigate = useCallback((nextView: DiagnosticsView) => {
    setView(nextView);
  }, []);

  const auth = useDiagnosticsSession(handleNavigate);

  const loadOverview = useCallback(async () => {
    setOverviewLoading(true);
    try {
      const next = await fetchDiagnosticsOverview();
      setOverview(next);
    } catch {
      // Auth issues are handled centrally via setDiagnosticsAuthIssueHandler.
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  const executeConnectivityCheck = useCallback(async () => {
    setConnectivityRunning(true);
    setConnectivityError(null);
    try {
      const next = await runConnectivityCheck();
      setConnectivity(next);
    } catch (err) {
      setConnectivityError(describeDiagnosticsError(err));
    } finally {
      setConnectivityRunning(false);
    }
  }, []);

  useEffect(() => {
    if (auth.status !== 'authenticated') {
      autoCheckedRef.current = false;
      return;
    }
    if (autoCheckedRef.current) return;
    autoCheckedRef.current = true;
    void loadOverview();
    void executeConnectivityCheck();
  }, [auth.status, executeConnectivityCheck, loadOverview]);

  useEffect(() => {
    if (!auth.client) return;
    if (!auth.sdkCapabilities.includes('window:title')) return;
    const activeTitle = VIEW_META[view].title;
    void auth.client.window.setTitle(`网关与联调诊断 · ${activeTitle}`).catch(() => {});
  }, [auth.client, auth.sdkCapabilities, view]);

  if (auth.status !== 'authenticated' || !auth.session) {
    return (
      <GateScreen
        status={auth.status === 'authenticated' ? 'connecting' : auth.status}
        message={auth.message}
        onRetry={auth.retry}
      />
    );
  }

  const currentUser = auth.session.user;
  const activeMeta = VIEW_META[view];

  const handleJumpToProbe = (trace: DiagnosticsTraceItem) => {
    if (trace.method !== 'GET' && trace.method !== 'POST') return;
    setProbeDraft({ method: trace.method, extPath: trace.extPath });
    setView('probes');
  };

  return (
    <AppShell
      appTitle="网关与联调诊断"
      appSubtitle="SWHI BFF Diagnostics"
      appIcon={<Terminal size={18} aria-hidden="true" />}
      onBrandClick={() => setView('connectivity')}
      storageKey="swhi.dev-diagnostics.sidebar"
      testId="dev-diagnostics-shell"
      user={{
        displayName: currentUser.displayName,
        login: currentUser.login,
        subtitle: currentUser.isPlatformAdmin ? '平台管理员' : '联调诊断权限',
      }}
      authBadge={{
        label: currentUser.isPlatformAdmin ? 'SWHI 统一认证 · 管理员' : 'SWHI 统一认证',
        tone: 'success',
        testId: 'diagnostics-auth-badge',
      }}
      breadcrumb={
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink asChild>
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => setView('connectivity')}
                >
                  网关与联调诊断
                </Button>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{activeMeta.title}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      }
      renderNavigation={(collapsed, closeMobile) => (
        <AppShellNavGroup label="诊断工具" collapsed={collapsed}>
          <AppShellNavItem
            label="分层链路自检"
            icon={<Activity size={16} aria-hidden="true" />}
            active={view === 'connectivity'}
            collapsed={collapsed}
            onClick={() => {
              setView('connectivity');
              closeMobile?.();
            }}
          />
          <AppShellNavItem
            label="转发追踪流"
            icon={<Radio size={16} aria-hidden="true" />}
            active={view === 'traces'}
            collapsed={collapsed}
            onClick={() => {
              setView('traces');
              closeMobile?.();
            }}
          />
          <AppShellNavItem
            label="白名单契约试调"
            icon={<Wrench size={16} aria-hidden="true" />}
            active={view === 'probes'}
            collapsed={collapsed}
            onClick={() => {
              setView('probes');
              closeMobile?.();
            }}
          />
          <AppShellNavItem
            label="权限与契约核对"
            icon={<ShieldCheck size={16} aria-hidden="true" />}
            active={view === 'permissions'}
            collapsed={collapsed}
            onClick={() => {
              setView('permissions');
              closeMobile?.();
            }}
          />
        </AppShellNavGroup>
      )}
    >
      <StageTransition transitionKey={view} className="h-full">
        {view === 'connectivity' ? (
          <ConnectivityPanel
            result={connectivity}
            running={connectivityRunning}
            error={connectivityError}
            onRun={() => void executeConnectivityCheck()}
            onOpenTraces={() => setView('traces')}
          />
        ) : view === 'traces' ? (
          <TracesPanel
            isPlatformAdmin={currentUser.isPlatformAdmin}
            onJumpToProbe={handleJumpToProbe}
          />
        ) : view === 'probes' ? (
          <ProbePanel
            catalog={overview?.probeCatalog ?? []}
            initialDraft={probeDraft}
          />
        ) : (
          <PermissionsPanel
            overview={overview}
            loading={overviewLoading}
            sdkCapabilities={auth.sdkCapabilities}
            sdkVersion={auth.sdkVersion}
            onRefresh={() => void loadOverview()}
          />
        )}
      </StageTransition>
    </AppShell>
  );
}
