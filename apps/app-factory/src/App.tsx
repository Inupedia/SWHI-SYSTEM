import { useCallback, useEffect, useRef, useState } from 'react';
import type { JobStatus, ModelSettingsResponse } from '@swhi/app-factory-contracts';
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
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
  Button,
  Spinner,
} from '@swhi/system-ui';
import { Blocks, ChevronRight, Layers, Package, Settings, Sparkles } from '@swhi/system-ui/icons';
import { createCreation, createRefinement, fetchModelSettings, newIdempotencyKey } from './api';
import { ErrorNotice } from './components/ErrorNotice';
import { FactoryGate } from './features/auth/FactoryGate';
import { useFactorySession } from './features/auth/useFactorySession';
import { RequirementComposer } from './features/conversation/RequirementComposer';
import { CreationDetail } from './features/creations/CreationDetail';
import { CreationsList, type CreationFilter } from './features/creations/CreationsList';
import { parseFactoryRoute, type FactoryRoute, type FactoryView } from './features/creations/routes';
import { isActiveJobStatus } from './features/creations/status';
import { useCreationDetail } from './features/creations/useCreationDetail';
import { useCreations } from './features/creations/useCreations';
import { ModelSettingsDialog } from './features/settings/ModelSettings';

const VIEW_LABELS: Record<FactoryView, string> = {
  create: '创建应用',
  apps: '我的应用',
};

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
  const canConfigureModels = authenticated && (auth.session?.user?.roles.includes('platform_admin') ?? false);
  canConfigureModelsRef.current = canConfigureModels;

  const list = useCreations(authenticated);
  const detail = useCreationDetail(selectedId, authenticated);
  const selectedCreation = detail.creation?.id === selectedId ? detail.creation : null;
  const listSummary = selectedId ? list.creations.find((item) => item.id === selectedId) ?? null : null;
  const resolvedCreationTitle = selectedCreation?.title ?? listSummary?.title ?? null;
  const previousJobStatusRef = useRef<JobStatus | null>(null);

  // Support browser back/forward via hash routes inside the iframe.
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

  // Reset stage scroll & move focus to view heading on view/creation transitions.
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

  // Notify System host of unsaved create/refinement drafts.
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

  return (
    <AppShell
      appTitle="应用工厂"
      appSubtitle="SWHI 原生应用生成"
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
          <AppShellNavGroup label="工作台" first collapsed={collapsed}>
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
              label="我的应用"
              active={
                view === 'apps' &&
                (!selectedId || collapsed || !selectedInRecent)
              }
              collapsed={collapsed}
              onClick={() => {
                changeView('apps');
                closeMobile?.();
              }}
              testId="factory-nav-apps"
            />
          </AppShellNavGroup>
          {!collapsed && recentCreations.length > 0 && (
            <AppShellNavGroup label="最近创建">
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
      headerRight={canConfigureModels && (
        <Button
          ref={settingsButton}
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="工厂设置"
          aria-haspopup="dialog"
          title="工厂设置"
          onClick={(event) => openConnections(event.currentTarget)}
        >
          <Settings aria-hidden="true" />
        </Button>
      )}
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
              className="flex items-center gap-2 p-6 text-control text-muted-foreground"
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
            <div className="p-4">
              <ErrorNotice
                title="无法加载应用详情"
                error={detail.error ?? new Error('应用详情暂不可用，请刷新后重试。')}
                onRetry={refreshDetailAndList}
              />
            </div>
          )
        ) : view === 'create' ? (
          <section className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-8 sm:px-8 sm:py-12">
            <header className="space-y-2">
              <h1
                data-view-heading
                tabIndex={-1}
                className="text-page-title font-semibold focus:outline-none"
              >
                创建应用
              </h1>
              <p className="text-body text-muted-foreground">
                描述使用场景和需要完成的操作。生成后，可以先试用再安装。
              </p>
            </header>
            {canConfigureModels && connections && (!connections.settings || !connections.runnerReady) && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border px-3 py-2">
                <p className="text-control text-muted-foreground">
                  {!connections.settings ? '工作台尚未配置模型连接' : '生成服务暂未连接'}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-haspopup="dialog"
                  onClick={(event) => openConnections(event.currentTarget)}
                >
                  {connections.settings ? '查看连接' : '配置模型连接'}
                </Button>
              </div>
            )}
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
            {!draft.trim() && !creating && (
              <div className="flex flex-wrap items-center gap-2" aria-label="需求示例">
                <span className="text-supporting text-muted-foreground">从示例开始</span>
                {([
                  ['计算器', '创建一个支持四则运算、键盘输入和计算历史的计算器。'],
                  ['物资清单', '创建一个物资清单工具，支持新增、编辑、搜索和统计数量。'],
                  ['单位换算', '创建一个长度、面积、体积和流量单位换算工具。'],
                ] as const).map(([label, requirement]) => (
                  <Button
                    key={label}
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setDraft(requirement);
                      setCreateError(null);
                      composerRef.current?.focus();
                    }}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            )}
          </section>
        ) : (
          <section aria-labelledby="factory-my-apps-heading" className="mx-auto max-w-5xl space-y-5 p-4 sm:p-8">
            <header className="flex flex-wrap items-center justify-between gap-3">
              <h1
                id="factory-my-apps-heading"
                data-view-heading
                tabIndex={-1}
                className="text-page-title font-semibold focus:outline-none"
              >
                我的应用
              </h1>
              <Button type="button" variant="outline" onClick={() => changeView('create')}>
                <Sparkles aria-hidden="true" />
                创建应用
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
