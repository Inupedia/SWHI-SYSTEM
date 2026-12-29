import type { DragEvent } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence } from '@swhi/system-ui/motion'
import { PageTransitionShared } from '@swhi/system-ui/ui/page-transition'
import { ArrowRight, CalendarDays } from '@swhi/system-ui/icons'
import { Button, ScrollArea, ToneBadge, cn } from '@swhi/system-ui'
import { Empty, RecordMotionItem, onTableViewportKeyDown } from '@swhi/system-ui/patterns'
import { dateText } from '@/app/utils'
import type { Assignment, Discipline, Task } from '@/types/domain'
import { boardDragType, nextAction, workflowPhases, workflowStates, type ViewMode } from './execution-helpers'

interface TaskBoardViewProps {
  view: ViewMode
  search: string
  filter: string
  filtered: Task[]
  visibleTasks: Task[]
  disciplines: Discipline[]
  actorId: string
  workflowAssignments: Assignment[]
  stagePath: string
  executionUrl: string
  boardDrag: { taskId: string; target: Task['state']; over: boolean } | null
  setBoardDrag: (next: { taskId: string; target: Task['state']; over: boolean } | null) => void
  dropTargetFor: (task: Task) => Task['state'] | undefined
  operateDrop: (event: DragEvent<HTMLElement>, targetState: Task['state']) => void
  onClearFilters: () => void
  onOpenPreview: (taskId: string, trigger: HTMLButtonElement) => void
}

export function TaskBoardView({
  view,
  search,
  filter,
  filtered,
  visibleTasks,
  disciplines,
  actorId,
  workflowAssignments,
  stagePath,
  executionUrl,
  boardDrag,
  setBoardDrag,
  dropTargetFor,
  operateDrop,
  onClearFilters,
  onOpenPreview,
}: TaskBoardViewProps) {
  return (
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
          看板按设计、校核、审查到完成排列；左右滚动查看全部 {workflowStates.length} 个状态，设计主办可拖动可办理任务。
        </p>
      </div>
      {filtered.length === 0 ? (
        <Empty
          title="当前筛选下没有已派工任务"
          detail={
            search || filter !== 'all'
              ? '清除搜索或环节筛选后重试。'
              : '完成专业派工后，任务会按设计、校核与审查流程出现在这里。'
          }
          action={
            search || filter !== 'all' ? (
              <Button variant="outline" size="sm" type="button" onClick={onClearFilters}>
                清除筛选
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ScrollArea
          axis="horizontal"
          viewportProps={{
            id: 'task-board-lanes-viewport',
            role: 'region',
            tabIndex: 0,
            'aria-label': '任务状态看板',
            'aria-describedby': 'task-board-overview-caption',
            onKeyDown: onTableViewportKeyDown,
          }}
        >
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
                    <ToneBadge
                      tone={state === '已完成' ? 'success' : state.includes('修改') ? 'warning' : 'neutral'}
                    >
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
                              {disciplines.find((item) => item.id === task.disciplineId)?.name ?? task.disciplineId} ·{' '}
                              {task.priority ?? '普通'}
                            </span>
                            <strong className="mt-1 block text-control font-semibold leading-snug text-foreground">
                              <PageTransitionShared name={`task-title-${task.id}-${view}`}>
                                {task.title}
                              </PageTransitionShared>
                            </strong>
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
                              onClick={(event) => onOpenPreview(task.id, event.currentTarget)}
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
  )
}
