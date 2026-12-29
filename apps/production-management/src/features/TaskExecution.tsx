import { Link } from 'react-router-dom'
import { PageTransitionShared } from '@swhi/system-ui/ui/page-transition'
import { CalendarDays, FileDown, List, ListFilter, Table2 } from '@swhi/system-ui/icons'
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
  PageHeader,
  PageToolbar,
  RecordDrawer,
  ScrollArea,
  SearchInput,
  SegmentedControl,
  SelectControl,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ToneBadge,
  ToolbarGroup,
} from '@swhi/system-ui'
import {
  Empty,
  FilterPanel,
  FormField,
  KeyValue,
  Pager,
  RecordTableRow,
  Status,
  TableViewport,
  onTableViewportKeyDown,
} from '@swhi/system-ui/patterns'
import { dateText } from '@/app/utils'
import { SavedViews } from '@/components/SavedViews'
import { TaskBoardView } from './task-execution/TaskBoardView'
import { TaskTimelineSection } from './task-execution/TaskTimelineSection'
import { nextAction, roleTitle, taskParticipants, workflowStates } from './task-execution/execution-helpers'
import { useTaskExecutionListState } from './task-execution/useTaskExecutionListState'

export { TaskWorkflowDetail } from './task-execution/TaskWorkflowDetailView'

const taskSortOptions = [
  { value: 'deadline', label: '截止日期' },
  { value: 'updated', label: '最近更新' },
  { value: 'title', label: '任务名称 A–Z' },
]

export function TaskExecution() {
  const {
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
  } = useTaskExecutionListState()

  const selectedVisibleCount = visibleTasks.filter((task) => selectedIds.includes(task.id)).length
  const allVisibleSelected = visibleTasks.length > 0 && selectedVisibleCount === visibleTasks.length
  const someVisibleSelected = selectedVisibleCount > 0 && !allVisibleSelected

  if (!project || !stage) {
    return (
      <AppPage layout="viewport">
        <Empty
          fill
          title="项目或阶段不存在"
          detail="请从项目列表重新打开任务办理。"
          action={
            <Button asChild>
              <Link to="/projects">返回全部项目</Link>
            </Button>
          }
        />
      </AppPage>
    )
  }

  const completedCount = tasks.filter((task) => task.state === '已完成').length
  const reworkCount = tasks.filter((task) => task.state.includes('修改')).length

  return (
    <AppPage layout="viewport">
      <PageHeader
        title="任务办理"
        description="任务质量通过与成果签署、正式交付和归档分开记录。"
        meta={
          <>
            <ToneBadge tone="brand">已派工 {tasks.length}</ToneBadge>
            <ToneBadge tone="success">质量通过 {completedCount}</ToneBadge>
            {reworkCount > 0 ? <ToneBadge tone="warning">待整改 {reworkCount}</ToneBadge> : null}
          </>
        }
      />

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
          <div
            className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-muted/40 px-4 py-2"
            aria-live="polite"
          >
            <strong className="text-control font-semibold text-foreground">{selectedIds.length} 项已选</strong>
            <Button size="xs" type="button" onClick={exportSelectedTasks}>
              <FileDown size={14} />
              导出已选任务
            </Button>
            <Button
              variant="ghost"
              size="xs"
              className="text-muted-foreground"
              type="button"
              onClick={() => setSelectedIds([])}
            >
              清除选择
            </Button>
          </div>
        )}

        <div key={view} data-task-view={view} className="app-view flex min-h-0 flex-1 flex-col">
          {view === 'list' &&
            (visibleTasks.length ? (
              <TableViewport
                id="task-list-viewport"
                className="flex-1 rounded-none border-0"
                aria-label="当前项目阶段可办理任务"
              >
                <Table containerProps={null} className="w-full">
                  <TableCaption className="sr-only">当前项目阶段可办理任务；支持选择本页任务并导出</TableCaption>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead scope="col" className="w-10 pl-4">
                        <Checkbox
                          aria-label="选择本页全部任务"
                          checked={allVisibleSelected ? true : someVisibleSelected ? 'indeterminate' : false}
                          onCheckedChange={(value) =>
                            setSelectedIds(value === true ? visibleTasks.map((task) => task.id) : [])
                          }
                        />
                      </TableHead>
                      <TableHead scope="col">任务 / 成果</TableHead>
                      <TableHead scope="col" className="hidden lg:table-cell">
                        专业
                      </TableHead>
                      <TableHead scope="col" className="hidden xl:table-cell">
                        设计 / 校核 / 审查
                      </TableHead>
                      <TableHead scope="col">当前环节</TableHead>
                      <TableHead scope="col" className="hidden sm:table-cell">
                        期限
                      </TableHead>
                      <TableHead scope="col" className="hidden pr-4 md:table-cell">
                        本人下一步
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visibleTasks.map((task) => {
                      const actors = taskParticipants(task, workflowAssignments, people)
                      const href = `${stagePath}/tasks/${task.id}`
                      return (
                        <RecordTableRow
                          key={task.id}
                          data-state={selectedIds.includes(task.id) ? 'selected' : undefined}
                        >
                          <TableCell className="pl-4">
                            <Checkbox
                              aria-label={`选择任务：${task.title}`}
                              checked={selectedIds.includes(task.id)}
                              onCheckedChange={(value) =>
                                setSelectedIds((current) =>
                                  value === true
                                    ? current.includes(task.id)
                                      ? current
                                      : [...current, task.id]
                                    : current.filter((id) => id !== task.id),
                                )
                              }
                            />
                          </TableCell>
                          <TableCell>
                            <Link
                              data-row-action
                              className="text-control font-medium text-foreground transition-colors hover:text-primary"
                              to={href}
                              state={{ from: executionUrl }}
                            >
                              <PageTransitionShared name={`task-title-${task.id}-${view}`}>
                                {task.title}
                              </PageTransitionShared>
                            </Link>
                            <span className="mt-0.5 block text-supporting text-muted-foreground">{task.deliverable}</span>
                            <span className="mt-0.5 block text-supporting tabular text-muted-foreground sm:hidden">
                              期限 {dateText(task.deadline)}
                            </span>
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
                              {task.plannedStart && task.plannedEnd
                                ? `${dateText(task.plannedStart)} – ${dateText(task.plannedEnd)}`
                                : '计划时间待补充'}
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
            ))}

          {view === 'board' && (
            <TaskBoardView
              view={view}
              search={search}
              filter={filter}
              filtered={filtered}
              visibleTasks={visibleTasks}
              disciplines={disciplines}
              actorId={actorId}
              workflowAssignments={workflowAssignments}
              stagePath={stagePath}
              executionUrl={executionUrl}
              boardDrag={boardDrag}
              setBoardDrag={setBoardDrag}
              dropTargetFor={dropTargetFor}
              operateDrop={operateDrop}
              onClearFilters={() => updateTaskParams({ search: '', filter: 'all' })}
              onOpenPreview={preview.openPreview}
            />
          )}

          {view === 'timeline' && (
            <ScrollArea
              className="flex-1"
              contentClassName="space-y-4 p-4"
              viewportProps={{
                id: 'task-timeline-viewport',
                role: 'region',
                tabIndex: 0,
                'aria-label': '任务甘特',
                onKeyDown: onTableViewportKeyDown,
              }}
            >
              <TaskTimelineSection
                projectId={projectId}
                stageId={stageId}
                actorId={actorId}
                tasks={visibleTasks}
                barToneFor={(task) =>
                  task.state === '已完成' ? 'bg-success/70' : task.state.includes('修改') ? 'bg-warning/70' : 'bg-info/70'
                }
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
                  <li key={role}>
                    {roleTitle[role]} · {name}
                  </li>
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
