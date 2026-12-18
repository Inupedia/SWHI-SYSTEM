import { AnimatePresence } from '@swhi/system-ui/motion'
import {
  AppPage,
  Button,
  ContentSurface,
  Item,
  ItemActions,
  ItemContent,
  ItemMedia,
  ItemSeparator,
  ItemTitle,
  PageToolbar,
  Panel,
  ScrollArea,
  ScrollableTabsContent,
  SearchInput,
  SegmentedControl,
  SelectControl,
  Tabs,
  TabsList,
  TabsTrigger,
  ToneBadge,
  ToolbarFilterPopover,
  ToolbarGroup,
  cn,
} from '@swhi/system-ui'
import {
  Empty,
  Failure,
  RecordMotionItem,
  Select,
  Status,
  onTableViewportKeyDown,
} from '@swhi/system-ui/patterns'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { useEffect, useState, type ReactNode } from 'react'
import { matchesWorkspaceSearch } from '@swhi/system-ui/lib/workspace-search'
import { useScrollRestoration } from '@swhi/system-ui/lib/use-scroll-restoration'
import {
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  FolderKanban,
  ListChecks,
} from '@swhi/system-ui/icons'
import { enterpriseApi, classifyEnterpriseApiError } from '@/integration/enterprise-api'
import { calendarQueues } from '@/services/enterprise-calendar'
import { WorkbenchCalendarPanel } from './workbench/WorkbenchCalendarPanel'
import { useProduction } from '@/stores/production'
import { usePlanning } from '@/stores/planning'
import { useSystemHostStatus } from '@/integration/host-status'
import { dateText, isOverdue, overdueText, stagePath, taskPath, taskSummary, today } from '@/app/utils'
import { currentPublishedPlan, planMilestones } from '@/app/planning-utils'
import { listHandledWorkbenchRecords } from '@/app/workbench-utils'
import { canAccessProject, canAccessProjectStage } from '@/services/production'
import type { Database, Task } from '@/types/domain'
import { NumberTicker } from '@swhi/system-ui/magicui/number-ticker'
import { BentoGrid } from '@swhi/system-ui/magicui/bento-grid'

type WorkbenchRow = {
  id: string
  projectId?: string
  title: string
  projectName: string
  stageName: string
  role: string
  state: string
  action: string
  deadline: string
  schedule?: string
  handledAt: string
  route: string
  task?: Task
}

type WorkbenchMetricProps = {
  label: string
  value: number | null
  icon: ReactNode
  sublabel: string
  tone: 'accent' | 'danger' | 'warning'
  active: boolean
  valueClassName?: string
  onClick: () => void
}

const metricTone = {
  accent: {
    icon: 'bg-accent text-accent-foreground',
    active: 'border-primary/25 bg-accent/40',
  },
  danger: {
    icon: 'bg-danger-soft text-danger',
    active: 'border-danger/25 bg-danger-soft/40',
  },
  warning: {
    icon: 'bg-warning-soft text-warning',
    active: 'border-warning/25 bg-warning-soft/40',
  },
} as const

function WorkbenchMetric({ label, value, icon, sublabel, tone, active, valueClassName, onClick }: WorkbenchMetricProps) {
  return (
    <div className="w-full md:col-span-1 xl:col-span-2">
      <button
        type="button"
        data-ui-surface="custom-trigger"
        className={cn(
          'group flex h-full min-h-0 w-full flex-col justify-between gap-2.5 rounded-2xl border border-border/85 bg-card px-4 py-3.5 text-left app-press hover:bg-surface-secondary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          'max-md:gap-1 max-md:p-3',
          active && metricTone[tone].active,
        )}
        disabled={value == null}
        aria-pressed={active}
        onClick={onClick}
      >
        <span className="flex items-start justify-between gap-2">
          <span className="text-supporting font-medium leading-snug text-muted-foreground">{label}</span>
          <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg max-md:hidden', metricTone[tone].icon)}>{icon}</span>
        </span>
        <span className={cn('text-metric font-semibold tabular text-foreground', valueClassName)}>
          {value == null ? '—' : <NumberTicker value={value} />}
        </span>
        <span className={cn('text-supporting text-muted-foreground max-md:hidden', tone === 'danger' && value != null && value > 0 && 'text-danger')}>
          {sublabel}
        </span>
      </button>
    </div>
  )
}

export function Workbench() {
  const data = useProduction(s => s.data)
  const error = useProduction(s => s.error)
  const reload = useProduction(s => s.load)
  if (!data) {
    if (error) {
      return (
        <AppPage layout="viewport">
          <Empty
            fill
            variant={error.code === 'FORBIDDEN' ? 'locked' : 'empty'}
            title={error.code === 'FORBIDDEN' ? '没有访问权限' : '工作台暂时不可用'}
            detail="点击重试以重新加载工作台数据。"
            action={<Button size="sm" variant="outline" onClick={() => void reload()}>重试</Button>}
          />
          <Failure testId="workbench-root-error" error={error} retry={() => void reload()} />
        </AppPage>
      )
    }
    return <p role="status" className="p-6 text-supporting text-muted-foreground">正在加载工作台…</p>
  }
  return <WorkbenchContent data={data} />
}

function WorkbenchContent({ data }: { data: Database }) {
  const [sidebarView, setSidebarView] = useState<'milestones' | 'recent'>('milestones')
  const [currentTime] = useState(() => new Date())
  const currentTimeMillis = currentTime.getTime()
  const currentHour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Shanghai',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(currentTime),
  )
  const greeting = currentHour < 12 ? '上午好' : currentHour < 18 ? '下午好' : '晚上好'
  const directoryError = useProduction((s) => s.directoryError)
  const reloadProduction = useProduction((s) => s.load)
  const planning = usePlanning((s) => s.data)
  const actorId = useProduction((s) => s.actorId)
  const hostStatus = useSystemHostStatus()
  const enterprise = hostStatus.hosted && hostStatus.businessAuth === 'authenticated'
  const [revision, refresh] = useState(0)
  const [response, setResponse] = useState<{
    actorId: string
    revision: number
    queues?: ReturnType<typeof calendarQueues>
    error?: string
  }>()
  useEffect(() => {
    if (!enterprise) return
    let active = true
    // Request all statuses once. A visible month would omit older pending items.
    const timer = window.setTimeout(() => {
      if (!active) return
      enterpriseApi.pm.workbench.calendar({}).then(items => {
        if (!active) return
        if (!Array.isArray(items)) throw new Error('工作台未返回日历列表')
        setResponse({ actorId, revision, queues: calendarQueues(items) })
      }).catch(error => {
        if (active) setResponse({ actorId, revision, error: classifyEnterpriseApiError(error).message })
      })
    }, 0)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [enterprise, actorId, revision])
  const result = response?.actorId === actorId && response.revision === revision ? response : undefined
  const queues = result?.queues
  const unavailable = enterprise && !queues
  const person = hostStatus.hosted ? undefined : data?.people.find((item) => item.id === actorId)
  const greetingName = hostStatus.hosted
    ? hostStatus.userSummary?.displayName || hostStatus.userSummary?.login || '用户'
    : person?.name || '陈文远'
  const recentIds = useProduction((s) => s.recentIds)
  const [params, setParams] = useSearchParams()
  const search = params.get('q') ?? ''
  const projectId = params.get('project') ?? ''
  const role = params.get('role') ?? ''
  const period = enterprise ? '' : params.get('period') ?? ''
  const view: 'pending' | 'handled' | 'calendar' =
    params.get('view') === 'handled'
      ? 'handled'
      : params.get('view') === 'calendar'
        ? 'calendar'
        : 'pending'

  function update(key: string, value: string) {
    setParams(
      (old) => {
        const next = new URLSearchParams(old)
        if (value && (key === 'q' || value !== 'all')) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )
  }

  const setProject = (value: string) => update('project', value)
  const setRole = (value: string) => update('role', value)
  const setPeriod = (value: string) => update('period', value)
  const setView = (value: string, nextPeriod?: string) =>
    setParams(
      (old) => {
        const next = new URLSearchParams(old)
        if (value === 'handled' || value === 'calendar') next.set('view', value)
        else next.delete('view')
        if (nextPeriod !== undefined) {
          if (nextPeriod) next.set('period', nextPeriod)
          else next.delete('period')
        }
        next.delete('status')
        return next
      },
      { replace: true },
    )

  const location = useLocation()

  useEffect(() => {
    if (location.hash !== '#workbench-queue') return
    const queue = document.getElementById('workbench-queue')
    queue?.focus({ preventScroll: true })
    queue?.scrollIntoView({ block: 'nearest' })
  }, [location.hash])
  const safeTodos = data?.todos ?? []
  const safeTasks = data?.tasks ?? []
  const safeAssignments = data?.assignments ?? []
  const safeStages = data?.stages ?? []
  const safeProjects = data?.projects ?? []
  const pendingItems: WorkbenchRow[] = enterprise
    ? (queues?.pending ?? [])
    : safeTodos
    .filter((todo) => todo.assigneeId === actorId)
    .flatMap((todo) => {
      const task = safeTasks.find((item) => item.id === todo.businessId)
      const assignment = safeAssignments.find((item) => item.id === todo.assignmentId)
      const stage = safeStages.find((item) => item.id === (task?.stageId ?? todo.stageId))
      const project = safeProjects.find((item) => item.id === (stage?.projectId ?? todo.projectId))
      const resolvedStage = stage ?? safeStages.find((item) => item.id === project?.currentStageId)
      if (
        !resolvedStage ||
        !project ||
        project.status === '已关闭' ||
        resolvedStage.status === '已关闭' ||
        !canAccessProjectStage(project.id, resolvedStage.id, actorId) ||
        (!task && !todo.routeTo)
      )
        return []
      const deadline = task?.deadline ?? (todo.dueDate ? `${todo.dueDate}T18:00:00+08:00` : '')
      return [
        {
          id: todo.id,
          projectId: project.id,
          title: task?.title ?? todo.action,
          projectName: project.name,
          stageName: resolvedStage.name,
          role: assignment?.role ?? '协同办理',
          state: task?.state ?? '待办理',
          action: todo.action,
          deadline,
          handledAt: '',
          route: todo.routeTo ?? taskPath(project.id, resolvedStage.id, task!.id),
          ...(task ? { task } : {}),
        },
      ]
    })
  const handledItems: WorkbenchRow[] = enterprise
    ? (queues?.handled ?? [])
    : data
      ? listHandledWorkbenchRecords(data, actorId).map((record) => ({
          ...record,
          state: '已办理',
          deadline: '',
        }))
      : []
  const all = view === 'handled' ? handledItems : pendingItems
  const itemIsOverdue = (item: WorkbenchRow) =>
    item.task ? isOverdue(item.task) : Boolean(item.deadline && new Date(item.deadline).getTime() < currentTimeMillis)
  const itemOverdueText = (item: WorkbenchRow) => (item.task ? overdueText(item.task) : '已超过要求日期')
  const overdueCount = pendingItems.filter(itemIsOverdue).length
  const currentDay = today()
  const dayStart = new Date(`${currentDay}T00:00:00+08:00`).getTime()
  const sevenDayEnd = dayStart + 7 * 86400000
  const itemDueToday = (item: WorkbenchRow) => {
    const deadline = new Date(item.deadline).getTime()
    return Number.isFinite(deadline) && deadline >= dayStart && deadline < dayStart + 86400000
  }
  const itemDueThisWeek = (item: WorkbenchRow) => {
    const deadline = new Date(item.deadline).getTime()
    return Number.isFinite(deadline) && deadline >= dayStart && deadline < sevenDayEnd
  }
  const dueThisWeekCount = pendingItems.filter((item) => itemDueThisWeek(item) && !itemIsOverdue(item)).length

  const filtered = all
    .filter(
      (item) =>
        matchesWorkspaceSearch(search, item.title, item.projectName, item.stageName) &&
        (!projectId || item.projectId === projectId) &&
        (!role || item.role === role) &&
        (view === 'handled' ||
          !period ||
          (period === 'overdue'
            ? itemIsOverdue(item)
            : period === 'today'
              ? itemDueToday(item) && !itemIsOverdue(item)
              : itemDueThisWeek(item) && !itemIsOverdue(item))),
    )
    .sort((a, b) => {
      if (view === 'handled') return b.handledAt.localeCompare(a.handledAt)
      // Undated items cannot outrank work with a real deadline.
      if (!a.deadline) return b.deadline ? 1 : 0
      if (!b.deadline) return -1
      return a.deadline.localeCompare(b.deadline)
    })
  useScrollRestoration('workbench-queue-viewport', `workbench-queue-scroll:${params.toString()}`, `${view}:${filtered.length}`)

  const queueGroups = new Map<string, WorkbenchRow[]>()
  for (const item of filtered) {
    const label = enterprise ? (view === 'handled' ? '日历已完成事项' : '日历待办事项') :
      view === 'handled'
        ? new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'long' }).format(
            new Date(item.handledAt),
          )
        : itemIsOverdue(item)
          ? '已逾期'
          : !item.deadline
            ? '未设期限'
            : itemDueToday(item)
              ? '今天到期'
              : itemDueThisWeek(item)
                ? '未来 7 天'
                : '后续到期'
    const rows = queueGroups.get(label)
    if (rows) rows.push(item)
    else queueGroups.set(label, [item])
  }
  const workstreams = new Set(filtered.map((item) => `${item.projectId ?? `other:${item.projectName}`}:${item.stageName}`))
  const recent = recentIds
    .map((id) => safeProjects.find((project) => project.id === id))
    .filter((project) => project && canAccessProject(project.id, actorId))
  const milestones = enterprise ? [] : safeStages
    .filter(
      (stage) =>
        stage.status === '进行中' &&
        canAccessProjectStage(stage.projectId, stage.id, actorId) &&
        safeProjects.some((project) => project.id === stage.projectId && project.accessible),
    )
    .flatMap((stage) => {
      const project = safeProjects.find((item) => item.id === stage.projectId)!
      const plan = currentPublishedPlan(planning, project.id, stage.id)
      return planMilestones(planning, plan)
        .filter((milestone) => !milestone.done)
        .map((milestone) => ({ ...milestone, stage, project }))
    })
    .sort((a, b) => Number(a.date < currentDay) - Number(b.date < currentDay) || (
      a.date < currentDay ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)
    ))
    .slice(0, 30)

  const secondaryFilterCount = view === 'calendar' ? 0 : [role, view === 'pending' && period].filter(Boolean).length
  const activeFilterCount = view === 'calendar' ? 0 : [projectId, role, view === 'pending' && period].filter(Boolean).length
  const projectFilterOptions = [
    { value: '', label: '全部项目' },
    ...(enterprise ? queues?.projects ?? [] : safeProjects)
      .filter((project) => all.some((item) => item.projectId === project.id))
      .map((project) => ({ value: project.id, label: project.name })),
  ]
  const roleFilterOptions = [
    { value: '', label: enterprise ? '全部类型' : '全部岗位' },
    ...[...new Set(all.map((item) => item.role))].sort().map((itemRole) => ({
      value: itemRole,
      label: itemRole,
    })),
  ]
  const resetQueueFilters = () =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        for (const key of ['project', 'role', 'period']) next.delete(key)
        return next
      },
      { replace: true },
    )
  const viewSwitcher = (
    <SegmentedControl
      ariaLabel="事项视图"
      value={view}
      onValueChange={(value) => setView(value)}
      options={[
        { value: 'pending', label: `待办 ${unavailable ? '—' : pendingItems.length}`, icon: <ListChecks size={14} aria-hidden="true" /> },
        { value: 'handled', label: `已办 ${unavailable ? '—' : handledItems.length}`, icon: <CheckCircle2 size={14} aria-hidden="true" /> },
        { value: 'calendar', label: '日历', icon: <CalendarDays size={14} aria-hidden="true" /> },
      ]}
    />
  )

  return (
    <ScrollArea className="h-full" contentClassName="min-h-full xl:h-full">
    <AppPage layout="viewport" className="max-xl:h-auto max-xl:overflow-visible">
      {directoryError ? (
        <Failure testId="workbench-directory-error" error={directoryError} retry={() => void reloadProduction()} />
      ) : null}
      <BentoGrid className="min-h-0 flex-1 grid-cols-1 auto-rows-auto gap-4 md:grid-cols-3 xl:auto-rows-[minmax(7.25rem,1fr)] xl:grid-cols-12">
      <section
        className="relative flex flex-col justify-center gap-3 overflow-hidden rounded-2xl border border-border/90 bg-card p-5 shadow-soft max-md:p-4 md:col-span-3 xl:col-span-6"
        aria-labelledby="workbench-greeting"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 id="workbench-greeting" className="text-page-title font-semibold tracking-[-0.015em] wrap-anywhere text-foreground focus:outline-none">
              {greeting}，{greetingName}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-supporting text-muted-foreground">
              <CalendarClock size={14} aria-hidden="true" />
              {new Intl.DateTimeFormat('zh-CN', {
                timeZone: 'Asia/Shanghai',
                month: 'numeric',
                day: 'numeric',
                weekday: 'short',
              }).format(currentTime)}
              <span aria-hidden="true">·</span>
              <span>{unavailable ? '—' : workstreams.size} 个项目阶段组</span>
            </p>
          </div>
          {view === 'pending' && overdueCount > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="bg-danger-soft text-supporting font-medium text-danger hover:bg-danger/15 hover:text-danger"
              aria-label={`筛选逾期待办，共 ${overdueCount} 项`}
              aria-pressed={period === 'overdue'}
              onClick={() => setPeriod(period === 'overdue' ? '' : 'overdue')}
            >
              {period === 'overdue' ? '取消逾期筛选' : '查看逾期待办'}
            </Button>
          ) : null}
        </div>
      </section>

      <div className="grid grid-cols-3 gap-2 md:contents">
        <WorkbenchMetric
          label="我的待办"
          value={unavailable ? null : pendingItems.length}
          icon={<ListChecks size={16} aria-hidden="true" />}
          sublabel={enterprise ? '日历中标记为待办的事项' : '全部待处理事项'}
          tone="accent"
          active={view === 'pending' && !period}
          onClick={() => setView('pending', '')}
        />

        <WorkbenchMetric
          label="已逾期"
          value={enterprise ? null : overdueCount}
          icon={<CircleAlert size={16} aria-hidden="true" />}
          sublabel={enterprise ? '日历未提供办理期限' : overdueCount > 0 ? '需要优先处理' : '当前没有逾期'}
          valueClassName={overdueCount > 0 ? 'text-danger' : undefined}
          tone="danger"
          active={view === 'pending' && period === 'overdue'}
          onClick={() => setView('pending', view === 'pending' && period === 'overdue' ? '' : 'overdue')}
        />

        <WorkbenchMetric
          label="未来 7 天到期"
          value={enterprise ? null : dueThisWeekCount}
          icon={<CalendarClock size={16} aria-hidden="true" />}
          sublabel={enterprise ? '日历未提供办理期限' : '今天起七天内'}
          tone="warning"
          active={view === 'pending' && period === 'week'}
          onClick={() => setView('pending', view === 'pending' && period === 'week' ? '' : 'week')}
        />
      </div>

      <ContentSurface variant="card" id="workbench-queue" tabIndex={-1} aria-label={view === 'calendar' ? '工作日历与会议' : view === 'handled' ? '已办记录' : '待办队列'} className="col-span-1 row-span-4 h-[32rem] md:col-span-3 xl:h-auto xl:col-span-8">
          {view === 'calendar' ? (
            <WorkbenchCalendarPanel
              onMeetingChanged={() => refresh(n => n + 1)}
              initialDay={params.get('day')}
              calendarProjects={queues?.projects}
              pendingItems={pendingItems}
              handledItems={handledItems}
              projects={data.projects}
              stages={data.stages}
              people={data.people}
              actorId={actorId}
              projectIdFilter={projectId}
              onProjectFilterChange={setProject}
              viewSwitcher={viewSwitcher}
            />
          ) : (
          <>
          <PageToolbar
            variant="attached"
            collapseBelow={800}
            aria-label="待办事项筛选与视图"
            search={
              <SearchInput
                id="workbench-search"
                aria-label="搜索事项"
                shortcut="/"
                placeholder="搜索事项、项目"
                value={search}
                onChange={(value) => update('q', value)}
              />
            }
            filters={({ isCompact }) => (
              <ToolbarGroup>
                {!isCompact ? (
                  <SelectControl
                    label="项目"
                    width="compact"
                    value={projectId}
                    onChange={setProject}
                    options={projectFilterOptions}
                  />
                ) : null}
                <ToolbarFilterPopover
                  label="筛选"
                  title="筛选事项"
                  activeCount={isCompact ? activeFilterCount : secondaryFilterCount}
                  onReset={resetQueueFilters}
                >
                  {isCompact ? (
                    <Select
                      label="项目"
                      value={projectId}
                      onChange={setProject}
                      options={projectFilterOptions}
                    />
                  ) : null}
                  <Select
                    label={enterprise ? '事项类型' : '岗位'}
                    value={role}
                    onChange={setRole}
                    options={roleFilterOptions}
                  />
                  {!enterprise && view === 'pending' ? (
                    <Select
                      label="期限"
                      value={period}
                      onChange={setPeriod}
                      options={[
                        { value: '', label: '全部期限' },
                        { value: 'overdue', label: '已逾期' },
                        { value: 'today', label: '今天到期' },
                        { value: 'week', label: '未来 7 天' },
                      ]}
                    />
                  ) : null}
                </ToolbarFilterPopover>
              </ToolbarGroup>
            )}
            end={viewSwitcher}
          />
          {filtered.length > 0 ? (
            <ScrollArea className="min-h-0 flex-1" contentClassName="p-0" viewportProps={{ id: 'workbench-queue-viewport', role: 'region', tabIndex: 0, onKeyDown: onTableViewportKeyDown, 'aria-label': view === 'handled' ? '已办事项列表' : '按期限排列的待办事项' }}>
              {Array.from(queueGroups, ([label, rows]) => (
                <section key={label} aria-label={`${label}，${rows.length} 项`}>
                  <div className="flex items-center justify-between gap-3 border-y border-border/80 bg-surface-secondary/90 px-4 py-2 first:border-t-0">
                    <h2 className={cn('text-supporting font-semibold', label === '已逾期' ? 'text-danger' : 'text-muted-foreground')}>
                      {label}
                    </h2>
                    <span className="tabular text-supporting text-muted-foreground">{rows.length} 项</span>
                  </div>
                  <div className="relative overflow-hidden bg-card">
                    <AnimatePresence initial={false} mode="popLayout">
                      {rows.map((item, index) => {
                        const overdue = view === 'pending' && itemIsOverdue(item)
                        const itemDate = item.handledAt || item.deadline
                        const itemTime = itemDate
                          ? new Intl.DateTimeFormat('zh-CN', {
                              timeZone: 'Asia/Shanghai',
                              hour: '2-digit',
                              minute: '2-digit',
                              hourCycle: 'h23',
                            }).format(new Date(itemDate.length === 10 ? `${itemDate}T18:00:00+08:00` : itemDate))
                          : ''
                        const handled = view === 'handled'
                        return (
                          <RecordMotionItem key={item.id} animateLayout={filtered.length <= 50}>
                            {index > 0 ? <ItemSeparator /> : null}
                            <Item asChild size="sm" className="rounded-none px-4 py-3">
                              <Link
                                to={item.route}
                                state={{ from: location.pathname + location.search }}
                                className="app-press-row group/item hover:bg-accent/35"
                              >
                                <ItemMedia
                                  variant="icon"
                                  className={cn(
                                    'size-8 rounded-lg border-0',
                                    overdue
                                      ? 'bg-danger-soft text-danger'
                                      : handled
                                        ? 'bg-success-soft text-success'
                                        : 'bg-surface-secondary text-muted-foreground',
                                  )}
                                >
                                  {overdue ? (
                                    <CircleAlert size={15} aria-hidden="true" />
                                  ) : handled ? (
                                    <CheckCircle2 size={15} aria-hidden="true" />
                                  ) : (
                                    <ListChecks size={15} aria-hidden="true" />
                                  )}
                                </ItemMedia>
                                <ItemContent className="min-w-0 gap-1">
                                  <ItemTitle className="w-full min-w-0 text-pretty font-semibold">{item.title}</ItemTitle>
                                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-supporting text-muted-foreground">
                                    <span className="min-w-0 max-w-full truncate">
                                      {item.projectName} · {item.stageName}
                                    </span>
                                    <ToneBadge tone="neutral">{item.role}</ToneBadge>
                                    <time className="tabular whitespace-nowrap text-muted-foreground" dateTime={itemDate || undefined}>
                                      {enterprise ? item.schedule || '未提供日程' : itemDate ? `${dateText(itemDate)} · ${itemTime}` : '未设期限'}
                                    </time>
                                    <span className={cn('truncate', overdue && 'font-medium text-danger')}>
                                      {enterprise ? item.action : handled ? `办理：${item.action}` : overdue ? itemOverdueText(item) : item.deadline ? '按要求办理' : '待补充期限'}
                                    </span>
                                  </div>
                                </ItemContent>
                                <ItemActions className="ml-auto w-full shrink-0 justify-end self-start gap-1.5 sm:w-auto sm:self-center">
                                  <Status value={item.state} />
                                  <ChevronRight size={15} className="shrink-0 text-muted-foreground transition-transform group-hover/item:translate-x-0.5" aria-hidden="true" />
                                </ItemActions>
                              </Link>
                            </Item>
                          </RecordMotionItem>
                        )
                      })}
                    </AnimatePresence>
                  </div>
                </section>
              ))}
            </ScrollArea>
          ) : null}
            {unavailable ? (
              <div className="p-4">
                {result?.error ? (
                  <>
                    <Failure
                      testId="workbench-queue-error"
                      error={{ code: 'SERVICE_ERROR', message: result.error }}
                      title="工作台日历加载失败"
                      retry={() => refresh(n => n + 1)}
                    />
                    <Empty
                      fill
                      title="工作台日历加载失败"
                      detail="可点击重试以重新加载待办事项。"
                      action={<Button size="sm" variant="outline" onClick={() => refresh(n => n + 1)}>重试</Button>}
                    />
                  </>
                ) : <p role="status">正在加载工作台日历…</p>}
              </div>
            ) : filtered.length === 0 ? (() => {
              const hasActiveFilters = Boolean(search.trim() || projectId || role || (view === 'pending' && period))
              return (
                <div className="p-4">
                  <Empty fill
                    title={
                      hasActiveFilters
                        ? view === 'handled'
                          ? '当前筛选下没有已办记录'
                          : '当前筛选下没有待办'
                        : view === 'handled'
                          ? '暂无已办记录'
                          : '暂无待办事项'
                    }
                    detail={
                      enterprise ? '仅显示日历返回的对应状态事项，请检查筛选条件。' : hasActiveFilters
                        ? '换一个关键词、项目、岗位或期限查看。'
                        : view === 'handled'
                          ? '任务流转与立项审批记录会在办理后出现在这里。'
                          : '当前没有待处理事项，可前往全部项目开始工作。'
                    }
                    action={
                      hasActiveFilters ? (
                        <Button variant="outline" size="sm" onClick={() => setParams(view === 'handled' ? { view } : {}, { replace: true })}>
                          重置筛选
                        </Button>
                      ) : undefined
                    }
                  />
                </div>
              )
            })() : null}
          </>
          )}
        </ContentSurface>

        <aside className="col-span-1 row-span-4 flex h-[32rem] min-h-0 min-w-0 flex-col gap-3 md:col-span-3 xl:h-auto xl:col-span-4" aria-label="项目动态">
          <Panel className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl">
            <Tabs
              value={sidebarView}
              onValueChange={(value) => setSidebarView(value as 'milestones' | 'recent')}
              className="flex min-h-0 flex-1 flex-col gap-0"
            >
              <div className="shrink-0 border-b border-border/80 px-4 py-2.5">
                <TabsList size="sm" className="grid w-full grid-cols-2">
                  <TabsTrigger value="milestones">
                    计划节点
                  </TabsTrigger>
                  <TabsTrigger value="recent">
                    最近访问
                  </TabsTrigger>
                </TabsList>
              </div>
              <ScrollableTabsContent value="milestones" className="m-0 min-h-0 flex-1">
                <div
                  role="region"
                  tabIndex={0}
                  aria-label="当前批准计划中的计划节点"
                >
                  {milestones.map((milestone) => (
                    <Link
                      key={milestone.id}
                      to={milestone.stage.id ? stagePath(milestone.project.id, milestone.stage.id) : '/projects'}
                      className="flex items-start gap-3 border-b border-border/80 px-4 py-3 transition-colors last:border-b-0 hover:bg-surface-secondary"
                    >
                      <time
                        className={cn('mt-0.5 w-14 shrink-0 rounded-lg px-1.5 py-1 text-center text-supporting font-medium tabular',
                          milestone.date < currentDay ? 'bg-warning-soft text-warning' : 'bg-accent text-accent-foreground')}
                        dateTime={milestone.date}
                      >
                        {dateText(milestone.date)}
                      </time>
                      <span className="min-w-0">
                        <strong className="block text-control font-semibold wrap-anywhere text-foreground">
                          {milestone.title}
                        </strong>
                        <small className="mt-1 block text-supporting wrap-anywhere text-muted-foreground">
                          {milestone.project.name}
                          {milestone.date < currentDay && <span className="ml-2 font-medium text-warning">已过计划日期</span>}
                        </small>
                      </span>
                    </Link>
                  ))}
                </div>
                {!milestones.length ? (
                  <div className="p-3">
                    <Empty fill title={enterprise ? '日历未提供里程碑' : '暂无计划节点'}
                      detail={enterprise ? '可在全部项目中查看项目策划节点。' : '项目发布计划后，节点将在此展示。'} />
                  </div>
                ) : null}
              </ScrollableTabsContent>
              <ScrollableTabsContent value="recent" className="m-0 min-h-0 flex-1">
                  {recent.map((project) => {
                    if (!project) return null
                    const stage =
                      data.stages.find(
                        (item) => item.id === project.currentStageId && canAccessProjectStage(project.id, item.id, actorId),
                      ) ??
                      data.stages.find((item) => item.projectId === project.id && canAccessProjectStage(project.id, item.id, actorId))
                    if (!stage) return null
                    const summary = taskSummary(data, stage.id)
                    return (
                      <Link
                        className="flex items-center gap-3 border-b border-border/80 px-4 py-3 transition-colors last:border-b-0 hover:bg-surface-secondary"
                        key={project.id}
                        to={stagePath(project.id, stage.id)}
                        state={{ from: '/workbench' }}
                      >
                        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-secondary text-muted-foreground">
                          <FolderKanban size={17} aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <strong className="block text-control font-semibold wrap-anywhere text-foreground">{project.name}</strong>
                          <small className="block truncate font-mono text-supporting text-muted-foreground">{project.code}</small>
                          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-supporting text-muted-foreground">
                            <span>{stage.name}</span>
                            <span>
                              {summary.done}/{summary.total} 项任务完成
                            </span>
                          </span>
                        </span>
                        <ChevronRight size={15} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                      </Link>
                    )
                  })}
                {!recent.length ? (
                  <div className="p-3">
                    <Empty fill title="暂无最近项目" detail="打开一个项目后，它会出现在这里。" />
                  </div>
                ) : null}
              </ScrollableTabsContent>
            </Tabs>
          </Panel>
        </aside>
      </BentoGrid>
    </AppPage>
    </ScrollArea>
  )
}
