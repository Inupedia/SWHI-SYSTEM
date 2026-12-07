import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { useShallow } from 'zustand/react/shallow'
import { Link, useLocation, useMatch, useNavigate, useOutlet } from 'react-router-dom'
import * as m from 'motion/react-m'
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
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings2,
  Users,
  UsersRound,
  Workflow,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { motionTransitions } from '@/lib/motion'
import { notify } from '@/lib/feedback'
import { useS8 } from '@/stores/s8'
import { defaultQuery, useProduction } from '@/stores/production'
import { canAccessProjectStage } from '@/services/production'
import { DataGate } from './DataGate'
import { WorkspaceTransition } from './WorkspaceTransition'
import { preloadRoute } from './preload'
import { QuickNavigation } from './QuickNavigation'
import { RouteErrorBoundary } from './RouteErrorBoundary'
import { CURRENT_PERSON, type Scenario } from '@/types/domain'
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from '@/components/ui/breadcrumb'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Sidebar, SidebarContent } from '@/components/ui/sidebar'
import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { Empty, SelectControl } from '@/components/patterns'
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
  return (
    <div className="space-y-5 p-5 lg:p-7" role="status" aria-label="正在打开页面">
      <div className="space-y-2">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((x) => (
          <Skeleton key={x} className="h-28 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-72 rounded-xl" />
      <span className="sr-only">正在打开页面</span>
    </div>
  )
}

function NavRow({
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
  onNavigateStart?: (to: string) => void
}) {
  const match = useMatch({ path: to.split('?')[0], end: end ?? false })
  const current = match ? 'page' : sectionCurrent ? 'location' : undefined
  const active = Boolean(current) || pending
  return (
    <Link
      to={to}
      onClick={() => {
        preloadRoute(to)
        onNavigateStart?.(to)
        onNavigate?.()
      }}
      onPointerEnter={() => preloadRoute(to)}
      onFocus={() => preloadRoute(to)}
      title={collapsed ? label : undefined}
      aria-current={current}
      aria-busy={pending || undefined}
      className={cn(
        'app-press-row relative flex min-h-11 items-center gap-2.5 rounded-lg px-3 py-2 text-control focus-visible:outline-2 focus-visible:-outline-offset-2 lg:min-h-10',
        collapsed && 'justify-center px-0',
        active ? 'font-semibold text-sidebar-accent-foreground' : 'text-sidebar-foreground hover:bg-muted',
      )}
    >
      {active ? (
        <m.span
          className="absolute inset-0 rounded-lg bg-sidebar-accent"
          layoutId={indicatorGroup}
          transition={motionTransitions.selection}
          aria-hidden="true"
        />
      ) : null}
      <Icon size={17} className={cn('relative z-10 shrink-0', !active && 'text-muted-foreground')} aria-hidden="true" />
      <span className={cn('relative z-10', collapsed ? 'sr-only' : 'min-w-0')}>{label}</span>
      {count ? (
        <span
          className={cn(
            'relative z-10 ml-auto shrink-0 rounded-full bg-accent px-1.5 py-0.5 text-supporting font-medium leading-none text-accent-foreground',
            collapsed && 'absolute -right-0.5 -top-0.5 ml-0',
          )}
        >
          {count}
        </span>
      ) : null}
    </Link>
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

export function Shell() {
  const hostStatus = useSystemHostStatus()
  const [collapsed, setCollapsed] = useState(readCollapsedPreference)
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
  const mobileMenuTrigger = useRef<HTMLButtonElement>(null)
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
  const canOpenAdministration = useS8((state) => {
    if (hostStatus.hosted) return false
    const published = state.data?.releases
      .filter((release) => release.status === '已发布')
      .sort((a, b) => b.version - a.version)[0]
    return Boolean(published?.adminIds.includes(actorId) || published?.auditorIds.includes(actorId))
  })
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
  const [expandedProjectGroups, setExpandedProjectGroups] = useState<Record<string, boolean>>({})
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
        <>
          <div className="px-4 pb-2 pt-4 text-supporting font-semibold text-muted-foreground">
            {collapsedMode ? <span className="sr-only">工作空间</span> : '工作空间'}
          </div>
          <nav className="space-y-0.5 px-2.5" aria-label="工作空间">
            {globalNav.map(([path, label, Icon]) => (
              <NavRow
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
                indicatorGroup={`global-nav-${onNavigate ? 'mobile' : 'desktop'}`}
              />
            ))}
          </nav>
        </>
      )
    }

    if (!project || !currentStage) {
      return (
        <nav className="px-2.5 pt-3" aria-label="项目导航">
          <NavRow to={projectListUrl} label="返回全部项目" icon={ArrowLeft} collapsed={collapsedMode} onNavigate={onNavigate} onNavigateStart={startNavigation} end pending={pendingPath === '/projects'} indicatorGroup={`project-nav-${onNavigate ? 'mobile' : 'desktop'}`} />
        </nav>
      )
    }

    return (
      <div className="px-2.5 pt-3">
        <NavRow
          to={projectListUrl}
          label="返回全部项目"
          icon={ArrowLeft}
          collapsed={collapsedMode}
          onNavigate={onNavigate}
          onNavigateStart={startNavigation}
          end
          pending={pendingPath === '/projects'}
          indicatorGroup={`project-nav-${onNavigate ? 'mobile' : 'desktop'}`}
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
        <div className="mt-2 space-y-1" aria-label="项目导航" role="group">
          {projectNavGroups.map((group) => {
            const isCurrentGroup = group.key === currentProjectGroupKey
            const expanded = expandedProjectGroups[group.key] ?? isCurrentGroup
            return (
              <Collapsible
                key={group.key}
                open={collapsedMode || expanded}
                onOpenChange={(next) => setExpandedProjectGroups((current) => ({ ...current, [group.key]: next }))}
              >
                {!collapsedMode && (
                  <CollapsibleTrigger asChild>
                    <button
                      type="button"
                      className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-body font-normal text-sidebar-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 lg:min-h-10"
                    >
                      <span>{group.label}</span>
                      <ChevronDown
                        className={cn('shrink-0 text-muted-foreground transition-transform', expanded ? 'rotate-0' : '-rotate-90')}
                        size={16}
                        aria-hidden="true"
                      />
                    </button>
                  </CollapsibleTrigger>
                )}
                <CollapsibleContent asChild>
                  <nav
                    aria-label={group.label}
                    className={cn(
                      'space-y-0.5',
                      collapsedMode ? 'border-t border-border pt-1' : 'ml-3 mt-0.5 border-l border-border pl-1',
                    )}
                  >
                    {group.items.map(([key, label, Icon]) => (
                      <NavRow
                        key={key}
                        to={
                          key === 'overview'
                            ? stagePath(project.id, currentStage.id)
                            : `/projects/${project.id}/stages/${currentStage.id}/${key}`
                        }
                        label={label}
                        icon={Icon}
                        collapsed={collapsedMode}
                        end={key === 'tasks'}
                        sectionCurrent={key === 'execution' && taskDetailRoute}
                        onNavigate={onNavigate}
                        onNavigateStart={startNavigation}
                        pending={pendingPath === (key === 'overview'
                          ? stagePath(project.id, currentStage.id)
                          : `/projects/${project.id}/stages/${currentStage.id}/${key}`)}
                        indicatorGroup={`project-nav-${onNavigate ? 'mobile' : 'desktop'}`}
                      />
                    ))}
                  </nav>
                </CollapsibleContent>
              </Collapsible>
            )
          })}
        </div>
      </div>
    )
  }

  function sidebarFooter(collapsedMode: boolean) {
    // When embedded in SWHI System, identity & permissions are centrally managed by the System host —
    // show a read-only SWHI identity badge instead of redundant in-app role/permission switchers.
    if (hostStatus.hosted) {
      const displayName = hostStatus.userSummary?.displayName || '当前登录用户'
      const subtitle = hostStatus.userSummary?.login
        ? `${hostStatus.userSummary.login} · 系统统一授权`
        : '权限由 SWHI 系统托管'
      return (
        <div className="shrink-0 border-t border-sidebar-border bg-sidebar p-2.5" data-print-hide>
          <div
            data-testid="s01-system-identity"
            className={cn(
              'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left',
              collapsedMode && 'justify-center px-0',
            )}
            title={`${displayName}（${subtitle}）`}
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-control font-semibold text-accent-foreground">
              {displayName.slice(0, 1)}
            </span>
            {collapsedMode ? null : (
              <span className="min-w-0 flex-1">
                <strong className="block truncate text-control font-semibold text-foreground">
                  {displayName}
                </strong>
                <small className="block truncate text-supporting text-muted-foreground">
                  {subtitle}
                </small>
              </span>
            )}
          </div>
        </div>
      )
    }

    return (
      <div className="shrink-0 border-t border-sidebar-border bg-sidebar p-2.5" data-print-hide>
        <button
          type="button"
          className={cn(
            'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-muted',
            collapsedMode && 'justify-center px-0',
          )}
          aria-label={`演示场景设置，当前身份：${person?.name ?? '陈文远'}`}
          title="演示场景设置"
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
        </button>
      </div>
    )
  }

  return (
    <div className="flex h-dvh overflow-hidden bg-background">
      <a
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-control focus:font-medium focus:text-primary-foreground"
        href="#main"
      >
        跳到主要内容
      </a>

      <Sidebar
        collapsed={collapsed}
        aria-label="主导航"
        data-print-hide
      >
        <Link
          to="/workbench"
          aria-label="生产项目管理，返回工作台"
          className={cn(
            'flex h-14 shrink-0 items-center gap-3 border-b border-sidebar-border px-4',
            collapsed && 'justify-center px-0',
          )}
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border/80 bg-white p-1.5 shadow-soft dark:bg-[#1e2433]">
            <img src="/favicon.svg" alt="" aria-hidden="true" className="size-full object-contain" />
          </span>
          {collapsed ? null : (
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
        <SidebarContent>{navigation(collapsed)}</SidebarContent>
        {sidebarFooter(collapsed)}
      </Sidebar>

      <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
        <SheetContent side="left" className="flex w-[min(300px,calc(100vw-1rem))] flex-col gap-0 border-sidebar-border bg-sidebar p-0"
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            if (document.activeElement === document.body) mobileMenuTrigger.current?.focus({ preventScroll: true })
          }}>
          <SheetHeader className="sr-only">
            <SheetTitle>主导航</SheetTitle>
          </SheetHeader>
          <Link
            to="/workbench"
            onClick={closeMobile}
            className="flex h-14 shrink-0 items-center gap-3 border-b border-sidebar-border px-4"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border/80 bg-white p-1.5 shadow-soft dark:bg-[#1e2433]">
              <img src="/favicon.svg" alt="" aria-hidden="true" className="size-full object-contain" />
            </span>
            <span>
              <strong className="block text-body font-semibold leading-tight">生产项目管理</strong>
              <small className="block text-supporting leading-tight text-muted-foreground">工程勘测与设计</small>
            </span>
          </Link>
          <SidebarContent>{navigation(false, closeMobile)}</SidebarContent>
          {sidebarFooter(false)}
        </SheetContent>
      </Sheet>

      <div className="relative flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border/80 bg-card/85 px-3 backdrop-blur-xl lg:px-5" data-print-hide>
          <div className="flex min-w-0 items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              className="size-9 shrink-0 text-muted-foreground lg:hidden"
              ref={mobileMenuTrigger}
              aria-label="打开导航"
              aria-expanded={mobileNavOpen}
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu size={18} />
            </Button>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="hidden size-9 shrink-0 text-muted-foreground lg:inline-flex"
                  aria-label={collapsed ? '展开导航' : '收起导航'}
                  onClick={toggleCollapsed}
                >
                  {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{collapsed ? '展开导航' : '收起导航'}</TooltipContent>
            </Tooltip>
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
          </div>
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
            {hostStatus.connected ? (
              <span
                data-testid="s01-system-connected"
                data-auth-mode={hostStatus.businessAuth}
                className="hidden items-center gap-1.5 rounded-full border border-success/25 bg-success-soft px-2.5 py-1 text-supporting font-medium text-success sm:inline-flex"
              >
                <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
                {hostStatus.businessAuth === 'authenticated' ? 'SWHI 统一认证' : '已接入 SWHI'}
              </span>
            ) : null}
            {!hostStatus.hosted ? (
              <span className="hidden items-center gap-1.5 rounded-full border border-warning/20 bg-warning-soft px-2.5 py-1 text-supporting font-medium text-warning sm:inline-flex">
                <span className="size-1.5 rounded-full bg-warning" aria-hidden="true" />
                演示数据
              </span>
            ) : null}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-9 text-muted-foreground"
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
                    size="icon"
                    className="size-9 text-muted-foreground"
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
        </header>

        {!hostStatus.hosted ? (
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
        ) : null}

        <main id="main" className="min-h-0 flex-1 overflow-hidden bg-background [&_h1[tabindex='-1']:focus]:outline-none" tabIndex={-1} data-print-main>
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
        </main>
      </div>
    </div>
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
