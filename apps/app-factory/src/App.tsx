import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FACTORY_MODEL_PROVIDERS,
  type JobStatus,
  type ModelSettingsResponse,
} from '@swhi/app-factory-contracts';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AppShell,
  AppShellNavGroup,
  AppShellNavItem,
  Badge,
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
  Button,
  Card,
  CardContent,
  Spinner,
} from '@swhi/system-ui';
import {
  ArrowRight,
  Blocks,
  Calculator,
  ChevronRight,
  ClipboardList,
  Cpu,
  Gamepad2,
  Layers,
  Package,
  ScanEye,
  Settings,
  SlidersHorizontal,
  Sparkles,
} from '@swhi/system-ui/icons';
import { createCreation, createRefinement, fetchModelSettings, newIdempotencyKey } from './api';
import { ErrorNotice } from './components/ErrorNotice';
import { StatusPill } from './components/StatusPill';
import { FactoryGate } from './features/auth/FactoryGate';
import { useFactorySession } from './features/auth/useFactorySession';
import { RequirementComposer } from './features/conversation/RequirementComposer';
import { CreationDetail } from './features/creations/CreationDetail';
import { CreationsList, type CreationFilter } from './features/creations/CreationsList';
import { parseFactoryRoute, type FactoryRoute, type FactoryView } from './features/creations/routes';
import { creationDisplayStatus, formatRelativeTime, isActiveJobStatus } from './features/creations/status';
import { useCreationDetail } from './features/creations/useCreationDetail';
import { useCreations } from './features/creations/useCreations';
import { ModelSettingsDialog } from './features/settings/ModelSettings';

const VIEW_LABELS: Record<FactoryView, string> = {
  create: '创建应用',
  apps: '我的应用',
};

const STARTER_SCENARIOS = [
  {
    id: 'mario-20',
    title: '20 关卡像素马里奥闯关游戏',
    tag: 'Canvas 2D 游戏',
    summary: '横版跳跃物理、金币与问号砖块、蘑菇强化、敌人踩踏与 20 关进度持久化。',
    icon: Gamepad2,
    prompt:
      '创建一个 20 关卡的经典横版马里奥风格闯关游戏，包含金币收集、砖块与问号方块、蘑菇强化、敌人踩踏、关卡选择界面与通关心得进度本地持久化保存。',
  },
  {
    id: 'inventory',
    title: '工程物资库存台账',
    tag: '工作区台账',
    summary: '物资出入库登记、低库存预警筛选、搜索排序与统计汇总，刷新不丢失。',
    icon: ClipboardList,
    prompt:
      '创建一个工程物资库存台账应用，支持物资入库出库登记、低库存预警筛选、搜索排序、分类统计汇总，并将台账数据本地持久化保存。',
  },
  {
    id: 'calculator',
    title: '多功能科学计算器',
    tag: '效率工具',
    summary: '支持四则运算、常用科学函数、完整键盘输入与可回溯的计算历史。',
    icon: Calculator,
    prompt:
      '创建一个支持四则运算、科学函数、键盘输入与计算历史回溯的多功能桌面计算器，支持一键复制结果与历史记录持久化。',
  },
  {
    id: 'unit-converter',
    title: '水利工程单位换算器',
    tag: '专业换算',
    summary: '覆盖流量、水位、面积、体积与压力换算，支持常用工程预设与精确小数显示。',
    icon: SlidersHorizontal,
    prompt:
      '创建一个水利工程常用单位换算工具，覆盖流量、长度水位、面积、体积与压力换算，支持常用工程预设、双向实时换算与结果一键复制。',
  },
] as const;

interface RefineDraft {
  feedback: string;
  baseVersionId: string | null;
}

function routeToHash(view: FactoryView, creationId: string | null): string {
  if (creationId) return `#/creations/${creationId}`;
  return view === 'apps' ? '#/apps' : '#/create';
}

export function App() {
  const [view, setView] = useState<FactoryView>('create');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creationFilter, setCreationFilter] = useState<CreationFilter>('all');
  const [draft, setDraft] = useState('');
  const [pendingRecreate, setPendingRecreate] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<unknown | null>(null);
  const [refineDrafts, setRefineDrafts] = useState<Record<string, RefineDraft>>({});
  const [refiningCreationId, setRefiningCreationId] = useState<string | null>(null);
  const [refineErrorState, setRefineErrorState] = useState<{ creationId: string; error: unknown } | null>(null);
  const [connectionsOpen, setConnectionsOpen] = useState(false);
  const [connections, setConnections] = useState<ModelSettingsResponse | null>(null);
  const [connectionsError, setConnectionsError] = useState<unknown>(null);
  const [connectionsRequest, setConnectionsRequest] = useState(0);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const settingsTrigger = useRef<HTMLButtonElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const stageContentRef = useRef<HTMLDivElement>(null);
  const creatingRef = useRef(false);
  const refiningRef = useRef(false);
  const canConfigureModelsRef = useRef(false);
  const didInitNavRef = useRef(false);
  const refineKeyRef = useRef<{ request: string; key: string } | null>(null);
  const createKeyRef = useRef<{ requirement: string; key: string } | null>(null);

  const syncHistoryHash = useCallback((nextView: FactoryView, nextCreationId: string | null, push = true) => {
    const targetHash = routeToHash(nextView, nextCreationId);
    if (typeof window === 'undefined' || window.location.hash === targetHash) return;
    try {
      if (push) window.history.pushState(null, '', targetHash);
      else window.history.replaceState(null, '', targetHash);
    } catch {
      // Sandboxed origins may disallow history manipulation; state still updates cleanly.
    }
  }, []);

  const refreshConnections = useCallback(() => {
    setConnectionsError(null);
    setConnectionsRequest((value) => value + 1);
  }, []);

  const openConnections = useCallback((trigger: HTMLButtonElement | null) => {
    if (!canConfigureModelsRef.current) return;
    settingsTrigger.current = trigger;
    setConnectionsOpen(true);
    refreshConnections();
  }, [refreshConnections]);

  const handleRoute = useCallback((route: FactoryRoute) => {
    if (route.openModelSettings) {
      if (canConfigureModelsRef.current) {
        openConnections(settingsButton.current);
      }
      return;
    }
    setView(route.view);
    setSelectedId(route.creationId ?? null);
    syncHistoryHash(route.view, route.creationId ?? null, false);
  }, [openConnections, syncHistoryHash]);

  const auth = useFactorySession({ onRoute: handleRoute });
  const authenticated = auth.status === 'authenticated';
  const canConfigureModels =
    authenticated &&
    Boolean(
      auth.session?.user?.roles.includes('platform_admin') ||
        auth.session?.user?.roles.includes('admin')
    );
  canConfigureModelsRef.current = canConfigureModels;

  const list = useCreations(authenticated);
  const detail = useCreationDetail(selectedId, authenticated);
  const selectedCreation = detail.creation?.id === selectedId ? detail.creation : null;
  const listSummary = selectedId ? list.creations.find((item) => item.id === selectedId) ?? null : null;
  const resolvedCreationTitle = selectedCreation?.title ?? listSummary?.title ?? null;
  const previousJobStatusRef = useRef<JobStatus | null>(null);

  useEffect(() => {
    if (!authenticated) return;
    const onHashOrPop = () => {
      const raw = window.location.hash.replace(/^#/, '');
      if (!raw) return;
      const parsed = parseFactoryRoute(raw);
      if (parsed.openModelSettings) {
        if (canConfigureModelsRef.current) openConnections(settingsButton.current);
        return;
      }
      setView(parsed.view);
      setSelectedId(parsed.creationId ?? null);
    };
    window.addEventListener('hashchange', onHashOrPop);
    window.addEventListener('popstate', onHashOrPop);
    return () => {
      window.removeEventListener('hashchange', onHashOrPop);
      window.removeEventListener('popstate', onHashOrPop);
    };
  }, [authenticated, openConnections]);

  const activeRouteKey = selectedId ?? view;
  useEffect(() => {
    if (!authenticated) return;
    const container = stageContentRef.current;
    const viewport = container?.closest<HTMLElement>('[data-slot="scroll-area-viewport"], main');
    if (viewport) viewport.scrollTop = 0;

    if (!didInitNavRef.current) {
      didInitNavRef.current = true;
      return;
    }
    const raf = window.requestAnimationFrame(() => {
      const heading = stageContentRef.current?.querySelector<HTMLElement>('[data-view-heading]');
      heading?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeRouteKey, authenticated]);

  const hasUnsavedDraft =
    Boolean(draft.trim()) ||
    Object.values(refineDrafts).some((entry) => Boolean(entry.feedback.trim()));
  useEffect(() => {
    if (!authenticated || !auth.client) return;
    void auth.client.window.setDirty(hasUnsavedDraft).catch(() => {});
  }, [authenticated, auth.client, hasUnsavedDraft]);

  useEffect(() => {
    if (!canConfigureModels) return;
    const controller = new AbortController();
    void fetchModelSettings(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setConnections(result);
      setConnectionsError(null);
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setConnectionsError(error);
    });
    return () => controller.abort();
  }, [canConfigureModels, connectionsRequest]);

  const refreshDetailAndList = useCallback(() => {
    detail.refresh();
    void list.refresh({ background: true });
  }, [detail.refresh, list.refresh]);

  useEffect(() => {
    const current = detail.job?.status ?? null;
    const previous = previousJobStatusRef.current;
    if (previous && current && isActiveJobStatus(previous) && !isActiveJobStatus(current)) {
      void list.refresh({ background: true });
    }
    previousJobStatusRef.current = current;
  }, [detail.job?.status, list.refresh]);

  useEffect(() => {
    if (!authenticated) return;
    const base = resolvedCreationTitle ?? VIEW_LABELS[view];
    const title = `${base} · 应用工厂`;
    document.title = `${title} · InupediaOS`;
    void auth.client?.window.setTitle(title).catch(() => {});
  }, [authenticated, auth.client, view, resolvedCreationTitle, detail.job?.status]);

  const changeView = (next: FactoryView) => {
    setView(next);
    setSelectedId(null);
    setRefineErrorState(null);
    syncHistoryHash(next, null, true);
    if (next === 'apps') void list.refresh({ background: true });
  };

  const selectCreation = (creationId: string) => {
    setRefineErrorState((current) => (current?.creationId === creationId ? current : null));
    setSelectedId(creationId);
    setView('apps');
    syncHistoryHash('apps', creationId, true);
  };

  const handleRefine = async (
    feedback: string,
    baseVersionId: string
  ): Promise<void> => {
    const targetCreationId = selectedId;
    if (!targetCreationId || refiningRef.current) throw new Error('当前没有可修改的应用');
    refiningRef.current = true;
    const request = JSON.stringify([targetCreationId, baseVersionId, feedback]);
    const key = refineKeyRef.current?.request === request ? refineKeyRef.current.key : newIdempotencyKey();
    refineKeyRef.current = { request, key };
    setRefiningCreationId(targetCreationId);
    setRefineErrorState(null);
    try {
      await createRefinement(targetCreationId, feedback, baseVersionId, key);
      refineKeyRef.current = null;
      detail.refresh();
      void list.refresh({ background: true });
    } catch (caught) {
      setRefineErrorState({ creationId: targetCreationId, error: caught });
      throw caught;
    } finally {
      refiningRef.current = false;
      setRefiningCreationId((current) => (current === targetCreationId ? null : current));
    }
  };

  const handleCreate = async () => {
    if (creatingRef.current) return;
    const requirement = draft.trim();
    if (!requirement) return;

    creatingRef.current = true;
    setCreating(true);
    setCreateError(null);
    const idempotencyKey =
      createKeyRef.current?.requirement === requirement
        ? createKeyRef.current.key
        : newIdempotencyKey();
    createKeyRef.current = { requirement, key: idempotencyKey };
    try {
      const created = await createCreation(requirement, idempotencyKey);
      createKeyRef.current = null;
      setDraft('');
      setSelectedId(created.creationId);
      setView('apps');
      syncHistoryHash('apps', created.creationId, true);
      void list.refresh({ background: true });
    } catch (caught) {
      setCreateError(caught);
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  };

  const applyRecreate = (requirement: string) => {
    setDraft(requirement);
    setCreateError(null);
    changeView('create');
    window.requestAnimationFrame(() => composerRef.current?.focus());
  };

  const handleRecreate = (requirement: string) => {
    if (draft.trim() && draft.trim() !== requirement.trim()) {
      setPendingRecreate(requirement);
      return;
    }
    applyRecreate(requirement);
  };

  const updateRefineDraft = (creationId: string, patch: Partial<RefineDraft>) => {
    setRefineDrafts((current) => {
      const existing = current[creationId] ?? { feedback: '', baseVersionId: null };
      return { ...current, [creationId]: { ...existing, ...patch } };
    });
  };

  if (auth.status !== 'authenticated') {
    return <FactoryGate status={auth.status} message={auth.message} onRetry={auth.retry} />;
  }

  const recentCreations = list.creations.slice(0, 6);
  const selectedInRecent = Boolean(selectedId && recentCreations.some((item) => item.id === selectedId));
  const currentRefineDraft = selectedId
    ? refineDrafts[selectedId] ?? { feedback: '', baseVersionId: null }
    : { feedback: '', baseVersionId: null };
  const currentRefineError =
    selectedId && refineErrorState?.creationId === selectedId ? refineErrorState.error : null;

  const configuredSettings = connections?.settings ?? null;
  const engineReady = Boolean(configuredSettings && connections?.runnerReady);

  return (
    <AppShell
      appTitle="应用工厂"
      appSubtitle="SWHI 原生应用工坊"
      appIcon={<Blocks size={18} aria-hidden="true" />}
      onBrandClick={() => changeView('create')}
      storageKey="swhi.app-factory.sidebar.collapsed"
      user={
        auth.user
          ? {
              displayName: auth.user.displayName,
              login: auth.user.login,
              subtitle: '应用工厂 · 系统统一授权',
            }
          : null
      }
      renderNavigation={(collapsed, closeMobile) => (
        <>
          <AppShellNavGroup label="工坊" first collapsed={collapsed}>
            <AppShellNavItem
              icon={<Sparkles size={18} aria-hidden="true" />}
              label="创建应用"
              active={view === 'create' && !selectedId}
              collapsed={collapsed}
              onClick={() => {
                changeView('create');
                closeMobile?.();
              }}
              testId="factory-nav-create"
            />
            <AppShellNavItem
              icon={<Layers size={18} aria-hidden="true" />}
              label={list.creations.length > 0 ? `我的应用 (${list.creations.length})` : '我的应用'}
              active={view === 'apps' && (!selectedId || collapsed || !selectedInRecent)}
              collapsed={collapsed}
              onClick={() => {
                changeView('apps');
                closeMobile?.();
              }}
              testId="factory-nav-apps"
            />
          </AppShellNavGroup>
          {!collapsed && recentCreations.length > 0 && (
            <AppShellNavGroup label="最近项目">
              {recentCreations.map((creation) => (
                <AppShellNavItem
                  key={creation.id}
                  icon={<Package size={16} aria-hidden="true" />}
                  label={creation.title}
                  active={selectedId === creation.id}
                  onClick={() => {
                    selectCreation(creation.id);
                    closeMobile?.();
                  }}
                />
              ))}
            </AppShellNavGroup>
          )}
        </>
      )}
      breadcrumb={
        <Breadcrumb aria-label="面包屑" className="min-w-0">
          <BreadcrumbList className="min-w-0 flex-nowrap items-center gap-1.5 text-supporting sm:gap-1.5">
            <BreadcrumbItem className="shrink-0">
              {selectedId ? (
                <BreadcrumbLink asChild>
                  <Button
                    type="button"
                    variant="link"
                    aria-label="返回我的应用"
                    className="h-auto p-0 text-supporting text-muted-foreground"
                    onClick={() => changeView('apps')}
                  >
                    我的应用
                  </Button>
                </BreadcrumbLink>
              ) : (
                <span className="text-muted-foreground">应用工厂</span>
              )}
            </BreadcrumbItem>
            <BreadcrumbSeparator className="text-muted-foreground/50">
              <ChevronRight size={13} aria-hidden="true" />
            </BreadcrumbSeparator>
            <BreadcrumbItem className="min-w-0">
              <BreadcrumbPage className="truncate font-medium text-foreground">
                {selectedId ? resolvedCreationTitle ?? '应用详情' : VIEW_LABELS[view]}
              </BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      }
      authBadge={{ label: 'SWHI 统一认证', tone: 'success', testId: 'factory-auth-badge' }}
      headerRight={
        canConfigureModels && (
          <Button
            ref={settingsButton}
            type="button"
            variant="outline"
            size="sm"
            aria-label="工厂设置"
            aria-haspopup="dialog"
            title="模型引擎与工厂设置"
            className="gap-1.5 rounded-full px-3"
            onClick={(event) => openConnections(event.currentTarget)}
          >
            <Settings className="size-3.5" aria-hidden="true" />
            <span className="hidden max-w-36 truncate sm:inline">
              {configuredSettings ? configuredSettings.model : '配置模型'}
            </span>
          </Button>
        )
      }
      testId="app-factory-shell"
    >
      {canConfigureModels && (
        <ModelSettingsDialog
          open={connectionsOpen}
          onOpenChange={setConnectionsOpen}
          status={connections}
          loadError={connectionsError}
          onReload={refreshConnections}
          onSaved={(status) => {
            setConnections(status);
            setConnectionsError(null);
          }}
          restoreFocus={() => {
            const trigger = settingsTrigger.current;
            (trigger?.isConnected ? trigger : settingsButton.current)?.focus();
            settingsTrigger.current = null;
          }}
        />
      )}

      <AlertDialog
        open={pendingRecreate !== null}
        onOpenChange={(open) => {
          if (!open) setPendingRecreate(null);
        }}
      >
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>覆盖当前正在编写的需求？</AlertDialogTitle>
            <AlertDialogDescription>
              「创建应用」输入框中已有未提交的需求草稿，继续将使用原任务需求替换当前内容。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setPendingRecreate(null)}>保留当前草稿</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const nextReq = pendingRecreate;
                setPendingRecreate(null);
                if (nextReq !== null) applyRecreate(nextReq);
              }}
            >
              确认覆盖
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div ref={stageContentRef} key={activeRouteKey} className="min-w-0">
        {selectedId ? (
          !selectedCreation && (detail.loading || !detail.error) ? (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-2 p-8 text-control text-muted-foreground"
            >
              <Spinner aria-hidden="true" />
              正在加载应用详情…
            </div>
          ) : selectedCreation ? (
            <CreationDetail
              creation={selectedCreation}
              job={detail.job}
              events={detail.events}
              error={detail.error}
              pollError={detail.pollError}
              cancelling={detail.cancelling}
              cancelError={detail.cancelError}
              onRefresh={refreshDetailAndList}
              onCancel={detail.cancel}
              onDeleted={() => {
                changeView('apps');
                void list.refresh({ background: true });
              }}
              client={auth.client}
              canConfigureModels={canConfigureModels}
              refineFeedback={currentRefineDraft.feedback}
              refineBaseVersionId={currentRefineDraft.baseVersionId}
              onRefineFeedbackChange={(value) => updateRefineDraft(selectedCreation.id, { feedback: value })}
              onRefineBaseVersionChange={(versionId) =>
                updateRefineDraft(selectedCreation.id, { baseVersionId: versionId })
              }
              onRefine={handleRefine}
              refining={refiningCreationId === selectedCreation.id}
              refineError={currentRefineError}
              onRefineChange={() =>
                setRefineErrorState((current) =>
                  current?.creationId === selectedCreation.id ? null : current
                )
              }
              onRecreate={handleRecreate}
            />
          ) : (
            <div className="mx-auto max-w-3xl p-6">
              <ErrorNotice
                title="无法加载应用详情"
                error={detail.error ?? new Error('应用详情暂不可用，请刷新后重试。')}
                onRetry={refreshDetailAndList}
              />
            </div>
          )
        ) : view === 'create' ? (
          <section className="mx-auto flex w-full max-w-4xl flex-col gap-7 px-4 py-8 sm:px-8 sm:py-12">
            {/* Studio Hero */}
            <header className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill tone="brand">SWHI 原生应用工坊</StatusPill>
                {canConfigureModels && connections && (
                  <StatusPill tone={engineReady ? 'success' : 'warning'}>
                    {engineReady
                      ? '引擎就绪'
                      : !configuredSettings
                        ? '尚未配置模型'
                        : '生成服务未连接'}
                  </StatusPill>
                )}
              </div>
              <h1
                data-view-heading
                tabIndex={-1}
                className="text-display font-semibold tracking-tight text-foreground focus:outline-none"
              >
                描述想法，交付可安装桌面应用
              </h1>
              <p className="max-w-2xl text-body text-muted-foreground">
                输入场景需求，Design 阶段完成后即可提前预览可交互原型，后台自动完成完整编码、双浏览器验收与视觉审查，通过后一键安装到启动台。
              </p>
            </header>

            {/* Capability Boundary Guide */}
            <Card className="border-border/80 bg-surface-secondary/40 shadow-none">
              <CardContent className="grid gap-3 px-4 py-3 text-supporting sm:grid-cols-2">
                <div className="space-y-1">
                  <p className="font-medium text-foreground">最适合交付的场景</p>
                  <p className="text-caption leading-relaxed text-muted-foreground">
                    个人效率工具（计算器、单位换算、任务/记账/便签）、本地数据台账与图表可视化、小型互动游戏（隔离沙箱 + 本地持久化）。
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="font-medium text-foreground">当前能力边界</p>
                  <p className="text-caption leading-relaxed text-muted-foreground">
                    生成应用以独立静态制品运行在浏览器沙箱中，暂不直接提供多人实时协作、企业审批流或外部数据库直连。
                  </p>
                </div>
              </CardContent>
            </Card>

            {/* Live Model Engine Strip (Admin) */}
            {canConfigureModels && connections && (
              <Card className="border-border bg-card/85 shadow-soft">
                <CardContent className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  {configuredSettings ? (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-supporting">
                      <span className="flex items-center gap-1.5 font-medium text-foreground">
                        <Cpu className="size-3.5 text-primary" aria-hidden="true" />
                        {FACTORY_MODEL_PROVIDERS[configuredSettings.provider].label}
                        <span className="font-mono text-muted-foreground">· {configuredSettings.model}</span>
                      </span>
                      <span className="flex items-center gap-1.5 text-muted-foreground">
                        <ScanEye className="size-3.5 text-primary" aria-hidden="true" />
                        视觉验收
                        <span className="font-mono text-foreground">{configuredSettings.visualModel}</span>
                        {configuredSettings.visualConnection && (
                          <Badge variant="secondary" className="text-caption">
                            独立视觉端点
                          </Badge>
                        )}
                      </span>
                    </div>
                  ) : (
                    <p className="text-control text-muted-foreground">
                      开始创建前请先连接模型服务商并实时拉取可用模型。
                    </p>
                  )}
                  <Button
                    type="button"
                    variant={configuredSettings ? 'outline' : 'default'}
                    size="sm"
                    aria-haspopup="dialog"
                    onClick={(event) => openConnections(event.currentTarget)}
                  >
                    <Settings className="size-3.5" aria-hidden="true" />
                    {configuredSettings ? '切换模型' : '配置模型连接'}
                  </Button>
                </CardContent>
              </Card>
            )}

            {/* Elevated Prompt Studio */}
            <RequirementComposer
              ref={composerRef}
              value={draft}
              onChange={(value) => {
                setDraft(value);
                setCreateError(null);
              }}
              onSubmit={handleCreate}
              submitting={creating}
              error={createError}
            />

            {/* Curated Scenario Starter Cards */}
            <section className="space-y-3" aria-label="场景灵感模板">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-section-title font-semibold text-foreground">从精选场景快速开始</h2>
                <span className="text-caption text-muted-foreground">点击自动填入，支持继续补充细节</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {STARTER_SCENARIOS.map((scenario) => {
                  const Icon = scenario.icon;
                  return (
                    <Button
                      key={scenario.id}
                      type="button"
                      variant="outline"
                      disabled={creating}
                      onClick={() => {
                        setDraft(scenario.prompt);
                        setCreateError(null);
                        composerRef.current?.focus();
                      }}
                      className="h-auto flex-col items-start justify-start gap-2 rounded-2xl border-border bg-card p-4 text-left whitespace-normal shadow-soft transition-colors hover:border-primary/40 hover:bg-accent/35"
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-control font-semibold text-foreground">
                          <span className="flex size-8 items-center justify-center rounded-xl bg-accent text-primary">
                            <Icon className="size-4" aria-hidden="true" />
                          </span>
                          {scenario.title}
                        </span>
                        <Badge variant="secondary" className="shrink-0 text-caption font-normal">
                          {scenario.tag}
                        </Badge>
                      </div>
                      <p className="text-supporting font-normal text-muted-foreground">
                        {scenario.summary}
                      </p>
                    </Button>
                  );
                })}
              </div>
            </section>

            {/* Recent Works Quick Strip */}
            {list.creations.length > 0 && (
              <section className="space-y-3 border-t border-border/70 pt-6" aria-label="最近创建的应用">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-section-title font-semibold text-foreground">最近项目</h2>
                  <Button type="button" variant="ghost" size="sm" onClick={() => changeView('apps')}>
                    查看全部 {list.creations.length} 个应用
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  {list.creations.slice(0, 3).map((creation) => {
                    const status = creationDisplayStatus(creation);
                    return (
                      <Button
                        key={creation.id}
                        type="button"
                        variant="outline"
                        onClick={() => selectCreation(creation.id)}
                        className="h-auto flex-col items-start justify-between gap-2 rounded-xl border-border bg-card p-3.5 text-left whitespace-normal shadow-soft hover:border-primary/40"
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="truncate text-control font-semibold text-foreground">
                            {creation.title}
                          </span>
                          <StatusPill tone={status.tone}>{status.label}</StatusPill>
                        </div>
                        <span className="text-caption font-normal text-muted-foreground">
                          {creation.installedVersion ? `线上 v${creation.installedVersion} · ` : ''}
                          更新于 {formatRelativeTime(creation.updatedAt)}
                        </span>
                      </Button>
                    );
                  })}
                </div>
              </section>
            )}
          </section>
        ) : (
          <section aria-labelledby="factory-my-apps-heading" className="mx-auto max-w-6xl space-y-6 p-4 sm:p-8">
            <header className="flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-1">
                <h1
                  id="factory-my-apps-heading"
                  data-view-heading
                  tabIndex={-1}
                  className="text-page-title font-semibold focus:outline-none"
                >
                  我的应用
                </h1>
                <p className="text-supporting text-muted-foreground">
                  管理已生成与正在开发的应用、查看双浏览器验收报告、试用或安装到启动台。
                </p>
              </div>
              <Button type="button" onClick={() => changeView('create')}>
                <Sparkles aria-hidden="true" />
                新建应用
              </Button>
            </header>
            <CreationsList
              creations={list.creations}
              loading={list.loading}
              loadingMore={list.loadingMore}
              hasMore={list.hasMore}
              error={list.error}
              onSelect={selectCreation}
              onRefresh={() => void list.refresh()}
              onLoadMore={() => void list.loadMore()}
              filter={creationFilter}
              onFilterChange={setCreationFilter}
            />
          </section>
        )}
      </div>
    </AppShell>
  );
}
