import { ScrollArea } from '@swhi/system-ui/ui/scroll-area'
import {
  onTableViewportKeyDown,
  WorkspaceSearch,
  WorkspaceSplit,
  WorkspaceTabs,
  WorkspaceToolbar,
} from '@swhi/system-ui/patterns/workspace'
import { SelectionList, SelectionListEmpty, SelectionRow } from '@swhi/system-ui/patterns/selection-list'
import { RecordMotionItem } from '@swhi/system-ui/patterns/record-motion'
import { matchesWorkspaceSearch } from '@swhi/system-ui/lib/workspace-search'
import { cn } from '@swhi/system-ui/lib/cn'
import { useEffect, useId, useRef, useState, type FormEvent, type PointerEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AnimatePresence } from '@swhi/system-ui/motion'
import {
  ArrowDownToLine,
  Check,
  Clock3,
  CircleHelp,
  ListChecks,
  Plus,
  Send,
  Undo2,
} from '@swhi/system-ui/icons'
import { useShallow } from 'zustand/react/shallow'
import {
  DetailPlaceholder,
  KeyValue,
  MetricCard,
  PageHeader,
  Panel,
  PageLayout,
  SectionHeading,
  Select,
  SelectControl,
  Status,
} from '@swhi/system-ui/patterns/patterns'
import { Button } from '@swhi/system-ui/ui/button'
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from '@swhi/system-ui/ui/item'
import { DatePicker } from '@swhi/system-ui/ui/date-picker'
import { Input } from '@swhi/system-ui/ui/input'
import { FormField } from '@swhi/system-ui/patterns/form'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import { Checkbox } from '@swhi/system-ui/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@swhi/system-ui/ui/dialog'
import { Popover, PopoverContent, PopoverTrigger } from '@swhi/system-ui/ui/popover'
import { Tabs, TabsContent, TabsTrigger } from '@swhi/system-ui/ui/tabs'
import { useProduction } from '@/stores/production'
import { notify, messageOf } from '@swhi/system-ui/lib/feedback'
import { useConfirm } from '@swhi/system-ui/patterns/confirm-context'
import { useOperations } from '@/stores/operations'
import type { ActualHourBatch, ActualHourEntry, WorkCategory } from '@/types/domain'
import { exportCsvFile, isLeafTask, today } from '@/app/utils'

const categories: WorkCategory[] = ['设计', '校核', '审查', '外业', '协调', '其他']
const stageName = (stages: Array<{ id: string; name: string }>, id: string) => stages.find((stage) => stage.id === id)?.name ?? '未知阶段'
const batchStatus = (entry: ActualHourEntry, batches: ActualHourBatch[]) => batches.find((batch) => batch.id === entry.batchId)?.status ?? '草稿'

export function PersonalHours() {
  const production = useProduction((state) => state.data)
  const actorId = useProduction((state) => state.actorId)
  const [searchParams] = useSearchParams()
  const focusedBatchId = searchParams.get('batch') ?? ''
  const confirm = useConfirm()
  const operations = useOperations((state) => state.data)
  const actions = useOperations(useShallow((state) => ({
    saveHourDraft: state.saveHourDraft, submitHours: state.submitHours, withdrawHours: state.withdrawHours,
    editReturnedHour: state.editReturnedHour, resubmitHours: state.resubmitHours,
    requestHourCorrection: state.requestHourCorrection, submitHourCorrection: state.submitHourCorrection,
  })))
  const accessibleProjects = production?.projects.filter((project) => project.accessible) ?? []
  const [selectedProjectId, setProjectId] = useState(() => accessibleProjects[0]?.id ?? '')
  const [selectedStageId, setStageId] = useState(() => {
    const firstProj = accessibleProjects[0]
    return firstProj ? (production?.stages.find((stage) => stage.projectId === firstProj.id)?.id ?? '') : ''
  })
  const projectId = accessibleProjects.some((item) => item.id === selectedProjectId)
    ? selectedProjectId
    : (accessibleProjects[0]?.id ?? '')
  const stages = production?.stages.filter((stage) => stage.projectId === projectId) ?? []
  const stageId = stages.some((stage) => stage.id === selectedStageId)
    ? selectedStageId
    : (stages[0]?.id ?? '')
  const [taskId, setTaskId] = useState('')
  const [workDate, setWorkDate] = useState(today())
  const [workCategory, setWorkCategory] = useState<WorkCategory>('设计')
  const [hours, setHours] = useState('2')
  const [content, setContent] = useState('')
  const [entryError, setEntryError] = useState<{ field: 'task' | 'date' | 'hours' | 'content'; message: string } | null>(null)
  const [editError, setEditError] = useState<{ field: 'date' | 'hours' | 'content'; message: string } | null>(null)
  const [selectedDrafts, setSelectedDrafts] = useState<string[]>([])
  const [draftEditId, setDraftEditId] = useState('')
  const [savedEntry, setSavedEntry] = useState<{ id: string; token: number } | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [returnedEdit, setReturnedEdit] = useState({
    batchId: '', entryId: '', workDate: '', workCategory: '设计' as WorkCategory, hours: '', content: '',
  })
  const editTrigger = useRef<HTMLElement | null>(null)
  const [correctionReasonByBatch, setCorrectionReasonByBatch] = useState<Record<string, string>>({})

  const allProductionTasks = production?.tasks ?? []
  const assignedTasks = allProductionTasks.filter((task) => task.projectId === projectId && task.stageId === stageId && isLeafTask(task, allProductionTasks) && task.state !== '已终止' && production?.assignments.some((item) => item.taskId === task.id && item.personId === actorId))
  const entries = (operations?.entries ?? []).filter((entry) => entry.personId === actorId)
  const batches = (operations?.batches ?? []).filter((batch) => batch.submitterId === actorId)
  const selectedEditBatch = batches.find((batch) => batch.id === returnedEdit.batchId)
  const selectedEditEntry = operations?.entries.find((entry) => entry.id === returnedEdit.entryId)
  const changeProject = (id: string) => {
    setProjectId(id)
    const nextStage = production?.stages.find((stage) => stage.projectId === id)
    setStageId(nextStage?.id ?? '')
    setTaskId('')
  }
  const focusedBatchFirstEntryId = focusedBatchId
    ? batches.find((batch) => batch.id === focusedBatchId)?.lineIds[0] ?? ''
    : ''
  const highlightedEntryId = savedEntry?.id ?? (focusedBatchFirstEntryId || null)
  useEffect(() => {
    if (!focusedBatchFirstEntryId) return
    const node = document.getElementById(`hour-entry-${focusedBatchFirstEntryId}`)
    if (node) {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      node.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' })
    }
  }, [focusedBatchFirstEntryId])
  useEffect(() => {
    if (!savedEntry) return
    const node = document.getElementById(`hour-entry-${savedEntry.id}`)
    if (node) {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      node.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' })
    }
    const timer = window.setTimeout(() => setSavedEntry(null), 1700)
    return () => window.clearTimeout(timer)
  }, [savedEntry])
  const run = <T,>(command: () => T, success: string, onDone?: (result: T) => void): boolean => {
    try {
      const result = command()
      notify.success(success)
      onDone?.(result)
      return true
    } catch (cause) {
      notify.error(messageOf(cause, '操作失败，请检查后重试。'))
      return false
    }
  }
  const withdrawBatch = async (batch: ActualHourBatch) => {
    const confirmed = await confirm({
      title: '撤回这个工时批次？',
      description: `批次将退回草稿，${batch.periodStart} 至 ${batch.periodEnd} 的明细可再次修改。`,
      details: '撤回会保留本次提交快照和审批记录。',
      confirmLabel: '撤回批次',
      tone: 'danger',
    })
    if (!confirmed) return
    run(() => actions.withdrawHours(batch.id, actorId), '批次已撤回，明细返回草稿并保留提交快照。')
  }
  const validateEntry = () => {
    if (!taskId) return { field: 'task' as const, message: '请选择一项本人任命的任务。' }
    if (!workDate) return { field: 'date' as const, message: '请选择工作日期。' }
    if (!hours || !Number.isFinite(Number(hours)) || Number(hours) <= 0 || Number(hours) > 24) {
      return { field: 'hours' as const, message: '实际小时需大于 0，且不超过 24。' }
    }
    if (!content.trim()) return { field: 'content' as const, message: '请填写实际工作内容与对应成果。' }
    return null
  }
  const save = (event: FormEvent) => {
    event.preventDefault()
    const error = validateEntry()
    if (error) {
      setEntryError(error)
      if (error.field === 'task') document.querySelector<HTMLElement>('#hour-entry-form [aria-label="本人任命任务"]')?.focus()
      else document.getElementById(`hour-entry-${error.field}`)?.focus()
      return
    }
    setEntryError(null)
    run(
      () => actions.saveHourDraft(actorId, { projectId, stageId, taskId, workDate, workCategory, hours: Number(hours), content }, draftEditId || undefined),
      '工时已保存为草稿；保存不会触发审批。',
      (entry) => {
        setDraftEditId('')
        setHours('')
        setContent('')
        setSavedEntry({ id: entry.id, token: Date.now() })
      },
    )
  }
  const draftIds = entries.filter((entry) => !entry.batchId || batches.some((batch) => batch.id === entry.batchId && batch.status === '已撤回')).map((entry) => entry.id)
  const validDraftIdSet = new Set(draftIds)
  const activeSelectedDrafts = selectedDrafts.filter((id) => validDraftIdSet.has(id))
  const approvedHours = entries.reduce((sum, entry) => sum + (entry.batchId && batches.some((batch) => batch.id === entry.batchId && batch.status === '已审批' && !batch.supersededByBatchId) ? entry.hours : 0), 0)
  const projectName = (id: string) => accessibleProjects.find((item) => item.id === id)?.name ?? '未知项目'
  const showEdit = (batch: ActualHourBatch, entry: ActualHourEntry) => {
    editTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setEditError(null)
    setReturnedEdit({
      batchId: batch.id,
      entryId: entry.id,
      workDate: entry.workDate,
      workCategory: entry.workCategory,
      hours: String(entry.hours),
      content: entry.content,
    })
    setEditOpen(true)
  }
  const saveEdit = (event: FormEvent) => {
    event.preventDefault()
    if (!selectedEditBatch || !selectedEditEntry) return
    const { workDate, workCategory, content, hours } = returnedEdit
    const amount = Number(hours)
    const error = !workDate ? { field: 'date' as const, message: '请选择工作日期。' }
      : !hours || !Number.isFinite(amount) || amount <= 0 || amount > 24 ? { field: 'hours' as const, message: '实际小时需大于 0，且不超过 24。' }
        : !content.trim() ? { field: 'content' as const, message: '请填写实际工作内容。' }
          : null
    setEditError(error)
    if (error) {
      document.getElementById(`hour-edit-${error.field}`)?.focus()
      return
    }
    run(
      () => actions.editReturnedHour(selectedEditBatch.id, selectedEditEntry.id, actorId, { workDate, workCategory, hours: amount, content }),
      '明细已保存；请检查整批内容后重新提交。',
      () => {
        setEditOpen(false)
        setSavedEntry({ id: selectedEditEntry.id, token: Date.now() })
      },
    )
  }
  const [chainMode, setChainMode] = useState<'hover' | 'pinned' | null>(null)
  const chainTitleId = useId()
  const chainCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const chainOpenedByHover = useRef(false)
  const cancelChainClose = () => {
    if (chainCloseTimer.current !== null) {
      clearTimeout(chainCloseTimer.current)
      chainCloseTimer.current = null
    }
  }
  const openChainOnHover = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== 'mouse') return
    cancelChainClose()
    if (chainMode !== null) return
    chainOpenedByHover.current = true
    setChainMode('hover')
  }
  const closeChainOnHover = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== 'mouse' || chainMode !== 'hover') return
    cancelChainClose()
    chainCloseTimer.current = setTimeout(() => {
      chainCloseTimer.current = null
      setChainMode((mode) => mode === 'hover' ? null : mode)
    }, 150)
  }
  const changeChainOpen = (open: boolean) => {
    cancelChainClose()
    if (open) chainOpenedByHover.current = false
    setChainMode(open ? 'pinned' : null)
  }
  useEffect(() => () => {
    if (chainCloseTimer.current !== null) clearTimeout(chainCloseTimer.current)
  }, [])

  if (!production || !operations) return null

  return (
    <PageLayout contentClassName="max-lg:pb-24">
      <PageHeader title="个人工时" />

      <div className="grid shrink-0 grid-cols-3 gap-2 sm:gap-3">
        <MetricCard compact label="已审批小时" value={approvedHours.toFixed(1)} icon={Clock3} tone="success" />
        <MetricCard
          compact
          label="退回待处理"
          value={batches.filter((batch) => ['核对退回', '审批退回'].includes(batch.status)).length}
          icon={Undo2}
          tone="warning"
        />
        <MetricCard compact label="未提交明细" value={draftIds.length} icon={ListChecks} tone="info" />
      </div>

      <div className="flex shrink-0 items-center gap-2 px-0.5 text-supporting text-muted-foreground">
        <Clock3 size={14} className="shrink-0" aria-hidden="true" />
        <span>按项目阶段和专业负责人自动拆批；原批次意见与提交快照会保留。</span>
      </div>

      <div className="grid min-h-0 flex-1 gap-4 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <Panel className="flex min-h-0 flex-col overflow-hidden">
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border p-4">
            <SectionHeading title="新增实际工时" />
            <Popover open={chainMode !== null} onOpenChange={changeChainOpen}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 shrink-0 text-muted-foreground"
                  aria-label="查看工时审批链"
                  onPointerEnter={openChainOnHover}
                  onPointerLeave={closeChainOnHover}
                  onClick={(event) => {
                    if (chainMode !== 'hover') return
                    event.preventDefault()
                    changeChainOpen(true)
                  }}
                >
                  <CircleHelp size={16} aria-hidden="true" />
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                sideOffset={8}
                className="w-80 p-4"
                aria-labelledby={chainTitleId}
                onPointerEnter={openChainOnHover}
                onPointerLeave={closeChainOnHover}
                onOpenAutoFocus={(event) => {
                  if (chainOpenedByHover.current) event.preventDefault()
                }}
                onCloseAutoFocus={(event) => {
                  if (chainOpenedByHover.current) event.preventDefault()
                }}
              >
                <p id={chainTitleId} className="text-control font-semibold text-foreground">工时审批链</p>
                <ol className="mt-3 space-y-3">
                  {[
                    ['填报人保存并提交', '提交批次按项目阶段、专业和负责人分组。'],
                    ['专业负责人核对', '本人不得核对自己的工时；退回后整批修改并重新核对。'],
                    ['生产管理正式审批', '审批通过后才进入正式统计；已审批更正走同一审批链。'],
                  ].map(([title, description], index) => (
                    <li className="flex gap-2.5" key={title}>
                      <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-accent text-supporting font-semibold tabular text-accent-foreground">
                        {index + 1}
                      </span>
                      <span className="min-w-0">
                        <strong className="block text-control font-medium text-foreground">{title}</strong>
                        <span className="mt-0.5 block text-supporting leading-relaxed text-muted-foreground">{description}</span>
                      </span>
                    </li>
                  ))}
                </ol>
              </PopoverContent>
            </Popover>
          </div>
          <form id="hour-entry-form" className="flex min-h-0 flex-1 flex-col" onSubmit={save} noValidate>
            <ScrollArea className="min-h-0 flex-1" contentClassName="flex min-h-full flex-col p-4 lg:p-5">
            <div className="grid flex-1 gap-3.5 *:min-w-0 sm:grid-cols-2 lg:grid-rows-[auto_auto_auto_minmax(0,1fr)]">
              <FormField label="项目" required>
                <SelectControl
                  label="项目"
                  value={projectId}
                  onChange={changeProject}
                  options={accessibleProjects.map((item) => ({ value: item.id, label: item.name }))}
                />
              </FormField>
              <FormField label="项目阶段" required>
                <SelectControl
                  label="项目阶段"
                  value={stageId}
                  onChange={(value) => { setStageId(value); setTaskId('') }}
                  options={stages.map((item) => ({ value: item.id, label: item.name }))}
                  disabled={!stages.length}
                />
              </FormField>
              <FormField label="任务" required error={entryError?.field === 'task' ? entryError.message : undefined}>
                <SelectControl
                  label="本人任命任务"
                  value={taskId}
                  onChange={(value) => { setTaskId(value); if (entryError?.field === 'task') setEntryError(null) }}
                  options={[{ value: '', label: '选择本人任命的任务' }, ...assignedTasks.map((item) => ({ value: item.id, label: item.title }))]}
                  disabled={!assignedTasks.length}
                />
              </FormField>
              <FormField label="工作日期" htmlFor="hour-entry-date" required error={entryError?.field === 'date' ? entryError.message : undefined}>
                <DatePicker
                  id="hour-entry-date"
                  value={workDate}
                  max={today()}
                  onChange={(value) => { setWorkDate(value); if (entryError?.field === 'date') setEntryError(null) }}
                  className="h-10 text-control"
                  required
                />
              </FormField>
              <FormField label="工作类别" required>
                <SelectControl
                  label="工作类别"
                  value={workCategory}
                  onChange={(value) => setWorkCategory(value as WorkCategory)}
                  options={categories.map((value) => ({ value, label: value }))}
                />
              </FormField>
              <FormField label="实际小时" htmlFor="hour-entry-hours" required error={entryError?.field === 'hours' ? entryError.message : undefined}>
                <Input
                  id="hour-entry-hours"
                  aria-invalid={entryError?.field === 'hours' || undefined}
                  type="number"
                  min="0.01"
                  max="24"
                  step="0.01"
                  value={hours}
                  onChange={(event) => { setHours(event.target.value); if (entryError?.field === 'hours') setEntryError(null) }}
                  className="h-10 text-control tabular"
                  required
                />
              </FormField>
              <FormField
                label="实际工作内容"
                htmlFor="hour-entry-content"
                required
                className="sm:col-span-2 lg:flex lg:min-h-0 lg:flex-col"
                contentClassName="lg:min-h-0 lg:flex-1"
                error={entryError?.field === 'content' ? entryError.message : undefined}
              >
                <Textarea
                  id="hour-entry-content"
                  aria-invalid={entryError?.field === 'content' || undefined}
                  rows={3}
                  maxLength={2000}
                  value={content}
                  onChange={(event) => { setContent(event.target.value); if (entryError?.field === 'content') setEntryError(null) }}
                  placeholder="描述当天实际完成的工作与对应成果"
                  className="min-h-20 text-control lg:min-h-[120px] lg:flex-1 lg:resize-none"
                  required
                />
              </FormField>
            </div>
            </ScrollArea>
            <div className="z-30 flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border/80 bg-card/95 px-4 py-3 backdrop-blur-sm max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:shadow-float print:hidden">
              <span className="text-supporting leading-relaxed text-muted-foreground max-lg:hidden">
                当日跨项目合计不得超过 24 小时；未来日期和 0 小时会被拦截。
              </span>
              <div className="flex items-center gap-2 max-lg:ml-auto">
                {draftEditId ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setDraftEditId('')
                      setHours('2')
                      setContent('')
                      setEntryError(null)
                    }}
                  >
                    取消编辑
                  </Button>
                ) : null}
                <Button type="submit">
                  <Plus size={14} aria-hidden="true" />
                  {draftEditId ? '保存草稿修改' : '保存工时草稿'}
                </Button>
              </div>
            </div>
          </form>
        </Panel>

        <Panel className="flex min-h-0 flex-col overflow-hidden">
          <div className="flex shrink-0 flex-wrap items-start justify-between gap-3 border-b border-border p-4">
            <SectionHeading
              title="我的工时明细"
              description="可多选草稿后统一提交；被退回的批次需修改后整批重提。"
            />
            <Button
              type="button"
              disabled={!activeSelectedDrafts.length}
              onClick={() => { if (run(() => actions.submitHours(actorId, activeSelectedDrafts), '工时已按阶段及专业拆分成核对批次。')) setSelectedDrafts([]) }}
            >
              <Send size={14} aria-hidden="true" />
              提交所选 {activeSelectedDrafts.length || ''}
            </Button>
          </div>
          <ScrollArea className="min-h-0 flex-1" contentClassName="relative divide-y divide-border/80" viewportProps={{ role: 'list', tabIndex: 0, onKeyDown: onTableViewportKeyDown, 'aria-label': '我的工时明细' }}>
          <AnimatePresence initial={false} mode="popLayout">
          {[...entries].sort((a, b) => b.workDate.localeCompare(a.workDate) || b.updatedAt.localeCompare(a.updatedAt)).map((entry) => {
            const batch = batches.find((item) => item.id === entry.batchId)
            const isDraft = !batch || batch.status === '已撤回'
            const editable = Boolean(batch && ['核对退回', '审批退回', '更正草稿'].includes(batch.status))
            const firstBatchEntry = !batch || batch.lineIds[0] === entry.id
            return (
              <RecordMotionItem key={entry.id} role="listitem" id={`hour-entry-${entry.id}`} animateLayout={entries.length <= 60}>
                <Item className={cn('items-start gap-3 rounded-none px-4 py-3.5 transition-colors hover:bg-surface-secondary/60', highlightedEntryId === entry.id && 'app-highlight')}>
                  <div className="mt-0.5 flex w-4 shrink-0 justify-center">
                    {isDraft ? (
                      <Checkbox
                        aria-label={`选择${entry.workDate}工时明细`}
                        checked={activeSelectedDrafts.includes(entry.id)}
                        onCheckedChange={(checked) => setSelectedDrafts((current) => checked === true ? [...new Set([...current.filter((id) => validDraftIdSet.has(id)), entry.id])] : current.filter((id) => id !== entry.id))}
                      />
                    ) : (
                      <span className="mt-2 size-1.5 rounded-full bg-muted-foreground/40" aria-hidden="true" />
                    )}
                  </div>
                  <ItemContent className="min-w-0 gap-1.5">
                    <ItemTitle className="min-w-0 flex-wrap font-semibold">
                      {production.tasks.find((task) => task.id === entry.taskId)?.title ?? '任务已归档'}
                    </ItemTitle>
                    <ItemDescription>{entry.content}</ItemDescription>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-supporting text-muted-foreground">
                      <time className="tabular" dateTime={entry.workDate}>{entry.workDate}</time>
                      <span className="min-w-0 truncate">{projectName(entry.projectId)} · {stageName(production.stages, entry.stageId)}</span>
                      <span>{entry.workCategory}</span>
                    </div>
                    {batch?.verificationNote || batch?.approvalNote || batch?.correctionReason ? (
                      <div className="mt-1 space-y-0.5 border-t border-border pt-2 text-supporting leading-relaxed text-muted-foreground">
                        {batch.verificationNote ? <p>核对：{batch.verificationNote}</p> : null}
                        {batch.approvalNote ? <p>审批：{batch.approvalNote}</p> : null}
                        {batch.correctionReason ? <p>更正原因：{batch.correctionReason}</p> : null}
                      </div>
                    ) : null}
                    {batch?.status === '已审批' && !batch.supersededByBatchId && firstBatchEntry ? (
                      <div className="mt-1 flex flex-wrap items-end gap-2 border-t border-border pt-2">
                        <Input
                          aria-label={`工时更正原因 · ${entry.workDate} · ${batch.id}`}
                          value={correctionReasonByBatch[batch.id] ?? ''}
                          onChange={(event) => setCorrectionReasonByBatch((current) => ({ ...current, [batch.id]: event.target.value }))}
                          placeholder="填写更正原因"
                          className="h-8 w-full max-w-[240px] text-control"
                        />
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 px-2 text-control"
                          type="button"
                          disabled={!(correctionReasonByBatch[batch.id] ?? '').trim()}
                          onClick={() => {
                            const reason = correctionReasonByBatch[batch.id] ?? ''
                            if (run(() => actions.requestHourCorrection(batch.id, actorId, reason), '已生成更正草稿；原审批批次仍计入正式工时。')) setCorrectionReasonByBatch((current) => { const next = { ...current }; delete next[batch.id]; return next })
                          }}
                        >
                          发起更正
                        </Button>
                      </div>
                    ) : null}
                  </ItemContent>
                  <ItemActions className="flex-col items-end gap-1.5 max-sm:w-full max-sm:flex-row max-sm:justify-end">
                    <span className="flex items-baseline gap-1">
                      <strong className="tabular text-control font-semibold text-foreground">{entry.hours.toFixed(2)}</strong>
                      <span className="text-supporting text-muted-foreground">小时</span>
                    </span>
                    <Status value={batchStatus(entry, batches)} />
                    {isDraft ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 px-2 text-control"
                        type="button"
                        onClick={() => {
                          setDraftEditId(entry.id); setProjectId(entry.projectId); setStageId(entry.stageId); setTaskId(entry.taskId); setWorkDate(entry.workDate); setWorkCategory(entry.workCategory); setHours(String(entry.hours)); setContent(entry.content)
                          document.getElementById('hour-entry-form')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
                        }}
                      >
                        编辑草稿
                      </Button>
                    ) : editable && batch ? (
                      <Button variant="ghost" size="sm" className="h-8 px-2 text-control" type="button" onClick={() => showEdit(batch, entry)}>
                        修改明细
                      </Button>
                    ) : null}
                  </ItemActions>
                </Item>
              </RecordMotionItem>
            )
          })}
          </AnimatePresence>
          {!entries.length ? (
            <div className="p-2">
              <SelectionListEmpty
                title="暂无本人工时"
                detail="保存一条实际投入后，这里会显示草稿与审批历史。"
                icon={<ListChecks size={18} strokeWidth={1.75} aria-hidden="true" />}
              />
            </div>
          ) : null}
          </ScrollArea>

        {batches.filter((batch) => batch.status === '更正草稿').map((batch) => (
          <div key={`correction-${batch.id}`} className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/30 px-4 py-3">
            <div className="min-w-0">
              <strong className="block text-control font-medium text-foreground">更正草稿 · 原批次仍有效</strong>
              <span className="mt-0.5 block text-supporting text-muted-foreground">
                {batch.correctionReason} · <span className="tabular">{batch.totalHours.toFixed(2)}</span> 小时
              </span>
            </div>
            <Button size="sm" className="h-9" type="button" onClick={() => run(() => actions.submitHourCorrection(batch.id, actorId), '更正已提交，原批次在新审批通过前保持有效。')}>
              提交更正
            </Button>
          </div>
        ))}
        {batches.filter((batch) => batch.status === '核对退回' || batch.status === '审批退回').map((batch) => (
          <div key={`resubmit-${batch.id}`} className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/30 px-4 py-3">
            <div className="min-w-0">
              <strong className="block text-control font-medium text-foreground">
                {batch.status} · <span className="tabular">{batch.periodStart}</span> 至 <span className="tabular">{batch.periodEnd}</span>
              </strong>
              <span className="mt-0.5 block text-supporting text-muted-foreground">
                {batch.verificationNote || batch.approvalNote || '请先修改明细'} · <span className="tabular">{batch.totalHours.toFixed(2)}</span> 小时
              </span>
            </div>
            <Button size="sm" className="h-9" type="button" onClick={() => run(() => actions.resubmitHours(batch.id, actorId), '退回批次已重新进入专业核对。')}>
              <Send size={13} aria-hidden="true" />
              重新提交整批
            </Button>
          </div>
        ))}
        {batches.filter((batch) => batch.status === '待专业核对').map((batch) => (
          <div key={`withdraw-${batch.id}`} className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/30 px-4 py-3">
            <div className="min-w-0">
              <strong className="block text-control font-medium text-foreground">
                待专业核对 · <span className="tabular">{batch.periodStart}</span> 至 <span className="tabular">{batch.periodEnd}</span>
              </strong>
              <span className="mt-0.5 block text-supporting text-muted-foreground">
                <span className="tabular">{batch.totalHours.toFixed(2)}</span> 小时 · {stageName(production.stages, batch.stageId)}
              </span>
            </div>
            <Button variant="outline" size="sm" className="h-9" type="button" onClick={() => void withdrawBatch(batch)}>
              <Undo2 size={13} aria-hidden="true" />
              撤回
            </Button>
          </div>
        ))}
        </Panel>
      </div>
      <Dialog open={editOpen && Boolean(selectedEditBatch && selectedEditEntry)} onOpenChange={setEditOpen}>
        <DialogContent
          className="rounded-3xl sm:max-w-lg"
          onCloseAutoFocus={(event) => {
            if (editTrigger.current?.isConnected) {
              event.preventDefault()
              editTrigger.current.focus({ preventScroll: true })
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>修改退回明细</DialogTitle>
            <DialogDescription>
              {selectedEditBatch?.verificationNote || selectedEditBatch?.approvalNote || '更正草稿'}
            </DialogDescription>
          </DialogHeader>
          <form className="space-y-3" onSubmit={saveEdit} noValidate>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="工作日期" htmlFor="hour-edit-date" error={editError?.field === 'date' ? editError.message : undefined}>
                <DatePicker
                  id="hour-edit-date"
                  autoFocus
                  max={today()}
                  value={returnedEdit.workDate}
                  onChange={(workDate) => {
                    setReturnedEdit((current) => ({ ...current, workDate }))
                    if (editError?.field === 'date') setEditError(null)
                  }}
                  className="h-10 text-control"
                  required
                />
              </FormField>
              <FormField label="工作类别">
                <SelectControl
                  label="工作类别"
                  value={returnedEdit.workCategory}
                  onChange={(value) => setReturnedEdit((current) => ({ ...current, workCategory: value as WorkCategory }))}
                  options={categories.map((value) => ({ value, label: value }))}
                />
              </FormField>
              <FormField label="实际小时" htmlFor="hour-edit-hours" error={editError?.field === 'hours' ? editError.message : undefined}>
                <Input
                  id="hour-edit-hours"
                  aria-invalid={editError?.field === 'hours' || undefined}
                  type="number"
                  min="0.01"
                  max="24"
                  step="0.01"
                  value={returnedEdit.hours}
                  onChange={(event) => {
                    const hours = event.target.value
                    setReturnedEdit((current) => ({ ...current, hours }))
                    if (editError?.field === 'hours') setEditError(null)
                  }}
                  className="h-10 text-control tabular"
                  required
                />
              </FormField>
              <FormField label="工作内容" htmlFor="hour-edit-content" className="sm:col-span-2" error={editError?.field === 'content' ? editError.message : undefined}>
                <Textarea
                  id="hour-edit-content"
                  aria-invalid={editError?.field === 'content' || undefined}
                  rows={3}
                  value={returnedEdit.content}
                  onChange={(event) => {
                    const content = event.target.value
                    setReturnedEdit((current) => ({ ...current, content }))
                    if (editError?.field === 'content') setEditError(null)
                  }}
                  className="min-h-20 text-control lg:min-h-[120px] lg:flex-1 lg:resize-none"
                  required
                />
              </FormField>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
              <span className="text-supporting leading-relaxed text-muted-foreground">
                本次保存保留之前的明细快照；重新提交后整批回到专业核对。
              </span>
              <Button type="submit">
                <Check size={14} aria-hidden="true" />
                保存明细
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </PageLayout>
  )
}

export function HoursReview() {
  const production = useProduction((state) => state.data)
  const actorId = useProduction((state) => state.actorId)
  const operations = useOperations((state) => state.data)
  const actions = useOperations(useShallow((state) => ({ verifyHours: state.verifyHours, approveHours: state.approveHours })))
  const [params, setParams] = useSearchParams()
  const search = params.get('q') ?? ''
  const personFilter = params.get('person') ?? ''
  const departmentFilter = params.get('department') ?? ''
  const stageFilter = params.get('stage') ?? ''
  const periodFilter = params.get('period') ?? ''
  const updateParam = (key: string, value: string) => setParams((current) => {
    const next = new URLSearchParams(current)
    if (value) next.set(key, value)
    else next.delete(key)
    return next
  }, { replace: true })
  const setSearch = (value: string) => updateParam('q', value)
  const setPersonFilter = (value: string) => updateParam('person', value)
  const setDepartmentFilter = (value: string) => updateParam('department', value)
  const setStageFilter = (value: string) => updateParam('stage', value)
  const setPeriodFilter = (value: string) => updateParam('period', value)
  const clearFilters = () => setParams((current) => {
    const next = new URLSearchParams(current)
    for (const key of ['department', 'person', 'stage', 'period']) next.delete(key)
    return next
  }, { replace: true })
  const chooseTab = (value: string) => setParams((current) => {
    const next = new URLSearchParams(current)
    next.set('tab', value)
    next.delete('batch')
    return next
  }, { replace: true })
  const selectBatch = (tab: string, batchId: string) => setParams((current) => {
    const next = new URLSearchParams(current)
    next.set('tab', tab)
    next.set('batch', batchId)
    return next
  }, { replace: true })
  const activeTab = (params.get('tab') === 'approval' ? 'approval' : params.get('tab') === 'history' ? 'history' : 'verification') as 'verification' | 'approval' | 'history'
  const [noteByBatch, setNoteByBatch] = useState<Record<string, string>>({})
  const batches = operations?.batches ?? []
  const byId = new Map((production?.people ?? []).map((person) => [person.id, person.name]))
  const projectById = new Map((production?.projects ?? []).map((project) => [project.id, project.name]))
  const selectedId = params.get('batch') ?? ''
  const filtered = batches.filter((batch) => activeTab === 'verification'
    ? batch.verifierId === actorId && batch.status === '待专业核对'
    : activeTab === 'approval'
      ? batch.approverId === actorId && batch.status === '待正式审批'
      : batch.verifierId === actorId || batch.approverId === actorId || batch.submitterId === actorId)
    .filter((batch) => {
      const submitter = production?.people.find((person) => person.id === batch.submitterId)
      const stageKey = `${batch.projectId}::${batch.stageId}`
      const overlapsPeriod = !periodFilter || batch.periodStart.slice(0, 7) <= periodFilter && batch.periodEnd.slice(0, 7) >= periodFilter
      return matchesWorkspaceSearch(search, submitter?.name, projectById.get(batch.projectId), batch.periodStart, batch.periodEnd) && (!personFilter || batch.submitterId === personFilter) && (!departmentFilter || submitter?.department === departmentFilter) && (!stageFilter || stageKey === stageFilter) && overlapsPeriod
    })
  const selected = filtered.find((batch) => batch.id === selectedId) ?? filtered[0]
  const note = selected ? noteByBatch[selected.id] ?? '' : ''
  const canDecide = Boolean(selected && ((activeTab === 'verification' && selected.status === '待专业核对' && selected.verifierId === actorId) || (activeTab === 'approval' && selected.status === '待正式审批' && selected.approverId === actorId)))
  const updateNote = (value: string) => {
    if (selected) setNoteByBatch((current) => ({ ...current, [selected.id]: value }))
  }
  const lines = selected?.lineIds.map((id) => operations?.entries.find((entry) => entry.id === id)).filter((entry): entry is ActualHourEntry => Boolean(entry)) ?? []
  const run = (conclusion: '通过' | '退回') => {
    if (!selected) return
    try {
      if (activeTab === 'verification') actions.verifyHours(selected.id, actorId, conclusion, note)
      else actions.approveHours(selected.id, actorId, conclusion, note)
      notify.success(
        conclusion === '通过' ? '工时批次已通过' : '批次已退回填报人修改',
        { description: conclusion === '通过' ? '下一环节待办已更新。' : '提交版本与本次意见已保留。' },
      )
      setNoteByBatch((current) => ({ ...current, [selected.id]: '' }))
    } catch (cause) { notify.error(messageOf(cause, '办理失败，请检查后重试。')) }
  }
  const exportCsv = () => {
    if (!selected) return
    const rows = lines.map((line) => [
      byId.get(selected.submitterId) ?? '',
      projectById.get(selected.projectId) ?? '',
      production?.disciplines.find((item) => item.id === selected.disciplineId)?.name ?? '',
      line.workDate,
      production?.tasks.find((task) => task.id === line.taskId)?.title ?? '',
      line.workCategory,
      String(line.hours),
      line.content,
    ])
    exportCsvFile(`工时批次-${selected.id}.csv`, ['填报人', '项目', '专业', '日期', '任务', '类别', '小时', '工作内容'], rows)
    notify.info('已导出当前工时批次明细 CSV。')
  }
  if (!production || !operations) return null

  const correctedSource = selected?.reversalOfBatchId
    ? batches.find((item) => item.id === selected.reversalOfBatchId)
    : undefined

  const tabs = [
    ['verification', '专业核对', batches.filter((item) => item.verifierId === actorId && item.status === '待专业核对').length],
    ['approval', '正式审批', batches.filter((item) => item.approverId === actorId && item.status === '待正式审批').length],
    ['history', '我参与', batches.filter((item) => item.verifierId === actorId || item.approverId === actorId || item.submitterId === actorId).length],
  ] as const

  const hasActiveFilters = Boolean(search.trim() || departmentFilter || personFilter || stageFilter || periodFilter)
  const reviewContent = (
    <WorkspaceSplit className="lg:h-full">
      <SelectionList
        title={activeTab === 'verification' ? '待专业核对' : activeTab === 'approval' ? '待正式审批' : '历史批次'}
        count={`${filtered.length} 项`}
        icon={<Clock3 />}
        ariaLabel="工时批次列表"
        empty={
          filtered.length ? undefined : (
            <SelectionListEmpty
              title={hasActiveFilters ? '没有符合筛选条件的批次' : '当前没有待办批次'}
              detail={hasActiveFilters ? '请调整或清除筛选条件后再查看。' : '当前身份没有分配到此环节的批次。'}
              action={hasActiveFilters ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSearch('')
                    clearFilters()
                  }}
                >
                  清除筛选
                </Button>
              ) : undefined}
            />
          )
        }
      >
        {filtered.map((batch) => (
          <SelectionRow
            key={batch.id}
            selected={selected?.id === batch.id}
            onClick={() => selectBatch(activeTab, batch.id)}
            title={byId.get(batch.submitterId) ?? '未知人员'}
            status={<Status value={batch.status} />}
            meta={`${projectById.get(batch.projectId)} · ${production.disciplines.find((item) => item.id === batch.disciplineId)?.name}`}
            footer={
              <>
                <span className="truncate tabular">{batch.periodStart} 至 {batch.periodEnd}</span>
                <span className="shrink-0 tabular">{batch.totalHours.toFixed(2)} 小时</span>
              </>
            }
          />
        ))}
      </SelectionList>

      {selected ? (
        <Panel className="min-h-0 min-w-0 flex flex-col">
          <ScrollArea className="flex-1" contentClassName="space-y-5 p-4 pb-6 lg:p-5 lg:pb-6" viewportProps={{ role: 'region', tabIndex: 0, onKeyDown: onTableViewportKeyDown, 'aria-label': '工时批次详情' }}>
          <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border/80 pb-4">
            <div className="min-w-0">
              <h2 className="text-balance text-detail-title font-semibold text-foreground">
                {projectById.get(selected.projectId)} · {production.stages.find((item) => item.id === selected.stageId)?.name}
              </h2>
              <p className="mt-1 text-control leading-relaxed text-muted-foreground">
                {byId.get(selected.submitterId)} · {production.disciplines.find((item) => item.id === selected.disciplineId)?.name}专业 ·{' '}
                <span className="tabular">{selected.periodStart} 至 {selected.periodEnd}</span>
              </p>
            </div>
            <Status value={selected.status} />
          </header>

          <dl className="grid gap-3 rounded-xl bg-surface-secondary p-4 sm:grid-cols-2 lg:grid-cols-4">
            <KeyValue label="本批次合计">
              <span className="flex items-baseline gap-1">
                <span className="tabular text-detail-title font-semibold text-foreground">{selected.totalHours.toFixed(2)}</span>
                <small className="text-supporting font-normal text-muted-foreground">小时</small>
              </span>
            </KeyValue>
            <KeyValue label="核对人">{byId.get(selected.verifierId)}</KeyValue>
            <KeyValue label="生产审批人">{byId.get(selected.approverId)}</KeyValue>
            <KeyValue label="当前版本">R{selected.revision}</KeyValue>
          </dl>

          <section className="space-y-2.5">
            <SectionHeading level={3} title="批次工时明细" />
            <div className="divide-y divide-border/80 rounded-xl bg-surface-secondary/75" role="list" aria-label="批次工时明细">
              {lines.map((line) => (
                <div role="listitem" key={line.id}>
                  <Item className="rounded-none px-4 py-3">
                    <ItemContent className="min-w-0 gap-1">
                      <div className="flex min-w-0 items-start justify-between gap-3">
                        <ItemTitle className="min-w-0 wrap-anywhere font-medium">
                          {production.tasks.find((task) => task.id === line.taskId)?.title ?? '任务已归档'}
                        </ItemTitle>
                        <span className="shrink-0 text-control font-semibold tabular text-foreground">{line.hours.toFixed(2)} 小时</span>
                      </div>
                      <ItemDescription>{line.content}</ItemDescription>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-supporting text-muted-foreground">
                        <time className="tabular" dateTime={line.workDate}>{line.workDate}</time>
                        <span>{line.workCategory}</span>
                      </div>
                    </ItemContent>
                  </Item>
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-3 border-t border-border/80 pt-4">
            <SectionHeading level={3} title="核对与审批留痕" />
            <div className="grid gap-3 rounded-xl bg-surface-secondary p-4 sm:grid-cols-2">
              <div>
                <span className="text-supporting font-medium tracking-wide text-muted-foreground">专业核对意见</span>
                <p className="mt-0.5 text-control leading-relaxed text-foreground">{selected.verificationNote || '尚未核对'}</p>
              </div>
              <div>
                <span className="text-supporting font-medium tracking-wide text-muted-foreground">正式审批意见</span>
                <p className="mt-0.5 text-control leading-relaxed text-foreground">{selected.approvalNote || '尚未审批'}</p>
              </div>
              {selected.correctionReason ? (
                <div>
                  <span className="text-supporting font-medium tracking-wide text-muted-foreground">更正原因</span>
                  <p className="mt-0.5 text-control leading-relaxed text-foreground">
                    {selected.correctionReason} · 原批次 {correctedSource ? `${correctedSource.periodStart} 至 ${correctedSource.periodEnd}` : '先前版本'}
                  </p>
                </div>
              ) : null}
              {selected.revisions.map((revision) => (
                <div key={revision.revision} className="rounded-lg bg-card px-3 py-2">
                  <span className="block text-supporting tabular text-muted-foreground">
                    R{revision.revision} · {revision.savedAt.slice(0, 16).replace('T', ' ')}
                  </span>
                  <p className="mt-0.5 text-control leading-relaxed text-foreground">
                    {revision.reason} · <span className="tabular">{revision.lines.reduce((sum, line) => sum + line.hours, 0).toFixed(2)}</span> 小时
                  </p>
                </div>
              ))}
            </div>
          </section>

          {canDecide ? (
            <section className="space-y-3 border-t border-border/80 pt-4">
              <SectionHeading level={3} title={activeTab === 'verification' ? '专业核对结论' : '生产管理审批结论'} />
              <FormField label="办理依据 / 退回意见" htmlFor="hours-review-note" required>
                <Textarea
                  id="hours-review-note"
                  rows={3}
                  value={note}
                  onChange={(event) => updateNote(event.target.value)}
                  placeholder="无异议也请记录核对依据；退回时说明需修改的明细"
                  className="min-h-20 text-control"
                />
              </FormField>
            </section>
          ) : null}

          <Button variant="ghost" size="sm" className="h-9 px-2 text-muted-foreground" type="button" onClick={exportCsv}>
            <ArrowDownToLine size={14} aria-hidden="true" />
            导出本批次明细
          </Button>
          </ScrollArea>
          {canDecide ? (
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border bg-card p-3 max-lg:hidden">
              <Button variant="outline" type="button" disabled={!note.trim()} onClick={() => run('退回')}>
                退回填报人
              </Button>
              <Button type="button" disabled={!note.trim()} onClick={() => run('通过')}>
                <Check size={14} aria-hidden="true" />
                {activeTab === 'verification' ? '核对通过' : '正式审批通过'}
              </Button>
            </div>
          ) : null}
        </Panel>
      ) : (
        <Panel as="div" className="flex min-h-0 flex-col overflow-hidden">
          <DetailPlaceholder
            icon={<Clock3 size={22} strokeWidth={1.5} aria-hidden="true" />}
            title="选择工时批次"
            detail="从左侧选择待办或历史批次，核对工时明细、版本留痕与审批意见。"
            items={[
              {
                icon: <ListChecks size={15} aria-hidden="true" />,
                title: '明细核对',
                detail: '按日期、任务、类别与小时逐条核对实际工作内容。',
              },
              {
                icon: <Clock3 size={15} aria-hidden="true" />,
                title: '版本与留痕',
                detail: '保留提交版本、退回原因和更正记录，便于追溯。',
              },
              {
                icon: <Check size={15} aria-hidden="true" />,
                title: '审批结论',
                detail: '填写依据后通过或退回，批次状态同步到下一环节。',
              },
            ]}
          />
        </Panel>
      )}
    </WorkspaceSplit>
  )

  return (
    <PageLayout contentClassName="max-lg:pb-24">
      <PageHeader title="工时核对与审批" />


        <Tabs value={activeTab} onValueChange={chooseTab} className="flex min-h-0 flex-1 flex-col gap-3">
          <WorkspaceToolbar
            standalone
            compactViewsLabel={tabs.find(([value]) => value === activeTab)?.[1]}
            views={
              <WorkspaceTabs aria-label="工时办理列表">
                {tabs.map(([value, label, count]) => (
                  <TabsTrigger
                    key={value}
                    value={value}
                    aria-label={value === 'history' ? '我参与的批次' : undefined}
                    className="h-8 gap-1.5 px-3 text-control"
                  >
                    {label}
                    <span className="rounded-full bg-muted px-1.5 text-supporting font-medium tabular text-muted-foreground">
                      {count}
                    </span>
                  </TabsTrigger>
                ))}
              </WorkspaceTabs>
            }
            search={
              <WorkspaceSearch
                id="hours-review-search"
                label="搜索工时批次"
                placeholder="人员、项目或日期"
                value={search}
                onChange={setSearch}
              />
            }
            primaryFilters={
              <Select
                label="提交部门"
                size="standard"
                value={departmentFilter}
                onChange={setDepartmentFilter}
                options={[
                  { value: '', label: '全部部门' },
                  ...[...new Set(production.people.map((person) => person.department))].map((value) => ({
                    value,
                    label: value,
                  })),
                ]}
              />
            }
            filters={
              <>
                <Select
                  label="提交人员"
                  size="standard"
                  value={personFilter}
                  onChange={setPersonFilter}
                  options={[
                    { value: '', label: '全部人员' },
                    ...production.people.map((person) => ({ value: person.id, label: person.name })),
                  ]}
                />
                <Select
                  label="项目阶段"
                  size="wide"
                  value={stageFilter}
                  onChange={setStageFilter}
                  options={[
                    { value: '', label: '全部项目阶段' },
                    ...production.stages.map((item) => ({
                      value: `${item.projectId}::${item.id}`,
                      label: `${projectById.get(item.projectId) ?? ''} · ${item.name}`,
                    })),
                  ]}
                />
                <FormField label="核算期间" htmlFor="hours-review-period" className="w-auto">
                  <DatePicker
                    id="hours-review-period"
                    type="month"
                    value={periodFilter}
                    onChange={setPeriodFilter}
                    className="h-10 w-[176px] text-control"
                  />
                </FormField>
              </>
            }
            filterCount={[departmentFilter, personFilter, stageFilter, periodFilter].filter(Boolean).length}
            onResetFilters={clearFilters}
          />

          {tabs.map(([value, label]) => (
            <TabsContent key={value} value={value} aria-label={label} tabIndex={0} className="m-0 min-h-0 flex-1 overflow-hidden focus-visible:outline-none">
              {reviewContent}
            </TabsContent>
          ))}
        </Tabs>

      {canDecide ? (
        <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-end gap-2 border-t border-border bg-card/95 p-3 shadow-float backdrop-blur-sm lg:hidden print:hidden">
          <Button variant="outline" type="button" disabled={!note.trim()} onClick={() => run('退回')}>
            退回填报人
          </Button>
          <Button type="button" disabled={!note.trim()} onClick={() => run('通过')}>
            <Check size={14} aria-hidden="true" />
            {activeTab === 'verification' ? '核对通过' : '正式审批通过'}
          </Button>
        </div>
      ) : null}
    </PageLayout>
  )
}
