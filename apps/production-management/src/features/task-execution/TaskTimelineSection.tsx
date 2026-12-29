import { useState } from 'react'
import { CalendarClock, ChevronDown, ChevronRight, SlidersHorizontal } from '@swhi/system-ui/icons'
import { Button, cn } from '@swhi/system-ui'
import { Empty, Status } from '@swhi/system-ui/patterns'
import { dateText, isOverdue } from '@/app/utils'
import { getTaskPhaseSchedules } from '@/services/task-phase-schedules'
import { useProduction } from '@/stores/production'
import { useWorkflow } from '@/stores/workflow'
import type { Task } from '@/types/domain'
import { roleTitle, taskParticipants, timelineFallbackDate } from './execution-helpers'
import {
  PhaseScheduleDialog,
  TimeAdjustmentDialog,
  TimeAdjustmentSuggestionsPanel,
} from './TaskPhasedGanttExtensions'

export function TaskTimelineSection({
  projectId,
  stageId,
  actorId,
  tasks,
  barToneFor,
  onOpen,
}: {
  projectId: string
  stageId: string
  actorId: string
  tasks: Task[]
  barToneFor: (task: Task) => string
  onOpen: (taskId: string, trigger: HTMLButtonElement) => void
}) {
  const [expandedTaskIds, setExpandedTaskIds] = useState<string[]>([])
  const [phaseTarget, setPhaseTarget] = useState<Task | null>(null)
  const [adjustTarget, setAdjustTarget] = useState<Task | null>(null)
  const [rev, setRev] = useState(0)
  void rev

  if (!tasks.length) {
    return <Empty title="当前没有任务" detail="已派工任务会在这里按同一任务数据展示计划日期。" />
  }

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
          <span className="inline-flex items-center gap-1">
            <i className="inline-block size-2.5 rounded-sm bg-info/70" />
            进行中/计划
          </span>
          <span className="inline-flex items-center gap-1">
            <i className="inline-block size-2.5 rounded-sm bg-warning/70" />
            退回修改/延期
          </span>
          <span className="inline-flex items-center gap-1">
            <i className="inline-block size-2.5 rounded-sm bg-success/70" />
            已完成
          </span>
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
                    className="min-w-0 flex-1 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-haspopup="dialog"
                    aria-label={`快览任务：${task.title}`}
                    onClick={(event) => onOpen(task.id, event.currentTarget)}
                  >
                    <strong className="block truncate text-control font-semibold text-foreground hover:text-primary">
                      {task.title}
                    </strong>
                    <small className="mt-0.5 block truncate text-supporting text-muted-foreground">
                      {taskParticipants(task, assignments, people)
                        .map((item) => `${roleTitle[item.role]} ${item.name}`)
                        .join(' · ')}
                    </small>
                  </button>
                </div>
                <span className="relative block h-6 overflow-hidden rounded-md border border-border bg-muted/50">
                  <i
                    className={cn('absolute inset-y-0 rounded-sm', barToneFor(task))}
                    style={{ left: `${left}%`, width: `${Math.min(width, 100 - left)}%` }}
                  />
                  <b className="absolute right-1.5 top-1/2 -translate-y-1/2 text-supporting font-medium text-foreground">
                    {task.state}
                    {isOverdue(task) ? ' · 逾期' : ''}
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
                    const pWidth = hasRange
                      ? Math.max(4, ((Math.max(pStart + 86400000, pEnd) - pStart) / (rangeEnd - rangeStart)) * 100)
                      : 0
                    return (
                      <div
                        key={phase.phase}
                        className="grid gap-2 text-supporting sm:grid-cols-[minmax(0,260px)_minmax(0,1fr)_auto] sm:items-center"
                      >
                        <div className="flex items-center gap-2 pl-6">
                          <span className="font-medium text-foreground">{phase.phase}</span>
                          <span className="text-muted-foreground">
                            {phase.ownerId ? (peopleById.get(phase.ownerId) ?? phase.ownerId) : '待指定'}
                          </span>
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
        onOpenChange={(open) => {
          if (!open) setPhaseTarget(null)
        }}
        task={phaseTarget}
        assignments={assignments}
        people={people}
        onSaved={() => setRev((v) => v + 1)}
      />
      <TimeAdjustmentDialog
        open={Boolean(adjustTarget)}
        onOpenChange={(open) => {
          if (!open) setAdjustTarget(null)
        }}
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
