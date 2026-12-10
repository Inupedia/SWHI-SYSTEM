import { useCallback, useEffect, useRef, useState } from 'react';
import type { JobStatus } from '@swhi/app-factory-contracts';
import {
  AppShell,
  AppShellNavGroup,
  AppShellNavItem,
  AuthStatusBadge,
  Button,
  EmptyState,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  SegmentedControl,
  Spinner,
} from '@swhi/system-ui';
import { Blocks, Layers, RefreshCw, Sparkles } from '@swhi/system-ui/icons';
import { createCreation, createRefinement, newIdempotencyKey } from './api';
import { ErrorNotice } from './components/ErrorNotice';
import { FactoryGate } from './features/auth/FactoryGate';
import { useFactorySession } from './features/auth/useFactorySession';
import { RequirementComposer } from './features/conversation/RequirementComposer';
import { CreationDetail, type DetailTab } from './features/creations/CreationDetail';
import { CreationsList } from './features/creations/CreationsList';
import { type FactoryRoute, type FactoryView } from './features/creations/routes';
import { isActiveJobStatus } from './features/creations/status';
import { useCreationDetail } from './features/creations/useCreationDetail';
import { useCreations } from './features/creations/useCreations';

const VIEW_OPTIONS = [
  { value: 'create', label: '创建' },
  { value: 'apps', label: '我的应用' },
] as const;

export function App() {
  const [view, setView] = useState<FactoryView>('create');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<unknown | null>(null);
  const [refining, setRefining] = useState(false);
  const [refineError, setRefineError] = useState<unknown | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>('overview');
  const creatingRef = useRef(false);
  const createKeyRef = useRef<{ requirement: string; key: string } | null>(null);
  const detailRef = useRef<HTMLElement | null>(null);

  const handleRoute = useCallback((route: FactoryRoute) => {
    setView(route.view);
    if (route.creationId) {
      setSelectedId(route.creationId);
      setDetailTab('overview');
    } else if (route.view === 'create') {
      setSelectedId(null);
    }
  }, []);

  const auth = useFactorySession({ onRoute: handleRoute });
  const authenticated = auth.status === 'authenticated';
  const list = useCreations(authenticated);
  const detail = useCreationDetail(selectedId, authenticated);
  const previousJobStatusRef = useRef<JobStatus | null>(null);

  const refreshDetailAndList = useCallback(() => {
    detail.refresh();
    void list.refresh();
  }, [detail.refresh, list.refresh]);

  useEffect(() => {
    if (!authenticated || view !== 'apps' || selectedId || list.loading) return;
    const first = list.creations.at(0);
    if (first) setSelectedId(first.id);
  }, [authenticated, view, selectedId, list.loading, list.creations]);

  useEffect(() => {
    const current = detail.job?.status ?? null;
    const previous = previousJobStatusRef.current;
    if (previous && current && isActiveJobStatus(previous) && !isActiveJobStatus(current)) {
      void list.refresh();
    }
    previousJobStatusRef.current = current;
  }, [detail.job?.status, list.refresh]);

  useEffect(() => {
    if (!selectedId || typeof window === 'undefined') return;
    if (window.matchMedia('(max-width: 719px)').matches) {
      detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [selectedId]);

  useEffect(() => {
    if (!authenticated) return;
    const base = detail.creation?.title ?? (view === 'create' ? '创建应用' : '我的应用');
    const title = `${base} · 应用工厂`;
    document.title = `${title} · InupediaOS`;
    void auth.client?.window.setTitle(title).catch(() => {});
  }, [authenticated, auth.client, view, detail.creation?.title, detail.job?.status]);

  const changeView = (next: FactoryView) => {
    setView(next);
    if (next === 'create') setSelectedId(null);
  };

  const selectCreation = (creationId: string) => {
    setSelectedId(creationId);
    setView('apps');
    setDetailTab('overview');
  };

  const handleRefine = async (
    feedback: string,
    baseVersionId: string
  ): Promise<{ jobId: string }> => {
    if (!selectedId || refining) throw new Error('当前没有可修改的应用');
    setRefining(true);
    setRefineError(null);
    try {
      const result = await createRefinement(
        selectedId,
        feedback,
        baseVersionId,
        newIdempotencyKey()
      );
      await list.refresh();
      detail.refresh();
      setDetailTab('overview');
      return result;
    } catch (caught) {
      setRefineError(caught);
      throw caught;
    } finally {
      setRefining(false);
    }
  };

  const handleCreate = async () => {
    if (creatingRef.current) return;
    const requirement = draft.trim();
    if (requirement.length < 10) return;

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
      setDetailTab('overview');
      await list.refresh();
    } catch (caught) {
      setCreateError(caught);
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  };

  if (auth.status !== 'authenticated') {
    return <FactoryGate status={auth.status} message={auth.message} onRetry={auth.retry} />;
  }

  const emptyCopy =
    view === 'create'
      ? {
          title: '从一个需求开始',
          description: '在左侧描述应用目标、核心功能与验收方式，然后点击「创建应用」。',
        }
      : list.creations.length === 0
        ? {
            title: '还没有应用',
            description: '先在「创建」中提交一个需求；任务开始后会在这里显示进度与版本。',
          }
        : {
            title: '选择一个应用',
            description: '从左侧列表选择应用，查看任务进度、试用与版本发布。',
          };

  return (
    <AppShell
      appTitle="应用工厂"
      appSubtitle="SWHI 原生应用生成"
      appIcon={<Blocks size={18} aria-hidden="true" />}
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
        <AppShellNavGroup label="工作台" first collapsed={collapsed}>
          <AppShellNavItem
            icon={<Sparkles size={18} aria-hidden="true" />}
            label="创建应用"
            active={view === 'create'}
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
            active={view === 'apps'}
            collapsed={collapsed}
            count={list.creations.length}
            onClick={() => {
              changeView('apps');
              closeMobile?.();
            }}
            testId="factory-nav-apps"
          />
        </AppShellNavGroup>
      )}
      breadcrumb={
        <div className="flex min-w-0 items-center gap-2 text-control">
          <span className="text-muted-foreground">应用工厂</span>
          <span className="text-muted-foreground" aria-hidden="true">
            /
          </span>
          <span className="truncate font-medium text-foreground">
            {detail.creation?.title ?? (view === 'create' ? '创建应用' : '我的应用')}
          </span>
        </div>
      }
      headerRight={
        <>
          <AuthStatusBadge label="SWHI 统一认证" tone="success" className="hidden sm:inline-flex" />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="刷新应用与详情"
            onClick={refreshDetailAndList}
            disabled={list.loading || detail.loading}
          >
            <RefreshCw
              aria-hidden="true"
              className={list.loading || detail.loading ? 'animate-spin' : undefined}
            />
          </Button>
        </>
      }
      scrollStage={false}
      testId="app-factory-shell"
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto min-[720px]:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)] min-[720px]:overflow-hidden">
          <aside
            aria-label="创建与我的应用"
            className="border-b border-border bg-surface min-[720px]:min-h-0 min-[720px]:border-b-0 min-[720px]:border-r"
          >
            <div className="space-y-4 p-4 min-[720px]:h-full min-[720px]:overflow-y-auto">
              <SegmentedControl<FactoryView>
                value={view}
                onValueChange={changeView}
                options={VIEW_OPTIONS}
                ariaLabel="切换应用工厂视图"
                className="w-full"
              />

              {view === 'create' ? (
                <>
                  <RequirementComposer
                    value={draft}
                    onChange={(value) => {
                      setDraft(value);
                      if (createError) setCreateError(null);
                    }}
                    onSubmit={handleCreate}
                    submitting={creating}
                    error={createError}
                  />
                  <section aria-labelledby="factory-recent-heading" className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h2 id="factory-recent-heading" className="text-section-title font-semibold">
                        最近创建
                      </h2>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => void list.refresh()}
                        disabled={list.loading}
                      >
                        <RefreshCw
                          aria-hidden="true"
                          className={list.loading ? 'animate-spin' : undefined}
                        />
                        刷新
                      </Button>
                    </div>
                    <CreationsList
                      creations={list.creations.slice(0, 6)}
                      loading={list.loading}
                      error={list.error}
                      selectedId={selectedId}
                      onSelect={selectCreation}
                      onRefresh={() => void list.refresh()}
                      emptyTitle="还没有创建记录"
                      emptyDescription="提交一个需求后，应用工厂会开始设计、开发和验收。"
                    />
                  </section>
                </>
              ) : (
                <section aria-labelledby="factory-my-apps-heading" className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h2 id="factory-my-apps-heading" className="text-section-title font-semibold">
                      我的应用
                    </h2>
                    <span className="text-supporting text-muted-foreground">
                      {list.creations.length} 个
                    </span>
                  </div>
                  <CreationsList
                    creations={list.creations}
                    loading={list.loading}
                    error={list.error}
                    selectedId={selectedId}
                    onSelect={selectCreation}
                    onRefresh={() => void list.refresh()}
                  />
                </section>
              )}
            </div>
          </aside>

          <section
            ref={detailRef}
            id="factory-detail"
            aria-label="应用详情"
            className="min-w-0 scroll-mt-14 min-[720px]:min-h-0 min-[720px]:overflow-y-auto"
          >
            {selectedId ? (
              detail.loading && !detail.creation ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="flex items-center gap-2 p-6 text-control text-muted-foreground"
                >
                  <Spinner aria-hidden="true" />
                  正在加载应用详情…
                </div>
              ) : detail.creation ? (
                <CreationDetail
                  creation={detail.creation}
                  job={detail.job}
                  events={detail.events}
                  loading={detail.loading}
                  error={detail.error}
                  pollError={detail.pollError}
                  cancelling={detail.cancelling}
                  cancelError={detail.cancelError}
                  tab={detailTab}
                  onTabChange={setDetailTab}
                  onRefresh={refreshDetailAndList}
                  onCancel={detail.cancel}
                  client={auth.client}
                  onRefine={handleRefine}
                  refining={refining}
                  refineError={refineError}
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
            ) : (
              <div className="flex items-center justify-center p-6 min-[720px]:h-full">
                <EmptyState className="max-w-md border border-dashed border-border bg-surface-secondary/40">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      {view === 'create' ? (
                        <Sparkles aria-hidden="true" />
                      ) : (
                        <Layers aria-hidden="true" />
                      )}
                    </EmptyMedia>
                    <EmptyTitle>{emptyCopy.title}</EmptyTitle>
                    <EmptyDescription>{emptyCopy.description}</EmptyDescription>
                  </EmptyHeader>
                </EmptyState>
              </div>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
