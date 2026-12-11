import { useCallback, useEffect, useRef, useState } from 'react';
import type { JobStatus } from '@swhi/app-factory-contracts';
import {
  AppShell,
  AppShellNavGroup,
  AppShellNavItem,
  Button,
  Spinner,
} from '@swhi/system-ui';
import { Blocks, Layers, Package, Sparkles } from '@swhi/system-ui/icons';
import { createCreation, createRefinement, newIdempotencyKey } from './api';
import { ErrorNotice } from './components/ErrorNotice';
import { FactoryGate } from './features/auth/FactoryGate';
import { useFactorySession } from './features/auth/useFactorySession';
import { RequirementComposer } from './features/conversation/RequirementComposer';
import { CreationDetail } from './features/creations/CreationDetail';
import { CreationsList } from './features/creations/CreationsList';
import { type FactoryRoute, type FactoryView } from './features/creations/routes';
import { isActiveJobStatus } from './features/creations/status';
import { useCreationDetail } from './features/creations/useCreationDetail';
import { useCreations } from './features/creations/useCreations';

export function App() {
  const [view, setView] = useState<FactoryView>('create');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<unknown | null>(null);
  const [refining, setRefining] = useState(false);
  const [refineError, setRefineError] = useState<unknown | null>(null);
  const creatingRef = useRef(false);
  const refiningRef = useRef(false);
  const refineKeyRef = useRef<{ request: string; key: string } | null>(null);
  const createKeyRef = useRef<{ requirement: string; key: string } | null>(null);

  const handleRoute = useCallback((route: FactoryRoute) => {
    setView(route.view);
    setSelectedId(route.creationId ?? null);
  }, []);

  const auth = useFactorySession({ onRoute: handleRoute });
  const authenticated = auth.status === 'authenticated';
  const list = useCreations(authenticated);
  const detail = useCreationDetail(selectedId, authenticated);
  const selectedCreation = detail.creation?.id === selectedId ? detail.creation : null;
  const previousJobStatusRef = useRef<JobStatus | null>(null);

  const refreshDetailAndList = useCallback(() => {
    detail.refresh();
    void list.refresh();
  }, [detail.refresh, list.refresh]);

  useEffect(() => {
    const current = detail.job?.status ?? null;
    const previous = previousJobStatusRef.current;
    if (previous && current && isActiveJobStatus(previous) && !isActiveJobStatus(current)) {
      void list.refresh();
    }
    previousJobStatusRef.current = current;
  }, [detail.job?.status, list.refresh]);

  useEffect(() => {
    if (!authenticated) return;
    const base = selectedCreation?.title ?? (view === 'create' ? '创建应用' : '我的应用');
    const title = `${base} · 应用工厂`;
    document.title = `${title} · InupediaOS`;
    void auth.client?.window.setTitle(title).catch(() => {});
  }, [authenticated, auth.client, view, selectedCreation?.title, detail.job?.status]);

  const changeView = (next: FactoryView) => {
    setView(next);
    setSelectedId(null);
    if (next === 'apps') void list.refresh();
  };

  const selectCreation = (creationId: string) => {
    setRefineError(null);
    setSelectedId(creationId);
    setView('apps');
  };

  const handleRefine = async (
    feedback: string,
    baseVersionId: string
  ): Promise<void> => {
    if (!selectedId || refiningRef.current) throw new Error('当前没有可修改的应用');
    refiningRef.current = true;
    const request = JSON.stringify([selectedId, baseVersionId, feedback]);
    const key = refineKeyRef.current?.request === request ? refineKeyRef.current.key : newIdempotencyKey();
    refineKeyRef.current = { request, key };
    setRefining(true);
    setRefineError(null);
    try {
      await createRefinement(selectedId, feedback, baseVersionId, key);
      refineKeyRef.current = null;
      await list.refresh();
      detail.refresh();
    } catch (caught) {
      setRefineError(caught);
      throw caught;
    } finally {
      refiningRef.current = false;
      setRefining(false);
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
        <>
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
              active={view === 'apps' && !selectedId}
              collapsed={collapsed}
              onClick={() => {
                changeView('apps');
                closeMobile?.();
              }}
              testId="factory-nav-apps"
            />
          </AppShellNavGroup>
          {!collapsed && list.creations.length > 0 && (
            <AppShellNavGroup label="最近创建">
              {list.creations.slice(0, 6).map((creation) => (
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
        <div className="flex min-w-0 items-center gap-2 text-control">
          <span className="text-muted-foreground">应用工厂</span>
          <span className="text-muted-foreground" aria-hidden="true">
            /
          </span>
          <span className="truncate font-medium text-foreground">
            {selectedCreation?.title ?? (view === 'create' ? '创建应用' : '我的应用')}
          </span>
        </div>
      }
      testId="app-factory-shell"
    >
      <div key={selectedId ?? view} className="min-w-0">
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
              onRefine={handleRefine}
              refining={refining}
              refineError={refineError}
              onRefineChange={() => setRefineError(null)}
              onRecreate={(requirement) => {
                setDraft(requirement);
                setCreateError(null);
                changeView('create');
              }}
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
          <section className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-12 sm:px-8 sm:py-20">
            <header className="space-y-2">
              <h1 className="text-page-title font-semibold">今天想创建什么应用？</h1>
              <p className="text-body text-muted-foreground">
                描述你想解决的问题，应用工厂将自动设计、开发和验收。验收通过后即可试用并安装。
              </p>
            </header>
            <RequirementComposer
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
                <span className="text-supporting text-muted-foreground">试试这些需求</span>
                {([
                  ['计算器', '创建一个支持四则运算、键盘输入和计算历史的计算器。'],
                  ['物资清单', '创建一个物资清单工具，支持新增、编辑、搜索和统计数量。'],
                  ['单位换算', '创建一个长度、面积、体积和流量单位换算工具。'],
                ] as const).map(([label, requirement]) => (
                  <Button key={label} type="button" variant="outline" size="sm" onClick={() => { setDraft(requirement); setCreateError(null); }}>
                    {label}
                  </Button>
                ))}
              </div>
            )}
          </section>
        ) : (
          <section aria-labelledby="factory-my-apps-heading" className="mx-auto max-w-5xl space-y-5 p-4 sm:p-8">
            <header className="flex flex-wrap items-center justify-between gap-3">
              <h1 id="factory-my-apps-heading" className="text-page-title font-semibold">我的应用</h1>
              <Button type="button" variant="outline" onClick={() => changeView('create')}>
                <Sparkles aria-hidden="true" />
                创建应用
              </Button>
            </header>
            <CreationsList
              creations={list.creations}
              loading={list.loading}
              error={list.error}
              onSelect={selectCreation}
              onRefresh={() => void list.refresh()}
            />
          </section>
        )}
      </div>
    </AppShell>
  );
}
