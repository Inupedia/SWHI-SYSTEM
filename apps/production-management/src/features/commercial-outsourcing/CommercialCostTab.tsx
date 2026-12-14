import { useState } from 'react'
import { FormField } from '@swhi/system-ui/patterns/form'
import {
  Empty,
  Panel,
  SectionHeading,
  Status,
  ToneBadge,
} from '@swhi/system-ui/patterns/patterns'
import { Button } from '@swhi/system-ui/ui/button'
import { DatePicker } from '@swhi/system-ui/ui/date-picker'
import { Input } from '@swhi/system-ui/ui/input'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import type { CostReviewInput } from '@/services/commercial'
import type { CostOwnershipReview } from '@/types/domain'
import { controlClass, currentMonth, formGridClass, money, scrollToWorkspaceForm } from './shared'

export interface CommercialCostTabProps {
  projectId: string
  stageId: string
  actorId: string
  costs: CostOwnershipReview[]
  isFinance: boolean
  isProjectLead: boolean
  runAction: (command: () => unknown, success: string) => boolean
  onCreateCostReview: (actorId: string, input: CostReviewInput) => CostOwnershipReview
  onReviseCostReview: (
    reviewId: string,
    actorId: string,
    input: Pick<CostReviewInput, 'costItems' | 'ownershipNote'>,
  ) => CostOwnershipReview
  onReviewCostOwnership: (
    reviewId: string,
    actorId: string,
    conclusion: '通过' | '退回',
    note: string,
  ) => CostOwnershipReview
  onConfirmCost: (reviewId: string, actorId: string, note: string) => CostOwnershipReview
}

export function CommercialCostTab({
  projectId,
  stageId,
  actorId,
  costs,
  isFinance,
  isProjectLead,
  runAction,
  onCreateCostReview,
  onReviseCostReview,
  onReviewCostOwnership,
  onConfirmCost,
}: CommercialCostTabProps) {
  const [costPeriod, setCostPeriod] = useState(currentMonth())
  const [costSourceId, setCostSourceId] = useState('')
  const [costName, setCostName] = useState('')
  const [costSource, setCostSource] = useState('成本系统引用')
  const [costAmount, setCostAmount] = useState('')
  const [costNote, setCostNote] = useState('')
  const [costEditId, setCostEditId] = useState('')
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({})

  return (
    <Panel className="overflow-hidden">
      <div className="border-b border-border p-4">
        <SectionHeading
          title="正式成本归属核对"
          actions={<ToneBadge tone="brand">{costs.length} 份引用</ToneBadge>}
        />
      </div>
      <div className="space-y-4 p-4">
        {isFinance && (
          <form
            data-cost-entry-form
            className="space-y-3 rounded-xl bg-surface-secondary/75 p-3.5 sm:p-4"
            onSubmit={(event) => {
              event.preventDefault()
              const ok = runAction(
                () =>
                  costEditId
                    ? onReviseCostReview(costEditId, actorId, {
                        costItems: [
                          {
                            sourceResultId: costSourceId,
                            name: costName,
                            amountYuan: Number(costAmount),
                            source: costSource,
                          },
                        ],
                        ownershipNote: costNote,
                      })
                    : onCreateCostReview(actorId, {
                        projectId,
                        stageId,
                        period: costPeriod,
                        costItems: [
                          {
                            sourceResultId: costSourceId,
                            name: costName,
                            amountYuan: Number(costAmount),
                            source: costSource,
                          },
                        ],
                        ownershipNote: costNote,
                      }),
                costEditId
                  ? '成本引用已修订并重新提交设总核对。'
                  : '外部成本已登记为待设总归属核对，不会提前进入正式成本。',
              )
              if (ok) {
                setCostEditId('')
                setCostSourceId('')
                setCostName('')
                setCostAmount('')
                setCostNote('')
              }
            }}
          >
            <div className={formGridClass}>
              <FormField label="成本周期" htmlFor="commercial-cost-period">
                <DatePicker
                  id="commercial-cost-period"
                  type="month"
                  value={costPeriod}
                  onChange={setCostPeriod}
                  className={controlClass}
                />
              </FormField>
              <FormField label="成本来源编号" htmlFor="commercial-cost-source-id">
                <Input
                  id="commercial-cost-source-id"
                  value={costSourceId}
                  onChange={(event) => setCostSourceId(event.target.value)}
                  className={controlClass}
                />
              </FormField>
              <FormField label="成本摘要" htmlFor="commercial-cost-name">
                <Input
                  id="commercial-cost-name"
                  value={costName}
                  onChange={(event) => setCostName(event.target.value)}
                  className={controlClass}
                />
              </FormField>
              <FormField label="外部来源" htmlFor="commercial-cost-source">
                <Input
                  id="commercial-cost-source"
                  value={costSource}
                  onChange={(event) => setCostSource(event.target.value)}
                  className={controlClass}
                />
              </FormField>
              <FormField label="成本金额 (CNY)" htmlFor="commercial-cost-amount">
                <Input
                  id="commercial-cost-amount"
                  type="number"
                  min="0"
                  step="0.01"
                  value={costAmount}
                  onChange={(event) => setCostAmount(event.target.value)}
                  className={controlClass}
                />
              </FormField>
              <FormField label="成本业务归属说明" htmlFor="commercial-cost-note" className="sm:col-span-2">
                <Textarea
                  id="commercial-cost-note"
                  rows={2}
                  value={costNote}
                  onChange={(event) => setCostNote(event.target.value)}
                  className="text-control"
                />
              </FormField>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" variant="outline" className="h-10">
                {costEditId ? '修订并重提成本引用' : '登记外部成本引用'}
              </Button>
              {costEditId && (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-10 text-muted-foreground"
                  onClick={() => {
                    setCostEditId('')
                    setCostSourceId('')
                    setCostName('')
                    setCostAmount('')
                    setCostNote('')
                  }}
                >
                  取消编辑
                </Button>
              )}
            </div>
          </form>
        )}

        {costs.length > 0 ? (
          <div className="divide-y divide-border/80 rounded-xl bg-surface-secondary/60">
            {costs.map((cost) => {
              const note = reviewNotes[cost.id] ?? ''
              return (
                <article id={`commercial-cost-${cost.id}`} tabIndex={-1} className="grid gap-2.5 p-4 outline-none" key={cost.id}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="tabular text-control font-semibold text-foreground">
                      {cost.period} · {money(cost.costItems.reduce((sum, item) => sum + item.amountYuan, 0))}
                    </strong>
                    <Status value={cost.status} />
                  </div>
                  {cost.costItems.map((item, index) => (
                    <small className="block text-supporting leading-relaxed text-muted-foreground" key={`${cost.id}-${index}`}>
                      {item.name} · {item.sourceResultId} · {item.source}
                    </small>
                  ))}
                  {cost.ownershipNote && (
                    <p className="text-supporting leading-relaxed text-muted-foreground">{cost.ownershipNote}</p>
                  )}
                  {cost.leadNote && (
                    <small className="block text-supporting leading-relaxed text-muted-foreground">
                      设总核对：{cost.leadNote}
                    </small>
                  )}
                  {cost.status === '待设总核对' && isProjectLead && (
                    <div className="flex flex-col gap-2.5 border-t border-border pt-3 sm:flex-row sm:items-end">
                      <FormField label="生产归属核对意见" htmlFor={`commercial-cost-lead-${cost.id}`} className="flex-1">
                        <Input
                          id={`commercial-cost-lead-${cost.id}`}
                          value={note}
                          onChange={(event) =>
                            setReviewNotes((current) => ({ ...current, [cost.id]: event.target.value }))
                          }
                          className={controlClass}
                        />
                      </FormField>
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          className="h-10"
                          disabled={!note.trim()}
                          onClick={() => {
                            if (
                              runAction(
                                () => onReviewCostOwnership(cost.id, actorId, '退回', note),
                                '成本已退回财务核实，未进入正式成本汇总。',
                              )
                            ) {
                              setReviewNotes((current) => ({ ...current, [cost.id]: '' }))
                            }
                          }}
                        >
                          退回财务核实
                        </Button>
                        <Button
                          type="button"
                          className="h-10"
                          disabled={!note.trim()}
                          onClick={() => {
                            if (
                              runAction(
                                () => onReviewCostOwnership(cost.id, actorId, '通过', note),
                                '生产归属已核对，等待财务完成正式确认。',
                              )
                            ) {
                              setReviewNotes((current) => ({ ...current, [cost.id]: '' }))
                            }
                          }}
                        >
                          归属核对通过
                        </Button>
                      </div>
                    </div>
                  )}
                  {cost.status === '退回核实' && isFinance && (
                    <div className="border-t border-border pt-3">
                      <Button
                        type="button"
                        variant="outline"
                        className="h-10"
                        onClick={() => {
                          setCostEditId(cost.id)
                          setCostPeriod(cost.period)
                          setCostSourceId(cost.costItems[0]?.sourceResultId ?? '')
                          setCostName(cost.costItems[0]?.name ?? '')
                          setCostSource(cost.costItems[0]?.source ?? '')
                          setCostAmount(String(cost.costItems[0]?.amountYuan ?? ''))
                          setCostNote(cost.ownershipNote)
                          requestAnimationFrame(() => {
                            scrollToWorkspaceForm('[data-cost-entry-form]')
                            document
                              .querySelector<HTMLInputElement>('[data-cost-entry-form] input')
                              ?.focus({ preventScroll: true })
                          })
                        }}
                      >
                        编辑成本引用
                      </Button>
                    </div>
                  )}
                  {cost.status === '待财务核实' && isFinance && (
                    <div className="flex flex-col gap-2.5 border-t border-border pt-3 sm:flex-row sm:items-end">
                      <FormField label="财务核实意见" htmlFor={`commercial-cost-finance-${cost.id}`} className="flex-1">
                        <Input
                          id={`commercial-cost-finance-${cost.id}`}
                          value={note}
                          onChange={(event) =>
                            setReviewNotes((current) => ({ ...current, [cost.id]: event.target.value }))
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
                            runAction(() => onConfirmCost(cost.id, actorId, note), '成本已正式确认并纳入汇总。')
                          ) {
                            setReviewNotes((current) => ({ ...current, [cost.id]: '' }))
                          }
                        }}
                      >
                        财务确认成本
                      </Button>
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        ) : (
          <Empty title="尚无正式成本引用" detail="在财务归集并经设总核对之前，经营分析不展示正式利润。" />
        )}
      </div>
    </Panel>
  )
}
