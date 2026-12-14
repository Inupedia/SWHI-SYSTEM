import { useState, type FormEvent } from 'react'
import { Plus } from '@swhi/system-ui/icons'
import { cn } from '@swhi/system-ui/lib/cn'
import { FormField } from '@swhi/system-ui/patterns/form'
import {
  Empty,
  Panel,
  SectionHeading,
  SelectControl,
  Status,
  ToneBadge,
} from '@swhi/system-ui/patterns/patterns'
import { Button } from '@swhi/system-ui/ui/button'
import { Input } from '@swhi/system-ui/ui/input'
import type {
  Discipline,
  Person,
  RevenueAllocation,
  RevenueResult,
  TeamAppointment,
} from '@/types/domain'
import { controlClass, money, personName, scrollToWorkspaceForm } from './shared'

export interface CommercialAllocationTabProps {
  actorId: string
  people: Person[]
  disciplines: Discipline[]
  appointments: TeamAppointment[]
  results: RevenueResult[]
  allocations: RevenueAllocation[]
  isProjectLead: boolean
  isCommercial: boolean
  allocationResultId: string
  setAllocationResultId: (value: string) => void
  allocationId: string
  setAllocationId: (value: string) => void
  allocationRows: RevenueAllocation['rows']
  setAllocationRows: (
    updater: RevenueAllocation['rows'] | ((current: RevenueAllocation['rows']) => RevenueAllocation['rows']),
  ) => void
  allocationNote: string
  setAllocationNote: (value: string) => void
  runAction: (command: () => unknown, success: string) => boolean
  onSaveAllocation: (
    actorId: string,
    resultId: string,
    rows: RevenueAllocation['rows'],
    note: string,
    allocationId?: string,
  ) => RevenueAllocation
  onSubmitAllocation: (allocationId: string, actorId: string) => RevenueAllocation
  onReviewAllocation: (
    allocationId: string,
    actorId: string,
    conclusion: '通过' | '有争议',
    note: string,
  ) => RevenueAllocation
  onConfirmAllocation: (allocationId: string, actorId: string, note: string) => RevenueAllocation
}

export function CommercialAllocationTab({
  actorId,
  people,
  disciplines,
  appointments,
  results,
  allocations,
  isProjectLead,
  isCommercial,
  allocationResultId,
  setAllocationResultId,
  allocationId,
  setAllocationId,
  allocationRows,
  setAllocationRows,
  allocationNote,
  setAllocationNote,
  runAction,
  onSaveAllocation,
  onSubmitAllocation,
  onReviewAllocation,
  onConfirmAllocation,
}: CommercialAllocationTabProps) {
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({})

  const selectedResult = results.find((item) => item.id === allocationResultId) ?? results[0]
  const currentAllocation = allocations.find(
    (item) => item.id === allocationId && item.revenueResultId === selectedResult?.id,
  )
  const allocationHasChanges = currentAllocation
    ? JSON.stringify(allocationRows) !== JSON.stringify(currentAllocation.rows) ||
      allocationNote !== currentAllocation.note
    : true
  const allocatedSum = allocationRows.reduce((sum, row) => sum + row.amountYuan, 0)
  const allocationBalanced = selectedResult ? Math.abs(allocatedSum - selectedResult.amountYuan) < 0.01 : true

  const createAllocation = (event: FormEvent) => {
    event.preventDefault()
    if (!selectedResult) return
    runAction(() => {
      const saved = onSaveAllocation(
        actorId,
        selectedResult.id,
        allocationRows,
        allocationNote,
        allocationId || undefined,
      )
      setAllocationId(saved.id)
      setAllocationRows(saved.rows.map((row) => ({ ...row })))
      setAllocationNote(saved.note)
      return saved
    }, '人工分配草稿已保存；系统不会按工时自动分配金额。')
  }

  const submitAllocation = () => {
    if (!currentAllocation || allocationHasChanges) return
    runAction(
      () => onSubmitAllocation(currentAllocation.id, actorId),
      '分配方案已提交各涉及专业负责人逐一核对。',
    )
  }

  return (
    <Panel className="overflow-hidden">
      <div className="border-b border-border p-4">
        <SectionHeading
          title="产值分配核对"
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <ToneBadge tone="brand">{allocations.length} 份</ToneBadge>
              <Button
                type="submit"
                form="allocation-editor-form"
                variant="outline"
                size="sm"
                className="h-9"
                disabled={!isProjectLead || !selectedResult}
                title={isProjectLead ? '保存人工分配' : '仅项目设总可保存分配'}
              >
                保存分配
              </Button>
            </div>
          }
        />
      </div>
      <div className="space-y-4 p-4">
        {selectedResult && (
          <>
            <FormField label="确认产值结果" className="max-w-xl">
              <SelectControl
                label="确认产值结果"
                value={allocationResultId || selectedResult.id}
                onChange={(value) => {
                  setAllocationResultId(value)
                  setAllocationId('')
                  setAllocationRows([{ disciplineId: '', personId: '', amountYuan: 0, note: '' }])
                  setAllocationNote('')
                }}
                options={results.map((item) => ({
                  value: item.id,
                  label: `${item.period} · ${money(item.amountYuan)} · ${item.sourceResultId}`,
                }))}
              />
            </FormField>
            <form
              id="allocation-editor-form"
              data-allocation-editor
              onSubmit={createAllocation}
              className="space-y-3 rounded-xl bg-surface-secondary/75 p-3.5 sm:p-4"
            >
              <div className="space-y-2.5">
                {allocationRows.map((row, index) => (
                  <div
                    key={index}
                    className="grid gap-2.5 rounded-xl bg-card p-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,0.8fr)_minmax(0,1.2fr)_auto] lg:items-end"
                  >
                    <FormField label="专业">
                      <SelectControl
                        label={`分配专业 ${index + 1}`}
                        value={row.disciplineId}
                        onChange={(value) =>
                          setAllocationRows((current) =>
                            current.map((item, i) => (i === index ? { ...item, disciplineId: value, personId: '' } : item)),
                          )
                        }
                        options={[
                          { value: '', label: '选择专业' },
                          ...disciplines.map((item) => ({ value: item.id, label: item.name })),
                        ]}
                      />
                    </FormField>
                    <FormField label="人员">
                      <SelectControl
                        label={`分配人员 ${index + 1}`}
                        value={row.personId}
                        onChange={(value) =>
                          setAllocationRows((current) =>
                            current.map((item, i) => (i === index ? { ...item, personId: value } : item)),
                          )
                        }
                        options={[
                          { value: '', label: '选择人员' },
                          ...appointments
                            .filter((item) => item.disciplineId === row.disciplineId)
                            .map((item) => ({ value: item.personId, label: personName(people, item.personId) })),
                        ]}
                        disabled={!row.disciplineId}
                      />
                    </FormField>
                    <FormField label="分配金额" htmlFor={`commercial-allocation-amount-${index}`}>
                      <Input
                        id={`commercial-allocation-amount-${index}`}
                        type="number"
                        min="0"
                        step="0.01"
                        value={row.amountYuan}
                        onChange={(event) =>
                          setAllocationRows((current) =>
                            current.map((item, i) =>
                              i === index ? { ...item, amountYuan: Number(event.target.value) } : item,
                            ),
                          )
                        }
                        className={controlClass}
                      />
                    </FormField>
                    <FormField label="分配依据" htmlFor={`commercial-allocation-note-${index}`}>
                      <Input
                        id={`commercial-allocation-note-${index}`}
                        value={row.note}
                        onChange={(event) =>
                          setAllocationRows((current) =>
                            current.map((item, i) => (i === index ? { ...item, note: event.target.value } : item)),
                          )
                        }
                        className={controlClass}
                      />
                    </FormField>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-10 justify-self-start text-muted-foreground lg:justify-self-end"
                      aria-label="移除分配行"
                      disabled={allocationRows.length <= 1}
                      onClick={() => setAllocationRows((current) => current.filter((_, i) => i !== index))}
                    >
                      移除
                    </Button>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9"
                  onClick={() =>
                    setAllocationRows((current) => [
                      ...current,
                      { disciplineId: '', personId: '', amountYuan: 0, note: '' },
                    ])
                  }
                >
                  <Plus size={13} />
                  增加分配行
                </Button>
                <span
                  className={cn(
                    'tabular text-supporting',
                    allocationBalanced ? 'text-success font-medium' : 'text-warning font-medium',
                  )}
                >
                  合计 {money(allocatedSum)} / {money(selectedResult.amountYuan)}
                  {!allocationBalanced ? '（需与确认产值一致）' : ''}
                </span>
              </div>
              <FormField label="分配说明" htmlFor="commercial-allocation-note">
                <Input
                  id="commercial-allocation-note"
                  value={allocationNote}
                  onChange={(event) => setAllocationNote(event.target.value)}
                  className={controlClass}
                />
              </FormField>
              <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
                <Button type="submit" variant="outline" className="h-10" disabled={!isProjectLead}>
                  保存人工分配
                </Button>
                <Button
                  type="button"
                  className="h-10"
                  disabled={
                    !currentAllocation ||
                    allocationHasChanges ||
                    !isProjectLead ||
                    !['草稿', '有争议'].includes(currentAllocation.status)
                  }
                  onClick={submitAllocation}
                >
                  提交专业核对
                </Button>
              </div>
            </form>
          </>
        )}
        {!results.length && (
          <Empty title="还没有确认金额" detail="产值分配须基于经营财务确认的结果，不能从草稿依据生成。" />
        )}
        {allocations.length > 0 ? (
          <div className="divide-y divide-border/80 rounded-xl bg-surface-secondary/60">
            {allocations.map((allocation) => {
              const result = results.find((item) => item.id === allocation.revenueResultId)
              const actorDiscipline = allocation.rows.find(
                (row) =>
                  appointments.some(
                    (appointment) =>
                      appointment.personId === actorId &&
                      appointment.disciplineId === row.disciplineId &&
                      appointment.role === '专业负责人',
                  ) && !allocation.reviewedDisciplineIds.includes(row.disciplineId),
              )?.disciplineId
              const note = reviewNotes[allocation.id] ?? ''

              return (
                <article
                  id={`commercial-allocation-${allocation.id}`}
                  tabIndex={-1}
                  className="grid gap-2.5 p-4 outline-none"
                  key={allocation.id}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-control font-semibold text-foreground">
                      {result?.period} · {result?.sourceResultId}
                    </strong>
                    <Status value={allocation.status} />
                  </div>
                  <div className="space-y-1">
                    {allocation.rows.map((row, index) => (
                      <small
                        className="block text-supporting leading-relaxed text-muted-foreground"
                        key={`${allocation.id}-${index}`}
                      >
                        {disciplines.find((item) => item.id === row.disciplineId)?.name} ·{' '}
                        {personName(people, row.personId)} · {money(row.amountYuan)} · {row.note}
                      </small>
                    ))}
                  </div>
                  {allocation.note && (
                    <p className="text-supporting leading-relaxed text-muted-foreground">{allocation.note}</p>
                  )}
                  {isProjectLead && ['草稿', '有争议'].includes(allocation.status) && (
                    <div>
                      <Button
                        type="button"
                        variant="link"
                        size="sm"
                        className="h-auto p-0 text-control"
                        onClick={() => {
                          setAllocationResultId(allocation.revenueResultId)
                          setAllocationId(allocation.id)
                          setAllocationRows(allocation.rows.map((row) => ({ ...row })))
                          setAllocationNote(allocation.note)
                          requestAnimationFrame(() => {
                            scrollToWorkspaceForm('[data-allocation-editor]')
                            document
                              .querySelector<HTMLInputElement>('[data-allocation-editor] input')
                              ?.focus({ preventScroll: true })
                          })
                        }}
                      >
                        编辑分配方案
                      </Button>
                    </div>
                  )}
                  {allocation.status === '待专业核对' &&
                    actorDiscipline &&
                    !allocation.reviewedDisciplineIds.includes(actorDiscipline) && (
                      <div className="flex flex-col gap-2.5 border-t border-border pt-3 sm:flex-row sm:items-end">
                        <FormField
                          label={`${disciplines.find((item) => item.id === actorDiscipline)?.name ?? ''}专业核对意见`}
                          htmlFor={`commercial-allocation-review-${allocation.id}`}
                          className="flex-1"
                        >
                          <Input
                            id={`commercial-allocation-review-${allocation.id}`}
                            value={note}
                            onChange={(event) =>
                              setReviewNotes((current) => ({ ...current, [allocation.id]: event.target.value }))
                            }
                            className={controlClass}
                          />
                        </FormField>
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button
                            type="button"
                            className="h-10"
                            disabled={!note.trim()}
                            onClick={() => {
                              if (
                                runAction(
                                  () => onReviewAllocation(allocation.id, actorId, '通过', note),
                                  '本专业分配已核对；其他涉及专业也需确认。',
                                )
                              ) {
                                setReviewNotes((current) => ({ ...current, [allocation.id]: '' }))
                              }
                            }}
                          >
                            本专业核对通过
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            className="h-10"
                            disabled={!note.trim()}
                            onClick={() => {
                              if (
                                runAction(
                                  () => onReviewAllocation(allocation.id, actorId, '有争议', note),
                                  '分配已退回修改。',
                                )
                              ) {
                                setReviewNotes((current) => ({ ...current, [allocation.id]: '' }))
                              }
                            }}
                          >
                            提出争议
                          </Button>
                        </div>
                      </div>
                    )}
                  {allocation.status === '待经营确认' && isCommercial && (
                    <div className="flex flex-col gap-2.5 border-t border-border pt-3 sm:flex-row sm:items-end">
                      <FormField
                        label="经营确认意见"
                        htmlFor={`commercial-allocation-confirm-${allocation.id}`}
                        className="flex-1"
                      >
                        <Input
                          id={`commercial-allocation-confirm-${allocation.id}`}
                          value={note}
                          onChange={(event) =>
                            setReviewNotes((current) => ({ ...current, [allocation.id]: event.target.value }))
                          }
                          className={controlClass}
                        />
                      </FormField>
                      <Button
                        type="button"
                        className="h-10"
                        disabled={!note.trim()}
                        onClick={() => {
                          if (
                            runAction(() => onConfirmAllocation(allocation.id, actorId, note), '人工分配已正式确认。')
                          ) {
                            setReviewNotes((current) => ({ ...current, [allocation.id]: '' }))
                          }
                        }}
                      >
                        确认分配
                      </Button>
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        ) : results.length > 0 ? (
          <Empty
            title="还没有分配方案"
            detail="基于已确认产值结果，逐专业录入分配金额后提交核对。"
          />
        ) : null}
      </div>
    </Panel>
  )
}
