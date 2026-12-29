import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useShallow } from 'zustand/react/shallow'
import {
  AppPage,
  PageHeader,
  ScrollArea,
  ToneBadge,
  messageOf,
  notify,
} from '@swhi/system-ui'
import { useConfirm } from '@swhi/system-ui/patterns'
import { isLeafTask, today } from '@/app/utils'
import { useOperations } from '@/stores/operations'
import { useProduction } from '@/stores/production'
import type { ActualHourBatch, ActualHourEntry, WorkCategory } from '@/types/domain'
import { PersonalHourEntriesCard } from './PersonalHourEntriesCard'
import { PersonalHourFormCard, type HourEntryFieldError } from './PersonalHourFormCard'

export function PersonalHours() {
  const production = useProduction((state) => state.data)
  const actorId = useProduction((state) => state.actorId)
  const [searchParams] = useSearchParams()
  const focusedBatchId = searchParams.get('batch') ?? ''
  const confirm = useConfirm()
  const operations = useOperations((state) => state.data)
  const actions = useOperations(
    useShallow((state) => ({
      saveHourDraft: state.saveHourDraft,
      submitHours: state.submitHours,
      withdrawHours: state.withdrawHours,
      editReturnedHour: state.editReturnedHour,
      resubmitHours: state.resubmitHours,
      requestHourCorrection: state.requestHourCorrection,
      submitHourCorrection: state.submitHourCorrection,
    })),
  )

  const accessibleProjects = production?.projects.filter((project) => project.accessible) ?? []
  const [selectedProjectId, setProjectId] = useState(() => accessibleProjects[0]?.id ?? '')
  const [selectedStageId, setStageId] = useState(() => {
    const firstProj = accessibleProjects[0]
    return firstProj
      ? (production?.stages.find((stage) => stage.projectId === firstProj.id)?.id ?? '')
      : ''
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
  const [entryError, setEntryError] = useState<HourEntryFieldError | null>(null)
  const [editError, setEditError] = useState<{
    field: 'date' | 'hours' | 'content'
    message: string
  } | null>(null)
  const [selectedDrafts, setSelectedDrafts] = useState<string[]>([])
  const [draftEditId, setDraftEditId] = useState('')
  const [savedEntry, setSavedEntry] = useState<{ id: string; token: number } | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [returnedEdit, setReturnedEdit] = useState({
    batchId: '',
    entryId: '',
    workDate: '',
    workCategory: '设计' as WorkCategory,
    hours: '',
    content: '',
  })
  const editTrigger = useRef<HTMLElement | null>(null)
  const [correctionReasonByBatch, setCorrectionReasonByBatch] = useState<Record<string, string>>({})

  const allProductionTasks = production?.tasks ?? []
  const assignedTasks = allProductionTasks.filter(
    (task) =>
      task.projectId === projectId &&
      task.stageId === stageId &&
      isLeafTask(task, allProductionTasks) &&
      task.state !== '已终止' &&
      production?.assignments.some((item) => item.taskId === task.id && item.personId === actorId),
  )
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
    ? (batches.find((batch) => batch.id === focusedBatchId)?.lineIds[0] ?? '')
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
    run(() => actions.withdrawHours(batch.id, actorId), '批次已撤回，明细返回草稿。')
  }

  const save = (event: FormEvent) => {
    event.preventDefault()
    const error: HourEntryFieldError | null = !taskId
      ? { field: 'task', message: '请选择一项本人任命的任务。' }
      : !workDate
        ? { field: 'date', message: '请选择工作日期。' }
        : !hours || !Number.isFinite(Number(hours)) || Number(hours) <= 0 || Number(hours) > 24
          ? { field: 'hours', message: '实际小时需大于 0，且不超过 24。' }
          : !content.trim()
            ? { field: 'content', message: '请填写实际工作内容与对应成果。' }
            : null
    if (error) {
      setEntryError(error)
      if (error.field === 'task') {
        document.querySelector<HTMLElement>('#hour-entry-form [aria-label="本人任命任务"]')?.focus()
      } else {
        document.getElementById(`hour-entry-${error.field}`)?.focus()
      }
      return
    }
    setEntryError(null)
    run(
      () =>
        actions.saveHourDraft(
          actorId,
          { projectId, stageId, taskId, workDate, workCategory, hours: Number(hours), content },
          draftEditId || undefined,
        ),
      '工时草稿已保存',
      (entry) => {
        setDraftEditId('')
        setHours('')
        setContent('')
        setSavedEntry({ id: entry.id, token: Date.now() })
      },
    )
  }

  const draftIds = entries
    .filter(
      (entry) =>
        !entry.batchId ||
        batches.some((batch) => batch.id === entry.batchId && batch.status === '已撤回'),
    )
    .map((entry) => entry.id)
  const validDraftIdSet = new Set(draftIds)
  const activeSelectedDrafts = selectedDrafts.filter((id) => validDraftIdSet.has(id))
  const approvedHours = entries.reduce(
    (sum, entry) =>
      sum +
      (entry.batchId &&
      batches.some(
        (batch) =>
          batch.id === entry.batchId && batch.status === '已审批' && !batch.supersededByBatchId,
      )
        ? entry.hours
        : 0),
    0,
  )
  const returnedBatchCount = batches.filter((batch) =>
    ['核对退回', '审批退回'].includes(batch.status),
  ).length
  const projectName = (id: string) =>
    accessibleProjects.find((item) => item.id === id)?.name ?? '未知项目'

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
    const amount = Number(returnedEdit.hours)
    const error = !returnedEdit.workDate
      ? { field: 'date' as const, message: '请选择工作日期。' }
      : !returnedEdit.hours || !Number.isFinite(amount) || amount <= 0 || amount > 24
        ? { field: 'hours' as const, message: '实际小时需大于 0，且不超过 24。' }
        : !returnedEdit.content.trim()
          ? { field: 'content' as const, message: '请填写实际工作内容。' }
          : null
    setEditError(error)
    if (error) {
      document.getElementById(`hour-edit-${error.field}`)?.focus()
      return
    }
    run(
      () =>
        actions.editReturnedHour(selectedEditBatch.id, selectedEditEntry.id, actorId, {
          workDate: returnedEdit.workDate,
          workCategory: returnedEdit.workCategory,
          hours: amount,
          content: returnedEdit.content,
        }),
      '明细已更新，请核对整批内容后重新提交。',
      () => {
        setEditOpen(false)
        setSavedEntry({ id: selectedEditEntry.id, token: Date.now() })
      },
    )
  }

  if (!production || !operations) return null

  return (
    <ScrollArea className="h-full" contentClassName="min-h-full">
      <AppPage layout="scroll" className="print:block">
        <PageHeader
          title="个人工时"
          actions={
            <div className="flex flex-wrap items-center gap-1.5">
              <ToneBadge tone="success">
                已审批 <span className="tabular">{approvedHours.toFixed(1)}</span> 小时
              </ToneBadge>
              <ToneBadge tone={returnedBatchCount > 0 ? 'warning' : 'neutral'}>
                退回待处理 <span className="tabular">{returnedBatchCount}</span>
              </ToneBadge>
              <ToneBadge tone={draftIds.length > 0 ? 'info' : 'neutral'}>
                未提交草稿 <span className="tabular">{draftIds.length}</span>
              </ToneBadge>
            </div>
          }
        />

        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
          <PersonalHourFormCard
            accessibleProjects={accessibleProjects}
            stages={stages}
            assignedTasks={assignedTasks}
            projectId={projectId}
            stageId={stageId}
            taskId={taskId}
            workDate={workDate}
            workCategory={workCategory}
            hours={hours}
            content={content}
            draftEditId={draftEditId}
            entryError={entryError}
            onChangeProject={changeProject}
            onChangeStage={(value) => {
              setStageId(value)
              setTaskId('')
            }}
            onChangeTask={setTaskId}
            onChangeWorkDate={setWorkDate}
            onChangeCategory={setWorkCategory}
            onChangeHours={setHours}
            onChangeContent={setContent}
            onClearError={(field) => {
              if (entryError?.field === field) setEntryError(null)
            }}
            onCancelDraftEdit={() => {
              setDraftEditId('')
              setHours('2')
              setContent('')
              setEntryError(null)
            }}
            onSubmit={save}
          />

          <PersonalHourEntriesCard
            entries={entries}
            batches={batches}
            tasks={production.tasks}
            stages={production.stages}
            validDraftIdSet={validDraftIdSet}
            activeSelectedDrafts={activeSelectedDrafts}
            setSelectedDrafts={setSelectedDrafts}
            highlightedEntryId={highlightedEntryId}
            correctionReasonByBatch={correctionReasonByBatch}
            setCorrectionReasonByBatch={setCorrectionReasonByBatch}
            projectName={projectName}
            onSubmitDrafts={() => {
              if (
                run(
                  () => actions.submitHours(actorId, activeSelectedDrafts),
                  '工时已按阶段及专业提交核对。',
                )
              ) {
                setSelectedDrafts([])
              }
            }}
            onRequestCorrection={(batchId, reason) => {
              if (
                run(
                  () => actions.requestHourCorrection(batchId, actorId, reason),
                  '已生成更正草稿，原批次在新审批通过前仍有效。',
                )
              ) {
                setCorrectionReasonByBatch((current) => {
                  const next = { ...current }
                  delete next[batchId]
                  return next
                })
              }
            }}
            onSubmitCorrection={(batchId) =>
              run(
                () => actions.submitHourCorrection(batchId, actorId),
                '更正已提交，原批次在新审批通过前保持有效。',
              )
            }
            onResubmitBatch={(batchId) =>
              run(() => actions.resubmitHours(batchId, actorId), '退回批次已重新进入专业核对。')
            }
            onWithdrawBatch={(batch) => void withdrawBatch(batch)}
            onEditDraft={(entry) => {
              setDraftEditId(entry.id)
              setProjectId(entry.projectId)
              setStageId(entry.stageId)
              setTaskId(entry.taskId)
              setWorkDate(entry.workDate)
              setWorkCategory(entry.workCategory)
              setHours(String(entry.hours))
              setContent(entry.content)
              document.getElementById('hour-entry-form')?.scrollIntoView({
                behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
                  ? 'auto'
                  : 'smooth',
                block: 'start',
              })
            }}
            onEditReturnedEntry={showEdit}
            editOpen={editOpen}
            setEditOpen={setEditOpen}
            editTrigger={editTrigger}
            selectedEditBatch={selectedEditBatch}
            selectedEditEntry={selectedEditEntry}
            returnedEdit={returnedEdit}
            setReturnedEdit={setReturnedEdit}
            editError={editError}
            setEditError={setEditError}
            onSaveEdit={saveEdit}
          />
        </div>
      </AppPage>
    </ScrollArea>
  )
}
