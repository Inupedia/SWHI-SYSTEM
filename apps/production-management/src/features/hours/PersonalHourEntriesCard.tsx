import type { FormEvent, RefObject } from 'react'
import { AnimatePresence } from '@swhi/system-ui/motion'
import { Check, ListChecks, Send, Undo2 } from '@swhi/system-ui/icons'
import {
  Button,
  Checkbox,
  ContentSurface,
  DatePicker,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
  SelectControl,
  Textarea,
  ToneBadge,
  cn,
} from '@swhi/system-ui'
import {
  FormField,
  RecordMotionItem,
  SectionHeading,
  SelectionListEmpty,
  Status,
  onTableViewportKeyDown,
} from '@swhi/system-ui/patterns'
import { today } from '@/app/utils'
import type { ActualHourBatch, ActualHourEntry, Stage, Task, WorkCategory } from '@/types/domain'
import { WORK_CATEGORIES } from './PersonalHourFormCard'

const stageName = (stages: Array<{ id: string; name: string }>, id: string) =>
  stages.find((stage) => stage.id === id)?.name ?? '未知阶段'
const batchStatus = (entry: ActualHourEntry, batches: ActualHourBatch[]) =>
  batches.find((batch) => batch.id === entry.batchId)?.status ?? '草稿'

export function PersonalHourEntriesCard({
  entries,
  batches,
  tasks,
  stages,
  validDraftIdSet,
  activeSelectedDrafts,
  setSelectedDrafts,
  highlightedEntryId,
  correctionReasonByBatch,
  setCorrectionReasonByBatch,
  projectName,
  onSubmitDrafts,
  onRequestCorrection,
  onSubmitCorrection,
  onResubmitBatch,
  onWithdrawBatch,
  onEditDraft,
  onEditReturnedEntry,
  editOpen,
  setEditOpen,
  editTrigger,
  selectedEditBatch,
  selectedEditEntry,
  returnedEdit,
  setReturnedEdit,
  editError,
  setEditError,
  onSaveEdit,
}: {
  entries: ActualHourEntry[]
  batches: ActualHourBatch[]
  tasks: Task[]
  stages: Stage[]
  validDraftIdSet: Set<string>
  activeSelectedDrafts: string[]
  setSelectedDrafts: React.Dispatch<React.SetStateAction<string[]>>
  highlightedEntryId: string | null
  correctionReasonByBatch: Record<string, string>
  setCorrectionReasonByBatch: React.Dispatch<React.SetStateAction<Record<string, string>>>
  projectName: (id: string) => string
  onSubmitDrafts: () => void
  onRequestCorrection: (batchId: string, reason: string) => void
  onSubmitCorrection: (batchId: string) => void
  onResubmitBatch: (batchId: string) => void
  onWithdrawBatch: (batch: ActualHourBatch) => void
  onEditDraft: (entry: ActualHourEntry) => void
  onEditReturnedEntry: (batch: ActualHourBatch, entry: ActualHourEntry) => void
  editOpen: boolean
  setEditOpen: (open: boolean) => void
  editTrigger: RefObject<HTMLElement | null>
  selectedEditBatch?: ActualHourBatch
  selectedEditEntry?: ActualHourEntry
  returnedEdit: {
    batchId: string
    entryId: string
    workDate: string
    workCategory: WorkCategory
    hours: string
    content: string
  }
  setReturnedEdit: React.Dispatch<
    React.SetStateAction<{
      batchId: string
      entryId: string
      workDate: string
      workCategory: WorkCategory
      hours: string
      content: string
    }>
  >
  editError: { field: 'date' | 'hours' | 'content'; message: string } | null
  setEditError: (err: { field: 'date' | 'hours' | 'content'; message: string } | null) => void
  onSaveEdit: (event: FormEvent) => void
}) {
  return (
    <>
      <ContentSurface variant="card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
          <SectionHeading
            title="我的工时明细"
            badge={<ToneBadge tone="neutral">{entries.length} 条</ToneBadge>}
          />
          <Button
            type="button"
            size="sm"
            disabled={!activeSelectedDrafts.length}
            onClick={onSubmitDrafts}
          >
            <Send size={14} aria-hidden="true" />
            提交所选 {activeSelectedDrafts.length || ''}
          </Button>
        </div>

        <div
          role="list"
          tabIndex={0}
          onKeyDown={onTableViewportKeyDown}
          aria-label="我的工时明细"
          className="relative divide-y divide-border/80 focus-visible:outline-none"
        >
          <AnimatePresence initial={false} mode="popLayout">
            {[...entries]
              .sort((a, b) => b.workDate.localeCompare(a.workDate) || b.updatedAt.localeCompare(a.updatedAt))
              .map((entry) => {
                const batch = batches.find((item) => item.id === entry.batchId)
                const isDraft = !batch || batch.status === '已撤回'
                const editable = Boolean(
                  batch && ['核对退回', '审批退回', '更正草稿'].includes(batch.status),
                )
                const firstBatchEntry = !batch || batch.lineIds[0] === entry.id
                return (
                  <RecordMotionItem
                    key={entry.id}
                    role="listitem"
                    id={`hour-entry-${entry.id}`}
                    animateLayout={entries.length <= 60}
                  >
                    <Item
                      className={cn(
                        'items-start gap-3 rounded-none px-4 py-3 transition-colors hover:bg-surface-secondary/60',
                        highlightedEntryId === entry.id && 'app-highlight',
                      )}
                    >
                      <div className="mt-0.5 flex w-4 shrink-0 justify-center">
                        {isDraft ? (
                          <Checkbox
                            aria-label={`选择${entry.workDate}工时明细`}
                            checked={activeSelectedDrafts.includes(entry.id)}
                            onCheckedChange={(checked) =>
                              setSelectedDrafts((current) =>
                                checked === true
                                  ? [...new Set([...current.filter((id) => validDraftIdSet.has(id)), entry.id])]
                                  : current.filter((id) => id !== entry.id),
                              )
                            }
                          />
                        ) : (
                          <Checkbox
                            checked={false}
                            disabled
                            aria-label={`${entry.workDate}工时明细已提交，不可重复勾选`}
                          />
                        )}
                      </div>
                      <ItemContent className="min-w-0 gap-1">
                        <ItemTitle className="min-w-0 flex-wrap font-semibold">
                          {tasks.find((task) => task.id === entry.taskId)?.title ?? '任务已归档'}
                        </ItemTitle>
                        <ItemDescription>{entry.content}</ItemDescription>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-supporting text-muted-foreground">
                          <time className="tabular" dateTime={entry.workDate}>{entry.workDate}</time>
                          <span className="min-w-0 truncate">
                            {projectName(entry.projectId)} · {stageName(stages, entry.stageId)}
                          </span>
                          <span>{entry.workCategory}</span>
                        </div>
                        {batch?.verificationNote || batch?.approvalNote || batch?.correctionReason ? (
                          <div className="mt-1 space-y-0.5 border-t border-border/80 pt-1.5 text-supporting leading-relaxed text-muted-foreground">
                            {batch.verificationNote ? <p>核对：{batch.verificationNote}</p> : null}
                            {batch.approvalNote ? <p>审批：{batch.approvalNote}</p> : null}
                            {batch.correctionReason ? <p>更正原因：{batch.correctionReason}</p> : null}
                          </div>
                        ) : null}
                        {batch?.status === '已审批' && !batch.supersededByBatchId && firstBatchEntry ? (
                          <div className="mt-1 flex flex-wrap items-end gap-2 border-t border-border/80 pt-2">
                            <Input
                              aria-label={`工时更正原因 · ${entry.workDate} · ${batch.id}`}
                              size="xs"
                              value={correctionReasonByBatch[batch.id] ?? ''}
                              onChange={(event) =>
                                setCorrectionReasonByBatch((current) => ({ ...current, [batch.id]: event.target.value }))
                              }
                              placeholder="填写更正原因"
                              className="w-full max-w-[240px]"
                            />
                            <Button
                              variant="ghost"
                              size="xs"
                              className="px-2"
                              type="button"
                              disabled={!(correctionReasonByBatch[batch.id] ?? '').trim()}
                              onClick={() => onRequestCorrection(batch.id, correctionReasonByBatch[batch.id] ?? '')}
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
                          <Button variant="ghost" size="xs" className="px-2" type="button" onClick={() => onEditDraft(entry)}>
                            编辑草稿
                          </Button>
                        ) : editable && batch ? (
                          <Button variant="ghost" size="xs" className="px-2" type="button" onClick={() => onEditReturnedEntry(batch, entry)}>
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
        </div>

        {batches.filter((batch) => batch.status === '更正草稿').map((batch) => (
          <div key={`correction-${batch.id}`} className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface-secondary/45 px-4 py-2.5">
            <div className="min-w-0">
              <strong className="block text-control font-medium text-foreground">更正草稿 · 原批次仍有效</strong>
              <span className="mt-0.5 block text-supporting text-muted-foreground">
                {batch.correctionReason} · <span className="tabular">{batch.totalHours.toFixed(2)}</span> 小时
              </span>
            </div>
            <Button size="sm" type="button" onClick={() => onSubmitCorrection(batch.id)}>提交更正</Button>
          </div>
        ))}

        {batches.filter((batch) => batch.status === '核对退回' || batch.status === '审批退回').map((batch) => (
          <div key={`resubmit-${batch.id}`} className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface-secondary/45 px-4 py-2.5">
            <div className="min-w-0">
              <strong className="block text-control font-medium text-foreground">
                {batch.status} · <span className="tabular">{batch.periodStart}</span> 至 <span className="tabular">{batch.periodEnd}</span>
              </strong>
              <span className="mt-0.5 block text-supporting text-muted-foreground">
                {batch.verificationNote || batch.approvalNote || '请先修改明细'} · <span className="tabular">{batch.totalHours.toFixed(2)}</span> 小时
              </span>
            </div>
            <Button size="sm" type="button" onClick={() => onResubmitBatch(batch.id)}>
              <Send size={13} aria-hidden="true" />
              重新提交整批
            </Button>
          </div>
        ))}

        {batches.filter((batch) => batch.status === '待专业核对').map((batch) => (
          <div key={`withdraw-${batch.id}`} className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface-secondary/45 px-4 py-2.5">
            <div className="min-w-0">
              <strong className="block text-control font-medium text-foreground">
                待专业核对 · <span className="tabular">{batch.periodStart}</span> 至 <span className="tabular">{batch.periodEnd}</span>
              </strong>
              <span className="mt-0.5 block text-supporting text-muted-foreground">
                <span className="tabular">{batch.totalHours.toFixed(2)}</span> 小时 · {stageName(stages, batch.stageId)}
              </span>
            </div>
            <Button variant="outline" size="sm" type="button" onClick={() => onWithdrawBatch(batch)}>
              <Undo2 size={13} aria-hidden="true" />
              撤回
            </Button>
          </div>
        ))}
      </ContentSurface>

      <Dialog open={editOpen && Boolean(selectedEditBatch && selectedEditEntry)} onOpenChange={setEditOpen}>
        <DialogContent
          className="sm:max-w-lg"
          footer={
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-supporting text-muted-foreground">重新提交后整批回到专业核对。</span>
              <Button type="submit" form="hour-edit-form">
                <Check size={14} aria-hidden="true" />
                保存明细
              </Button>
            </div>
          }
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
          <form id="hour-edit-form" className="space-y-3" onSubmit={onSaveEdit} noValidate>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="工作日期" htmlFor="hour-edit-date" error={editError?.field === 'date' ? editError.message : undefined}>
                <DatePicker
                  id="hour-edit-date"
                  autoFocus
                  max={today()}
                  value={returnedEdit.workDate}
                  onChange={(workDate) => {
                    setReturnedEdit((c) => ({ ...c, workDate }))
                    if (editError?.field === 'date') setEditError(null)
                  }}
                  required
                />
              </FormField>
              <FormField label="工作类别">
                <SelectControl
                  label="工作类别"
                  value={returnedEdit.workCategory}
                  onChange={(value) => setReturnedEdit((c) => ({ ...c, workCategory: value as WorkCategory }))}
                  options={WORK_CATEGORIES.map((v) => ({ value: v, label: v }))}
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
                  onChange={(e) => {
                    setReturnedEdit((c) => ({ ...c, hours: e.target.value }))
                    if (editError?.field === 'hours') setEditError(null)
                  }}
                  className="tabular"
                  required
                />
              </FormField>
              <FormField label="工作内容" htmlFor="hour-edit-content" className="sm:col-span-2" error={editError?.field === 'content' ? editError.message : undefined}>
                <Textarea
                  id="hour-edit-content"
                  aria-invalid={editError?.field === 'content' || undefined}
                  rows={3}
                  value={returnedEdit.content}
                  onChange={(e) => {
                    setReturnedEdit((c) => ({ ...c, content: e.target.value }))
                    if (editError?.field === 'content') setEditError(null)
                  }}
                  className="min-h-20 text-control"
                  required
                />
              </FormField>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
