import {
  BriefcaseBusiness,
  ClipboardCheck,
  ReceiptText,
  ShieldCheck,
} from '@swhi/system-ui/icons'
import { Panel, ScrollArea } from '@swhi/system-ui'
import { DetailPlaceholder, KeyValue, Status, TaskProgress } from '@swhi/system-ui/patterns'
import type { Discipline, OutsourcingRecord, Person } from '@/types/domain'
import { OutsourcingPostAcceptanceAndHistory } from './OutsourcingPostAcceptanceAndHistory'
import { OutsourcingStageActions } from './OutsourcingStageActions'
import { money, personName } from './shared'

export interface OutsourcingDetailPanelProps {
  selected?: OutsourcingRecord
  actorId: string
  people: Person[]
  disciplines: Discipline[]
  isLead: boolean
  canReviewProcurement: boolean
  isAcceptanceOwner: boolean
  run: (command: () => unknown, success: string) => boolean
  onStartEdit: (record: OutsourcingRecord) => void
  onSubmitRequest: () => void
  onReviewProcurement: (
    recordId: string,
    actorId: string,
    decision: '通过' | '退回',
    refs: { supplierRef: string; contractRef: string; procurementRef: string; source: string; note: string },
  ) => OutsourcingRecord
  onStartOutsourcing: (
    recordId: string,
    actorId: string,
    input: { technicalBriefing: string; startConditions: string },
  ) => OutsourcingRecord
  onUpdateProgress: (recordId: string, actorId: string, progress: number, note: string) => OutsourcingRecord
  onSubmitAcceptance: (
    recordId: string,
    actorId: string,
    input: { actualQuantity: number; unit: string; note: string; filename: string },
  ) => void
  onDecideAcceptance: (
    recordId: string,
    actorId: string,
    decision: '通过' | '整改',
    note: string,
  ) => OutsourcingRecord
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

export function OutsourcingDetailPanel({
  selected,
  actorId,
  people,
  disciplines,
  isLead,
  canReviewProcurement,
  isAcceptanceOwner,
  run,
  onStartEdit,
  onSubmitRequest,
  onReviewProcurement,
  onStartOutsourcing,
  onUpdateProgress,
  onSubmitAcceptance,
  onDecideAcceptance,
  onAddSettlement,
  onEvaluate,
}: OutsourcingDetailPanelProps) {
  if (!selected) {
    return (
      <Panel as="div" className="flex min-h-0 flex-col overflow-hidden">
        <DetailPlaceholder
          icon={<BriefcaseBusiness size={22} strokeWidth={1.5} aria-hidden="true" />}
          title="选择外协记录"
          detail="从左侧选择一条外协记录，查看需求、采购结果、执行版本和验收留痕。"
          items={[
            {
              icon: <ClipboardCheck size={15} aria-hidden="true" />,
              title: '需求与采购',
              detail: '核对供方、合同、预算和采购结果。',
            },
            {
              icon: <ShieldCheck size={15} aria-hidden="true" />,
              title: '执行与验收',
              detail: '查看执行进度、成果版本和验收留痕。',
            },
            {
              icon: <ReceiptText size={15} aria-hidden="true" />,
              title: '结算边界',
              detail: '验收通过不自动代表结算或付款。',
            },
          ]}
        />
      </Panel>
    )
  }

  return (
    <Panel aria-label={`外协记录：${selected.name}`} className="flex min-h-0 min-w-0 flex-col">
      <ScrollArea className="flex-1">
        <div className="border-b border-border p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <p className="text-supporting text-muted-foreground">
                {disciplines.find((item) => item.id === selected.disciplineId)?.name ?? '未指定'} 专业
              </p>
              <h2 className="text-balance text-detail-title font-semibold text-foreground">{selected.name}</h2>
              <p className="max-w-3xl text-supporting leading-relaxed text-muted-foreground">{selected.scope}</p>
            </div>
            <Status value={selected.status} />
          </div>
        </div>

        <dl className="grid gap-x-4 gap-y-3 border-b border-border px-4 py-4 sm:grid-cols-2 xl:grid-cols-3">
          <KeyValue label="预算">
            <span className="tabular">{money(selected.budgetYuan)}</span>
          </KeyValue>
          <KeyValue label="负责人">{personName(people, selected.ownerId)}</KeyValue>
          <KeyValue label="期限">{selected.dueDate}</KeyValue>
          <KeyValue label="顾客同意">
            {selected.customerConsent}
            {selected.customerConsentEvidence ? ` · ${selected.customerConsentEvidence}` : ''}
          </KeyValue>
          <KeyValue label="采购结果">{selected.procurementRef || '待归口核对'}</KeyValue>
          <KeyValue label="合同引用">{selected.contractRef || '待归口核对'}</KeyValue>
        </dl>

        <TaskProgress
          className="border-b border-border px-4 py-4"
          value={selected.progress}
          label="执行进度"
          ariaLabel="外协执行进度"
          detail={
            <span className="block leading-relaxed">
              更新进度按版本留痕；到 100% 仍需提交实际完成量和成果进行验收。
            </span>
          }
        />

        <div className="space-y-3 p-4">
          <OutsourcingStageActions
            selected={selected}
            actorId={actorId}
            people={people}
            isLead={isLead}
            canReviewProcurement={canReviewProcurement}
            isAcceptanceOwner={isAcceptanceOwner}
            run={run}
            onStartEdit={onStartEdit}
            onSubmitRequest={onSubmitRequest}
            onReviewProcurement={onReviewProcurement}
            onStartOutsourcing={onStartOutsourcing}
            onUpdateProgress={onUpdateProgress}
            onSubmitAcceptance={onSubmitAcceptance}
            onDecideAcceptance={onDecideAcceptance}
          />
        </div>

        <OutsourcingPostAcceptanceAndHistory
          selected={selected}
          actorId={actorId}
          people={people}
          isLead={isLead}
          run={run}
          onAddSettlement={onAddSettlement}
          onEvaluate={onEvaluate}
        />
      </ScrollArea>
    </Panel>
  )
}
