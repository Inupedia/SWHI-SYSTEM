import { useState, type FormEvent } from 'react'
import { ChevronDown, FileText, Plus } from '@swhi/system-ui/icons'
import { notify, messageOf } from '@swhi/system-ui/lib/feedback'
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
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@swhi/system-ui/ui/collapsible'
import { DatePicker } from '@swhi/system-ui/ui/date-picker'
import { Input } from '@swhi/system-ui/ui/input'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import type { RevenueBasisInput, RevenueResultInput } from '@/services/commercial'
import type { Discipline, Person, RevenueBasis, RevenueResult, Task } from '@/types/domain'
import { isLeafTask } from '@/app/utils'
import { controlClass, currentMonth, formGridClass, money, personName, scrollToWorkspaceForm } from './shared'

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
          actions={<ToneBadge tone="brand">{bases.length} 条依据</ToneBadge>}
        />
      </div>
      <div className="space-y-4 p-4">
        {basisDisciplineOptions.length > 0 && (
          <Collapsible open={basisFormOpen} onOpenChange={setBasisFormOpen}>
            <CollapsibleTrigger asChild>
              <Button type="button" variant="outline" className="h-10 w-full justify-between gap-2 bg-card sm:w-auto">
                <span className="inline-flex items-center gap-2">
                  <Plus size={14} />
                  {basisEditId ? '编辑生产依据' : '填写生产依据'}
                </span>
                <ChevronDown
                  size={15}
                  className={cn('transition-transform', basisFormOpen && 'rotate-180')}
                  aria-hidden="true"
                />
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="mt-3 rounded-xl border border-border bg-muted/20 p-3 sm:p-4">
              <form data-commercial-basis-form onSubmit={saveBasis} className="space-y-4">
                <div className={formGridClass}>
                  <FormField label="责任专业" required>
                    <SelectControl
                      label="责任专业"
                      value={resolvedBasisDiscipline}
                      onChange={setBasisDisciplineId}
                      options={basisDisciplineOptions.map((item) => ({ value: item.id, label: item.name }))}
                    />
                  </FormField>
                  <FormField label="核算周期" htmlFor="commercial-basis-period" required>
                    <DatePicker
                      id="commercial-basis-period"
                      type="month"
                      value={basisPeriod}
                      onChange={setBasisPeriod}
                      required
                      className={controlClass}
                    />
                  </FormField>
                  <FormField label="依据类别" required>
                    <SelectControl
                      label="依据类别"
                      value={basisKind}
                      onChange={(value) => setBasisKind(value as RevenueBasis['kind'])}
                      options={['产值', '生产工作量'].map((value) => ({ value, label: value }))}
                    />
                  </FormField>
                  <FormField label="关联任务">
                    <SelectControl
                      label="关联任务"
                      value={basisTaskId}
                      onChange={setBasisTaskId}
                      options={[
                        { value: '', label: '不关联具体任务' },
                        ...basisTasks.map((item) => ({ value: item.id, label: item.title })),
                      ]}
                    />
                  </FormField>
                  <FormField label="完成工作量" htmlFor="commercial-basis-quantity" required>
                    <Input
                      id="commercial-basis-quantity"
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={basisQuantity}
                      onChange={(event) => setBasisQuantity(event.target.value)}
                      required
                      className={controlClass}
                    />
                  </FormField>
                  <FormField label="计量单位" htmlFor="commercial-basis-unit" required>
                    <Input
                      id="commercial-basis-unit"
                      value={basisUnit}
                      onChange={(event) => setBasisUnit(event.target.value)}
                      placeholder="项、米、立方米等"
                      required
                      className={controlClass}
                    />
                  </FormField>
                  <FormField label="生产依据说明" htmlFor="commercial-basis-note" required className="sm:col-span-2">
                    <Textarea
                      id="commercial-basis-note"
                      rows={2}
                      value={basisNote}
                      onChange={(event) => setBasisNote(event.target.value)}
                      required
                      className="text-control"
                    />
                  </FormField>
                  <FormField
                    label="证据文件名 / 成果引用"
                    htmlFor="commercial-basis-evidence"
                    required
                    className="sm:col-span-2"
                  >
                    <Textarea
                      id="commercial-basis-evidence"
                      rows={2}
                      value={basisEvidence}
                      onChange={(event) => setBasisEvidence(event.target.value)}
                      placeholder="每行一个文件名或受控成果引用"
                      className="text-control"
                    />
                  </FormField>
                </div>
                <div className="flex flex-col gap-3 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="max-w-xl text-supporting leading-relaxed text-muted-foreground">
                    不同计量单位分别保存，不跨单位直接累加；财务结果不能由项目人员直接修改。
                  </p>
                  <div className="flex flex-wrap justify-end gap-2">
                    {basisEditId ? (
                      <Button
                        type="button"
                        variant="ghost"
                        className="h-10 text-muted-foreground"
                        onClick={() => {
                          setBasisEditId('')
                          setBasisNote('')
                          setBasisEvidence('')
                          setBasisTaskId('')
                        }}
                      >
                        取消编辑
                      </Button>
                    ) : null}
                    <Button type="submit" className="h-10 shrink-0">
                      {basisEditId ? '更新并提交依据' : '保存依据草稿'}
                    </Button>
                  </div>
                </div>
              </form>
            </CollapsibleContent>
          </Collapsible>
        )}
        {basisDisciplineOptions.length === 0 && (
          <p className="rounded-xl bg-surface-secondary px-3.5 py-2.5 text-supporting leading-relaxed text-muted-foreground">
            当前演示身份不是本项目阶段的专业负责人；可切换到专业负责人填报业务依据。
          </p>
        )}

        {bases.length > 0 ? (
          <div className="divide-y divide-border/80 rounded-xl bg-surface-secondary/60">
            {bases.map((basis) => {
              const basisResultHistory = resultHistory
                .filter((item) => item.basisId === basis.id)
                .sort((a, b) => b.confirmedAt.localeCompare(a.confirmedAt))
              const result = results.find((item) => item.basisId === basis.id)
              const canReview = isCommercial && basis.status === '待经营核对'
              const canConfirm = isFinance && basis.status === '待正式确认'
              const correcting = isFinance && correctionBasisId === basis.id && correctionOfResultId === result?.id
              const reviewNote = reviewNotes[basis.id] ?? ''

              return (
                <article
                  id={`commercial-basis-${basis.id}`}
                  tabIndex={-1}
                  className="grid gap-3 p-4 outline-none md:grid-cols-[minmax(0,1fr)_220px]"
                  key={basis.id}
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-control font-semibold text-foreground">
                        {basis.period} · {disciplines.find((item) => item.id === basis.disciplineId)?.name} ·{' '}
                        {basis.kind}
                      </strong>
                      <Status value={basis.status} />
                    </div>
                    <p className="text-supporting leading-relaxed text-muted-foreground">{basis.basisNote}</p>
                    <small className="block text-supporting leading-relaxed text-muted-foreground">
                      {basis.quantity} {basis.unit}
                      {basis.taskId ? ` · ${tasks.find((task) => task.id === basis.taskId)?.title ?? ''}` : ''} ·
                      提交人 {personName(people, basis.submittedBy)}
                    </small>
                    {basis.evidence.map((file) => (
                      <small
                        className="flex items-start gap-1.5 text-supporting leading-relaxed text-muted-foreground"
                        key={file.id}
                      >
                        <FileText size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
                        {file.filename}
                      </small>
                    ))}
                    {basis.reviewNote && (
                      <small className="block text-balance text-supporting leading-relaxed text-muted-foreground">
                        最近核对：{basis.reviewNote}
                      </small>
                    )}
                  </div>
                  <div className="flex flex-col items-start gap-1.5 md:items-end md:text-right">
                    {result ? (
                      <>
                        <strong className="tabular text-body font-semibold text-foreground">
                          {money(result.amountYuan)}
                        </strong>
                        <small className="text-supporting text-muted-foreground">
                          {result.sourceResultId} · {result.sourceMode}
                        </small>
                        <small className="text-supporting text-muted-foreground">
                          财务确认：{personName(people, result.confirmedBy)}
                        </small>
                        {result.correctionReason && (
                          <small className="text-supporting text-muted-foreground">
                            更正：{result.correctionReason}
                          </small>
                        )}
                        {isFinance && (
                          <Button
                            type="button"
                            variant="link"
                            size="sm"
                            className="h-auto p-0 text-control"
                            onClick={() => {
                              setCorrectionBasisId(basis.id)
                              setCorrectionOfResultId(result.id)
                              setSourceResultId('')
                              setAmountYuan(String(result.amountYuan))
                              setFinanceEvidence('')
                              setCorrectionReason('')
                            }}
                          >
                            更正正式金额
                          </Button>
                        )}
                      </>
                    ) : ['草稿', '退回补充'].includes(basis.status) &&
                      basis.submittedBy === actorId &&
                      basisDisciplineOptions.some((item) => item.id === basis.disciplineId) ? (
                      <>
                        <Button
                          type="button"
                          variant="link"
                          size="sm"
                          className="h-auto p-0 text-control"
                          onClick={() => startBasisEdit(basis)}
                        >
                          编辑依据
                        </Button>
                        <Button
                          type="button"
                          variant="link"
                          size="sm"
                          className="h-auto p-0 text-control"
                          disabled={!basis.evidence.length}
                          onClick={() =>
                            runAction(() => onSubmitBasis(basis.id, actorId), '生产依据已提交经营核对。')
                          }
                        >
                          提交经营核对
                        </Button>
                      </>
                    ) : (
                      <span className="text-supporting text-muted-foreground">
                        {['草稿', '退回补充'].includes(basis.status) && basis.submittedBy === actorId
                          ? '当前无该专业填报权限'
                          : '未形成正式金额'}
                      </span>
                    )}
                  </div>
                  {canReview && (
                    <div className="flex flex-col gap-2.5 border-t border-border pt-3 md:col-span-2 sm:flex-row sm:items-end">
                      <FormField
                        label="经营核对意见"
                        htmlFor={`commercial-basis-review-${basis.id}`}
                        className="flex-1"
                      >
                        <Input
                          id={`commercial-basis-review-${basis.id}`}
                          value={reviewNote}
                          onChange={(event) =>
                            setReviewNotes((current) => ({ ...current, [basis.id]: event.target.value }))
                          }
                          placeholder="说明口径与依据是否满足"
                          className={controlClass}
                        />
                      </FormField>
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          className="h-10"
                          disabled={!reviewNote.trim()}
                          onClick={() => {
                            if (
                              runAction(
                                () => onReviewBasis(basis.id, actorId, '退回', reviewNote),
                                '生产依据已退回补充。',
                              )
                            ) {
                              setReviewNotes((current) => ({ ...current, [basis.id]: '' }))
                            }
                          }}
                        >
                          退回补充
                        </Button>
                        <Button
                          type="button"
                          className="h-10"
                          disabled={!reviewNote.trim()}
                          onClick={() => {
                            if (
                              runAction(
                                () => onReviewBasis(basis.id, actorId, '通过', reviewNote),
                                '依据已核对，等待财务授权确认金额。',
                              )
                            ) {
                              setReviewNotes((current) => ({ ...current, [basis.id]: '' }))
                            }
                          }}
                        >
                          核对通过
                        </Button>
                      </div>
                    </div>
                  )}
                  {(canConfirm || correcting) && (
                    <div className="grid gap-3 border-t border-border pt-3 md:col-span-2 sm:grid-cols-2 xl:grid-cols-4">
                      <FormField
                        label={correcting ? '外部更正结果编号' : '权威结果编号'}
                        htmlFor={`commercial-source-result-${basis.id}`}
                      >
                        <Input
                          id={`commercial-source-result-${basis.id}`}
                          value={sourceResultId}
                          onChange={(event) => setSourceResultId(event.target.value)}
                          className={controlClass}
                        />
                      </FormField>
                      <FormField label="来源方式">
                        <SelectControl
                          label="来源方式"
                          value={sourceMode}
                          onChange={(value) => setSourceMode(value as '接口引用' | '归口登记')}
                          options={['接口引用', '归口登记'].map((value) => ({ value, label: value }))}
                        />
                      </FormField>
                      <FormField label="确认金额 (CNY)" htmlFor={`commercial-amount-${basis.id}`}>
                        <Input
                          id={`commercial-amount-${basis.id}`}
                          type="number"
                          min="0"
                          step="0.01"
                          value={amountYuan}
                          onChange={(event) => setAmountYuan(event.target.value)}
                          className={controlClass}
                        />
                      </FormField>
                      <FormField label="确认凭据" htmlFor={`commercial-evidence-${basis.id}`}>
                        <Input
                          id={`commercial-evidence-${basis.id}`}
                          value={financeEvidence}
                          onChange={(event) => setFinanceEvidence(event.target.value)}
                          className={controlClass}
                        />
                      </FormField>
                      {correcting && (
                        <FormField
                          label="外部冲销 / 更正原因"
                          required
                          className="sm:col-span-2 xl:col-span-4"
                          htmlFor={`commercial-correction-${basis.id}`}
                        >
                          <Input
                            id={`commercial-correction-${basis.id}`}
                            value={correctionReason}
                            onChange={(event) => setCorrectionReason(event.target.value)}
                            className={controlClass}
                          />
                        </FormField>
                      )}
                      <div className="flex flex-wrap justify-start gap-2 sm:col-span-2 xl:col-span-4">
                        <Button type="button" className="h-10" onClick={() => confirmBasis(basis)}>
                          {correcting ? '登记更正结果并替换旧版本' : '登记正式结果'}
                        </Button>
                        {correcting ? (
                          <Button
                            type="button"
                            variant="ghost"
                            className="h-10 text-muted-foreground"
                            onClick={() => {
                              setCorrectionBasisId('')
                              setCorrectionOfResultId('')
                              setCorrectionReason('')
                            }}
                          >
                            取消更正
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  )}
                  {linkedHistoricalResult?.basisId === basis.id && (
                    <div
                      id={`commercial-result-${linkedHistoricalResult.id}`}
                      tabIndex={-1}
                      className="grid gap-1 rounded-lg border border-warning/20 bg-warning-soft/40 p-3 md:col-span-2"
                      aria-label="历史经营结果"
                    >
                      <strong className="text-control font-semibold text-warning">
                        已替换的历史结果 · {money(linkedHistoricalResult.amountYuan)}
                      </strong>
                      <span className="text-supporting text-muted-foreground">
                        {linkedHistoricalResult.period} · {linkedHistoricalResult.sourceResultId} ·{' '}
                        {linkedHistoricalResult.sourceMode}
                      </span>
                      <span className="text-supporting text-muted-foreground">
                        确认人 {personName(people, linkedHistoricalResult.confirmedBy)} ·{' '}
                        {new Intl.DateTimeFormat('zh-CN', {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                          timeZone: 'Asia/Shanghai',
                        }).format(new Date(linkedHistoricalResult.confirmedAt))}
                      </span>
                      {linkedHistoricalResult.evidence.map((file) => (
                        <span
                          className="flex items-start gap-1.5 text-supporting text-muted-foreground"
                          key={file.id}
                        >
                          <FileText size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
                          {file.filename}
                        </span>
                      ))}
                    </div>
                  )}
                  {basisResultHistory.length > 1 && (
                    <small className="text-supporting leading-relaxed text-muted-foreground md:col-span-2">
                      来源版本历史：
                      {basisResultHistory
                        .map((item) => `${item.sourceResultId} ${item.supersededByResultId ? '（已替换）' : '（当前）'}`)
                        .join(' → ')}
                    </small>
                  )}
                </article>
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
