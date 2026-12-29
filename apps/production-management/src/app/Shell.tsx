import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence } from '@swhi/system-ui/motion'
import { useShallow } from 'zustand/react/shallow'
import { Link, useLocation, useMatch, useNavigate, useOutlet } from 'react-router-dom'
import * as m from '@swhi/system-ui/motion/m'
import {
  ArrowLeft,
  Bell,
  ChevronRight,
  FolderKanban,
  Layers3,
  Search,
  Settings2,
  WifiOff,
} from '@swhi/system-ui/icons'
import {
  AppShell,
  AppShellBrand,
  AppShellCollapsibleSection,
  AppShellNavGroup,
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage, BreadcrumbSeparator, Button, isOverlayOpen, SelectControl,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  motionTransitions,
  notify,
} from '@swhi/system-ui'
import { Empty } from '@swhi/system-ui/patterns'
import { defaultQuery, useProduction } from '@/stores/production'
import { canAccessProjectStage } from '@/services/production'
import { DataGate, WorkspaceSkeleton } from './DataGate'
import { WorkspaceTransition } from './WorkspaceTransition'
import { QuickNavigation } from './QuickNavigation'
import { RouteErrorBoundary } from './RouteErrorBoundary'
import {
  globalNav,
  HOSTED_GLOBAL_PATHS,
  HOSTED_PROJECT_KEYS,
  projectNav,
  projectNavGroups,
  RouterNavItem,
} from './shell-nav'
import { stagePath } from './utils'
import { useSystemHostStatus } from '@/integration/host-status'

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
  const hostStatus = useSystemHostStatus()
  const [collapsed, setCollapsed] = useState(() => initialCollapsed ?? readCollapsedPreference())
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' ? true : navigator.onLine)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [pendingNavigation, setPendingNavigation] = useState<{ target: string; from: string } | null>(null)
  useEffect(() => {
    const handleOnline = () => {
      setOnline(true)
      notify.success('网络已恢复')
    }
    const handleOffline = () => {
      setOnline(false)
      notify.warning('网络已断开', { description: '已加载的数据仍可查看；提交前请确认连接。' })
    }
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])
  const match = useMatch('/projects/:projectId/stages/:stageId/*')
  const { projectId, stageId } = match?.params ?? {}
  const location = useLocation()
  const previousPathname = useRef(location.pathname)

  useEffect(() => {
    if (previousPathname.current === location.pathname) return
    previousPathname.current = location.pathname

    const activeOnNavigation = document.activeElement
    let timer = 0
    let attempts = 0
    const focusHeading = () => {
      if (isOverlayOpen({ includeMenus: false })) return
      const active = document.activeElement
      if (active !== document.body && active !== activeOnNavigation) return

      const main = document.getElementById('main')
      if (main?.contains(active)) return

      const heading = main?.querySelector<HTMLElement>('h1')
      if (heading) {
        heading.tabIndex = -1
        heading.focus({ preventScroll: true })
        return
      }
      if (attempts++ < 8) timer = window.setTimeout(focusHeading, 120)
    }
    timer = window.setTimeout(focusHeading, 350)
    return () => window.clearTimeout(timer)
  }, [location.pathname])
  const outlet = useOutlet()

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.isComposing) return
      const target = event.target
      if (target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable="true"]')) return
      if (isOverlayOpen({ includeMenus: false })) return
      const search = document.querySelector<HTMLInputElement>('input[type="search"]')
      if (!search || search.disabled || search.readOnly || !search.getClientRects().length) return
      event.preventDefault()
      event.stopPropagation()
      window.requestAnimationFrame(() => {
        search.focus()
        search.select()
      })
    }
    document.addEventListener('keydown', focusSearch)
    return () => document.removeEventListener('keydown', focusSearch)
  }, [])
  const navigate = useNavigate()
  const { data, projectQuery, actorId, recentIds } = useProduction(useShallow((state) => ({
    data: state.data,
    projectQuery: state.projectQuery,
    actorId: state.actorId,
    recentIds: state.recentIds,
  })))
  const visibleGlobalNav = useMemo(
    () =>
      hostStatus.hosted
        ? globalNav.filter(([path]) => HOSTED_GLOBAL_PATHS.has(path))
        : globalNav,
    [hostStatus.hosted],
  )
  const visibleProjectNavGroups = useMemo(
    () =>
      hostStatus.hosted
        ? projectNavGroups
            .map((group) => ({
              ...group,
              items: group.items.filter(([key]) => HOSTED_PROJECT_KEYS.has(key)),
            }))
            .filter((group) => group.items.length > 0)
        : projectNavGroups,
    [hostStatus.hosted],
  )
  const canOpenAdministration = useMemo(() => {
    if (hostStatus.hosted) return false
    const releases = data?.systemConfigReleases ?? []
    const published = releases
      .filter((release) => release.status === '已发布')
      .sort((a, b) => b.version - a.version)[0]
    return Boolean(published?.adminIds.includes(actorId) || published?.auditorIds.includes(actorId))
  }, [hostStatus.hosted, data?.systemConfigReleases, actorId])
  const person = data?.people.find((p) => p.id === actorId)
  const shellUser = hostStatus.hosted
    ? hostStatus.userSummary
      ? {
          id: hostStatus.userSummary.id,
          displayName: hostStatus.userSummary.displayName,
          login: hostStatus.userSummary.enterpriseLogin ?? hostStatus.userSummary.login,
          avatar: hostStatus.userSummary.avatar,
        }
      : null
    : person
      ? { displayName: person.name, subtitle: person.department }
      : null
  const stageAccessible = Boolean(projectId && stageId && canAccessProjectStage(projectId, stageId, actorId))
  const project = stageAccessible ? data?.projects.find((p) => p.id === projectId && p.accessible) : undefined
  const currentStage = data?.stages.find((s) => s.id === stageId && s.projectId === project?.id)
  const projectQueryString = useMemo(
    () => new URLSearchParams(
      Object.entries(projectQuery)
        .filter(([key, value]) => defaultQuery[key as keyof typeof defaultQuery] !== value)
        .map(([key, value]) => [key, String(value)]),
    ).toString(),
    [projectQuery],
  )
  const projectListUrl = projectQueryString ? `/projects?${projectQueryString}` : '/projects'
  const authorizedStages = project
    ? data?.stages.filter((stage) => stage.projectId === project.id && canAccessProjectStage(project.id, stage.id, actorId)) ?? []
    : []
  const currentStageRoot = project && currentStage
    ? `/projects/${project.id}/stages/${currentStage.id}`
    : undefined
  const quickProjects = (data?.projects ?? [])
    .filter((item) => item.accessible && canAccessProjectStage(item.id, item.currentStageId, actorId))
    .sort((a, b) => {
      const aRecent = recentIds.indexOf(a.id)
      const bRecent = recentIds.indexOf(b.id)
      if (aRecent !== bRecent) return (aRecent === -1 ? recentIds.length : aRecent) - (bRecent === -1 ? recentIds.length : bRecent)
      return b.updatedAt.localeCompare(a.updatedAt)
    })
    .slice(0, 6)
  const quickNavItems = [
    ...visibleProjectNavGroups.flatMap(({ label: group, items }) =>
      currentStageRoot ? items.map(([path, label, icon]) => ({ to: `${currentStageRoot}/${path}`, label, icon, group })) : []
    ),
    ...quickProjects.flatMap((project) => {
      const stage = data?.stages.find((item) => item.id === project.currentStageId)
      return stage
        ? [{ to: stagePath(project.id, stage.id), label: project.name, icon: FolderKanban, group: '项目' }]
        : []
    }),
    ...visibleGlobalNav.map(([path, label, icon]) => ({
      to: path === '/projects' ? projectListUrl : path,
      label,
      icon,
      group: '工作空间',
    })),
    ...(canOpenAdministration ? [{ to: '/settings', label: '系统配置与审计', icon: Settings2, group: '工作空间' }] : []),
  ]
  const currentGlobal =
    location.pathname === '/_design-system'
      ? '组件规范'
      : location.pathname.startsWith('/applications')
        ? '立项申请'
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
    visibleProjectNavGroups.find((group) => group.items.some(([key]) => key === currentProjectNav?.[0]))?.key ??
    visibleProjectNavGroups[0]?.key ??
    projectNavGroups[0].key
  const [projectGroupPrefs, setProjectGroupPrefs] = useState<Record<string, { open: boolean; atPath: string }>>({})
  const todoCount = data?.todos.filter((t) => t.assigneeId === actorId).length ?? 0
  const pageLabel = project
    ? `${currentProjectNav?.[1] ?? currentStage?.name ?? '项目空间'} · ${project.name}`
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

  function navigation(collapsedMode: boolean, onNavigate?: () => void) {
    if (!match) {
      return (
        <nav className="px-2.5 pt-3" aria-label="工作空间">
          <AppShellNavGroup label="工作空间" collapsed={collapsedMode} first>
            {visibleGlobalNav.map(([path, label, Icon]) => (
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
          {visibleProjectNavGroups.map((group) => {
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
          <Link
            to="/workbench"
            onClick={onCloseMobile}
            aria-label="生产项目管理，返回工作台"
          />
        </AppShellBrand>
      )}
      renderNavigation={(isCollapsed, onCloseMobile) => navigation(isCollapsed, onCloseMobile)}
      breadcrumb={(
            <Breadcrumb aria-label="面包屑" className="min-w-0">
              <BreadcrumbList className="min-w-0 flex-nowrap items-center gap-1.5 text-supporting sm:gap-1.5">
                <BreadcrumbItem className="hidden sm:inline-flex">
                  <BreadcrumbLink asChild className="text-muted-foreground">
                    <Link to="/workbench" onClick={closeMobile}>
                      工作空间
                    </Link>
                  </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator className="hidden text-muted-foreground/50 sm:block">
                  <ChevronRight size={13} />
                </BreadcrumbSeparator>
                {project ? (
                  <>
                    <BreadcrumbItem className="hidden sm:inline-flex">
                      <BreadcrumbLink asChild className="text-muted-foreground">
                        <Link to={projectListUrl} onClick={closeMobile}>
                          全部项目
                        </Link>
                      </BreadcrumbLink>
                    </BreadcrumbItem>
                    <BreadcrumbSeparator className="hidden text-muted-foreground/50 sm:block">
                      <ChevronRight size={13} />
                    </BreadcrumbSeparator>
                    {currentStageRoot && currentProjectNav?.[0] !== 'overview' && (
                      <>
                        <BreadcrumbItem className="hidden min-w-0 sm:inline-flex">
                          <BreadcrumbLink asChild className="min-w-0 truncate text-muted-foreground">
                            <Link to={`${currentStageRoot}/overview`}>{project.name}</Link>
                          </BreadcrumbLink>
                        </BreadcrumbItem>
                        <BreadcrumbSeparator className="hidden text-muted-foreground/50 sm:block">
                          <ChevronRight size={13} />
                        </BreadcrumbSeparator>
                      </>
                    )}
                    <BreadcrumbItem className="min-w-0">
                      <BreadcrumbPage className="truncate font-medium text-foreground">
                        {currentProjectNav?.[0] === 'overview' ? project.name : currentProjectNav?.[1] ?? currentStage?.name}
                      </BreadcrumbPage>
                    </BreadcrumbItem>
                  </>
                ) : (
                  <BreadcrumbItem className="min-w-0">
                    <BreadcrumbPage className="truncate font-medium text-foreground">{currentGlobal}</BreadcrumbPage>
                  </BreadcrumbItem>
                )}
              </BreadcrumbList>
            </Breadcrumb>
      )}
      headerRight={(
          <div className="flex shrink-0 items-center gap-1.5">
            {!hostStatus.hosted ? (
              <QuickNavigation items={quickNavItems} onNavigateStart={startNavigation} />
            ) : null}
            <AnimatePresence initial={false}>
              {!online ? (
                <m.span
                  key="offline"
                  role="status"
                  aria-live="polite"
                  initial={{ opacity: 0, y: -2 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -2 }}
                  transition={motionTransitions.feedback}
                  className="hidden items-center gap-1.5 rounded-full border border-warning/25 bg-warning-soft px-2.5 py-1 text-supporting font-medium text-warning sm:inline-flex"
                >
                  <WifiOff size={12} aria-hidden="true" />
                  网络已断开
                </m.span>
              ) : null}
            </AnimatePresence>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground"
                  asChild
                >
                  <Link to="/workbench#workbench-queue" aria-label="查看我的待办">
                    <Bell size={17} aria-hidden="true" />
                  </Link>
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">查看我的待办</TooltipContent>
            </Tooltip>
            {canOpenAdministration && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    asChild
                    variant={location.pathname === '/settings' ? 'secondary' : 'ghost'}
                    size="icon-sm"
                    className="text-muted-foreground"
                  >
                    <Link
                      to="/settings"
                      aria-label="系统配置"
                      aria-current={location.pathname === '/settings' ? 'page' : undefined}
                    >
                      <Settings2 size={17} aria-hidden="true" />
                    </Link>
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">系统配置</TooltipContent>
              </Tooltip>
            )}
          </div>
      )}
    >
      <div className="relative flex h-full flex-col overflow-hidden" data-print-frame>
        {pendingPath ? (
          <div className="app-route-progress" role="status" aria-label="正在打开页面" />
        ) : null}
        <div className="min-h-0 flex-1 overflow-hidden" data-print-scroll>
          <Suspense fallback={<RouteLoading />}>
            <DataGate>
              <WorkspaceTransition>
                <RouteErrorBoundary key={location.pathname}>
                  {outlet}
                </RouteErrorBoundary>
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
