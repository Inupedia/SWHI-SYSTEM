import { useCallback, useEffect, useState } from 'react';
import type { AiAgentSummary, SyncTopic } from '@swhi/system-contracts';
import { subscribeWorkspaceSync } from '@swhi/system-sdk';
import {
  AppShell,
  AppShellCollapsibleSection,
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
  IconButton,
  Spinner,
  StageTransition,
  notify,
} from '@swhi/system-ui';
import {
  Activity,
  BookOpen,
  Bot,
  Lock,
  MessageSquare,
  Plus,
  Server,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  SquarePen,
  Trash2,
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
import { usePlaygroundController } from './features/playground/usePlaygroundController';
import { AppPoliciesPanel } from './features/policies/AppPoliciesPanel';
import { SkillsPanel } from './features/skills/SkillsPanel';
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

  const auth = useAiSession({
    onNavigate: setView,
    onDraftPrompt: setDraftPrompt,
  });

  const authenticated = auth.status === 'authenticated' && Boolean(auth.session);

  const playground = usePlaygroundController({
    enabled: authenticated,
    configured: Boolean(availability?.configured),
    agents,
    workspaceClient: auth.client,
    sdkCapabilities: auth.sdkCapabilities,
    activeBusinessContext: auth.activeBusinessContext,
    initialAgentSlug: playgroundAgent,
    draftPrompt,
    onDraftConsumed: () => setDraftPrompt(''),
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
    if (!authenticated) return;
    void refreshSummary();
    return subscribeWorkspaceSync({
      client: auth.client,
      topics: [
        'ai.agents.changed',
        'ai.skills.changed',
        'ai.policies.changed',
        'ai.models.changed',
      ],
      focusStaleMs: 15_000,
      onRevalidate: () => {
        void refreshSummary();
      },
    });
  }, [authenticated, auth.client, refreshSummary]);

  const notifySavedAndSync = useCallback(
    (topic: SyncTopic) => {
      void refreshSummary();
      void auth.client?.sync.invalidate({ topic }).catch(() => {});
    },
    [auth.client, refreshSummary]
  );

  useEffect(() => {
    if (!auth.client || !auth.sdkCapabilities.includes('window:title')) return;
    const suffix =
      view === 'playground' && playground.activeThread
        ? `${playground.activeThread.title} · 个人工作台`
        : AI_VIEW_META[view].title;
    void auth.client.window.setTitle(`AI 中心 · ${suffix}`).catch(() => {});
  }, [auth.client, auth.sdkCapabilities, playground.activeThread, view]);

  if (!authenticated || !auth.session) {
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
  const recentThreads = playground.threads.slice(0, 12);

  const handleStartNewWorkbenchTask = () => {
    playground.handleCreateThread();
    setView('playground');
  };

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
    playground.handleSelectAgent(agentSlug);
    playground.handleCreateThread();
    if (starterPrompt) {
      setDraftPrompt(starterPrompt);
    }
    setView('playground');
  };

  return (
    <AppShell
      appTitle="AI 中心"
      appSubtitle="智能协同工作空间"
      appIcon={<Sparkles className="size-4" aria-hidden="true" />}
      onBrandClick={handleStartNewWorkbenchTask}
      brandAction={
        <IconButton
          type="button"
          size="xs"
          variant="ghost"
          aria-label="新建工作台任务"
          tooltip="新建工作台任务"
          data-testid="ai-sidebar-new-task"
          onClick={handleStartNewWorkbenchTask}
        >
          <SquarePen className="size-4" aria-hidden="true" />
        </IconButton>
      }
      scrollStage={view !== 'playground'}
      stageClassName="@container/ai-stage min-w-0"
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
        <Breadcrumb className="min-w-0">
          <BreadcrumbList className="min-w-0 flex-nowrap">
            <BreadcrumbItem className="shrink-0">
              <BreadcrumbLink asChild>
                <Button variant="ghost" size="xs" onClick={() => setView('playground')}>
                  AI 中心
                </Button>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            {view === 'playground' && playground.activeThread ? (
              <>
                <BreadcrumbItem className="shrink-0">
                  <BreadcrumbLink asChild>
                    <Button variant="ghost" size="xs" onClick={handleStartNewWorkbenchTask}>
                      {activeMeta.title}
                    </Button>
                  </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator />
                <BreadcrumbItem className="min-w-0">
                  <BreadcrumbPage className="max-w-64 truncate">
                    {playground.activeThread.title}
                  </BreadcrumbPage>
                </BreadcrumbItem>
              </>
            ) : (
              <BreadcrumbItem className="min-w-0">
                <BreadcrumbPage className="truncate">{activeMeta.title}</BreadcrumbPage>
              </BreadcrumbItem>
            )}
          </BreadcrumbList>
        </Breadcrumb>
      }
      headerRight={
        view === 'playground' ? (
          <div className="flex items-center gap-1.5">
            {playground.activeThread ? (
              <IconButton
                type="button"
                size="sm"
                variant="ghost"
                aria-label={`删除任务 ${playground.activeThread.title}`}
                tooltip="删除当前任务记录"
                onClick={() => void playground.handleDeleteThread(playground.activeThread!.id)}
              >
                <Trash2 className="size-4 text-muted-foreground" aria-hidden="true" />
              </IconButton>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant={playground.activeThread ? 'outline' : 'ghost'}
              onClick={handleStartNewWorkbenchTask}
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>新建任务</span>
            </Button>
          </div>
        ) : null
      }
      renderNavigation={(collapsed, closeMobile) => (
        <>
          <AppShellNavGroup label="我的工作空间" first collapsed={collapsed}>
            <AppShellNavItem
              label="个人工作台"
              icon={<Sparkles className="size-4" aria-hidden="true" />}
              active={view === 'playground' && (!playground.activeThreadId || collapsed)}
              collapsed={collapsed}
              onClick={() => {
                setView('playground');
                closeMobile?.();
              }}
            />
            <AppShellNavItem
              label="智能体目录"
              icon={<Bot className="size-4" aria-hidden="true" />}
              count={agents.length > 0 ? agents.length : undefined}
              active={view === 'agents'}
              collapsed={collapsed}
              onClick={() => {
                setView('agents');
                closeMobile?.();
              }}
            />
            <AppShellNavItem
              label="我的 Skills"
              icon={<BookOpen className="size-4" aria-hidden="true" />}
              active={view === 'my-skills'}
              collapsed={collapsed}
              onClick={() => {
                setView('my-skills');
                closeMobile?.();
              }}
            />
          </AppShellNavGroup>

          {recentThreads.length > 0 ? (
            <AppShellCollapsibleSection collapsed={collapsed}>
              <AppShellNavGroup label="最近任务" collapsible collapsed={collapsed}>
                {recentThreads.map((thread) => {
                  const isThreadActive =
                    view === 'playground' && playground.activeThreadId === thread.id;
                  return (
                    <div key={thread.id} className="group/thread relative">
                      <AppShellNavItem
                        icon={<MessageSquare className="size-4" aria-hidden="true" />}
                        label={thread.title}
                        active={!collapsed && isThreadActive}
                        collapsed={collapsed}
                        className="pr-8"
                        onClick={() => {
                          playground.handleSelectThread(thread.id);
                          setView('playground');
                          closeMobile?.();
                        }}
                      />
                      {!collapsed ? (
                        <IconButton
                          type="button"
                          size="xs"
                          variant="ghost"
                          aria-label={`删除任务 ${thread.title}`}
                          tooltip="删除任务记录"
                          onClick={(e) => {
                            e.stopPropagation();
                            void playground.handleDeleteThread(thread.id);
                          }}
                          className="absolute right-1 top-1/2 z-20 -translate-y-1/2 opacity-0 transition-opacity group-hover/thread:opacity-100 focus-visible:opacity-100"
                        >
                          <Trash2 className="size-3.5 text-muted-foreground" aria-hidden="true" />
                        </IconButton>
                      ) : null}
                    </div>
                  );
                })}
              </AppShellNavGroup>
            </AppShellCollapsibleSection>
          ) : null}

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
                label="Skills 标准库"
                icon={<BookOpen className="size-4" aria-hidden="true" />}
                active={view === 'admin-skills'}
                collapsed={collapsed}
                onClick={() => {
                  setView('admin-skills');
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
      <StageTransition
        transitionKey={view}
        className={view === 'playground' ? 'h-full' : 'min-w-0'}
      >
        {view === 'agents' ? (
          <AgentDirectoryPanel
            availability={availability}
            agents={agents}
            currentUserId={currentUser.id}
            isAdmin={isAdmin}
            canOpenApps={canOpenApps}
            onChatInMessage={handleChatInMessage}
            onTryInPlayground={handleStartInWorkbench}
            onOpenModelSettings={() => setView('models')}
            onOpenPolicies={() => setView('policies')}
            onAgentsChanged={() => notifySavedAndSync('ai.agents.changed')}
          />
        ) : view === 'my-skills' ? (
          <SkillsPanel
            mode="personal"
            currentUserId={currentUser.id}
            onChanged={() => notifySavedAndSync('ai.skills.changed')}
          />
        ) : view === 'playground' ? (
          <PlaygroundPanel
            configured={Boolean(availability?.configured)}
            isAdmin={isAdmin}
            controller={playground}
            onOpenModelSettings={isAdmin ? () => setView('models') : undefined}
          />
        ) : view === 'admin-agents' && isAdmin ? (
          <AdminAgentsPanel
            onSaved={() => notifySavedAndSync('ai.agents.changed')}
            onTryInWorkbench={(slug) => handleStartInWorkbench(slug)}
          />
        ) : view === 'admin-skills' && isAdmin ? (
          <SkillsPanel
            mode="admin"
            currentUserId={currentUser.id}
            onChanged={() => notifySavedAndSync('ai.skills.changed')}
          />
        ) : view === 'models' && isAdmin ? (
          <ModelConnectionsPanel onSaved={() => notifySavedAndSync('ai.models.changed')} />
        ) : view === 'policies' && isAdmin ? (
          <AppPoliciesPanel
            canOpenApps={canOpenApps}
            onOpenApp={(targetAppId) => playground.handleOpenApp(targetAppId)}
            onUpdated={() => notifySavedAndSync('ai.policies.changed')}
          />
        ) : (
          <UsageAuditPanel />
        )}
      </StageTransition>
    </AppShell>
  );
}
