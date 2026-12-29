import { useRecordPreview } from '@swhi/system-ui/lib/use-record-preview'
import { useScrollRestoration } from '@swhi/system-ui/lib/use-scroll-restoration'
import { messageOf, notify } from '@swhi/system-ui'
import { useDeferredValue, useEffect, useMemo, useState, type DragEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useShallow } from 'zustand/react/shallow'
import { exportCsvFile, isLeafTask } from '@/app/utils'
import { useProduction } from '@/stores/production'
import { useWorkflow } from '@/stores/workflow'
import type { Task } from '@/types/domain'
import {
  boardDragType,
  dateStamp,
  emptyTaskAssignments,
  primaryFor,
  roleTitle,
  roles,
  taskPageSizes,
  taskParticipants,
  useExecutionContext,
  workflowStates,
  type ViewMode,
} from './execution-helpers'

export function useTaskExecutionListState() {
  const { projectId, stageId, project, stage, people, disciplines, actorId, workflow } = useExecutionContext()
  const refreshWorkflow = useWorkflow((state) => state.load)
  const productionTasks = useProduction((state) => state.data?.tasks ?? [])
  const productionAssignments = useProduction((state) => state.data?.assignments ?? [])
  const workflowTasks = workflow?.tasks ?? []
  const workflowAssignments = workflow?.assignments ?? emptyTaskAssignments
  const taskById = new Map(workflowTasks.map((task) => [task.id, task]))
  const assignmentById = new Map(workflowAssignments.map((assignment) => [assignment.id, assignment]))

  const workflowSnapshotIsStale =
    !workflow ||
    productionTasks.length !== workflowTasks.length ||
    productionTasks.some((task) => {
      const current = taskById.get(task.id)
      return (
        !current ||
        current.state !== task.state ||
        current.dispatchState !== task.dispatchState ||
        current.updatedAt !== task.updatedAt
      )
    }) ||
    productionAssignments.length !== workflowAssignments.length ||
    productionAssignments.some((assignment) => {
      const current = assignmentById.get(assignment.id)
      return (
        !current ||
        current.personId !== assignment.personId ||
        current.confirmed !== assignment.confirmed ||
        current.plannedDays !== assignment.plannedDays ||
        current.plannedStart !== assignment.plannedStart ||
        current.plannedEnd !== assignment.plannedEnd
      )
    })

  useEffect(() => {
    if (workflowSnapshotIsStale) void refreshWorkflow()
  }, [refreshWorkflow, projectId, stageId, workflowSnapshotIsStale])

  const [searchParams, setSearchParams] = useSearchParams()
  const rawView = searchParams.get('view')
  const view: ViewMode = rawView === 'board' || rawView === 'timeline' ? rawView : 'list'
  const rawFilter = searchParams.get('filter') ?? 'all'
  const filter = rawFilter === 'mine' || workflowStates.includes(rawFilter as Task['state']) ? rawFilter : 'all'
  const search = searchParams.get('search') ?? ''
  const deferredSearch = useDeferredValue(search)
  const sort =
    searchParams.get('sort') === 'title' ? 'title' : searchParams.get('sort') === 'updated' ? 'updated' : 'deadline'
  const page = Math.max(1, Math.trunc(Number(searchParams.get('page')) || 1))
  const pageSize = taskPageSizes.includes(Number(searchParams.get('pageSize')))
    ? Number(searchParams.get('pageSize'))
    : 20

  const preview = useRecordPreview()
  const [boardDrag, setBoardDrag] = useState<{ taskId: string; target: Task['state']; over: boolean } | null>(null)
  const [selection, setSelection] = useState<{ key: string; ids: string[] }>({ key: '', ids: [] })
  const run = useWorkflow(
    useShallow((state) => ({
      startDesign: state.startDesign,
    })),
  )
  const navigate = useNavigate()

  const tasks = useMemo(() => {
    const allTasks = workflow?.tasks ?? []
    return allTasks.filter(
      (task) =>
        task.projectId === projectId &&
        task.stageId === stageId &&
        task.dispatchState === '已派工' &&
        isLeafTask(task, allTasks),
    )
  }, [workflow?.tasks, projectId, stageId])

  const filtered = useMemo(
    () =>
      tasks
        .filter((task) => {
          const assigned = workflowAssignments.some((item) => item.taskId === task.id && item.personId === actorId)
          const searchMatch =
            !deferredSearch ||
            `${task.title} ${task.deliverable}`.toLocaleLowerCase().includes(deferredSearch.toLocaleLowerCase())
          return searchMatch && (filter === 'all' || (filter === 'mine' && assigned) || task.state === filter)
        })
        .sort((a, b) => {
          const order =
            sort === 'title'
              ? a.title.localeCompare(b.title, 'zh-CN')
              : sort === 'updated'
                ? b.updatedAt.localeCompare(a.updatedAt)
                : (a.deadline || '9999-12-31').localeCompare(b.deadline || '9999-12-31')
          return order || a.id.localeCompare(b.id)
        }),
    [actorId, deferredSearch, filter, sort, tasks, workflowAssignments],
  )

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const visibleTasks = filtered.slice((page - 1) * pageSize, page * pageSize)
  const previewTask = view === 'list' ? undefined : visibleTasks.find((task) => task.id === preview.record.id)
  const queryKey = searchParams.toString()
  const selectedIds = selection.key === queryKey ? selection.ids : []
  const scrollViewportId =
    view === 'board' ? 'task-board-viewport' : view === 'timeline' ? 'task-timeline-viewport' : 'task-list-viewport'

  useScrollRestoration(scrollViewportId, `task-execution-scroll:${queryKey}`, `${view}:${visibleTasks.length}`)
  useScrollRestoration(
    'task-board-lanes-viewport',
    `task-board-lanes-scroll:${queryKey}`,
    `${view}:${visibleTasks.length}`,
    'horizontal',
  )

  const savedParams = { view, filter, search, sort, pageSize: String(pageSize) }

  function setSelectedIds(next: string[] | ((current: string[]) => string[])) {
    setSelection((current) => {
      const currentIds = current.key === queryKey ? current.ids : []
      return { key: queryKey, ids: typeof next === 'function' ? next(currentIds) : next }
    })
  }

  useEffect(() => {
    if (page <= pages) return
    const next = new URLSearchParams(searchParams)
    next.set('page', String(pages))
    setSearchParams(next, { replace: true })
  }, [page, pages, searchParams, setSearchParams])

  function updateTaskParams(patch: Record<string, string | number>, resetPage = true) {
    const next = new URLSearchParams(searchParams)
    Object.entries(patch).forEach(([key, value]) => {
      const text = String(value)
      const fallback =
        key === 'view'
          ? 'list'
          : key === 'filter'
            ? 'all'
            : key === 'sort'
              ? 'deadline'
              : key === 'page'
                ? '1'
                : key === 'pageSize'
                  ? '20'
                  : ''
      if (text === fallback) next.delete(key)
      else next.set(key, text)
    })
    if (resetPage && !('page' in patch)) next.delete('page')
    setSelectedIds([])
    setSearchParams(next, { replace: true })
  }

  function applySavedTaskView(saved: Record<string, string>) {
    const next = new URLSearchParams(saved)
    next.set('page', '1')
    setSearchParams(next, { replace: true })
    setSelectedIds([])
  }

  function exportSelectedTasks() {
    const chosen = visibleTasks.filter((task) => selectedIds.includes(task.id))
    if (!chosen.length) return
    const rows = chosen.map((task) => {
      const discipline = disciplines.find((item) => item.id === task.disciplineId)?.name ?? task.disciplineId
      const participants = taskParticipants(task, workflowAssignments, people)
        .map((item) => `${roleTitle[item.role]}：${item.name}`)
        .join('；')
      return [
        task.title.replace(/[\r\n]+/g, ' '),
        task.deliverable.replace(/[\r\n]+/g, ' '),
        discipline,
        task.state,
        task.deadline,
        participants,
      ]
    })
    exportCsvFile(
      `任务清单-已选-${dateStamp()}.csv`,
      ['任务名称', '成果要求', '专业', '当前环节', '截止日期', '岗位责任'],
      rows,
    )
    notify.success(`已生成 ${chosen.length} 项任务的 CSV 清单。`)
  }

  const stagePath = `/projects/${projectId}/stages/${stageId}`
  const executionUrl = `${stagePath}/execution${searchParams.size ? `?${searchParams}` : ''}`

  const dropTargetFor = (task: Task): Task['state'] | undefined => {
    if (!project || !stage || project.status === '已关闭' || stage.status === '已关闭') return
    const designer = primaryFor(task, '设计主办', workflowAssignments)
    if (!designer?.isPrimary || designer.personId !== actorId) return
    if (task.state === '待开始' && roles.every((role) => primaryFor(task, role, workflowAssignments)?.confirmed)) {
      return '设计中'
    }
    if (task.state === '设计中') return '待校核'
  }

  const operateDrop = (event: DragEvent<HTMLElement>, targetState: Task['state']) => {
    event.preventDefault()
    setBoardDrag(null)
    const taskId = event.dataTransfer.getData(boardDragType)
    const task = tasks.find((item) => item.id === taskId)
    if (!task || boardDrag?.taskId !== task.id || dropTargetFor(task) !== targetState) return
    try {
      if (targetState === '设计中') {
        run.startDesign(task.id, actorId)
        notify.success('任务已进入设计中。')
      } else {
        navigate(`${stagePath}/tasks/${task.id}`, { state: { from: executionUrl, boardSubmit: true } })
        notify.info('填写说明并添加成果文件后，即可提交校核。')
      }
    } catch (cause) {
      notify.error(messageOf(cause, '状态未变更，请在任务详情办理。'))
    }
  }

  return {
    projectId,
    stageId,
    project,
    stage,
    people,
    disciplines,
    actorId,
    workflowAssignments,
    view,
    filter,
    search,
    sort,
    page,
    pageSize,
    preview,
    previewTask,
    boardDrag,
    setBoardDrag,
    tasks,
    filtered,
    visibleTasks,
    selectedIds,
    setSelectedIds,
    savedParams,
    stagePath,
    executionUrl,
    updateTaskParams,
    applySavedTaskView,
    exportSelectedTasks,
    dropTargetFor,
    operateDrop,
  }
}
