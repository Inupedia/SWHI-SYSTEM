import { useState, type FormEvent } from 'react'
import { ChevronDown, Plus } from '@swhi/system-ui/icons'
import { Button, Panel, ToneBadge, cn, messageOf, notify } from '@swhi/system-ui'
import { Empty, SectionHeading } from '@swhi/system-ui/patterns'
import type { RevenueBasisInput, RevenueResultInput } from '@/services/commercial'
import type { Discipline, Person, RevenueBasis, RevenueResult, Task } from '@/types/domain'
import { isLeafTask } from '@/app/utils'
import { CommercialBasisEditorCollapsible } from './CommercialBasisEditorCollapsible'
import { CommercialBasisItemRow } from './CommercialBasisItemRow'
import { currentMonth, scrollToWorkspaceForm } from './shared'

export interface CommercialBasisTabProps {
  projectId: string
  stageId: string
  actorId: string
  people: Person[]
  disciplines: Discipline[]
  tasks: Task[]
  basisDisciplineOptions: Discipline[]
  bases: RevenueBasis[]
  results: RevenueResult[]
  resultHistory: RevenueResult[]
  linkedHistoricalResult?: RevenueResult
  isCommercial: boolean
  isFinance: boolean
  runAction: (command: () => unknown, success: string) => boolean
  onSaveBasis: (actorId: string, input: RevenueBasisInput, basisId?: string) => RevenueBasis
  onSubmitBasis: (basisId: string, actorId: string) => RevenueBasis
  onReviewBasis: (basisId: string, actorId: string, conclusion: '通过' | '退回', note: string) => RevenueBasis
  onConfirmRevenue: (basisId: string, actorId: string, input: RevenueResultInput) => RevenueResult
}

export function CommercialBasisTab({
  projectId,
  stageId,
  actorId,
  people,
  disciplines,
  tasks,
  basisDisciplineOptions,
  bases,
  results,
  resultHistory,
  linkedHistoricalResult,
  isCommercial,
  isFinance,
  runAction,
  onSaveBasis,
  onSubmitBasis,
  onReviewBasis,
  onConfirmRevenue,
}: CommercialBasisTabProps) {
  const [basisFormOpen, setBasisFormOpen] = useState(false)
  const [basisKind, setBasisKind] = useState<RevenueBasis['kind']>('产值')
  const [basisDisciplineId, setBasisDisciplineId] = useState('')
  const [basisPeriod, setBasisPeriod] = useState(currentMonth())
  const [basisTaskId, setBasisTaskId] = useState('')
  const [basisQuantity, setBasisQuantity] = useState('1')
  const [basisUnit, setBasisUnit] = useState('项')
  const [basisNote, setBasisNote] = useState('')
  const [basisEvidence, setBasisEvidence] = useState('')
  const [basisEditId, setBasisEditId] = useState('')

  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({})
  const [sourceResultId, setSourceResultId] = useState('')
  const [sourceMode, setSourceMode] = useState<'接口引用' | '归口登记'>('归口登记')
  const [amountYuan, setAmountYuan] = useState('')
  const [financeEvidence, setFinanceEvidence] = useState('')
  const [correctionBasisId, setCorrectionBasisId] = useState('')
  const [correctionOfResultId, setCorrectionOfResultId] = useState('')
  const [correctionReason, setCorrectionReason] = useState('')

  const resolvedBasisDiscipline = basisDisciplineId || basisDisciplineOptions[0]?.id || ''
  const basisTasks = tasks.filter(
    (item) =>
      item.projectId === projectId &&
      item.stageId === stageId &&
      item.disciplineId === resolvedBasisDiscipline &&
      isLeafTask(item, tasks),
  )

  const saveBasis = (event: FormEvent) => {
    event.preventDefault()
    try {
      const saved = onSaveBasis(
        actorId,
        {
          projectId,
          stageId,
          disciplineId: resolvedBasisDiscipline,
          period: basisPeriod,
          kind: basisKind,
          taskId: basisTaskId || undefined,
          quantity: Number(basisQuantity),
          unit: basisUnit,
          basisNote,
          evidenceNames: basisEvidence
            .split('\n')
            .map((value) => value.trim())
            .filter(Boolean),
        },
        basisEditId || undefined,
      )
      if (basisEditId) {
        onSubmitBasis(saved.id, actorId)
        notify.success('生产依据已更新并提交经营核对')
      } else {
        notify.info('生产依据草稿已保存', { description: '补齐证据后可提交经营核对。' })
      }
      setBasisEditId('')
      setBasisNote('')
      setBasisEvidence('')
      setBasisTaskId('')
    } catch (cause) {
      notify.error(messageOf(cause, '生产依据保存失败。'))
    }
  }

  const startBasisEdit = (basis: RevenueBasis) => {
    setBasisFormOpen(true)
    setBasisEditId(basis.id)
    setBasisDisciplineId(basis.disciplineId)
    setBasisPeriod(basis.period)
    setBasisKind(basis.kind)
    setBasisTaskId(basis.taskId ?? '')
    setBasisQuantity(String(basis.quantity))
    setBasisUnit(basis.unit)
    setBasisNote(basis.basisNote)
    setBasisEvidence(basis.evidence.map((item) => item.filename).join('\n'))
    requestAnimationFrame(() => {
      scrollToWorkspaceForm('[data-commercial-basis-form]')
      document.querySelector<HTMLInputElement>('[data-commercial-basis-form] input')?.focus({ preventScroll: true })
    })
  }

  const confirmBasis = (basis: RevenueBasis) => {
    const isCorrection = correctionBasisId === basis.id
    const ok = runAction(
      () =>
        onConfirmRevenue(basis.id, actorId, {
          sourceResultId,
          sourceMode,
          amountYuan: Number(amountYuan),
          evidenceNames: financeEvidence.split('\n').filter((value) => value.trim()),
          supersedesResultId: isCorrection ? correctionOfResultId : undefined,
          correctionReason: isCorrection ? correctionReason : undefined,
        }),
      isCorrection
        ? '外部更正结果已登记；旧来源版本保留并退出正式汇总。'
        : '外部财务结果已登记，现计入正式产值汇总。',
    )
    if (ok) {
      setSourceResultId('')
      setAmountYuan('')
      setFinanceEvidence('')
      setCorrectionBasisId('')
      setCorrectionOfResultId('')
      setCorrectionReason('')
    }
  }

  return (
    <Panel className="overflow-hidden">
      <div className="border-b border-border p-4">
        <SectionHeading
          title="生产依据与权威产值"
          badge={<ToneBadge tone="brand">{bases.length} 条依据</ToneBadge>}
          actions={
            basisDisciplineOptions.length > 0 ? (
              <Button
                type="button"
                size="sm"
                variant={basisFormOpen ? 'secondary' : 'outline'}
                className="gap-1.5"
                aria-expanded={basisFormOpen}
                onClick={() => setBasisFormOpen((prev) => !prev)}
              >
                <Plus size={14} />
                {basisEditId ? '编辑生产依据' : '填写生产依据'}
                <ChevronDown
                  size={14}
                  className={cn('transition-transform', basisFormOpen && 'rotate-180')}
                  aria-hidden="true"
                />
              </Button>
            ) : undefined
          }
        />
      </div>
      <div className="space-y-4 p-4">
        {basisDisciplineOptions.length > 0 ? (
          basisFormOpen ? (
            <CommercialBasisEditorCollapsible
              open={basisFormOpen}
              onOpenChange={setBasisFormOpen}
              basisEditId={basisEditId}
              basisDisciplineOptions={basisDisciplineOptions}
              resolvedBasisDiscipline={resolvedBasisDiscipline}
              onBasisDisciplineChange={setBasisDisciplineId}
              basisPeriod={basisPeriod}
              onBasisPeriodChange={setBasisPeriod}
              basisKind={basisKind}
              onBasisKindChange={setBasisKind}
              basisTasks={basisTasks}
              basisTaskId={basisTaskId}
              onBasisTaskIdChange={setBasisTaskId}
              basisQuantity={basisQuantity}
              onBasisQuantityChange={setBasisQuantity}
              basisUnit={basisUnit}
              onBasisUnitChange={setBasisUnit}
              basisNote={basisNote}
              onBasisNoteChange={setBasisNote}
              basisEvidence={basisEvidence}
              onBasisEvidenceChange={setBasisEvidence}
              onCancelEdit={() => {
                setBasisEditId('')
                setBasisNote('')
                setBasisEvidence('')
                setBasisTaskId('')
                setBasisFormOpen(false)
              }}
              onSubmit={saveBasis}
            />
          ) : null
        ) : (
          <p className="rounded-xl bg-surface-secondary px-3.5 py-2.5 text-supporting leading-relaxed text-muted-foreground">
            当前账号不是本项目阶段的专业负责人；需由对应专业负责人填报业务依据。
          </p>
        )}

        {bases.length > 0 ? (
          <div className="divide-y divide-border/80">
            {bases.map((basis) => {
              const basisResultHistory = resultHistory
                .filter((item) => item.basisId === basis.id)
                .sort((a, b) => b.confirmedAt.localeCompare(a.confirmedAt))
              const result = results.find((item) => item.basisId === basis.id)
              const correcting =
                isFinance && correctionBasisId === basis.id && correctionOfResultId === result?.id

              return (
                <CommercialBasisItemRow
                  key={basis.id}
                  basis={basis}
                  actorId={actorId}
                  people={people}
                  disciplines={disciplines}
                  tasks={tasks}
                  basisDisciplineOptions={basisDisciplineOptions}
                  result={result}
                  basisResultHistory={basisResultHistory}
                  linkedHistoricalResult={linkedHistoricalResult}
                  isCommercial={isCommercial}
                  isFinance={isFinance}
                  reviewNote={reviewNotes[basis.id] ?? ''}
                  onReviewNoteChange={(note) =>
                    setReviewNotes((current) => ({ ...current, [basis.id]: note }))
                  }
                  onStartEdit={startBasisEdit}
                  onSubmitBasis={(basisId) =>
                    void runAction(() => onSubmitBasis(basisId, actorId), '生产依据已提交经营核对。')
                  }
                  onReviewBasis={(basisId, conclusion, note) => {
                    const msg =
                      conclusion === '退回'
                        ? '生产依据已退回补充。'
                        : '依据已核对，等待财务授权确认金额。'
                    if (runAction(() => onReviewBasis(basisId, actorId, conclusion, note), msg)) {
                      setReviewNotes((current) => ({ ...current, [basisId]: '' }))
                    }
                  }}
                  correcting={correcting}
                  onStartCorrection={(targetBasis, targetResult) => {
                    setCorrectionBasisId(targetBasis.id)
                    setCorrectionOfResultId(targetResult.id)
                    setSourceResultId('')
                    setAmountYuan(String(targetResult.amountYuan))
                    setFinanceEvidence('')
                    setCorrectionReason('')
                  }}
                  onCancelCorrection={() => {
                    setCorrectionBasisId('')
                    setCorrectionOfResultId('')
                    setCorrectionReason('')
                  }}
                  sourceResultId={sourceResultId}
                  onSourceResultIdChange={setSourceResultId}
                  sourceMode={sourceMode}
                  onSourceModeChange={setSourceMode}
                  amountYuan={amountYuan}
                  onAmountYuanChange={setAmountYuan}
                  financeEvidence={financeEvidence}
                  onFinanceEvidenceChange={setFinanceEvidence}
                  correctionReason={correctionReason}
                  onCorrectionReasonChange={setCorrectionReason}
                  onConfirmBasis={confirmBasis}
                />
              )
            })}
          </div>
        ) : (
          <Empty title="还没有生产依据" detail="由专业负责人记录计量单位、完成量和受控成果引用。" />
        )}
      </div>
    </Panel>
  )
}
