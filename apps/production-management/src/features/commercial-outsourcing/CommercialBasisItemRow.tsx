import { FileText } from '@swhi/system-ui/icons'
import { Button, Input, SelectControl } from '@swhi/system-ui'
import { FormField, Status } from '@swhi/system-ui/patterns'
import type { Discipline, Person, RevenueBasis, RevenueResult, Task } from '@/types/domain'
import { money, personName } from './shared'

export interface CommercialBasisItemRowProps {
  basis: RevenueBasis
  actorId: string
  people: Person[]
  disciplines: Discipline[]
  tasks: Task[]
  basisDisciplineOptions: Discipline[]
  result?: RevenueResult
  basisResultHistory: RevenueResult[]
  linkedHistoricalResult?: RevenueResult
  isCommercial: boolean
  isFinance: boolean
  reviewNote: string
  onReviewNoteChange: (note: string) => void
  onStartEdit: (basis: RevenueBasis) => void
  onSubmitBasis: (basisId: string) => void
  onReviewBasis: (basisId: string, conclusion: '通过' | '退回', note: string) => void
  correcting: boolean
  onStartCorrection: (basis: RevenueBasis, result: RevenueResult) => void
  onCancelCorrection: () => void
  sourceResultId: string
  onSourceResultIdChange: (value: string) => void
  sourceMode: '接口引用' | '归口登记'
  onSourceModeChange: (value: '接口引用' | '归口登记') => void
  amountYuan: string
  onAmountYuanChange: (value: string) => void
  financeEvidence: string
  onFinanceEvidenceChange: (value: string) => void
  correctionReason: string
  onCorrectionReasonChange: (value: string) => void
  onConfirmBasis: (basis: RevenueBasis) => void
}

export function CommercialBasisItemRow({
  basis,
  actorId,
  people,
  disciplines,
  tasks,
  basisDisciplineOptions,
  result,
  basisResultHistory,
  linkedHistoricalResult,
  isCommercial,
  isFinance,
  reviewNote,
  onReviewNoteChange,
  onStartEdit,
  onSubmitBasis,
  onReviewBasis,
  correcting,
  onStartCorrection,
  onCancelCorrection,
  sourceResultId,
  onSourceResultIdChange,
  sourceMode,
  onSourceModeChange,
  amountYuan,
  onAmountYuanChange,
  financeEvidence,
  onFinanceEvidenceChange,
  correctionReason,
  onCorrectionReasonChange,
  onConfirmBasis,
}: CommercialBasisItemRowProps) {
  const canReview = isCommercial && basis.status === '待经营核对'
  const canConfirm = isFinance && basis.status === '待正式确认'

  return (
    <article
      id={`commercial-basis-${basis.id}`}
      tabIndex={-1}
      className="grid gap-3 p-4 outline-none md:grid-cols-[minmax(0,1fr)_220px]"
    >
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="text-control font-semibold text-foreground">
            {basis.period} · {disciplines.find((item) => item.id === basis.disciplineId)?.name} · {basis.kind}
          </strong>
          <Status value={basis.status} />
        </div>
        <p className="text-supporting leading-relaxed text-muted-foreground">{basis.basisNote}</p>
        <small className="block text-supporting leading-relaxed text-muted-foreground">
          {basis.quantity} {basis.unit}
          {basis.taskId ? ` · ${tasks.find((task) => task.id === basis.taskId)?.title ?? ''}` : ''} · 提交人{' '}
          {personName(people, basis.submittedBy)}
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
              <small className="text-supporting text-muted-foreground">更正：{result.correctionReason}</small>
            )}
            {isFinance && (
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto p-0 text-control"
                onClick={() => onStartCorrection(basis, result)}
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
              onClick={() => onStartEdit(basis)}
            >
              编辑依据
            </Button>
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-auto p-0 text-control"
              disabled={!basis.evidence.length}
              onClick={() => onSubmitBasis(basis.id)}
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
          <FormField label="经营核对意见" htmlFor={`commercial-basis-review-${basis.id}`} className="flex-1">
            <Input
              id={`commercial-basis-review-${basis.id}`}
              value={reviewNote}
              onChange={(event) => onReviewNoteChange(event.target.value)}
              placeholder="说明口径与依据是否满足"
            />
          </FormField>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={!reviewNote.trim()}
              onClick={() => onReviewBasis(basis.id, '退回', reviewNote)}
            >
              退回补充
            </Button>
            <Button
              type="button"
              disabled={!reviewNote.trim()}
              onClick={() => onReviewBasis(basis.id, '通过', reviewNote)}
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
              onChange={(event) => onSourceResultIdChange(event.target.value)}
            />
          </FormField>
          <FormField label="来源方式">
            <SelectControl
              label="来源方式"
              value={sourceMode}
              onChange={(value) => onSourceModeChange(value as '接口引用' | '归口登记')}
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
              onChange={(event) => onAmountYuanChange(event.target.value)}
            />
          </FormField>
          <FormField label="确认凭据" htmlFor={`commercial-evidence-${basis.id}`}>
            <Input
              id={`commercial-evidence-${basis.id}`}
              value={financeEvidence}
              onChange={(event) => onFinanceEvidenceChange(event.target.value)}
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
                onChange={(event) => onCorrectionReasonChange(event.target.value)}
              />
            </FormField>
          )}
          <div className="flex flex-wrap justify-start gap-2 sm:col-span-2 xl:col-span-4">
            <Button type="button" onClick={() => onConfirmBasis(basis)}>
              {correcting ? '登记更正结果并替换旧版本' : '登记正式结果'}
            </Button>
            {correcting ? (
              <Button
                type="button"
                variant="ghost"
                className="text-muted-foreground"
                onClick={onCancelCorrection}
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
            <span className="flex items-start gap-1.5 text-supporting text-muted-foreground" key={file.id}>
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
}
