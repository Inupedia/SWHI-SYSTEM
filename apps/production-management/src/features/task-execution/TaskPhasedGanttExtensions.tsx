import { useState, type FormEvent } from 'react'
import { CalendarClock, Check, Clock3, SlidersHorizontal } from '@swhi/system-ui/icons'
import { FormField } from '@swhi/system-ui/patterns/form'
import { Empty, Panel, SectionHeading, Select, Status, ToneBadge } from '@swhi/system-ui/patterns/patterns'
import { Button } from '@swhi/system-ui/ui/button'
import { DatePicker } from '@swhi/system-ui/ui/date-picker'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@swhi/system-ui/ui/dialog'
import { Input } from '@swhi/system-ui/ui/input'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import { notify, messageOf } from '@swhi/system-ui/lib/feedback'
import {
  confirmAffectedTimeAdjustment,
  createTimeAdjustmentSuggestion,
  decideTimeAdjustmentSuggestion,
  getTaskPhaseSchedules,
  listTimeAdjustmentSuggestions,
  saveTaskPhaseSchedules,
} from '@/services/v12-workflows'
import type { Assignment, Person, Task, TaskPhaseSchedule } from '@/types/domain'

export function PhaseScheduleDialog({
  open,
  onOpenChange,
  task,
  assignments,
  people,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  task: Task | null
  assignments: Assignment[]
  people: Person[]
  onSaved: () => void
}) {
  const [rows, setRows] = useState<TaskPhaseSchedule[]>([])

  const initRows = () => {
    if (!task) return
    setRows(getTaskPhaseSchedules(task, assignments))
  }

  const handleOpenChange = (next: boolean) => {
    if (next && task) setRows(getTaskPhaseSchedules(task, assignments))
    onOpenChange(next)
  }

  const effectiveRows = rows.length || !task ? rows : getTaskPhaseSchedules(task, assignments)
  if (!task) return null

  const updateRow = (phase: TaskPhaseSchedule['phase'], patch: Partial<TaskPhaseSchedule>) => {
    const base = effectiveRows.length ? effectiveRows : getTaskPhaseSchedules(task, assignments)
    setRows(base.map((item) => (item.phase === phase ? { ...item, ...patch } : item)))
  }

  const handleSave = (event: FormEvent) => {
    event.preventDefault()
    try {
      const { overlapWarning } = saveTaskPhaseSchedules(task.id, effectiveRows)
      onSaved()
      onOpenChange(false)
      if (overlapWarning) {
        notify.warning('分环节计划已保存（含并行提示）', { description: overlapWarning })
      } else {
        notify.success('设计／校核／审查分环节计划已保存')
      }
    } catch (error) {
      notify.error(messageOf(error, '保存分环节计划失败'))
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="sm:max-w-2xl"
        onOpenAutoFocus={initRows}
        footer={
          <DialogFooter>
            <Button type="submit" form="task-phase-schedule-form">保存分环节计划</Button>
          </DialogFooter>
        }
      >
        <DialogHeader>
          <DialogTitle>配置分环节计划 — {task.title}</DialogTitle>
          <DialogDescription>
            任务总周期：{task.plannedStart ?? '未设'} 至 {task.plannedEnd ?? task.deadline}。默认按设计→校核→审查顺序安排，有依据时允许合理并行，不自动均分总工期。
          </DialogDescription>
        </DialogHeader>
        <form id="task-phase-schedule-form" className="space-y-3" onSubmit={handleSave}>
          {effectiveRows.map((row) => (
            <div key={row.phase} className="grid gap-3 rounded-xl border border-border bg-muted/20 p-3 sm:grid-cols-3">
              <div className="sm:col-span-3 flex items-center justify-between gap-2">
                <strong className="text-control font-semibold text-foreground">{row.phase}环节</strong>
                <Status value={row.status} />
              </div>
              <Select
                label="环节负责人"
                value={row.ownerId ?? ''}
                onChange={(ownerId) => updateRow(row.phase, { ownerId: ownerId || undefined })}
                options={[
                  { value: '', label: '待指定' },
                  ...people.map((p) => ({ value: p.id, label: p.name })),
                ]}
              />
              <FormField label="计划开始" htmlFor={`phase-${row.phase}-start`}>
                <DatePicker
                  id={`phase-${row.phase}-start`}
                  value={row.plannedStart ?? ''}
                  onChange={(plannedStart) => updateRow(row.phase, { plannedStart })}
                />
              </FormField>
              <FormField label="计划结束" htmlFor={`phase-${row.phase}-end`}>
                <DatePicker
                  id={`phase-${row.phase}-end`}
                  value={row.plannedEnd ?? ''}
                  onChange={(plannedEnd) => updateRow(row.phase, { plannedEnd })}
                />
              </FormField>
            </div>
          ))}
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function TimeAdjustmentDialog({
  open,
  onOpenChange,
  projectId,
  stageId,
  task,
  actorId,
  onSubmitted,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  projectId: string
  stageId: string
  task: Task | null
  actorId: string
  onSubmitted: () => void
}) {
  const [phase, setPhase] = useState<'' | '设计' | '校核' | '审查'>('')
  const [suggestedStart, setSuggestedStart] = useState('')
  const [suggestedEnd, setSuggestedEnd] = useState('')
  const [reason, setReason] = useState('')
  const [affectedSummary, setAffectedSummary] = useState('')

  if (!task) return null

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    try {
      createTimeAdjustmentSuggestion(
        {
          projectId,
          stageId,
          taskId: task.id,
          phase: phase || undefined,
          suggestedStart: suggestedStart || task.plannedStart || task.deadline,
          suggestedEnd: suggestedEnd || task.plannedEnd || task.deadline,
          reason,
          affectedSummary: affectedSummary || task.title,
        },
        actorId,
      )
      setReason('')
      setAffectedSummary('')
      onSubmitted()
      onOpenChange(false)
      notify.success('已提出时间调整建议', {
        description: '建议已转交对应专业负责人处理；生效前继续显示当前批准日期。',
      })
    } catch (error) {
      notify.error(messageOf(error, '提交时间调整建议失败'))
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-lg"
        footer={
          <DialogFooter>
            <Button type="submit" form="time-adjustment-form">提交建议</Button>
          </DialogFooter>
        }
      >
        <DialogHeader>
          <DialogTitle>提出时间调整建议</DialogTitle>
          <DialogDescription>
            任务「{task.title}」当前批准日期：{task.plannedStart ?? '—'} 至 {task.plannedEnd ?? task.deadline}。提出建议不会直接覆盖已批准计划。
          </DialogDescription>
        </DialogHeader>
        <form id="time-adjustment-form" className="space-y-3" onSubmit={handleSubmit}>
          <Select
            label="涉及环节（选填）"
            value={phase}
            onChange={(val) => setPhase(val as '' | '设计' | '校核' | '审查')}
            options={[
              { value: '', label: '整个任务周期' },
              { value: '设计', label: '设计环节' },
              { value: '校核', label: '校核环节' },
              { value: '审查', label: '审查环节' },
            ]}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="建议开始日期" htmlFor="adj-start" required>
              <DatePicker
                id="adj-start"
                required
                value={suggestedStart || task.plannedStart || ''}
                onChange={setSuggestedStart}
              />
            </FormField>
            <FormField label="建议完成日期" htmlFor="adj-end" required>
              <DatePicker
                id="adj-end"
                required
                value={suggestedEnd || task.plannedEnd || task.deadline}
                onChange={setSuggestedEnd}
              />
            </FormField>
          </div>
          <FormField label="调整原因" htmlFor="adj-reason" required>
            <Textarea
              id="adj-reason"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="说明原安排不合理之处、前置输入延迟或校审资源冲突"
            />
          </FormField>
          <FormField label="影响事项说明" htmlFor="adj-affected">
            <Input
              id="adj-affected"
              value={affectedSummary}
              onChange={(e) => setAffectedSummary(e.target.value)}
              placeholder="例如：影响下游水工校核与跨专业提资节点"
            />
          </FormField>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function TimeAdjustmentSuggestionsPanel({
  projectId,
  stageId,
  tasks,
  people,
  actorId,
  taskIdFilter,
  onChanged,
}: {
  projectId: string
  stageId: string
  tasks: Task[]
  people: Person[]
  actorId: string
  taskIdFilter?: string
  onChanged: () => void
}) {
  const [decisionNotes, setDecisionNotes] = useState<Record<string, string>>({})
  const suggestions = listTimeAdjustmentSuggestions(projectId, stageId).filter(
    (item) => !taskIdFilter || item.taskId === taskIdFilter,
  )
  const peopleById = new Map(people.map((p) => [p.id, p.name]))
  const taskById = new Map(tasks.map((t) => [t.id, t]))

  if (!suggestions.length) {
    return (
      <Panel className="p-4">
        <SectionHeading level={3} title="时间调整建议" icon={CalendarClock} badge={<ToneBadge tone="neutral">0 条</ToneBadge>} />
        <Empty title="暂无时间调整建议" detail="发现安排不合理时，可从任务详情或甘特行提出调整建议，由对应专业负责人采纳、退回或转入设总计划变更。" className="min-h-[120px]" />
      </Panel>
    )
  }

  const handleDecide = (id: string, decision: '采纳' | '退回' | '转计划变更') => {
    try {
      decideTimeAdjustmentSuggestion(id, decision, decisionNotes[id] ?? '', actorId)
      onChanged()
      notify.success(
        decision === '采纳'
          ? '已采纳时间调整建议'
          : decision === '退回'
            ? '已退回时间调整建议'
            : '已转入设总计划变更流程',
      )
    } catch (error) {
      notify.error(messageOf(error, '处理建议失败'))
    }
  }

  return (
    <Panel className="space-y-3 p-4">
      <SectionHeading
        level={3}
        title="时间调整建议处理"
        icon={SlidersHorizontal}
        badge={<ToneBadge tone="brand">{suggestions.length} 条</ToneBadge>}
      />
      <div className="space-y-2.5">
        {suggestions.map((item) => {
          const task = taskById.get(item.taskId)
          return (
            <article key={item.id} className="space-y-2 rounded-xl border border-border bg-muted/15 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-control font-semibold text-foreground">
                    {task?.title ?? item.taskId}{item.phase ? ` · ${item.phase}环节` : ''}
                  </strong>
                  <Status value={item.status} />
                </div>
                <span className="text-supporting text-muted-foreground">
                  提出人：{peopleById.get(item.proposerId) ?? item.proposerId}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-supporting">
                <span className="text-muted-foreground">
                  原批准日期：<span className="tabular font-medium text-foreground">{item.originalStart} 至 {item.originalEnd}</span>
                </span>
                <span className="text-primary">
                  拟改日期：<span className="tabular font-semibold">{item.suggestedStart} 至 {item.suggestedEnd}</span>
                </span>
              </div>
              <p className="text-supporting text-muted-foreground">
                原因：{item.reason} · 影响事项：{item.affectedSummary}
              </p>
              {item.decisionNote ? (
                <p className="text-supporting text-foreground">
                  处理意见（{peopleById.get(item.decidedBy ?? '') ?? '负责人'}）：{item.decisionNote}
                </p>
              ) : null}
              {item.status === '待处理' && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Input
                    value={decisionNotes[item.id] ?? ''}
                    onChange={(e) => setDecisionNotes((prev) => ({ ...prev, [item.id]: e.target.value }))}
                    placeholder="填写处理意见或退回原因"
                    className="h-8 min-w-[200px] flex-1 text-supporting"
                  />
                  <Button type="button" size="xs" onClick={() => handleDecide(item.id, '采纳')}>
                    采纳
                  </Button>
                  <Button type="button" size="xs" variant="outline" onClick={() => handleDecide(item.id, '转计划变更')}>
                    转设总计划变更
                  </Button>
                  <Button type="button" size="xs" variant="ghost" onClick={() => handleDecide(item.id, '退回')}>
                    退回
                  </Button>
                </div>
              )}
              {item.status === '已采纳' && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-info-soft/50 px-2.5 py-1.5 text-supporting">
                  <span className="inline-flex items-center gap-1 text-info">
                    <Clock3 size={13} aria-hidden="true" />
                    已采纳调整，等待受影响人员确认生效
                  </span>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      confirmAffectedTimeAdjustment(item.id, actorId)
                      onChanged()
                      notify.success('已确认受影响调整，日期正式生效并同步甘特与日历')
                    }}
                    className="gap-1"
                  >
                    <Check size={12} />
                    确认生效
                  </Button>
                </div>
              )}
            </article>
          )
        })}
      </div>
    </Panel>
  )
}
