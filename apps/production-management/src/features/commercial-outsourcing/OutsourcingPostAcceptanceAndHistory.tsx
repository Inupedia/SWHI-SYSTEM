import { useEffect, useState } from 'react'
import { CheckCircle2, FileText } from '@swhi/system-ui/icons'
import { Button, Input, SelectControl } from '@swhi/system-ui'
import { Empty, FormField } from '@swhi/system-ui/patterns'
import type { OutsourcingRecord, Person } from '@/types/domain'
import { formGridClass, personName } from './shared'

export interface OutsourcingPostAcceptanceAndHistoryProps {
  selected: OutsourcingRecord
  actorId: string
  people: Person[]
  isLead: boolean
  run: (command: () => unknown, success: string) => boolean
  onAddSettlement: (
    recordId: string,
    actorId: string,
    settlementRef: string,
    quantity: number,
  ) => OutsourcingRecord
  onEvaluate: (
    recordId: string,
    actorId: string,
    performance: '优秀' | '合格' | '需改进',
    evidence: string,
  ) => OutsourcingRecord
}

export function OutsourcingPostAcceptanceAndHistory({
  selected,
  actorId,
  people,
  isLead,
  run,
  onAddSettlement,
  onEvaluate,
}: OutsourcingPostAcceptanceAndHistoryProps) {
  const [settlementRef, setSettlementRef] = useState('')
  const [settlementQuantity, setSettlementQuantity] = useState<string | null>(null)
  const [performance, setPerformance] = useState<NonNullable<OutsourcingRecord['performance']>>('合格')
  const [performanceEvidence, setPerformanceEvidence] = useState('')

  /* oxlint-disable react/set-state-in-effect -- Reset record-scoped inline forms when switching outsourcing records. */
  useEffect(() => {
    setSettlementRef('')
    setSettlementQuantity(null)
    setPerformance('合格')
    setPerformanceEvidence('')
  }, [selected.id])
  /* oxlint-enable react/set-state-in-effect */

  return (
    <>
      {['验收通过', '已评价'].includes(selected.status) && isLead && (
        <div className="px-4 pb-3">
          <section className="space-y-3 rounded-lg border border-border bg-muted/20 p-3.5">
            <h3 className="text-control font-semibold text-foreground">验收后交接</h3>
            <p className="text-supporting leading-relaxed text-muted-foreground">
              验收通过不自动代表结算或付款；此处只登记外部引用。
            </p>
            <div className={formGridClass}>
              <FormField label="外部结算凭据" htmlFor="outsourcing-settlement-ref">
                <Input
                  id="outsourcing-settlement-ref"
                  value={settlementRef}
                  onChange={(event) => setSettlementRef(event.target.value)}
                />
              </FormField>
              <FormField label="核定完成量" htmlFor="outsourcing-settlement-quantity">
                <Input
                  id="outsourcing-settlement-quantity"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={settlementQuantity ?? String(selected.measuredQuantity ?? '')}
                  onChange={(event) => setSettlementQuantity(event.target.value)}
                />
              </FormField>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  const qty =
                    settlementQuantity !== null
                      ? Number(settlementQuantity)
                      : Number(selected.measuredQuantity ?? 0)
                  if (
                    run(
                      () => onAddSettlement(selected.id, actorId, settlementRef, qty),
                      '外部结算凭据已登记；系统未改变付款状态。',
                    )
                  ) {
                    setSettlementRef('')
                    setSettlementQuantity(null)
                  }
                }}
              >
                登记结算引用
              </Button>
              {selected.settlementRef && (
                <small className="text-supporting text-muted-foreground">
                  外部结算引用：{selected.settlementRef} · 核定量 {selected.measuredQuantity}
                </small>
              )}
            </div>
          </section>
        </div>
      )}

      {selected.status === '验收通过' && isLead && (
        <div className="px-4 pb-3">
          <section className="space-y-3 rounded-lg border border-border bg-muted/20 p-3.5">
            <h3 className="text-control font-semibold text-foreground">外协履约评价</h3>
            <div className={formGridClass}>
              <FormField label="履约评价">
                <SelectControl
                  label="履约评价"
                  value={performance}
                  onChange={(value) => setPerformance(value as NonNullable<OutsourcingRecord['performance']>)}
                  options={['优秀', '合格', '需改进'].map((value) => ({ value, label: value }))}
                />
              </FormField>
              <FormField label="评价依据" htmlFor="outsourcing-performance-evidence">
                <Input
                  id="outsourcing-performance-evidence"
                  value={performanceEvidence}
                  onChange={(event) => setPerformanceEvidence(event.target.value)}
                />
              </FormField>
            </div>
            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  if (
                    run(
                      () => onEvaluate(selected.id, actorId, performance, performanceEvidence),
                      '履约评价及证据已留存；供方信用仍以采购归口为准。',
                    )
                  ) {
                    setPerformanceEvidence('')
                  }
                }}
              >
                保存履约评价
              </Button>
            </div>
          </section>
        </div>
      )}

      {selected.status === '已评价' && (
        <div className="px-4 pb-3">
          <div className="flex items-start gap-2.5 rounded-lg border border-success/20 bg-success-soft px-3.5 py-3 text-success">
            <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <strong className="block text-control font-semibold">外协生产闭环完成</strong>
              <span className="mt-0.5 block text-supporting leading-relaxed">
                {selected.performance} · {selected.performanceEvidence} · 付款结果请查询财务归口系统
              </span>
            </div>
          </div>
        </div>
      )}

      <section className="space-y-3 border-t border-border px-4 py-4">
        <h3 className="text-control font-semibold text-foreground">执行与验收记录</h3>
        {selected.technicalBriefing && (
          <div className="grid gap-2 rounded-lg border border-border bg-muted/20 p-3">
            <div>
              <strong className="block text-control font-semibold text-foreground">技术交底</strong>
              <p className="mt-0.5 text-supporting leading-relaxed text-muted-foreground">
                {selected.technicalBriefing}
              </p>
            </div>
            <div>
              <strong className="block text-control font-semibold text-foreground">开工条件</strong>
              <p className="mt-0.5 text-supporting leading-relaxed text-muted-foreground">
                {selected.startConditions}
              </p>
            </div>
          </div>
        )}
        {selected.submissions.map((submission) => (
          <article
            className="grid gap-1.5 border-b border-border pb-3 last:border-b-0 last:pb-0"
            key={submission.id}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-control font-semibold text-foreground">
                {submission.versionNo} · {submission.actualQuantity} {submission.unit}
              </strong>
              <small className="text-supporting text-muted-foreground">
                {personName(people, submission.submittedBy)} ·{' '}
                {submission.submittedAt.slice(0, 16).replace('T', ' ')}
              </small>
            </div>
            <p className="text-supporting leading-relaxed text-muted-foreground">{submission.note}</p>
            {submission.files.map((file) => (
              <small className="flex items-start gap-1.5 text-supporting text-muted-foreground" key={file.id}>
                <FileText size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
                {file.filename}
              </small>
            ))}
          </article>
        ))}
        {selected.events.map((event) => (
          <article className="grid gap-1 border-l-2 border-border pl-3" key={event.id}>
            <span className="text-supporting font-medium text-foreground">{event.action}</span>
            <p className="text-supporting leading-relaxed text-muted-foreground">{event.detail}</p>
            <small className="text-supporting text-muted-foreground">
              {personName(people, event.actorId)} · {event.createdAt.slice(0, 16).replace('T', ' ')}
            </small>
          </article>
        ))}
        {!selected.technicalBriefing && !selected.submissions.length && !selected.events.length && (
          <Empty
            title="暂无执行与验收记录"
            detail="需求提交后，交底、进度、成果版本与验收留痕会出现在这里。"
            className="min-h-[180px]"
          />
        )}
      </section>
    </>
  )
}
