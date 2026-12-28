import { useCallback, useEffect, useState } from 'react';
import type { AiAgentSummary } from '@swhi/system-contracts';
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
  notify,
} from '@swhi/system-ui';
import {
  Activity,
  Bot,
  Lock,
  Server,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from '@swhi/system-ui/icons';
import {
  describeAiError,
  fetchAiAgents,
  fetchAiAvailability,
  type AiAvailabilityWithApps,
} from './api';
import { AdminAgentsPanel } from './features/agents/AdminAgentsPanel';
import { AgentDirectoryPanel } from './features/agents/AgentDirectoryPanel';
import { ModelConnectionsPanel } from './features/models/ModelConnectionsPanel';
import { PlaygroundPanel } from './features/playground/PlaygroundPanel';
import { AppPoliciesPanel } from './features/policies/AppPoliciesPanel';
import { UsageAuditPanel } from './features/usage/UsageAuditPanel';
import { AI_VIEW_META, useAiSession, type AiAuthStatus, type AiView } from './useAiSession';

function GateScreen({
  status,
  message,
  onRetry,
}: {
  status: Exclude<AiAuthStatus, 'authenticated'>;
  message: string;
  onRetry: () => void;
}) {
  const title =
    status === 'connecting'
      ? '正在建立 AI 中心安全会话'
      : status === 'not-embedded'
        ? '请从 InupediaOS 桌面启动'
        : status === 'locked'
          ? '桌面会话已锁屏'
          : 'AI 中心会话连接失败';

  return (
    <div className="flex h-full items-center justify-center p-6">
      <EmptyState>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            {status === 'connecting' ? (
              <Spinner />
            ) : status === 'locked' ? (
              <Lock className="size-5" aria-hidden="true" />
            ) : (
              <ShieldAlert className="size-5" aria-hidden="true" />
            )}
          </EmptyMedia>
          <EmptyTitle>{title}</EmptyTitle>
          <EmptyDescription>{message}</EmptyDescription>
        </EmptyHeader>
        {status !== 'connecting' && status !== 'not-embedded' ? (
          <EmptyContent>
            <Button onClick={onRetry} data-testid="ai-retry-btn">
              重新连接
            </Button>
          </EmptyContent>
        ) : null}
      </EmptyState>
    </div>
  );
}

export function App() {
  const [view, setView] = useState<AiView>('playground');
  const [availability, setAvailability] = useState<AiAvailabilityWithApps | null>(null);
  const [agents, setAgents] = useState<AiAgentSummary[]>([]);
  const [playgroundAgent, setPlaygroundAgent] = useState<string | null>(null);
  const [draftPrompt, setDraftPrompt] = useState<string>('');
  const [handoffTaskId, setHandoffTaskId] = useState<string | null>(null);

  const auth = useAiSession({
    onNavigate: setView,
    onDraftPrompt: setDraftPrompt,
    onHandoffTaskId: setHandoffTaskId,
  });

  const refreshSummary = useCallback(async () => {
    try {
      const [avail, agentItems] = await Promise.all([fetchAiAvailability(), fetchAiAgents()]);
      setAvailability(avail);
      setAgents(agentItems);
    } catch (err) {
      notify.error(describeAiError(err));
    }
  }, []);

  useEffect(() => {
    if (auth.status === 'authenticated') {
      void refreshSummary();
    }
  }, [auth.status, refreshSummary]);

  useEffect(() => {
    if (!auth.client || !auth.sdkCapabilities.includes('window:title')) return;
    void auth.client.window.setTitle(`AI 中心 · ${AI_VIEW_META[view].title}`).catch(() => {});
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
  const isAdmin = auth.session.isAdmin;
  const canOpenApps = auth.sdkCapabilities.includes('navigation:open-app');
  const activeMeta = AI_VIEW_META[view];

  const handleChatInMessage = (agentSlug: string) => {
    if (!auth.client) return;
    void auth.client.navigation
      .openApp({
        appId: 'system.message',
        route: `/agent/${encodeURIComponent(agentSlug)}`,
      })
      .catch((err) => notify.error(describeAiError(err)));
  };

  const handleStartInWorkbench = (agentSlug: string, starterPrompt?: string) => {
    setPlaygroundAgent(agentSlug);
    if (starterPrompt) {
      setDraftPrompt(starterPrompt);
    }
    setView('playground');
  };

  return (
    <AppShell
      appTitle="AI 中心"
      appSubtitle="SWHI Workspace Assistant"
      appIcon={<Sparkles className="size-4" aria-hidden="true" />}
      onBrandClick={() => setView('playground')}
      storageKey="swhi.ai.sidebar"
      testId="ai-workspace-shell"
      user={{
        id: currentUser.id,
        displayName: currentUser.displayName,
        login: auth.hostUser?.enterpriseLogin ?? currentUser.login,
        subtitle: isAdmin ? '平台管理员' : '智能协同工作台',
        avatar: auth.hostUser?.avatar,
      }}
      breadcrumb={
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink asChild>
                <Button variant="ghost" size="xs" onClick={() => setView('playground')}>
                  AI 中心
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
        <>
          <AppShellNavGroup label="我的工作空间" collapsed={collapsed}>
            <AppShellNavItem
              label="个人工作台"
              icon={<Sparkles className="size-4" aria-hidden="true" />}
              active={view === 'playground'}
              collapsed={collapsed}
              onClick={() => {
                setView('playground');
                closeMobile?.();
              }}
            />
            <AppShellNavItem
              label="智能体目录"
              icon={<Bot className="size-4" aria-hidden="true" />}
              active={view === 'agents'}
              collapsed={collapsed}
              onClick={() => {
                setView('agents');
                closeMobile?.();
              }}
            />
          </AppShellNavGroup>

          {isAdmin ? (
            <AppShellNavGroup label="平台治理" collapsed={collapsed}>
              <AppShellNavItem
                label="智能体编排管理"
                icon={<SlidersHorizontal className="size-4" aria-hidden="true" />}
                active={view === 'admin-agents'}
                collapsed={collapsed}
                onClick={() => {
                  setView('admin-agents');
                  closeMobile?.();
                }}
              />
              <AppShellNavItem
                label="模型连接"
                icon={<Server className="size-4" aria-hidden="true" />}
                active={view === 'models'}
                collapsed={collapsed}
                onClick={() => {
                  setView('models');
                  closeMobile?.();
                }}
              />
              <AppShellNavItem
                label="应用准入与配额"
                icon={<ShieldCheck className="size-4" aria-hidden="true" />}
                active={view === 'policies'}
                collapsed={collapsed}
                onClick={() => {
                  setView('policies');
                  closeMobile?.();
                }}
              />
              <AppShellNavItem
                label="用量与审计"
                icon={<Activity className="size-4" aria-hidden="true" />}
                active={view === 'usage'}
                collapsed={collapsed}
                onClick={() => {
                  setView('usage');
                  closeMobile?.();
                }}
              />
            </AppShellNavGroup>
          ) : null}
        </>
      )}
    >
      <StageTransition transitionKey={view} className="h-full">
        {view === 'agents' ? (
          <AgentDirectoryPanel
            availability={availability}
            agents={agents}
            isAdmin={isAdmin}
            canOpenApps={canOpenApps}
            onChatInMessage={handleChatInMessage}
            onTryInPlayground={handleStartInWorkbench}
            onOpenAdminAgents={() => setView('admin-agents')}
            onOpenModelSettings={() => setView('models')}
            onOpenPolicies={() => setView('policies')}
          />
        ) : view === 'playground' ? (
          <PlaygroundPanel
            configured={Boolean(availability?.configured && availability?.appEnabled !== false)}
            agents={agents}
            isAdmin={isAdmin}
            workspaceClient={auth.client}
            sdkCapabilities={auth.sdkCapabilities}
            activeBusinessContext={auth.activeBusinessContext}
            initialAgentSlug={playgroundAgent}
            draftPrompt={draftPrompt}
            onDraftConsumed={() => setDraftPrompt('')}
            handoffTaskId={handoffTaskId}
            onHandoffTaskConsumed={() => setHandoffTaskId(null)}
          />
        ) : view === 'admin-agents' && isAdmin ? (
          <AdminAgentsPanel onSaved={() => void refreshSummary()} />
        ) : view === 'models' && isAdmin ? (
          <ModelConnectionsPanel onSaved={() => void refreshSummary()} />
        ) : view === 'policies' && isAdmin ? (
          <AppPoliciesPanel onUpdated={() => void refreshSummary()} />
        ) : (
          <UsageAuditPanel />
        )}
      </StageTransition>
    </AppShell>
  );
}
