import { Suspense, useEffect, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Link, useLocation, useMatch, useNavigate, useOutlet } from 'react-router-dom'
import { ArrowLeft, FolderKanban, Layers3, Search, Settings2 } from '@swhi/system-ui/icons'
import {
  AppShell,
  AppShellBrand,
  AppShellCollapsibleSection,
  AppShellNavGroup,
  Button,
  SelectControl,
} from '@swhi/system-ui'
import { Empty } from '@swhi/system-ui/patterns'
import { usePmDataMode } from '@/adapters/data-mode'
import { useCloseoutAdmin } from '@/stores/closeout-admin'
import { defaultQuery, useProduction } from '@/stores/production'
import { canAccessProjectStage } from '@/services/production'
import { DataGate, WorkspaceSkeleton } from './DataGate'
import { WorkspaceTransition } from './WorkspaceTransition'
import { RouteErrorBoundary } from './RouteErrorBoundary'
import {
  ShellBreadcrumb,
  ShellHeaderActions,
  useOnlineStatusNotifier,
  useRouteHeadingAndSearchFocus,
} from './ShellChrome'
import { globalNav, projectNav, projectNavGroups, RouterNavItem } from './shell-nav'
import { stagePath } from './utils'

function RouteLoading() {
  return <WorkspaceSkeleton label="正在打开页面" testId="route-loading-skeleton" />
}

const NAV_COLLAPSED_KEY = 'swhi:nav-collapsed'

function readCollapsedPreference() {
  try {
    return window.localStorage.getItem(NAV_COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

export function Shell({ initialCollapsed }: { initialCollapsed?: boolean } = {}) {
  const { isEnterpriseHost, isPreviewMode, userSummary } = usePmDataMode()
  const [collapsed, setCollapsed] = useState(() => initialCollapsed ?? readCollapsedPreference())
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  )
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [pendingNavigation, setPendingNavigation] = useState<{ target: string; from: string } | null>(
    null,
  )

  useOnlineStatusNotifier(setOnline)

  const match = useMatch('/projects/:projectId/stages/:stageId/*')
  const collabMatch = useMatch('/collab/:projectId/:stageId')
  const { projectId, stageId } = match?.params ?? {}
  const location = useLocation()
  const outlet = useOutlet()
  const navigate = useNavigate()

  useRouteHeadingAndSearchFocus(location.pathname)

  const { data, projectQuery, actorId, recentIds } = useProduction(
    useShallow((state) => ({
      data: state.data,
      projectQuery: state.projectQuery,
      actorId: state.actorId,
      recentIds: state.recentIds,
    })),
  )
  const closeoutReleases = useCloseoutAdmin((state) => state.data?.releases)
  const canOpenAdministration = useMemo(() => {
    if (isEnterpriseHost) return false
    const releases = closeoutReleases ?? data?.systemConfigReleases ?? []
    const published = releases
      .filter((release) => release.status === '已发布')
      .sort((a, b) => b.version - a.version)[0]
    return Boolean(published?.adminIds.includes(actorId) || published?.auditorIds.includes(actorId))
  }, [isEnterpriseHost, closeoutReleases, data?.systemConfigReleases, actorId])

  const person = data?.people.find((p) => p.id === actorId)
  const shellUser = isEnterpriseHost
    ? userSummary
      ? {
          id: userSummary.id,
          displayName: userSummary.displayName,
          login: userSummary.enterpriseLogin ?? userSummary.login,
          avatar: userSummary.avatar,
        }
      : null
    : person
      ? { displayName: person.name, subtitle: person.department }
      : null

  const stageAccessible = Boolean(
    projectId && stageId && canAccessProjectStage(projectId, stageId, actorId),
  )
  const project = stageAccessible
    ? data?.projects.find((p) => p.id === projectId && p.accessible)
    : undefined
  const collabProject = collabMatch?.params.projectId
    ? data?.projects.find((p) => p.id === collabMatch.params.projectId && p.accessible)
    : undefined
  const currentStage = data?.stages.find((s) => s.id === stageId && s.projectId === project?.id)

  const projectQueryString = useMemo(
    () =>
      new URLSearchParams(
        Object.entries(projectQuery)
          .filter(([key, value]) => defaultQuery[key as keyof typeof defaultQuery] !== value)
          .map(([key, value]) => [key, String(value)]),
      ).toString(),
    [projectQuery],
  )
  const projectListUrl = projectQueryString ? `/projects?${projectQueryString}` : '/projects'
  const authorizedStages = project
    ? data?.stages.filter(
        (stage) => stage.projectId === project.id && canAccessProjectStage(project.id, stage.id, actorId),
      ) ?? []
    : []
  const currentStageRoot =
    project && currentStage ? `/projects/${project.id}/stages/${currentStage.id}` : undefined

  const quickProjects = (data?.projects ?? [])
    .filter((item) => item.accessible && canAccessProjectStage(item.id, item.currentStageId, actorId))
    .sort((a, b) => {
      const aRecent = recentIds.indexOf(a.id)
      const bRecent = recentIds.indexOf(b.id)
      if (aRecent !== bRecent) {
        return (
          (aRecent === -1 ? recentIds.length : aRecent) -
          (bRecent === -1 ? recentIds.length : bRecent)
        )
      }
      return b.updatedAt.localeCompare(a.updatedAt)
    })
    .slice(0, 6)

  const quickNavItems = [
    ...projectNavGroups.flatMap(({ label: group, items }) =>
      currentStageRoot
        ? items.map(([path, label, icon]) => ({
            to: `${currentStageRoot}/${path}`,
            label,
            icon,
            group,
          }))
        : [],
    ),
    ...quickProjects.flatMap((item) => {
      const stage = data?.stages.find((s) => s.id === item.currentStageId)
      return stage
        ? [{ to: stagePath(item.id, stage.id), label: item.name, icon: FolderKanban, group: '项目' }]
        : []
    }),
    ...globalNav.map(([path, label, icon]) => ({
      to: path === '/projects' ? projectListUrl : path,
      label,
      icon,
      group: '工作空间',
    })),
    ...(canOpenAdministration
      ? [{ to: '/settings', label: '系统配置与审计', icon: Settings2, group: '工作空间' }]
      : []),
  ]

  const currentGlobal =
    location.pathname === '/_design-system'
      ? '组件规范'
      : location.pathname.startsWith('/applications')
        ? '立项申请'
        : location.pathname.startsWith('/collab')
          ? '协同设计流程'
          : globalNav.find(([path]) => location.pathname === path)?.[1] ??
            (location.pathname.startsWith('/settings') ? '系统配置与审计' : '项目空间')

  const taskDetailRoute = /\/tasks\/[^/]+$/.test(location.pathname)
  const currentProjectNav = projectNav.find(([key]) => {
    if (key === 'overview') return location.pathname.endsWith('/overview')
    if (key === 'tasks') return location.pathname.endsWith('/tasks')
    if (key === 'execution') return location.pathname.endsWith('/execution') || taskDetailRoute
    return location.pathname.includes(`/${key}`)
  })
  const currentProjectGroupKey =
    projectNavGroups.find((group) => group.items.some(([key]) => key === currentProjectNav?.[0]))
      ?.key ?? projectNavGroups[0].key

  const [projectGroupPrefs, setProjectGroupPrefs] = useState<
    Record<string, { open: boolean; atPath: string }>
  >({})
  const todoCount = data?.todos.filter((t) => t.assigneeId === actorId).length ?? 0
  const pageLabel = project
    ? `${currentProjectNav?.[1] ?? currentStage?.name ?? '项目空间'} · ${project.name}`
    : collabProject
      ? `${collabProject.name} · 协同设计流程`
      : currentGlobal

  useEffect(() => {
    document.title = `${pageLabel} · 生产项目管理`
  }, [pageLabel])

  const pendingPath = pendingNavigation?.from === location.pathname ? pendingNavigation.target : null

  useEffect(() => {
    if (!pendingPath) return
    const timer = window.setTimeout(() => setPendingNavigation(null), 4000)
    return () => window.clearTimeout(timer)
  }, [pendingPath])

  const startNavigation = (to: string) => {
    const target = to.split('?')[0].split('#')[0]
    if (target && target !== location.pathname) {
      setPendingNavigation({ target, from: location.pathname })
    }
  }

  const closeMobile = () => setMobileNavOpen(false)
  const toggleCollapsed = () => {
    setCollapsed((current) => {
      const next = !current
      try {
        window.localStorage.setItem(NAV_COLLAPSED_KEY, next ? '1' : '0')
      } catch {
        // Storage can be unavailable in private or restricted contexts.
      }
      return next
    })
  }

  function renderNavigation(collapsedMode: boolean, onNavigate?: () => void) {
    if (!match) {
      return (
        <nav className="px-2.5 pt-3" aria-label="工作空间">
          <AppShellNavGroup label="工作空间" collapsed={collapsedMode} first>
            {globalNav.map(([path, label, Icon]) => (
              <RouterNavItem
                key={path}
                to={path === '/projects' ? projectListUrl : path}
                label={label}
                icon={Icon}
                collapsed={collapsedMode}
                count={path === '/workbench' ? todoCount : undefined}
                onNavigate={onNavigate}
                onNavigateStart={startNavigation}
                end={path === '/projects'}
                pending={pendingPath === path}
                suppressIndicator={Boolean(pendingPath)}
                indicatorGroup="global-nav"
              />
            ))}
          </AppShellNavGroup>
        </nav>
      )
    }

    if (!project || !currentStage) {
      return (
        <nav className="px-2.5 pt-3" aria-label="项目导航">
          <RouterNavItem
            to={projectListUrl}
            label="返回全部项目"
            icon={ArrowLeft}
            collapsed={collapsedMode}
            onNavigate={onNavigate}
            onNavigateStart={startNavigation}
            end
            pending={pendingPath === '/projects'}
            indicatorGroup="project-nav"
          />
        </nav>
      )
    }

    return (
      <div className="px-2.5 pt-3">
        <RouterNavItem
          to={projectListUrl}
          label="返回全部项目"
          icon={ArrowLeft}
          collapsed={collapsedMode}
          onNavigate={onNavigate}
          onNavigateStart={startNavigation}
          end
          pending={pendingPath === '/projects'}
          indicatorGroup="project-nav"
        />
        <AppShellCollapsibleSection collapsed={collapsedMode}>
          <div className="mt-2 border-b border-sidebar-border px-3 pb-3 pt-1">
            <p className="break-words text-control font-semibold text-sidebar-foreground">
              {project.name}
            </p>
            <p className="mt-1.5 text-supporting text-muted-foreground">建设阶段</p>
            {authorizedStages.length > 1 ? (
              <SelectControl
                label="切换建设阶段"
                size="xs"
                width="full"
                value={currentStage.id}
                options={authorizedStages.map((stage) => ({ value: stage.id, label: stage.name }))}
                onChange={(nextStageId) => {
                  const module = currentProjectNav?.[0] ?? 'overview'
                  navigate(`/projects/${project.id}/stages/${nextStageId}/${module}`)
                  onNavigate?.()
                }}
                className="mt-1"
              />
            ) : (
              <p className="mt-0.5 text-control font-medium text-foreground">{currentStage.name}</p>
            )}
          </div>
        </AppShellCollapsibleSection>
        <div className="mt-2" aria-label="项目导航" role="group">
          {projectNavGroups.map((group) => {
            const isCurrentGroup = group.key === currentProjectGroupKey
            const pref = projectGroupPrefs[group.key]
            const expanded = pref
              ? pref.open || (isCurrentGroup && pref.atPath !== location.pathname)
              : isCurrentGroup
            return (
              <AppShellNavGroup
                key={group.key}
                label={group.label}
                collapsed={collapsedMode}
                first={false}
                collapsible
                open={expanded}
                onOpenChange={(next) =>
                  setProjectGroupPrefs((current) => ({
                    ...current,
                    [group.key]: { open: next, atPath: location.pathname },
                  }))
                }
              >
                {group.items.map(([key, label, Icon]) => {
                  const itemPath =
                    key === 'overview'
                      ? stagePath(project.id, currentStage.id)
                      : `/projects/${project.id}/stages/${currentStage.id}/${key}`
                  return (
                    <RouterNavItem
                      key={key}
                      to={itemPath}
                      label={label}
                      icon={Icon}
                      collapsed={collapsedMode}
                      end={key === 'tasks'}
                      sectionCurrent={key === 'execution' && taskDetailRoute}
                      onNavigate={onNavigate}
                      onNavigateStart={startNavigation}
                      pending={pendingPath === itemPath}
                      suppressIndicator={Boolean(pendingPath)}
                      indicatorGroup="project-nav"
                    />
                  )
                })}
              </AppShellNavGroup>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <AppShell
      appTitle="生产项目管理"
      appSubtitle="工程勘测与设计"
      appIcon={<Layers3 size={18} strokeWidth={2} aria-hidden="true" />}
      user={shellUser}
      sidebarLabel="主导航"
      sidebarContentClassName=""
      collapsed={collapsed}
      onCollapsedChange={() => toggleCollapsed()}
      mobileOpen={mobileNavOpen}
      onMobileOpenChange={setMobileNavOpen}
      scrollStage={false}
      renderBrand={(isCollapsed, onCloseMobile) => (
        <AppShellBrand
          asChild
          title="生产项目管理"
          subtitle="工程勘测与设计"
          icon={<Layers3 size={18} strokeWidth={2} aria-hidden="true" />}
          collapsed={isCollapsed}
        >
          <Link to="/workbench" onClick={onCloseMobile} aria-label="生产项目管理，返回工作台" />
        </AppShellBrand>
      )}
      renderNavigation={(isCollapsed, onCloseMobile) => renderNavigation(isCollapsed, onCloseMobile)}
      breadcrumb={
        <ShellBreadcrumb
          projectName={project?.name}
          collabProjectName={collabProject?.name}
          projectListUrl={projectListUrl}
          currentStageRoot={currentStageRoot}
          currentStageName={currentStage?.name}
          currentProjectNav={currentProjectNav}
          currentGlobal={currentGlobal}
          onCloseMobile={closeMobile}
        />
      }
      headerRight={
        <ShellHeaderActions
          showQuickNavigation={isPreviewMode}
          quickNavItems={quickNavItems}
          online={online}
          canOpenAdministration={canOpenAdministration}
          pathname={location.pathname}
          onNavigateStart={startNavigation}
        />
      }
    >
      <div className="relative flex h-full flex-col overflow-hidden" data-print-frame>
        {pendingPath ? (
          <div className="app-route-progress" role="status" aria-label="正在打开页面" />
        ) : null}
        <div className="min-h-0 flex-1 overflow-hidden" data-print-scroll>
          <Suspense fallback={<RouteLoading />}>
            <DataGate>
              <WorkspaceTransition>
                <RouteErrorBoundary key={location.pathname}>{outlet}</RouteErrorBoundary>
              </WorkspaceTransition>
            </DataGate>
          </Suspense>
        </div>
      </div>
    </AppShell>
  )
}

export function NotFound() {
  return (
    <div className="flex min-h-[70vh] items-center justify-center p-6">
      <h1 className="sr-only">没有找到这个页面</h1>
      <Empty
        title="没有找到这个页面"
        detail="链接可能已失效，请从项目列表重新进入。"
        action={
          <Button asChild>
            <Link to="/projects">
              <Search size={15} />
              返回全部项目
            </Link>
          </Button>
        }
      />
    </div>
  )
}
