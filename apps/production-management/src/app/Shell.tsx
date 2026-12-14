import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence } from '@swhi/system-ui/motion'
import { useShallow } from 'zustand/react/shallow'
import { Link, useLocation, useMatch, useNavigate, useOutlet } from 'react-router-dom'
import * as m from '@swhi/system-ui/motion/m'
import {
  ArrowLeft,
  Bell,
  WifiOff,
  BriefcaseBusiness,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock3,
  DollarSign,
  FileText,
  FolderKanban,
  Layers3,
  LayoutDashboard,
  ListTree,
  PackageCheck,
  Map,
  MapPin,
  Search,
  Settings2,
  Users,
  UsersRound,
  Workflow,
  X,
} from '@swhi/system-ui/icons'
import type { LucideIcon } from '@swhi/system-ui/icons'
import { cn } from '@swhi/system-ui/lib/cn'
import { motionTransitions } from '@swhi/system-ui/lib/motion'
import { notify } from '@swhi/system-ui/lib/feedback'
import { useS8 } from '@/stores/s8'
import { defaultQuery, useProduction } from '@/stores/production'
import { canAccessProjectStage } from '@/services/production'
import { DataGate, WorkspaceSkeleton } from './DataGate'
import { WorkspaceTransition } from './WorkspaceTransition'
import { preloadRoute } from './preload'
import { QuickNavigation } from './QuickNavigation'
import { RouteErrorBoundary } from './RouteErrorBoundary'
import { CURRENT_PERSON, type Scenario } from '@/types/domain'
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from '@swhi/system-ui/ui/breadcrumb'
import { Button } from '@swhi/system-ui/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@swhi/system-ui/ui/collapsible'
import { Tooltip, TooltipContent, TooltipTrigger } from '@swhi/system-ui/ui/tooltip'
import {
  AppShell,
  AppShellIdentityFooter,
  AppShellNavGroup,
  AppShellNavItem,
  Empty,
  SelectControl,
  type AppShellAuthBadge,
} from '@swhi/system-ui/patterns'
import { stagePath } from './utils'
import { useSystemHostStatus } from '@/integration/host-status'

const globalNav: [string, string, LucideIcon][] = [
  ['/workbench', '我的工作台', LayoutDashboard],
  ['/projects', '全部项目', FolderKanban],
  ['/applications', '立项申请', ClipboardList],
  ['/hours', '个人工时', Clock3],
  ['/hours-review', '工时核对与审批', ClipboardCheck],
  ['/resources', '资源与负荷', Users],
  ['/map', '项目一张图', Map],
]
const projectNav: [string, string, LucideIcon][] = [
  ['overview', '项目概况', ChartNoAxesCombined],
  ['planning', '立项与策划', ClipboardList],
  ['materials', '来源材料', Layers3],
  ['team', '项目团队', Users],
  ['progress', '进度与变更', Workflow],
  ['tasks', '任务分解与派工', ListTree],
  ['execution', '任务办理', ClipboardCheck],
  ['collaboration', '跨专业协同', UsersRound],
  ['field-service', '现场服务', MapPin],
  ['commercial', '产值成本分析', DollarSign],
  ['outsourcing', '分包与外协', BriefcaseBusiness],
  ['closeout', '成果交付与项目收尾', PackageCheck],
  ['forms', '标准表单', FileText],
  ['map', '项目空间地图', Map],
]
const projectNavGroups: { key: string; label: string; items: typeof projectNav }[] = [
  { key: 'planning', label: '策划与组织', items: projectNav.slice(0, 5) },
  { key: 'tasks', label: '任务与协同', items: projectNav.slice(5, 9) },
  { key: 'delivery', label: '经营与交付', items: projectNav.slice(9, 12) },
  { key: 'resources', label: '资料与空间', items: projectNav.slice(12) },
]

function RouteLoading() {
  return <WorkspaceSkeleton label="正在打开页面" testId="route-loading-skeleton" />
}

function RouterNavItem({
  to,
  label,
  icon: Icon,
  collapsed,
  count,
  onNavigate,
  end,
  sectionCurrent,
  indicatorGroup,
  pending = false,
  suppressIndicator = false,
  onNavigateStart,
}: {
  to: string
  label: string
  icon: LucideIcon
  collapsed?: boolean
  count?: number
  onNavigate?: () => void
  end?: boolean
  sectionCurrent?: boolean
  indicatorGroup?: string
  pending?: boolean
  suppressIndicator?: boolean
  onNavigateStart?: (to: string) => void
}) {
  const match = useMatch({ path: to.split('?')[0], end: end ?? false })
  const current = match ? 'page' : sectionCurrent ? 'location' : undefined
  const active = pending || (Boolean(current) && !suppressIndicator)

  return (
    <AppShellNavItem
      asChild
      icon={<Icon size={17} aria-hidden="true" />}
      label={label}
      active={active}
      collapsed={collapsed}
      count={count}
      ariaCurrent={current}
      busy={pending}
      indicatorGroup={indicatorGroup}
    >
      <Link
        to={to}
        onClick={() => {
          preloadRoute(to)
          onNavigateStart?.(to)
          onNavigate?.()
        }}
        onPointerEnter={() => preloadRoute(to)}
        onFocus={() => preloadRoute(to)}
      />
    </AppShellNavItem>
  )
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
  const [scenarios, setScenarios] = useState(false)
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
      if (document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) return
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
      if (document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) return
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
  const scenarioBarRef = useRef<HTMLElement>(null)
  const { data, scenario, setScenario, projectQuery, actorId, setActor, recentIds } = useProduction(useShallow((state) => ({
    data: state.data,
    scenario: state.scenario,
    setScenario: state.setScenario,
    projectQuery: state.projectQuery,
    actorId: state.actorId,
    setActor: state.setActor,
    recentIds: state.recentIds,
  })))
  const s8Releases = useS8((state) => state.data?.releases)
  const canOpenAdministration = useMemo(() => {
    if (hostStatus.hosted) return false
    const releases = s8Releases ?? data?.systemConfigReleases ?? []
    const published = releases
      .filter((release) => release.status === '已发布')
      .sort((a, b) => b.version - a.version)[0]
    return Boolean(published?.adminIds.includes(actorId) || published?.auditorIds.includes(actorId))
  }, [hostStatus.hosted, s8Releases, data?.systemConfigReleases, actorId])
  const person = data?.people.find((p) => p.id === actorId)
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
    ...projectNavGroups.flatMap(({ label: group, items }) =>
      currentStageRoot ? items.map(([path, label, icon]) => ({ to: `${currentStageRoot}/${path}`, label, icon, group })) : []
    ),
    ...quickProjects.flatMap((project) => {
      const stage = data?.stages.find((item) => item.id === project.currentStageId)
      return stage
        ? [{ to: stagePath(project.id, stage.id), label: project.name, icon: FolderKanban, group: '项目' }]
        : []
    }),
    ...globalNav.map(([path, label, icon]) => ({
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
    projectNavGroups.find((group) => group.items.some(([key]) => key === currentProjectNav?.[0]))?.key ??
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

  useEffect(() => {
    const root = document.documentElement
    if (!scenarios) {
      root.style.setProperty('--app-top-inset', '0px')
      return
    }
    const node = scenarioBarRef.current
    const update = () => root.style.setProperty('--app-top-inset', `${node?.offsetHeight ?? 0}px`)
    update()
    const observer = new ResizeObserver(update)
    if (node) observer.observe(node)
    return () => {
      observer.disconnect()
      root.style.setProperty('--app-top-inset', '0px')
    }
  }, [scenarios])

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
        {!collapsedMode && (
          <div className="mt-2 border-b border-sidebar-border px-3 pb-3 pt-1">
            <p className="break-words text-control font-semibold text-sidebar-foreground">
              {project.name}
            </p>
            {authorizedStages.length > 1 ? (
              <SelectControl
                label="切换项目阶段"
                value={currentStage.id}
                options={authorizedStages.map((stage) => ({ value: stage.id, label: stage.name }))}
                onChange={(nextStageId) => {
                  const module = currentProjectNav?.[0] ?? 'overview'
                  navigate(`/projects/${project.id}/stages/${nextStageId}/${module}`)
                  onNavigate?.()
                }}
                className="mt-2 h-8 w-full"
              />
            ) : (
              <p className="mt-0.5 text-supporting text-muted-foreground">{currentStage.name}</p>
            )}
          </div>
        )}
        {collapsedMode ? (
          <div className="mt-2" aria-label="项目导航" role="group">
            {projectNavGroups.map((group) => (
              <AppShellNavGroup key={group.key} label={group.label} collapsed first={false}>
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
                      collapsed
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
            ))}
          </div>
        ) : (
          <div className="mt-2 space-y-1" aria-label="项目导航" role="group">
            {projectNavGroups.map((group) => {
              const isCurrentGroup = group.key === currentProjectGroupKey
              const pref = projectGroupPrefs[group.key]
              const expanded = pref
                ? pref.open || (isCurrentGroup && pref.atPath !== location.pathname)
                : isCurrentGroup
              return (
                <Collapsible
                  key={group.key}
                  open={expanded}
                  onOpenChange={(next) =>
                    setProjectGroupPrefs((current) => ({
                      ...current,
                      [group.key]: { open: next, atPath: location.pathname },
                    }))
                  }
                >
                  <CollapsibleTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-auto min-h-11 w-full justify-between gap-2 rounded-lg px-3 py-2 text-left text-body font-normal text-sidebar-foreground hover:bg-muted lg:min-h-10"
                    >
                      <span>{group.label}</span>
                      <ChevronDown
                        className={cn('shrink-0 text-muted-foreground transition-transform', expanded ? 'rotate-0' : '-rotate-90')}
                        size={16}
                        aria-hidden="true"
                      />
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent asChild>
                    <nav aria-label={group.label} className="ml-3 mt-0.5 space-y-0.5 border-l border-border pl-1">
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
                            collapsed={false}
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
                    </nav>
                  </CollapsibleContent>
                </Collapsible>
              )
            })}
          </div>
        )}
      </div>
    )
  }

  function sidebarFooter(collapsedMode: boolean) {
    // When embedded in SWHI System, identity & permissions are centrally managed by the System host —
    // show a read-only SWHI identity badge instead of redundant in-app role/permission switchers.
    if (hostStatus.hosted) {
      return (
        <AppShellIdentityFooter
          testId="s01-system-identity"
          collapsed={collapsedMode}
          user={
            hostStatus.userSummary
              ? {
                  displayName: hostStatus.userSummary.displayName,
                  login: hostStatus.userSummary.login,
                }
              : null
          }
        />
      )
    }

    const footerButton = (
      <Button
        type="button"
        variant="ghost"
        className={cn(
          'h-auto w-full justify-start gap-3 rounded-lg px-3 py-2 text-left hover:bg-muted',
          collapsedMode && 'justify-center px-0',
        )}
        aria-label={`演示场景设置，当前身份：${person?.name ?? '陈文远'}`}
        aria-controls={scenarios ? 'scenario-bar' : undefined}
        aria-expanded={scenarios}
        onClick={() => {
          closeMobile()
          setScenarios((x) => !x)
        }}
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-control font-semibold text-accent-foreground">
          {person?.name.slice(0, 1) ?? '陈'}
        </span>
        {collapsedMode ? null : (
          <span className="min-w-0 flex-1">
            <strong className="block truncate text-control font-semibold text-foreground">
              {person?.name ?? '陈文远'}
            </strong>
            <small className="block truncate text-supporting text-muted-foreground">
              {actorId === CURRENT_PERSON ? '设总' : person?.department ?? '项目成员'} · 演示身份
            </small>
          </span>
        )}
        {collapsedMode ? null : (
          <ChevronDown
            className={cn('shrink-0 text-muted-foreground transition-transform', scenarios ? 'rotate-180' : '')}
            size={16}
            aria-hidden="true"
          />
        )}
      </Button>
    )

    return (
      <div className="shrink-0 border-t border-sidebar-border bg-sidebar p-2.5" data-print-hide>
        {collapsedMode ? (
          <Tooltip>
            <TooltipTrigger asChild>{footerButton}</TooltipTrigger>
            <TooltipContent side="right">
              演示场景设置（{person?.name ?? '陈文远'}）
            </TooltipContent>
          </Tooltip>
        ) : (
          footerButton
        )}
      </div>
    )
  }

  const authBadge: AppShellAuthBadge = hostStatus.hosted
    ? hostStatus.businessAuth === 'authenticated'
      ? {
          label: 'SWHI 统一认证',
          tone: 'success',
          testId: 's01-auth-badge',
          dataAuthMode: 'sso',
          className: 'hidden sm:inline-flex',
        }
      : {
          label: 'SWHI 宿主同步',
          tone: 'neutral',
          testId: 's01-auth-badge',
          dataAuthMode: 'hosted',
          className: 'hidden sm:inline-flex',
        }
    : {
        label: '演示数据',
        tone: 'warning',
        testId: 's01-auth-badge',
        dataAuthMode: 'demo',
        className: 'hidden sm:inline-flex',
      }

  return (
    <AppShell
      appTitle="生产项目管理"
      appSubtitle="工程勘测与设计"
      appIcon={<Layers3 size={18} strokeWidth={2} aria-hidden="true" />}
      sidebarLabel="主导航"
      sidebarContentClassName=""
      collapsed={collapsed}
      onCollapsedChange={() => toggleCollapsed()}
      mobileOpen={mobileNavOpen}
      onMobileOpenChange={setMobileNavOpen}
      scrollStage={false}
      renderBrand={(isCollapsed, onCloseMobile) => (
        <Link
          to="/workbench"
          onClick={onCloseMobile}
          aria-label="生产项目管理，返回工作台"
          className={cn(
            'flex h-14 shrink-0 items-center gap-3 border-b border-sidebar-border px-4',
            isCollapsed && 'justify-center px-0',
          )}
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground shadow-soft">
            <Layers3 size={18} strokeWidth={2} aria-hidden="true" />
          </span>
          {isCollapsed ? null : (
            <span className="min-w-0">
              <strong className="block truncate text-body font-semibold leading-tight text-foreground">
                生产项目管理
              </strong>
              <small className="block truncate text-supporting leading-tight text-muted-foreground">
                工程勘测与设计
              </small>
            </span>
          )}
        </Link>
      )}
      renderNavigation={(isCollapsed, onCloseMobile) => navigation(isCollapsed, onCloseMobile)}
      renderFooter={(isCollapsed) => sidebarFooter(isCollapsed)}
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
      authBadge={authBadge}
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
      subHeader={
        !hostStatus.hosted ? (
          <Collapsible open={scenarios} className="shrink-0">
            <CollapsibleContent>
              <section
                id="scenario-bar"
                ref={scenarioBarRef}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-accent/50 px-4 py-2.5"
                aria-label="演示场景设置"
                data-print-hide
              >
                <div className="min-w-0">
                  <strong className="text-supporting font-semibold text-foreground">演示场景</strong>
                  <span className="ml-2 text-supporting text-muted-foreground">
                    仅切换 Mock 办理身份，不代表正式授权；刷新后恢复。
                  </span>
                </div>
                <div className="flex flex-wrap items-end gap-3">
                  <label className="grid gap-1">
                    <span className="text-supporting font-medium tracking-wide text-muted-foreground">模拟办理人</span>
                    <SelectControl
                      label="演示办理身份"
                      value={actorId}
                      onChange={setActor}
                      options={(data?.people ?? []).map((item) => ({
                        value: item.id,
                        label: `${item.name} · ${item.department}`,
                      }))}
                      size="scenario"
                    />
                  </label>
                  <label className="grid gap-1">
                    <span className="text-supporting font-medium tracking-wide text-muted-foreground">数据状态</span>
                    <SelectControl
                      label="数据场景"
                      value={scenario}
                      onChange={(value) => setScenario(value as Scenario)}
                      options={[
                        { value: 'normal', label: '正常数据' },
                        { value: 'empty', label: '空数据' },
                        { value: 'error', label: '请求失败' },
                        { value: 'forbidden', label: '无权限' },
                        { value: 'slow', label: '慢速加载' },
                      ]}
                      size="scenario"
                    />
                  </label>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-muted-foreground"
                    aria-label="关闭演示设置"
                    onClick={() => setScenarios(false)}
                  >
                    <X size={16} />
                  </Button>
                </div>
              </section>
            </CollapsibleContent>
          </Collapsible>
        ) : null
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
