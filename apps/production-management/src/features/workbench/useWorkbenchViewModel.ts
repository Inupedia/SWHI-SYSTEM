import { useEffect, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { matchesWorkspaceSearch } from '@swhi/system-ui/lib/workspace-search'
import { useScrollRestoration } from '@swhi/system-ui/lib/use-scroll-restoration'
import { usePmDataMode } from '@/adapters/data-mode'
import { currentPublishedPlan, planMilestones } from '@/app/planning-utils'
import { isOverdue, overdueText, taskPath, today } from '@/app/utils'
import { listHandledWorkbenchRecords } from '@/app/workbench-utils'
import { canAccessProject, canAccessProjectStage } from '@/services/production'
import { usePlanning } from '@/stores/planning'
import { useProduction } from '@/stores/production'
import type { Database, Task } from '@/types/domain'
import { useHostedWorkbenchQueue } from './useHostedWorkbenchQueue'

export interface WorkbenchRow {
  id: string
  projectId?: string
  title: string
  projectName: string
  stageName: string
  role: string
  state: string
  action: string
  deadline: string
  handledAt: string
  route: string
  task?: Task
}

export function useWorkbenchViewModel(data: Database) {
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
  const { isEnterpriseHost, enterpriseSessionReady: hostedReady, userSummary } = usePmDataMode()
  const person = isEnterpriseHost ? undefined : data?.people.find((item) => item.id === actorId)
  const greetingName = isEnterpriseHost
    ? userSummary?.displayName || userSummary?.login || '用户'
    : person?.name || '陈文远'
  const recentIds = useProduction((s) => s.recentIds)
  const [params, setParams] = useSearchParams()
  const search = params.get('q') ?? ''
  const projectId = params.get('project') ?? ''
  const role = params.get('role') ?? ''
  const period = params.get('period') ?? ''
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
  const hostedQueue = useHostedWorkbenchQueue(hostedReady, safeStages)

  const localPendingItems: WorkbenchRow[] = safeTodos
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
      ) {
        return []
      }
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

  const localHandledItems: WorkbenchRow[] = data
    ? listHandledWorkbenchRecords(data, actorId).map((record) => ({
        ...record,
        state: '已办理',
        deadline: '',
      }))
    : []

  const pendingItems = hostedReady ? hostedQueue.pending : localPendingItems
  const handledItems = hostedReady ? hostedQueue.handled : localHandledItems
  const all = view === 'handled' ? handledItems : pendingItems

  const itemIsOverdue = (item: WorkbenchRow) =>
    item.task
      ? isOverdue(item.task)
      : Boolean(item.deadline && new Date(item.deadline).getTime() < currentTimeMillis)
  const itemOverdueText = (item: WorkbenchRow) =>
    item.task ? overdueText(item.task) : '已超过要求日期'

  const totalPendingCount =
    hostedReady && hostedQueue.summary?.todoCount != null
      ? hostedQueue.summary.todoCount
      : pendingItems.length
  const overdueCount =
    hostedReady && hostedQueue.summary?.overdueCount != null
      ? hostedQueue.summary.overdueCount
      : pendingItems.filter(itemIsOverdue).length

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
  const dueThisWeekCount =
    hostedReady && hostedQueue.summary?.dueSoonCount != null
      ? hostedQueue.summary.dueSoonCount
      : pendingItems.filter((item) => itemDueThisWeek(item) && !itemIsOverdue(item)).length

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
      if (!a.deadline) return b.deadline ? 1 : 0
      if (!b.deadline) return -1
      return a.deadline.localeCompare(b.deadline)
    })

  useScrollRestoration(
    'workbench-queue-viewport',
    `workbench-queue-scroll:${params.toString()}`,
    `${view}:${filtered.length}`,
  )

  const queueGroups = new Map<string, WorkbenchRow[]>()
  for (const item of filtered) {
    const label =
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

  const workstreams = new Set(
    filtered.map((item) => `${item.projectId ?? `other:${item.projectName}`}:${item.stageName}`),
  )
  const stageGroupCount =
    hostedReady && hostedQueue.summary?.projectStageGroupCount != null
      ? hostedQueue.summary.projectStageGroupCount
      : workstreams.size

  const recent = recentIds
    .map((id) => safeProjects.find((project) => project.id === id))
    .filter((project) => project && canAccessProject(project.id, actorId))

  const milestones = safeStages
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
    .sort(
      (a, b) =>
        Number(a.date < currentDay) - Number(b.date < currentDay) ||
        (a.date < currentDay ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)),
    )
    .slice(0, 30)

  const secondaryFilterCount =
    view === 'calendar' ? 0 : [role, view === 'pending' && period].filter(Boolean).length
  const activeFilterCount =
    view === 'calendar' ? 0 : [projectId, role, view === 'pending' && period].filter(Boolean).length

  const projectFilterOptions = [
    { value: '', label: '全部项目' },
    ...safeProjects
      .filter((project) => all.some((item) => item.projectId === project.id))
      .map((project) => ({ value: project.id, label: project.name })),
  ]
  const roleFilterOptions = [
    { value: '', label: '全部岗位' },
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

  return {
    currentTime,
    greeting,
    greetingName,
    directoryError,
    reloadProduction,
    actorId,
    hostedQueue,
    params,
    setParams,
    location,
    search,
    projectId,
    role,
    period,
    view,
    update,
    setProject,
    setRole,
    setPeriod,
    setView,
    pendingItems,
    handledItems,
    filtered,
    queueGroups,
    itemIsOverdue,
    itemOverdueText,
    totalPendingCount,
    overdueCount,
    dueThisWeekCount,
    stageGroupCount,
    currentDay,
    recent,
    milestones,
    secondaryFilterCount,
    activeFilterCount,
    projectFilterOptions,
    roleFilterOptions,
    resetQueueFilters,
  }
}
