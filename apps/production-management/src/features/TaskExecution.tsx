import { PageTransitionShared } from '@swhi/system-ui/ui/page-transition'
import { AnimatePresence } from '@swhi/system-ui/motion'
import { useRecordPreview } from '@swhi/system-ui/lib/use-record-preview'
import { useScrollRestoration } from '@swhi/system-ui/lib/use-scroll-restoration'
import {
  AppPage,
  Button,
  Checkbox,
  ContentSurface,
  ControlSizeProvider,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  FileInput,
  Input,
  Label,
  PageHeader,
  PageToolbar,
  Panel,
  RecordDrawer,
  ScrollArea,
  ScrollableTabsContent,
  SearchInput,
  SegmentedControl,
  SelectControl,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsList,
  TabsTrigger,
  Textarea,
  ToneBadge,
  ToolbarGroup,
  cn,
  messageOf,
  notify,
} from '@swhi/system-ui'
import {
  BackLink,
  Empty,
  FilterPanel,
  FormField,
  KeyValue,
  MetricCard,
  Pager,
  RecordMotionItem,
  RecordTableRow,
  SectionHeading,
  Status,
  TableViewport,
  TaskProgress,
  onTableViewportKeyDown,
  useConfirm,
} from '@swhi/system-ui/patterns'
import { useDeferredValue, useEffect, useMemo, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowRight,
  CalendarClock,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  FileDown,
  FileText,
  History,
  List,
  ListFilter,
  Paperclip,
  ShieldCheck,
  SlidersHorizontal,
  Table2,
  TriangleAlert,
  UserRound,
  Workflow,
} from '@swhi/system-ui/icons'
import { getTaskPhaseSchedules } from '@/mocks/services/v12-deliverables'
import {
  PhaseScheduleDialog,
  TimeAdjustmentDialog,
  TimeAdjustmentSuggestionsPanel,
} from './task-execution/TaskPhasedGanttExtensions'
import { useShallow } from 'zustand/react/shallow'
import { SavedViews } from '@/components/SavedViews'
import { useProduction } from '@/stores/production'
import { useWorkflow } from '@/stores/workflow'
import type { Role, Task, TaskReviewOpinion } from '@/types/domain'
import { dateText, exportCsvFile, isLeafTask, isOverdue, overdueText } from '@/app/utils'

type ViewMode = 'list' | 'board' | 'timeline'
const workflowPhases: { label: string; states: Task['state'][] }[] = [
  { label: '设计', states: ['待开始', '设计中'] },
  { label: '校核', states: ['待校核', '校核中', '校核修改中'] },
  { label: '审查', states: ['待审查', '审查中', '审查修改中'] },
  { label: '完成', states: ['已完成'] },
]
const workflowStates = workflowPhases.flatMap((phase) => phase.states)
const boardDragType = 'text/task-id'
const timelineFallbackDate = new Date().toISOString().slice(0, 10)
const taskPageSizes = [20, 50, 100]
const emptyTaskAssignments: NonNullable<ReturnType<typeof useWorkflow.getState>['data']>['assignments'] = []

function dateStamp() {
  return new Date().toISOString().slice(0, 10)
}
const roles: Role[] = ['设计主办', '校核主办', '审查主办']
const roleTitle: Record<Role, string> = { 设总: '设总', 专业负责人: '专业负责人', 设计主办: '设计', 校核主办: '校核', 审查主办: '审查' }
const bytes = (size: number) => size < 1024 * 1024 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`

function useExecutionContext() {
  const { projectId, stageId, taskId } = useParams()
  const project = useProduction((state) => state.data?.projects.find((item) => item.id === projectId))
  const stage = useProduction((state) => state.data?.stages.find((item) => item.id === stageId && item.projectId === projectId))
  const people = useProduction((state) => state.data?.people ?? [])
  const disciplines = useProduction((state) => state.data?.disciplines ?? [])
  const actorId = useProduction((state) => state.actorId)
  const workflow = useWorkflow((state) => state.data)
  const task = workflow?.tasks.find((item) =>
    item.id === taskId && item.stageId === stageId && (!item.projectId || item.projectId === projectId),
  )
  return { projectId: projectId ?? '', stageId: stageId ?? '', project, stage, task, people, disciplines, actorId, workflow }
}

function primaryFor(task: Task, role: Role, assignments: NonNullable<ReturnType<typeof useWorkflow.getState>['data']>['assignments']) {
  const roleAssignments = assignments.filter((item) => item.taskId === task.id && item.role === role)
  return roleAssignments.find((item) => item.isPrimary)
    ?? (roleAssignments.length > 0 && roleAssignments.every((item) => item.isPrimary === undefined) ? roleAssignments[0] : undefined)
}

function nextAction(task: Task, actorId: string, assignments: NonNullable<ReturnType<typeof useWorkflow.getState>['data']>['assignments']) {
  const own = assignments.filter((item) => item.taskId === task.id && item.personId === actorId)
  if (task.state === '待开始' && own.some((item) => !item.confirmed)) return '确认任务安排'
  if (task.state === '待开始' && primaryFor(task, '设计主办', assignments)?.personId === actorId) return '开始设计'
  if (task.state === '设计中' && own.some((item) => item.role === '设计主办')) return '编制成果'
  if (task.state === '待校核' && primaryFor(task, '校核主办', assignments)?.personId === actorId) return '开始校核'
  if (task.state === '校核中' && own.some((item) => item.role === '校核主办')) return '填写校核意见'
  if (task.state === '校核修改中' && primaryFor(task, '设计主办', assignments)?.personId === actorId) return '回复意见并提交'
  if (task.state === '待审查' && primaryFor(task, '审查主办', assignments)?.personId === actorId) return '开始审查'
  if (task.state === '审查中' && own.some((item) => item.role === '审查主办')) return '形成审查结论'
  if (task.state === '审查修改中' && primaryFor(task, '设计主办', assignments)?.personId === actorId) return '回复意见并复审'
  return task.state === '已完成' ? '质量已通过' : '查看办理记录'
}

function taskParticipants(task: Task, assignments: NonNullable<ReturnType<typeof useWorkflow.getState>['data']>['assignments'], people: Array<{ id: string; name: string }>) {
  return roles.map((role) => {
    const assignment = assignments.find((item) => item.taskId === task.id && item.role === role && item.isPrimary)
    return { role, name: people.find((person) => person.id === assignment?.personId)?.name ?? '待任命', confirmed: assignment?.confirmed ?? false }
  })
}

function localFiles(event: ChangeEvent<HTMLInputElement>) {
  return Array.from(event.target.files ?? []).map((file) => ({ filename: file.name, size: file.size, changeNote: '' }))
}

export function TaskExecution() {
  const { projectId, stageId, project, stage, people, disciplines, actorId, workflow } = useExecutionContext()
  const refreshWorkflow = useWorkflow((state) => state.load)
  const productionTasks = useProduction((state) => state.data?.tasks ?? [])
  const productionAssignments = useProduction((state) => state.data?.assignments ?? [])
  const workflowTasks = workflow?.tasks ?? []
  const workflowAssignments = workflow?.assignments ?? emptyTaskAssignments
  const taskById = new Map(workflowTasks.map((task) => [task.id, task]))
  const assignmentById = new Map(workflowAssignments.map((assignment) => [assignment.id, assignment]))
  const workflowSnapshotIsStale = !workflow || productionTasks.length !== workflowTasks.length ||
    productionTasks.some((task) => {
      const current = taskById.get(task.id)
      return !current || current.state !== task.state || current.dispatchState !== task.dispatchState || current.updatedAt !== task.updatedAt
    }) || productionAssignments.length !== workflowAssignments.length ||
    productionAssignments.some((assignment) => {
      const current = assignmentById.get(assignment.id)
      return !current || current.personId !== assignment.personId || current.confirmed !== assignment.confirmed || current.plannedDays !== assignment.plannedDays || current.plannedStart !== assignment.plannedStart || current.plannedEnd !== assignment.plannedEnd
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
  const sort = searchParams.get('sort') === 'title' ? 'title' : searchParams.get('sort') === 'updated' ? 'updated' : 'deadline'
  const page = Math.max(1, Math.trunc(Number(searchParams.get('page')) || 1))
  const pageSize = taskPageSizes.includes(Number(searchParams.get('pageSize'))) ? Number(searchParams.get('pageSize')) : 20
  const preview = useRecordPreview()
  const [boardDrag, setBoardDrag] = useState<{ taskId: string; target: Task['state']; over: boolean } | null>(null)
  const [selection, setSelection] = useState<{ key: string; ids: string[] }>({ key: '', ids: [] })
  const run = useWorkflow(useShallow((state) => ({
    startDesign: state.startDesign,
  })))
  const navigate = useNavigate()
  const tasks = useMemo(() => {
    const allTasks = workflow?.tasks ?? []
    return allTasks.filter((task) => task.projectId === projectId && task.stageId === stageId && task.dispatchState === '已派工' && isLeafTask(task, allTasks))
  }, [workflow?.tasks, projectId, stageId])
  const filtered = useMemo(() => tasks.filter((task) => {
    const assigned = workflowAssignments.some((item) => item.taskId === task.id && item.personId === actorId)
    const searchMatch = !deferredSearch || `${task.title} ${task.deliverable}`.toLocaleLowerCase().includes(deferredSearch.toLocaleLowerCase())
    return searchMatch && (filter === 'all' || (filter === 'mine' && assigned) || task.state === filter)
  }).sort((a, b) => {
    const order = sort === 'title'
      ? a.title.localeCompare(b.title, 'zh-CN')
      : sort === 'updated'
        ? b.updatedAt.localeCompare(a.updatedAt)
        : (a.deadline || '9999-12-31').localeCompare(b.deadline || '9999-12-31')
    return order || a.id.localeCompare(b.id)
  }), [actorId, deferredSearch, filter, sort, tasks, workflowAssignments])
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const visibleTasks = filtered.slice((page - 1) * pageSize, page * pageSize)
  const previewTask = view === 'list' ? undefined : visibleTasks.find((task) => task.id === preview.record.id)
  const queryKey = searchParams.toString()
  const selectedIds = selection.key === queryKey ? selection.ids : []
  const scrollViewportId = view === 'board' ? 'task-board-viewport' : view === 'timeline' ? 'task-timeline-viewport' : 'task-list-viewport'
  useScrollRestoration(scrollViewportId, `task-execution-scroll:${queryKey}`, `${view}:${visibleTasks.length}`)
  useScrollRestoration('task-board-lanes-viewport', `task-board-lanes-scroll:${queryKey}`, `${view}:${visibleTasks.length}`, 'horizontal')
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
      const fallback = key === 'view' ? 'list' : key === 'filter' ? 'all' : key === 'sort' ? 'deadline' : key === 'page' ? '1' : key === 'pageSize' ? '20' : ''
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
    const selection = visibleTasks.filter((task) => selectedIds.includes(task.id))
    if (!selection.length) return
    const rows = selection.map((task) => {
      const discipline = disciplines.find((item) => item.id === task.disciplineId)?.name ?? task.disciplineId
      const participants = taskParticipants(task, workflowAssignments, people).map((item) => `${roleTitle[item.role]}：${item.name}`).join('；')
      return [
        task.title.replace(/[\r\n]+/g, ' '),
        task.deliverable.replace(/[\r\n]+/g, ' '),
        discipline,
        task.state,
        task.deadline,
        participants,
      ]
    })
    exportCsvFile(`任务清单-已选-${dateStamp()}.csv`, ['任务名称', '成果要求', '专业', '当前环节', '截止日期', '岗位责任'], rows)
    notify.success(`已生成 ${selection.length} 项任务的 CSV 清单。`)
  }

  const selectedVisibleCount = visibleTasks.filter((task) => selectedIds.includes(task.id)).length
  const allVisibleSelected = visibleTasks.length > 0 && selectedVisibleCount === visibleTasks.length
  const someVisibleSelected = selectedVisibleCount > 0 && !allVisibleSelected
  const taskSortOptions = [
    { value: 'deadline', label: '截止日期' },
    { value: 'updated', label: '最近更新' },
    { value: 'title', label: '任务名称 A–Z' },
  ]
  const stagePath = `/projects/${projectId}/stages/${stageId}`
  if (!project || !stage) {
    return (
      <AppPage layout="viewport">
        <Empty
          fill
          title="项目或阶段不存在"
          detail="请从项目列表重新打开任务办理。"
          action={<Button asChild><Link to="/projects">返回全部项目</Link></Button>}
        />
      </AppPage>
    )
  }
  const executionUrl = `${stagePath}/execution${searchParams.size ? `?${searchParams}` : ''}`
  const dropTargetFor = (task: Task): Task['state'] | undefined => {
    if (project.status === '已关闭' || stage.status === '已关闭') return
    const designer = primaryFor(task, '设计主办', workflowAssignments)
    if (!designer?.isPrimary || designer.personId !== actorId) return
    if (task.state === '待开始' && roles.every((role) => primaryFor(task, role, workflowAssignments)?.confirmed)) return '设计中'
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
  return (
    <AppPage layout="viewport">
      <PageHeader
        title="任务办理"
      />

      <section className="grid shrink-0 grid-cols-3 gap-2 sm:gap-3" aria-label="任务办理概况">
        <MetricCard compact label="已派工叶任务" value={tasks.length} icon={Workflow} tone="brand" />
        <MetricCard compact
          label="质量通过"
          value={tasks.filter((task) => task.state === '已完成').length}
          icon={ShieldCheck}
          tone="success"
        />
        <MetricCard compact
          label="待整改"
          value={tasks.filter((task) => task.state.includes('修改')).length}
          icon={TriangleAlert}
          tone="warning"
        />
      </section>
      <p className="flex shrink-0 items-center gap-2 px-0.5 text-supporting text-muted-foreground">
        <ShieldCheck size={15} className="shrink-0" aria-hidden="true" />
        <span>任务质量通过与成果签署、正式交付和归档分开记录。</span>
      </p>

      <ContentSurface variant="card">
        <PageToolbar
          variant="attached"
          collapseBelow={800}
          aria-label="任务筛选与视图"
          search={
            <SearchInput
              id="task-search"
              aria-label="搜索任务"
              shortcut="/"
              placeholder="任务或成果"
              value={search}
              onChange={(value) => updateTaskParams({ search: value })}
            />
          }
          filters={({ isCompact }) => (
            <ToolbarGroup>
              {!isCompact ? (
                <SelectControl
                  label="任务筛选"
                  value={filter}
                  onChange={(value) => updateTaskParams({ filter: value })}
                  options={[
                    { value: 'all', label: '全部任务' },
                    { value: 'mine', label: '与我相关' },
                    ...workflowStates.map((state) => ({ value: state, label: state })),
                  ]}
                  width="compact"
                />
              ) : null}
              <Dialog>
                <DialogTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    className="relative shrink-0"
                    aria-label={filter !== 'all' ? '更多筛选，已启用 1 项' : '更多筛选'}
                  >
                    <ListFilter size={16} aria-hidden="true" />
                    {isCompact ? '筛选' : '更多筛选'}
                    {filter !== 'all' && (
                      <span
                        className="app-view grid size-5 place-items-center rounded-full bg-primary text-caption text-primary-foreground"
                        aria-hidden="true"
                      >
                        1
                      </span>
                    )}
                  </Button>
                </DialogTrigger>
                <ControlSizeProvider value="default">
                  <DialogContent
                    className="sm:max-w-xl"
                    footer={
                      <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => updateTaskParams({ filter: 'all' })}>
                          清除筛选
                        </Button>
                        <DialogClose asChild>
                          <Button type="button">完成</Button>
                        </DialogClose>
                      </DialogFooter>
                    }
                  >
                    <DialogHeader>
                      <DialogTitle>更多筛选</DialogTitle>
                      <DialogDescription className="sr-only">
                        调整筛选、排序和已保存视图，结果会随选择更新。
                      </DialogDescription>
                    </DialogHeader>
                    <FilterPanel>
                      {isCompact ? (
                        <FormField label="任务状态">
                          <SelectControl
                            label="任务筛选"
                            value={filter}
                            onChange={(value) => updateTaskParams({ filter: value })}
                            options={[
                              { value: 'all', label: '全部任务' },
                              { value: 'mine', label: '与我相关' },
                              ...workflowStates.map((state) => ({ value: state, label: state })),
                            ]}
                            width="full"
                          />
                        </FormField>
                      ) : null}
                      <FormField label="任务排序">
                        <SelectControl
                          label="任务排序"
                          value={sort}
                          onChange={(value) => updateTaskParams({ sort: value })}
                          options={taskSortOptions}
                          width="full"
                        />
                      </FormField>
                    </FilterPanel>
                    <div className="space-y-3 border-t border-border pt-4">
                      <SavedViews
                        storageKey={`swhi:saved-task-views:${actorId}:${projectId}:${stageId}`}
                        label="已保存的任务视图"
                        current={savedParams}
                        onApply={applySavedTaskView}
                      />
                    </div>
                  </DialogContent>
                </ControlSizeProvider>
              </Dialog>
            </ToolbarGroup>
          )}
          end={
            <SegmentedControl
              ariaLabel="任务视图"
              value={view}
              onValueChange={(nextView) => updateTaskParams({ view: nextView })}
              options={[
                { value: 'list', label: '列表', icon: <List size={14} aria-hidden="true" /> },
                { value: 'board', label: '看板', icon: <Table2 size={14} aria-hidden="true" /> },
                { value: 'timeline', label: '甘特', icon: <CalendarDays size={14} aria-hidden="true" /> },
              ]}
            />
          }
        />

        {view === 'list' && selectedIds.length > 0 && (
          <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-muted/40 px-4 py-2" aria-live="polite">
            <strong className="text-control font-semibold text-foreground">{selectedIds.length} 项已选</strong>
            <Button size="xs" type="button" onClick={exportSelectedTasks}>
              <FileDown size={14} />
              导出已选任务
            </Button>
            <Button variant="ghost" size="xs" className="text-muted-foreground" type="button" onClick={() => setSelectedIds([])}>
              清除选择
            </Button>
          </div>
        )}
          <div key={view} data-task-view={view} className="app-view flex min-h-0 flex-1 flex-col">
            {view === 'list' && (
              visibleTasks.length ? (
                <TableViewport id="task-list-viewport" className="flex-1 rounded-none border-0" aria-label="当前项目阶段可办理任务">
                  <Table containerProps={null} className="w-full">
                    <TableCaption className="sr-only">当前项目阶段可办理任务；支持选择本页任务并导出</TableCaption>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead scope="col" className="w-10 pl-4">
                          <Checkbox
                            aria-label="选择本页全部任务"
                            checked={allVisibleSelected ? true : someVisibleSelected ? 'indeterminate' : false}
                            onCheckedChange={(value) => setSelectedIds(value === true ? visibleTasks.map((task) => task.id) : [])}
                          />
                        </TableHead>
                        <TableHead scope="col">任务 / 成果</TableHead>
                        <TableHead scope="col" className="hidden lg:table-cell">专业</TableHead>
                        <TableHead scope="col" className="hidden xl:table-cell">设计 / 校核 / 审查</TableHead>
                        <TableHead scope="col">当前环节</TableHead>
                        <TableHead scope="col" className="hidden sm:table-cell">期限</TableHead>
                        <TableHead scope="col" className="hidden pr-4 md:table-cell">本人下一步</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {visibleTasks.map((task) => {
                        const actors = taskParticipants(task, workflowAssignments, people)
                        const href = `${stagePath}/tasks/${task.id}`
                        return (
                          <RecordTableRow key={task.id} data-state={selectedIds.includes(task.id) ? 'selected' : undefined}>
                            <TableCell className="pl-4">
                              <Checkbox
                                aria-label={`选择任务：${task.title}`}
                                checked={selectedIds.includes(task.id)}
                                onCheckedChange={(value) => setSelectedIds((current) =>
                                  value === true
                                    ? current.includes(task.id)
                                      ? current
                                      : [...current, task.id]
                                    : current.filter((id) => id !== task.id),
                                )}
                              />
                            </TableCell>
                            <TableCell>
                              <Link data-row-action
                                className="text-control font-medium text-foreground transition-colors hover:text-primary"
                                to={href}
                                state={{ from: executionUrl }}
                              >
                                <PageTransitionShared name={`task-title-${task.id}-${view}`}>{task.title}</PageTransitionShared>
                              </Link>
                              <span className="mt-0.5 block text-supporting text-muted-foreground">{task.deliverable}</span>
                              <span className="mt-0.5 block text-supporting tabular text-muted-foreground sm:hidden">期限 {dateText(task.deadline)}</span>
                            </TableCell>
                            <TableCell className="hidden text-control lg:table-cell">
                              {disciplines.find((item) => item.id === task.disciplineId)?.name ?? task.disciplineId}
                            </TableCell>
                            <TableCell className="hidden xl:table-cell">
                              <div className="flex flex-wrap gap-x-2 gap-y-1 text-supporting text-muted-foreground">
                                {actors.map((item) => (
                                  <span key={item.role} className="inline-flex items-center gap-1">
                                    <b className="font-medium text-foreground">{roleTitle[item.role]}</b>
                                    {item.name}
                                    {!item.confirmed && <i className="not-italic text-warning">待确认</i>}
                                  </span>
                                ))}
                              </div>
                            </TableCell>
                            <TableCell>
                              <Status value={task.state} />
                            </TableCell>
                            <TableCell className="hidden text-control sm:table-cell">
                              {dateText(task.deadline)}
                              <span className="mt-0.5 block text-supporting text-muted-foreground">
                                {task.plannedStart && task.plannedEnd ? `${dateText(task.plannedStart)} – ${dateText(task.plannedEnd)}` : '计划时间待补充'}
                              </span>
                            </TableCell>
                            <TableCell className="hidden pr-4 md:table-cell">
                              <span className="inline-flex rounded-md bg-muted px-1.5 py-0.5 text-supporting font-medium text-muted-foreground">
                                {nextAction(task, actorId, workflowAssignments)}
                              </span>
                            </TableCell>
                          </RecordTableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </TableViewport>
              ) : (
                <ScrollArea className="min-h-0 flex-1" contentClassName="p-4">
                  <Empty fill title="没有符合条件的已派工任务" detail="调整筛选条件，或先在任务分解与派工中完成专业派工。" />
                </ScrollArea>
              )
            )}

            {view === 'board' && (
              <ScrollArea className="flex-1" contentClassName="p-4" viewportProps={{ id: 'task-board-viewport' }}>
                <div className="mb-3 flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2.5">
                  <ol className="flex flex-wrap items-center gap-x-3 gap-y-1 text-supporting" aria-label="任务流转阶段">
                    {workflowPhases.map((phase, index) => (
                      <li key={phase.label} className="inline-flex items-center gap-1.5">
                        <strong className="font-semibold text-foreground">{phase.label}</strong>
                        <span className="text-muted-foreground">{phase.states.length} 个状态</span>
                        {index < workflowPhases.length - 1 ? (
                          <ArrowRight size={12} className="text-muted-foreground/60" aria-hidden="true" />
                        ) : null}
                      </li>
                    ))}
                  </ol>
                  <p id="task-board-overview-caption" className="max-w-2xl text-supporting leading-relaxed text-muted-foreground">
                    看板按设计、校核、审查到完成排列；列内数字统计全部筛选结果。左右滚动可查看全部 {workflowStates.length} 个状态。打开任务可办理当前环节，设计主办也可拖动可办理的设计任务。
                  </p>
                </div>
                {filtered.length === 0 ? (
                  <Empty
                    title="当前筛选下没有已派工任务"
                    detail={search || filter !== 'all' ? '清除搜索或环节筛选后重试。' : '完成专业派工后，任务会按设计、校核与审查流程出现在这里。'}
                    action={
                      search || filter !== 'all' ? (
                        <Button variant="outline" size="sm" type="button" onClick={() => updateTaskParams({ search: '', filter: 'all' })}>
                          清除筛选
                        </Button>
                      ) : undefined
                    }
                  />
                ) : (
                  <ScrollArea axis="horizontal" viewportProps={{ id: 'task-board-lanes-viewport', role: 'region', tabIndex: 0, 'aria-label': '任务状态看板', 'aria-describedby': 'task-board-overview-caption', onKeyDown: onTableViewportKeyDown }}>
                    <div className="flex gap-3 pb-1">
                      {workflowStates.map((state) => {
                        const lane = visibleTasks.filter((task) => task.state === state)
                        const totalInLane = filtered.filter((task) => task.state === state).length
                        return (
                          <section
                            key={state}
                            className={cn(
                              'relative flex min-h-[280px] w-[220px] shrink-0 flex-col gap-2 rounded-lg border border-border bg-muted/30 p-2',
                              state === '已完成' && 'bg-muted/20',
                              'transition-colors duration-(--motion-feedback)',
                              boardDrag?.target === state && 'border-primary/40 bg-accent/40',
                              boardDrag?.target === state && boardDrag.over && 'border-primary bg-accent',
                            )}
                            aria-label={`${state} 任务列`}
                            onDragOver={(event) => {
                              if (boardDrag?.target !== state) return
                              event.preventDefault()
                              event.dataTransfer.dropEffect = 'move'
                              if (!boardDrag.over) setBoardDrag({ ...boardDrag, over: true })
                            }}
                            onDragLeave={(event) => {
                              if (boardDrag?.target !== state || !boardDrag.over) return
                              if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return
                              setBoardDrag({ ...boardDrag, over: false })
                            }}
                            onDrop={(event) => {
                              if (boardDrag?.target === state) operateDrop(event, state)
                            }}
                          >
                            <header className="flex items-center justify-between gap-2 px-1 py-1">
                              <span className="text-supporting font-semibold text-foreground">{state}</span>
                              <ToneBadge tone={state === '已完成' ? 'success' : state.includes('修改') ? 'warning' : 'neutral'}>
                                {totalInLane}
                              </ToneBadge>
                            </header>
                            <AnimatePresence initial={false} mode="popLayout">
                              {lane.map((task) => {
                                const target = dropTargetFor(task)
                                return (
                                  <RecordMotionItem
                                    key={task.id}
                                    animateLayout={visibleTasks.length <= 50}
                                    className="rounded-lg border border-border bg-card shadow-soft transition-colors hover:bg-surface-secondary/45"
                                  >
                                    <Link
                                      className={cn(
                                        'block rounded-t-lg p-2.5 pb-1.5 app-press hover:bg-accent/40',
                                        target && 'cursor-grab active:cursor-grabbing',
                                        boardDrag?.taskId === task.id && 'opacity-60',
                                      )}
                                      draggable={Boolean(target)}
                                      onDragStart={(event) => {
                                        if (!target) return
                                        event.dataTransfer.setData(boardDragType, task.id)
                                        event.dataTransfer.effectAllowed = 'move'
                                        setBoardDrag({ taskId: task.id, target, over: false })
                                      }}
                                      onDragEnd={() => setBoardDrag(null)}
                                      to={`${stagePath}/tasks/${task.id}`}
                                      state={{ from: executionUrl }}
                                    >
                                      <span className="block truncate text-supporting font-medium text-muted-foreground">
                                        {disciplines.find((item) => item.id === task.disciplineId)?.name ?? task.disciplineId} · {task.priority ?? '普通'}
                                      </span>
                                      <strong className="mt-1 block text-control font-semibold leading-snug text-foreground"><PageTransitionShared name={`task-title-${task.id}-${view}`}>{task.title}</PageTransitionShared></strong>
                                      <small className="mt-1 block text-supporting leading-snug text-muted-foreground">
                                        {nextAction(task, actorId, workflowAssignments)}
                                      </small>
                                      <em className="mt-1.5 flex items-center gap-1 text-supporting not-italic text-muted-foreground">
                                        <CalendarDays size={12} aria-hidden="true" />
                                        {dateText(task.deadline)}
                                      </em>
                                    </Link>
                                    <div className="flex justify-end px-1.5 pb-1.5">
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="xs"
                                        className="text-muted-foreground"
                                        aria-haspopup="dialog"
                                        aria-label={`快览任务：${task.title}`}
                                        onClick={(event) => preview.openPreview(task.id, event.currentTarget)}
                                      >
                                        快览
                                      </Button>
                                    </div>
                                  </RecordMotionItem>
                                )
                              })}
                            </AnimatePresence>
                          </section>
                        )
                      })}
                    </div>
                  </ScrollArea>
                )}
              </ScrollArea>
            )}

            {view === 'timeline' && (
              <ScrollArea className="flex-1" contentClassName="space-y-4 p-4" viewportProps={{ id: 'task-timeline-viewport', role: 'region', tabIndex: 0, 'aria-label': '任务甘特', onKeyDown: onTableViewportKeyDown }}>
                <TaskTimeline
                  projectId={projectId}
                  stageId={stageId}
                  actorId={actorId}
                  tasks={visibleTasks}
                  onOpen={preview.openPreview}
                />
              </ScrollArea>
            )}
          </div>

        <Pager
          page={page}
          size={pageSize}
          total={filtered.length}
          onPage={(nextPage) => updateTaskParams({ page: nextPage }, false)}
          onSize={(nextSize) => updateTaskParams({ pageSize: nextSize })}
        />
      </ContentSurface>

      <p className="flex shrink-0 items-start gap-1.5 text-supporting leading-relaxed text-muted-foreground">
        <History size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
        视图仅用于定位任务；文件提交、校审结论和状态推进都在统一详情中完成。看板与甘特按当前页显示，共 {filtered.length} 项符合条件。
      </p>
      {previewTask && (
        <RecordDrawer
          open={preview.record.open}
          onClose={preview.closePreview}
          triggerRef={preview.triggerRef}
          title={previewTask.title}
          description={`任务快览 · ${disciplines.find((item) => item.id === previewTask.disciplineId)?.name ?? previewTask.disciplineId}`}
          action={
            <Button asChild className="w-full">
              <Link to={`${stagePath}/tasks/${previewTask.id}`} state={{ from: executionUrl }}>
                打开任务详情
              </Link>
            </Button>
          }
        >
          <Status value={previewTask.state} />
          <dl className="mt-4 grid gap-4">
            <KeyValue label="办理人员">
              <ul className="space-y-1">
                {taskParticipants(previewTask, workflowAssignments, people).map(({ role, name }) => (
                  <li key={role}>{roleTitle[role]} · {name}</li>
                ))}
              </ul>
            </KeyValue>
            <KeyValue label="截止日期">{dateText(previewTask.deadline)}</KeyValue>
            <KeyValue label="我的下一步">{nextAction(previewTask, actorId, workflowAssignments)}</KeyValue>
          </dl>
        </RecordDrawer>
      )}
    </AppPage>
  )
}

function TaskTimeline({
  projectId,
  stageId,
  actorId,
  tasks,
  onOpen,
}: {
  projectId: string
  stageId: string
  actorId: string
  tasks: Task[]
  onOpen: (taskId: string, trigger: HTMLButtonElement) => void
}) {
  const [expandedTaskIds, setExpandedTaskIds] = useState<string[]>([])
  const [phaseTarget, setPhaseTarget] = useState<Task | null>(null)
  const [adjustTarget, setAdjustTarget] = useState<Task | null>(null)
  const [rev, setRev] = useState(0)
  void rev

  if (!tasks.length) return <Empty title="当前没有任务" detail="已派工任务会在这里按同一任务数据展示计划日期。" />
  const assignments = useWorkflow.getState().data?.assignments ?? []
  const people = useProduction.getState().data?.people ?? []
  const peopleById = new Map(people.map((p) => [p.id, p.name]))

  const dates = tasks
    .flatMap((task) => [
      task.plannedStart,
      task.plannedEnd,
      task.deadline ? task.deadline.slice(0, 10) : undefined,
      ...(task.phaseSchedules ?? []).flatMap((s) => [s.plannedStart, s.plannedEnd, s.actualStart, s.actualEnd]),
    ])
    .filter((value): value is string => Boolean(value))
    .sort()
  const min = dates[0] ?? timelineFallbackDate
  const max = dates[dates.length - 1] ?? min
  const rangeStart = new Date(`${min}T00:00:00Z`).getTime()
  const rangeEnd = Math.max(rangeStart + 86400000, new Date(`${max}T00:00:00Z`).getTime())
  const days = Math.max(1, Math.round((rangeEnd - rangeStart) / 86400000))

  const toggleExpand = (taskId: string) => {
    setExpandedTaskIds((prev) => (prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId]))
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-supporting text-muted-foreground">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-medium text-foreground">任务 / 设计·校核·审查分阶段甘特</span>
          <span className="inline-flex items-center gap-1"><i className="inline-block size-2.5 rounded-sm bg-info/70" />进行中/计划</span>
          <span className="inline-flex items-center gap-1"><i className="inline-block size-2.5 rounded-sm bg-warning/70" />退回修改/延期</span>
          <span className="inline-flex items-center gap-1"><i className="inline-block size-2.5 rounded-sm bg-success/70" />已完成</span>
        </div>
        <div className="flex items-center gap-3 tabular">
          <span>{dateText(min)}</span>
          <span>—</span>
          <span>{dateText(max)}</span>
        </div>
      </div>
      <div className="space-y-2">
        {tasks.map((task) => {
          const start = new Date(`${task.plannedStart ?? min}T00:00:00Z`).getTime()
          const end = new Date(`${task.plannedEnd ?? task.deadline.slice(0, 10)}T00:00:00Z`).getTime()
          const left = Math.max(0, ((start - rangeStart) / (rangeEnd - rangeStart)) * 100)
          const width = Math.max(4, ((Math.max(start + 86400000, end) - start) / (rangeEnd - rangeStart)) * 100)
          const expanded = expandedTaskIds.includes(task.id)
          const phases = getTaskPhaseSchedules(task, assignments)
          const unconfiguredCount = phases.filter((p) => !p.plannedStart || !p.plannedEnd).length
          return (
            <div key={task.id} className="rounded-xl border border-border bg-card">
              <div className="grid gap-2 p-2.5 sm:grid-cols-[minmax(0,260px)_minmax(0,1fr)_auto] sm:items-center">
                <div className="flex min-w-0 items-start gap-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    className="mt-0.5 shrink-0 text-muted-foreground"
                    aria-label={expanded ? `收起 ${task.title} 分环节计划` : `展开 ${task.title} 分环节计划`}
                    aria-expanded={expanded}
                    onClick={() => toggleExpand(task.id)}
                  >
                    {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  </Button>
                  <button
                    type="button"
                    data-ui-surface="custom-trigger"
                    className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
                    aria-haspopup="dialog"
                    aria-label={`快览任务：${task.title}`}
                    onClick={(event) => onOpen(task.id, event.currentTarget)}
                  >
                    <strong className="block truncate text-control font-semibold text-foreground hover:text-primary">{task.title}</strong>
                    <small className="mt-0.5 block truncate text-supporting text-muted-foreground">
                      {taskParticipants(task, assignments, people).map((item) => `${roleTitle[item.role]} ${item.name}`).join(' · ')}
                    </small>
                  </button>
                </div>
                <span className="relative block h-6 overflow-hidden rounded-md border border-border bg-muted/50">
                  <i
                    className={cn(
                      'absolute inset-y-0 rounded-sm',
                      task.state === '已完成' ? 'bg-success/70' : task.state.includes('修改') ? 'bg-warning/70' : 'bg-info/70',
                    )}
                    style={{ left: `${left}%`, width: `${Math.min(width, 100 - left)}%` }}
                  />
                  <b className="absolute right-1.5 top-1/2 -translate-y-1/2 text-supporting font-medium text-foreground">
                    {task.state}{isOverdue(task) ? ' · 逾期' : ''}
                  </b>
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    className="gap-1 text-muted-foreground"
                    onClick={() => setPhaseTarget(task)}
                  >
                    <SlidersHorizontal size={12} />
                    分环节{unconfiguredCount === phases.length ? '（待配置）' : ''}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    className="gap-1"
                    onClick={() => setAdjustTarget(task)}
                  >
                    <CalendarClock size={12} />
                    调整建议
                  </Button>
                </div>
              </div>

              {expanded && (
                <div className="space-y-1.5 border-t border-border/80 bg-muted/20 px-3 py-2.5">
                  {phases.map((phase) => {
                    const hasRange = Boolean(phase.plannedStart && phase.plannedEnd)
                    const pStart = hasRange ? new Date(`${phase.plannedStart}T00:00:00Z`).getTime() : rangeStart
                    const pEnd = hasRange ? new Date(`${phase.plannedEnd}T00:00:00Z`).getTime() : rangeStart
                    const pLeft = hasRange ? Math.max(0, ((pStart - rangeStart) / (rangeEnd - rangeStart)) * 100) : 0
                    const pWidth = hasRange ? Math.max(4, ((Math.max(pStart + 86400000, pEnd) - pStart) / (rangeEnd - rangeStart)) * 100) : 0
                    return (
                      <div key={phase.phase} className="grid gap-2 text-supporting sm:grid-cols-[minmax(0,260px)_minmax(0,1fr)_auto] sm:items-center">
                        <div className="flex items-center gap-2 pl-6">
                          <span className="font-medium text-foreground">{phase.phase}</span>
                          <span className="text-muted-foreground">{phase.ownerId ? (peopleById.get(phase.ownerId) ?? phase.ownerId) : '待指定'}</span>
                          <Status value={phase.status} />
                        </div>
                        {hasRange ? (
                          <span className="relative block h-5 overflow-hidden rounded border border-border/70 bg-card">
                            <i
                              className={cn(
                                'absolute inset-y-0 rounded-xs',
                                phase.status === '已完成'
                                  ? 'bg-success/75'
                                  : phase.status === '退回修改'
                                    ? 'bg-warning/80'
                                    : 'bg-primary/65',
                              )}
                              style={{ left: `${pLeft}%`, width: `${Math.min(pWidth, 100 - pLeft)}%` }}
                            />
                            <span className="absolute right-1.5 top-1/2 -translate-y-1/2 tabular text-supporting text-foreground">
                              {phase.plannedStart} ~ {phase.plannedEnd}
                              {phase.actualStart ? `（实 ${phase.actualStart}）` : ''}
                            </span>
                          </span>
                        ) : (
                          <span className="rounded border border-dashed border-border px-2 py-0.5 text-supporting text-muted-foreground">
                            待配置分环节计划（不自动均分总工期）
                          </span>
                        )}
                        <Button type="button" variant="ghost" size="xs" onClick={() => setPhaseTarget(task)}>
                          配置
                        </Button>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>
      <TimeAdjustmentSuggestionsPanel
        projectId={projectId}
        stageId={stageId}
        tasks={tasks}
        people={people}
        actorId={actorId}
        onChanged={() => setRev((v) => v + 1)}
      />
      <PhaseScheduleDialog
        open={Boolean(phaseTarget)}
        onOpenChange={(open) => { if (!open) setPhaseTarget(null) }}
        task={phaseTarget}
        assignments={assignments}
        people={people}
        onSaved={() => setRev((v) => v + 1)}
      />
      <TimeAdjustmentDialog
        open={Boolean(adjustTarget)}
        onOpenChange={(open) => { if (!open) setAdjustTarget(null) }}
        projectId={projectId}
        stageId={stageId}
        task={adjustTarget}
        actorId={actorId}
        onSubmitted={() => setRev((v) => v + 1)}
      />
      <span className="sr-only">计划跨度 {days} 天</span>
    </div>
  )
}

export function TaskWorkflowDetail() {
  const { taskId = '' } = useParams()
  return <TaskWorkflowDetailInner key={taskId} />
}

function TaskWorkflowDetailInner() {
  const { projectId, stageId, task, project, stage, people, disciplines, actorId, workflow } = useExecutionContext()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const confirm = useConfirm()
  const requestedTabParam = searchParams.get('tab')
  const tab: 'overview' | 'files' | 'history' =
    requestedTabParam === 'files' || requestedTabParam === 'history' ? requestedTabParam : 'overview'
  function changeTab(next: 'overview' | 'files' | 'history') {
    setSearchParams((current) => {
      const params = new URLSearchParams(current)
      if (next === 'overview') params.delete('tab')
      else params.set('tab', next)
      return params
    }, { replace: true })
  }
  const [files, setFiles] = useState<Array<{ filename: string; size: number; changeNote: string }>>([])
  const [fileError, setFileError] = useState(false)
  const [draftFile, setDraftFile] = useState<{ filename: string; size: number; changeNote: string } | null>(null)
  const [summary, setSummary] = useState('')
  const [opinion, setOpinion] = useState({ severity: '一般' as const, location: '', content: '' })
  const [selectedDraftIds, setSelectedDraftIds] = useState<string[]>([])
  const [responseNotes, setResponseNotes] = useState<Record<string, string>>({})
  const [adjustOpen, setAdjustOpen] = useState(false)
  const [adjustRev, setAdjustRev] = useState(0)
  void adjustRev
  const actions = useWorkflow(useShallow((state) => ({
    confirmAssignment: state.confirmAssignment, startDesign: state.startDesign, addDraft: state.addDraft,
    submitDesign: state.submitDesign, startReview: state.startReview, saveOpinionDraft: state.saveOpinionDraft,
    finishCheck: state.finishCheck, respondToOpinion: state.respondToOpinion, finishReview: state.finishReview,
  })))
  useEffect(() => {
    if (location.state?.boardSubmit) document.getElementById('task-submit-summary')?.focus()
  }, [location.state])

  if (!project || !stage || !task) {
    return (
      <AppPage layout="viewport">
        <Empty
          fill
          title="任务不存在"
          detail="请返回项目任务办理列表重新选择。"
          action={
            <Button asChild variant="outline" size="sm">
              <Link to={`/projects/${projectId}/stages/${stageId}/execution`}>返回任务列表</Link>
            </Button>
          }
        />
      </AppPage>
    )
  }
  const assignments = workflow?.assignments.filter((item) => item.taskId === task.id) ?? []
  const next = nextAction(task, actorId, assignments)
  const nextIsActionable = !['质量已通过', '查看办理记录'].includes(next)
  const goToNextAction = () => {
    changeTab('overview')
    window.setTimeout(() => {
      const target =
        document.getElementById('task-action-confirm')
        ?? document.getElementById('task-action-start')
        ?? document.getElementById('task-action-start-check')
        ?? document.getElementById('task-action-start-review')
        ?? document.getElementById('task-opinion-content')
        ?? document.getElementById('task-submit-summary')
        ?? document.getElementById('task-overview')
      if (!target) return
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      target.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' })
      if (target instanceof HTMLElement) target.focus({ preventScroll: true })
    }, 80)
  }
  const myAssignments = assignments.filter((item) => item.personId === actorId)
  const collaborators = assignments.filter((item) => ['设计主办', '校核主办', '审查主办'].includes(item.role) && !item.isPrimary)
  const activeRole: Role | undefined =
    task.state === '待开始' || ['设计中', '校核修改中', '审查修改中'].includes(task.state) ? '设计主办'
      : ['待校核', '校核中'].includes(task.state) ? '校核主办'
        : ['待审查', '审查中'].includes(task.state) ? '审查主办' : undefined
  const myRole = (activeRole && myAssignments.some((item) => item.role === activeRole) ? activeRole : undefined)
    ?? myAssignments.find((item) => item.isPrimary)?.role
    ?? myAssignments[0]?.role
  const isDesigner = myAssignments.some((item) => item.role === '设计主办')
  const isDesignPrimary = primaryFor(task, '设计主办', assignments)?.personId === actorId
  const isCheckPrimary = primaryFor(task, '校核主办', assignments)?.personId === actorId
  const isReviewPrimary = primaryFor(task, '审查主办', assignments)?.personId === actorId
  const allConfirmed = roles.every((role) => primaryFor(task, role, assignments)?.confirmed)
  const submissions = workflow?.submissions.filter((item) => item.taskId === task.id).sort((a, b) => b.revisionNo - a.revisionNo) ?? []
  const opinions = workflow?.opinions.filter((item) => item.taskId === task.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)) ?? []
  const drafts = workflow?.drafts.filter((item) => item.taskId === task.id) ?? []
  const events = workflow?.events.filter((item) => item.taskId === task.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) ?? []
  const latest = submissions[0]
  const from = typeof location.state?.from === 'string' ? location.state.from : `/projects/${projectId}/stages/${stageId}/execution`
  const taskTitleView = new URLSearchParams(from.split('?')[1]?.split('#')[0]).get('view') === 'board' ? 'board' : 'list'
  const peopleById = new Map(people.map((person) => [person.id, person.name]))
  const activeRoleOwnerName = activeRole
    ? (peopleById.get(primaryFor(task, activeRole, assignments)?.personId ?? '') ?? roleTitle[activeRole])
    : ''
  const nonActionableReason =
    task.state === '已完成'
      ? '本任务已完成全部校审环节，可查看成果与流转记录。'
      : activeRole
        ? `当前处于「${task.state}」环节，由 ${activeRoleOwnerName}（${roleTitle[activeRole]}）办理。`
        : '当前环节无需您办理，可查看任务详情与流转记录。'
  const withError = (callback: () => void, success?: string) => {
    try {
      callback()
      if (success) notify.success(success)
    } catch (cause) {
      notify.error(messageOf(cause, '办理失败，请重试。'))
    }
  }
  const onFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const next = localFiles(event)
    setFiles(next)
    if (next.length) setFileError(false)
  }
  const saveDraft = () => {
    if (!draftFile) { notify.warning('请选择一个成果文件后再保存草稿。'); return }
    withError(() => {
      actions.addDraft(task.id, actorId, draftFile)
      setDraftFile(null)
    }, '成果已作为协作草稿保存，尚未正式提交。')
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const draftArtifactIds = drafts.filter((item) => selectedDraftIds.includes(item.id)).map((item) => item.id)
    if (!files.length && !draftArtifactIds.length) {
      setFileError(true)
      document.getElementById('task-new-files')?.focus()
      return
    }
    withError(() => {
      actions.submitDesign(task.id, actorId, { summary, files, draftArtifactIds })
      setFiles([]); setSummary(''); setSelectedDraftIds([]); setFileError(false)
    }, '成果批次已提交；旧版本和校审意见保留在办理记录中。')
  }
  const addOpinion = () => withError(() => {
    actions.saveOpinionDraft(task.id, actorId, myRole === '校核主办' ? '校核主办' : '审查主办', opinion)
    setOpinion({ severity: '一般', location: '', content: '' })
  }, '意见草稿已保存；由本岗位主办确认形成正式结论。')
  const saveResponse = (item: TaskReviewOpinion) => withError(() => {
    actions.respondToOpinion(item.id, actorId, responseNotes[item.id] ?? item.response)
  }, '逐条处理说明已保存；正式重提时会锁定到新成果批次。')
  const unconfirmedPrimaryRoles = roles.filter((role) => !primaryFor(task, role, assignments)?.confirmed)
  const designerCanSubmit = isDesignPrimary && ['设计中', '校核修改中', '审查修改中'].includes(task.state)
  const reviewRole = task.state === '校核中' ? '校核主办' : task.state === '审查中' ? '审查主办' : undefined
  const currentOpinionDrafts = opinions.filter((item) => item.status === '草稿' && item.reviewerRole === reviewRole)
  const canSaveOpinion = Boolean(reviewRole && myAssignments.some((item) => item.role === reviewRole))
  const onAction = (label: string, fn: () => unknown) => withError(() => { fn() }, label)
  const taskStep = task.state === '已完成' ? 100 : Math.max(8, Math.round((workflowStates.indexOf(task.state) / (workflowStates.length - 1)) * 100))
  return (
    <AppPage layout="viewport">
      <div className="shrink-0 space-y-3">
        <BackLink to={from} label="返回任务办理" />
        <PageHeader
          title={task.title}
          transitionName={`task-title-${task.id}-${taskTitleView}`}
          meta={
            <>
              <Status value={task.state} />
              <ToneBadge tone={task.priority === '紧急' ? 'warning' : 'neutral'}>{task.priority ?? '普通'}</ToneBadge>
              <span className="inline-flex items-center gap-1 text-supporting text-muted-foreground">
                <CalendarDays size={13} aria-hidden="true" />
                截止 {dateText(task.deadline)}
              </span>
              {isOverdue(task) && (
                <ToneBadge tone="danger">
                  <Clock3 size={12} aria-hidden="true" />
                  {overdueText(task)}
                </ToneBadge>
              )}
            </>
          }
          description={`${project.name} · ${stage.name} · ${disciplines.find((item) => item.id === task.disciplineId)?.name ?? task.disciplineId}专业`}
          actions={
            <>
              <Button
                type="button"
                variant="outline"
                className="gap-1.5"
                onClick={() => setAdjustOpen(true)}
              >
                <CalendarClock size={14} aria-hidden="true" />
                提出时间调整建议
              </Button>
              <Sheet>
                <SheetTrigger asChild>
                  <Button type="button" variant="outline" className="gap-1.5">
                    <UserRound size={14} aria-hidden="true" />
                    岗位与协作（{roles.length + collaborators.length}）
                  </Button>
                </SheetTrigger>
                <ControlSizeProvider value="default">
                  <SheetContent side="right" className="w-[min(380px,calc(100vw-1rem))] gap-0 p-0">
                    <SheetHeader className="border-b border-border px-5 py-4 pr-14">
                      <SheetTitle>岗位任命与协作人员</SheetTitle>
                      <SheetDescription className="sr-only">查看任务各环节主办与协作安排。</SheetDescription>
                    </SheetHeader>
                    <ScrollArea className="min-h-0 flex-1" contentClassName="space-y-4 p-5 pr-6">
                      <div className="space-y-2">
                        <h3 className="text-supporting font-semibold text-muted-foreground">主办岗位</h3>
                        {roles.map((role) => {
                          const assignment = primaryFor(task, role, assignments)
                          return (
                            <div key={role} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/20 px-3 py-2.5">
                              <span className="text-supporting text-muted-foreground">{roleTitle[role]}</span>
                              <strong className="text-control font-semibold text-foreground">{peopleById.get(assignment?.personId ?? '') ?? '待任命'}</strong>
                              <ToneBadge tone={assignment?.confirmed ? 'success' : 'warning'}>
                                {assignment?.confirmed ? '已确认' : '待确认'}
                              </ToneBadge>
                            </div>
                          )
                        })}
                      </div>
                      {collaborators.length > 0 && (
                        <div className="space-y-2">
                          <h3 className="text-supporting font-semibold text-muted-foreground">协作人员（{collaborators.length}）</h3>
                          {collaborators.map((assignment) => (
                            <div key={assignment.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/20 px-3 py-2.5">
                              <span className="text-supporting text-muted-foreground">{roleTitle[assignment.role]}</span>
                              <strong className="text-control font-semibold text-foreground">{peopleById.get(assignment.personId) ?? '未知人员'}</strong>
                            </div>
                          ))}
                        </div>
                      )}
                      {task.activeChangeId && (
                        <div className="rounded-lg border border-warning/20 bg-warning-soft/40 p-3">
                          <div className="flex items-center justify-between gap-2">
                            <strong className="text-control font-semibold text-foreground">设计变更</strong>
                            <ToneBadge tone="warning">校审中</ToneBadge>
                          </div>
                          <p className="mt-1.5 text-supporting leading-relaxed text-muted-foreground">
                            本任务当前成果引用现场问题关联的批准变更；最终审查通过后才可反馈关闭。
                          </p>
                        </div>
                      )}
                    </ScrollArea>
                  </SheetContent>
                </ControlSizeProvider>
              </Sheet>
            </>
          }
        />
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-accent/45 px-3.5 py-2.5">
          <div className="min-w-0 flex-1 space-y-0.5">
            <span className="block text-control text-accent-foreground">
              <span className="text-muted-foreground">办理状态：</span>
              <strong className="font-medium text-foreground">{next}</strong>
            </span>
            {!nextIsActionable && (
              <span className="block text-supporting text-muted-foreground">{nonActionableReason}</span>
            )}
          </div>
          {nextIsActionable ? (
            <Button type="button" variant="outline" size="xs" className="shrink-0" onClick={goToNextAction}>
              前往办理
              <ArrowRight size={14} aria-hidden="true" />
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="xs"
              className="shrink-0"
              onClick={() => changeTab(task.state === '已完成' ? 'files' : 'history')}
            >
              {task.state === '已完成' ? '查看成果与意见' : '查看流转记录'}
              <ArrowRight size={14} aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      <ScrollArea className="min-h-0 flex-1" contentClassName="flex flex-col gap-4 min-h-full">
        <div className="flex min-h-0 flex-1 flex-col min-w-0 gap-4">
          <Panel className="relative shrink-0 overflow-hidden p-4">
            <div className="relative space-y-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-supporting text-muted-foreground">
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <FileText size={14} className="shrink-0" aria-hidden="true" />
                  <span className="break-words">{task.deliverable}</span>
                </span>
                {task.activeChangeId && <ToneBadge tone="warning">关联设计变更校审中</ToneBadge>}
              </div>
              <TaskProgress value={taskStep} />
              <div className="grid gap-2.5 sm:grid-cols-3">
                {roles.map((role) => {
                  const assignment = primaryFor(task, role, assignments)
                  const isMine = assignment?.personId === actorId
                  return (
                    <div
                      key={role}
                      className={cn(
                        'rounded-xl px-3 py-2.5',
                        isMine ? 'bg-accent/70 ring-1 ring-inset ring-primary/20' : 'bg-surface-secondary',
                      )}
                    >
                      <span className="text-supporting text-muted-foreground">{role}</span>
                      <strong className="mt-0.5 block truncate text-control font-semibold text-foreground">
                        {peopleById.get(assignment?.personId ?? '') ?? '待任命'}
                      </strong>
                      <small className="mt-0.5 block text-supporting text-muted-foreground">
                        {assignment?.confirmed ? '已确认' : '待确认'}
                      </small>
                      {assignment && !assignment.confirmed && isMine && (
                        <Button
                          id="task-action-confirm"
                          variant="outline"
                          size="xs"
                          className="mt-2 px-2"
                          type="button"
                          onClick={() => onAction('任务安排已确认。', () => actions.confirmAssignment(task.id, actorId))}
                        >
                          确认安排
                        </Button>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          </Panel>

          {task.state === '待开始' && isDesignPrimary && (
            <Panel className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-primary/20 bg-accent/40 p-3 sm:p-4" as="div">
              <div className="min-w-0">
                <strong className="block text-control font-semibold text-foreground">开始设计</strong>
                <span className="mt-0.5 block text-supporting leading-relaxed text-muted-foreground">确认任务安排不等于开始；开始后会记录实际日期。</span>
              </div>
              <Button
                id="task-action-start"
                type="button"
                disabled={!allConfirmed}
                onClick={() => onAction('任务已进入设计中。', () => actions.startDesign(task.id, actorId))}
              >
                <Workflow size={14} />
                开始设计
              </Button>
            </Panel>
          )}
          {task.state === '待校核' && isCheckPrimary && (
            <Panel className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-primary/20 bg-accent/40 p-3 sm:p-4" as="div">
              <div className="min-w-0">
                <strong className="block text-control font-semibold text-foreground">开始校核</strong>
                <span className="mt-0.5 block text-supporting leading-relaxed text-muted-foreground">办理指定的最新成果批次 {latest?.versionNo ?? '—'}。</span>
              </div>
              <Button id="task-action-start-check" type="button" onClick={() => onAction('校核环节已开始。', () => actions.startReview(task.id, actorId, '校核主办'))}>
                开始校核
              </Button>
            </Panel>
          )}
          {task.state === '待审查' && isReviewPrimary && (
            <Panel className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-primary/20 bg-accent/40 p-3 sm:p-4" as="div">
              <div className="min-w-0">
                <strong className="block text-control font-semibold text-foreground">{taskWorkflowReviewedBefore(task.id, events) ? '开始审查复审' : '开始审查'}</strong>
                <span className="mt-0.5 block text-supporting leading-relaxed text-muted-foreground">审查人员可查看全部校核意见、回复和成果版本。</span>
              </div>
              <Button id="task-action-start-review" type="button" onClick={() => onAction('审查环节已开始。', () => actions.startReview(task.id, actorId, '审查主办'))}>
                开始审查
              </Button>
            </Panel>
          )}

          <Panel className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <Tabs
              value={tab}
              onValueChange={(value) => changeTab(value as 'overview' | 'files' | 'history')}
              className="flex min-h-0 flex-1 flex-col gap-0"
            >
              <PageToolbar
                variant="attached"
                start={
                  <TabsList aria-label="任务详情内容">
                    {([
                      ['overview', '办理', Workflow],
                      ['files', '成果与意见', Paperclip],
                      ['history', '流转记录', History],
                    ] as const).map(([key, label, Icon]) => (
                      <TabsTrigger key={key} value={key} className="gap-1.5">
                        <Icon size={14} aria-hidden="true" />
                        {label}
                        {key === 'files' && submissions.length > 0 && (
                          <span className="rounded-full bg-muted px-1.5 text-supporting tabular text-muted-foreground">{submissions.length}</span>
                        )}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                }
              />

              <ScrollableTabsContent id="task-overview" tabIndex={-1} value="overview" className="m-0 min-h-0 flex-1" contentClassName="space-y-4 p-4">
                <dl className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3 sm:grid-cols-2">
                  <KeyValue label="任务来源">{task.sourceWorkPackageId ? '批准专业工作包' : '项目阶段任务'}</KeyValue>
                  <KeyValue label="工作包基线">{task.baselineVersionId ? '已发布版本' : '历史任务'}</KeyValue>
                  <KeyValue label="安排日期">
                    <span className="whitespace-nowrap tabular">{task.plannedStart ?? '—'} 至 {task.plannedEnd ?? '—'}</span>
                  </KeyValue>
                  <KeyValue label="实际开始">{task.actualStart ? dateText(task.actualStart) : '未开始'}</KeyValue>
                </dl>

                {task.description && (
                  <p className="text-control leading-relaxed text-muted-foreground">{task.description}</p>
                )}

                {unconfirmedPrimaryRoles.length > 0 && task.state === '待开始' && (
                  <div className="flex items-start gap-2 rounded-lg border border-warning/20 bg-warning-soft px-3 py-2.5 text-supporting leading-relaxed text-warning">
                    <Clock3 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <span>待确认岗位：{unconfirmedPrimaryRoles.map((role) => roleTitle[role]).join('、')}。所有主办确认后，设计主办才能开始。</span>
                  </div>
                )}

                {designerCanSubmit && (
                  <form className="space-y-3 rounded-lg border border-border bg-muted/20 p-3 sm:p-4" onSubmit={submit}>
                    <SectionHeading
                      level={3}
                      title={task.state === '设计中' ? '提交成果' : '提交修订成果'}
                      actions={<ToneBadge tone="info">{task.state === '设计中' ? '送校核' : '直送审查'}</ToneBadge>}
                    />
                    <FormField label="本次说明" htmlFor="task-submit-summary" required>
                      <Textarea
                        id="task-submit-summary"
                        value={summary}
                        onChange={(event) => setSummary(event.target.value)}
                        placeholder="说明成果范围、修改内容或意见处理摘要"
                        required
                      />
                    </FormField>
                    {drafts.length > 0 && (
                      <fieldset className="space-y-1 rounded-md border border-border bg-card p-3">
                        <legend className="px-1 text-supporting font-medium text-muted-foreground">选择协作草稿</legend>
                        {drafts.map((item) => (
                          <div key={item.id} className="flex items-start gap-2 py-1">
                            <Checkbox
                              id={`draft-${item.id}`}
                              className="mt-0.5"
                              checked={selectedDraftIds.includes(item.id)}
                              onCheckedChange={(value) => {
                                if (value === true) setFileError(false)
                                setSelectedDraftIds((current) =>
                                  value === true ? [...current, item.id] : current.filter((id) => id !== item.id),
                                )
                              }}
                            />
                            <Label htmlFor={`draft-${item.id}`} className="min-w-0 text-control font-normal leading-normal">
                              <span className="block break-all">{item.filename}</span>
                              <small className="mt-0.5 block text-supporting text-muted-foreground">
                                {peopleById.get(item.ownerId) ?? '未知人员'} · {bytes(item.size)}
                              </small>
                            </Label>
                          </div>
                        ))}
                      </fieldset>
                    )}
                    <FormField
                      label="加入新文件"
                      htmlFor="task-new-files"
                      hint="仅记录文件名和大小，不会上传至服务器。"
                    >
                      <FileInput
                        id="task-new-files"
                        multiple
                        aria-invalid={fileError || undefined}
                        aria-describedby={fileError ? 'task-new-files-error' : undefined}
                        onChange={onFiles}
                      />
                      {fileError && (
                        <p id="task-new-files-error" role="alert" className="app-view text-supporting text-danger">
                          请添加至少一份成果文件，或选择已保存的协作草稿。
                        </p>
                      )}
                    </FormField>
                    {files.length > 0 && (
                      <ul className="divide-y divide-border rounded-md border border-border bg-card text-control">
                        {files.map((file, index) => (
                          <li key={`${file.filename}-${index}`} className="flex items-center gap-2 px-3 py-2">
                            <FileText size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                            <span className="min-w-0 flex-1 break-all">{file.filename}</span>
                            <span className="text-supporting tabular text-muted-foreground">{bytes(file.size)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="sticky bottom-0 z-10 -mx-3 -mb-3 flex justify-end border-t border-border bg-card/95 px-3 py-3 backdrop-blur-sm sm:-mx-4 sm:-mb-4 sm:px-4 print:hidden">
                      <Button type="submit" className="max-sm:w-full">
                        <Paperclip size={14} />
                        {task.state === '设计中' ? '提交校核' : '提交审查 / 复审'}
                      </Button>
                    </div>
                  </form>
                )}

                {isDesigner && ['设计中', '校核修改中', '审查修改中'].includes(task.state) && (
                  <section className="space-y-3 rounded-lg border border-dashed border-border p-3 sm:p-4">
                    <SectionHeading
                      level={3}
                      title="保存协作草稿"
                    />
                    <FormField label="成果文件" htmlFor="task-draft-file">
                      <FileInput
                        id="task-draft-file"
                        onChange={(event) => setDraftFile(localFiles(event)[0] ?? null)}
                      />
                    </FormField>
                    {draftFile && (
                      <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-control">
                        <FileText size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                        <span className="min-w-0 flex-1 basis-40 break-all">{draftFile.filename}</span>
                        <span className="text-supporting tabular text-muted-foreground">{bytes(draftFile.size)}</span>
                        <Button variant="outline" size="sm" type="button" onClick={saveDraft}>
                          保存为草稿
                        </Button>
                      </div>
                    )}
                  </section>
                )}

                {reviewRole && canSaveOpinion && (
                  <section className="space-y-3 rounded-lg border border-border p-3 sm:p-4">
                    <SectionHeading
                      level={3}
                      title={reviewRole === '校核主办' ? '校核意见' : '审查结论'}
                      actions={<ToneBadge tone="info">{reviewRole === '校核主办' ? '校核中' : '审查中'}</ToneBadge>}
                    />
                    <div className="grid gap-3 sm:grid-cols-[160px_minmax(0,1fr)]">
                      <FormField label="意见级别">
                        <SelectControl
                          label="意见级别"
                          value={opinion.severity}
                          onChange={(value) => setOpinion((current) => ({ ...current, severity: value as typeof current.severity }))}
                          options={['一般', '重要', '重大'].map((value) => ({ value, label: value }))}
                          width="full"
                        />
                      </FormField>
                      <FormField label="位置 / 条款" htmlFor="task-opinion-location">
                        <Input
                          id="task-opinion-location"
                          value={opinion.location}
                          onChange={(event) => setOpinion((current) => ({ ...current, location: event.target.value }))}
                          placeholder="图号、页码或条款"
                        />
                      </FormField>
                    </div>
                    <FormField label="意见内容" htmlFor="task-opinion-content" required>
                      <Textarea
                        id="task-opinion-content"
                        value={opinion.content}
                        onChange={(event) => setOpinion((current) => ({ ...current, content: event.target.value }))}
                        placeholder="描述问题、依据和建议"
                      />
                    </FormField>
                    {currentOpinionDrafts.length > 0 && (
                      <p className="text-supporting text-muted-foreground">
                        当前有 {currentOpinionDrafts.length} 条本轮意见草稿，主办确认后才作为正式结论。
                      </p>
                    )}
                    <div className="sticky bottom-0 z-10 -mx-3 -mb-3 mt-1 flex flex-wrap items-center gap-2 border-t border-border bg-card/95 px-3 py-3 backdrop-blur-sm sm:-mx-4 sm:-mb-4 sm:px-4">
                      <Button variant="outline" size="sm" type="button" onClick={addOpinion}>
                        保存意见草稿
                      </Button>
                      {reviewRole === '校核主办' && isCheckPrimary && (
                        <>
                          <Button variant="outline" type="button" onClick={() => onAction('无意见，任务已直接送审查。', () => actions.finishCheck(task.id, actorId, '无意见'))}>
                            完成校核 · 无意见
                          </Button>
                          <Button type="button" onClick={() => onAction('校核意见已送设计整改；修改后直接送审查。', () => actions.finishCheck(task.id, actorId, '有意见'))}>
                            完成校核 · 有意见
                          </Button>
                        </>
                      )}
                      {reviewRole === '审查主办' && isReviewPrimary && (
                        <>
                          <Button variant="outline" type="button" onClick={() => onAction('审查意见已退回设计；修改后仍回本审查岗复审。', () => actions.finishReview(task.id, actorId, '退回'))}>
                            退回设计修改
                          </Button>
                          <Button
                            type="button"
                            onClick={() => {
                              void confirm({
                                title: '确认审查通过？',
                                description: `任务「${task.title}」审查通过后将标记为质量已完成并进入交付可用状态。`,
                                confirmLabel: '确认通过',
                              }).then((ok) => {
                                if (ok) onAction('审查通过；签署和交付待独立办理。', () => actions.finishReview(task.id, actorId, '通过'))
                              })
                            }}
                          >
                            <Check size={14} />
                            审查通过
                          </Button>
                        </>
                      )}
                    </div>
                  </section>
                )}

                {['校核修改中', '审查修改中'].includes(task.state) && (
                  <section className="space-y-3 rounded-lg border border-border p-3 sm:p-4">
                    <SectionHeading
                      level={3}
                      title="逐条处理意见"
                      actions={<ToneBadge tone="warning">设计整改</ToneBadge>}
                    />
                    {opinions.filter((item) => item.status === '待整改').map((item) => (
                      <div key={item.id} className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
                        <div className="flex flex-wrap items-center gap-2 text-supporting text-muted-foreground">
                          <ToneBadge tone={item.severity === '重大' ? 'warning' : 'neutral'}>{item.severity}</ToneBadge>
                          <span>{item.reviewerRole} · {peopleById.get(item.reviewerId) ?? '未知人员'}</span>
                        </div>
                        <strong className="block text-control font-semibold leading-relaxed text-foreground">{item.content}</strong>
                        <small className="block text-supporting text-muted-foreground">{item.location || '未标注具体位置'}</small>
                        <FormField label="处理说明" htmlFor={`task-response-${item.id}`} required>
                          <Textarea
                            id={`task-response-${item.id}`}
                            value={responseNotes[item.id] ?? item.response}
                            onChange={(event) => setResponseNotes((current) => ({ ...current, [item.id]: event.target.value }))}
                            placeholder="说明修改结果、依据或不采纳原因"
                          />
                        </FormField>
                        <Button variant="outline" size="sm" type="button" disabled={!isDesignPrimary} onClick={() => saveResponse(item)}>
                          保存处理说明
                        </Button>
                      </div>
                    ))}
                    {!isDesignPrimary && (
                      <p className="text-supporting text-muted-foreground">当前身份可查看意见；仅设计主办可以提交处理说明和修订成果。</p>
                    )}
                  </section>
                )}

                {task.state === '已完成' && (
                  <div className="flex items-start gap-3 rounded-lg border border-success/20 bg-success-soft p-3 text-success">
                    <Check size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <div>
                      <strong className="block text-control font-semibold">质量审查已通过</strong>
                      <span className="mt-0.5 block text-supporting leading-relaxed">任务质量状态已完成；成果签署、移交和归档由独立流程办理。</span>
                    </div>
                  </div>
                )}
              </ScrollableTabsContent>

              <ScrollableTabsContent value="files" className="m-0 min-h-0 flex-1" contentClassName="space-y-4 p-4">
                <SectionHeading
                  title="成果版本"
                  actions={<ToneBadge tone="neutral">{submissions.length} 个批次</ToneBadge>}
                />
                {submissions.length ? (
                  submissions.map((submission) => (
                    <article key={submission.id} className="rounded-lg border border-border p-3">
                      <header className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-2">
                        <div className="min-w-0">
                          <strong className="text-control font-semibold text-foreground">{submission.versionNo}</strong>
                          <span className="ml-2 text-supporting text-muted-foreground">{submission.purpose}</span>
                        </div>
                        <small className="text-supporting text-muted-foreground">
                          {peopleById.get(submission.submitterId) ?? '未知人员'} · {dateText(submission.submittedAt)}
                        </small>
                      </header>
                      <p className="py-2 text-control leading-relaxed text-muted-foreground">{submission.summary}</p>
                      <ul className="divide-y divide-border rounded-md border border-border">
                        {submission.files.map((file) => (
                          <li key={file.id} className="flex items-center gap-2 px-3 py-2 text-control">
                            <FileText size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                            <span className="min-w-0 flex-1">
                              <span className="block break-all">{file.filename}</span>
                              <small className="block text-supporting text-muted-foreground">{file.changeNote || '无版本说明'}</small>
                            </span>
                            <em className="text-supporting not-italic tabular text-muted-foreground">{bytes(file.size)}</em>
                          </li>
                        ))}
                      </ul>
                    </article>
                  ))
                ) : (
                  <Empty title="尚无正式成果提交" detail="开始设计后可上传首轮成果，协作草稿不会显示为正式版本。" />
                )}
                <div className="border-t border-border pt-4">
                  <SectionHeading
                    title="校审意见与处理记录"
                    actions={<ToneBadge tone="neutral">{opinions.length} 条</ToneBadge>}
                  />
                </div>
                {opinions.length ? (
                  opinions.map((item) => (
                    <article key={item.id} className="space-y-2 rounded-lg border border-border p-3">
                      <div className="flex flex-wrap items-center gap-2 text-supporting text-muted-foreground">
                        <Status value={item.status} />
                        <span>{item.reviewerRole} · {peopleById.get(item.reviewerId) ?? '未知人员'}</span>
                      </div>
                      <strong className="block text-control font-semibold leading-relaxed text-foreground">{item.content}</strong>
                      <small className="block text-supporting text-muted-foreground">
                        {item.location || '未标位置'} · {dateText(item.createdAt)}
                      </small>
                      {item.response && (
                        <p className="rounded-md bg-muted/50 px-3 py-2 text-control leading-relaxed">
                          <b className="font-medium text-foreground">设计回复：</b>
                          {item.response}
                        </p>
                      )}
                      {item.verifiedBy && (
                        <p className="text-supporting text-muted-foreground">
                          审查核验：{peopleById.get(item.verifiedBy) ?? '审查主办'}{item.verifiedAt ? ` · ${dateText(item.verifiedAt)}` : ''}
                        </p>
                      )}
                    </article>
                  ))
                ) : (
                  <p className="rounded-lg border border-dashed border-border px-3 py-2.5 text-supporting text-muted-foreground">
                    暂无校审意见；校核或审查意见保存后会在此留痕。
                  </p>
                )}
              </ScrollableTabsContent>

              <ScrollableTabsContent value="history" className="m-0 min-h-0 flex-1" contentClassName="space-y-4 p-4">
                <SectionHeading
                  title="任务流转"
                  actions={<ToneBadge tone="neutral">{events.length} 条</ToneBadge>}
                />
                {events.length ? (
                  <ol className="space-y-3">
                    {events.map((event) => (
                      <li key={event.id} className="flex gap-3">
                        <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary/70" aria-hidden="true" />
                        <div className="min-w-0 border-b border-border pb-3 last:border-b-0 last:pb-0">
                          <strong className="block text-control font-semibold text-foreground">{event.action}</strong>
                          <p className="mt-0.5 text-control leading-relaxed text-muted-foreground">{event.detail}</p>
                          <small className="mt-1 block text-supporting text-muted-foreground">
                            {peopleById.get(event.actorId) ?? '系统演示身份'} · {dateText(event.createdAt)}
                          </small>
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <Empty title="暂无流转记录" detail="任务状态推进后，操作人与时间会记录在这里。" />
                )}
              </ScrollableTabsContent>
            </Tabs>
          </Panel>

          <TimeAdjustmentSuggestionsPanel
            projectId={projectId}
            stageId={stageId}
            tasks={[task]}
            people={people}
            actorId={actorId}
            taskIdFilter={task.id}
            onChanged={() => setAdjustRev((v) => v + 1)}
          />
          <TimeAdjustmentDialog
            open={adjustOpen}
            onOpenChange={setAdjustOpen}
            projectId={projectId}
            stageId={stageId}
            task={task}
            actorId={actorId}
            onSubmitted={() => setAdjustRev((v) => v + 1)}
          />
        </div>
      </ScrollArea>
    </AppPage>
  )
}

function taskWorkflowReviewedBefore(taskId: string, events: Array<{ taskId: string; action: string }>) {
  return events.some((event) => event.taskId === taskId && event.action === '审查通过')
}
