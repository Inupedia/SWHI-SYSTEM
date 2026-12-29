import { useEffect, useState, type FormEvent } from 'react'
import { Check, FileText } from '@swhi/system-ui/icons'
import { Button, Input, Textarea } from '@swhi/system-ui'
import { FormField } from '@swhi/system-ui/patterns'
import type { OutsourcingRecord, Person } from '@/types/domain'
import { formGridClass, personName } from './shared'

export interface OutsourcingStageActionsProps {
  selected: OutsourcingRecord
  actorId: string
  people: Person[]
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
}

export function OutsourcingStageActions({
  selected,
  actorId,
  people,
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
}: OutsourcingStageActionsProps) {
  const [procurement, setProcurement] = useState({
    supplierRef: '',
    contractRef: '',
    procurementRef: '',
    source: '采购归口登记',
    note: '',
  })
  const [briefing, setBriefing] = useState('')
  const [startConditions, setStartConditions] = useState('')
  const [progress, setProgress] = useState('')
  const [progressNote, setProgressNote] = useState('')
  const [actualQuantity, setActualQuantity] = useState('')
  const [actualUnit, setActualUnit] = useState('项')
  const [submissionNote, setSubmissionNote] = useState('')
  const [submissionFile, setSubmissionFile] = useState('')
  const [acceptanceNote, setAcceptanceNote] = useState('')

  /* oxlint-disable react/set-state-in-effect -- Reset record-scoped inline forms when switching outsourcing records. */
  useEffect(() => {
    setProcurement({ supplierRef: '', contractRef: '', procurementRef: '', source: '采购归口登记', note: '' })
    setBriefing('')
    setStartConditions('')
    setProgress('')
    setProgressNote('')
    setActualQuantity('')
    setActualUnit('项')
    setSubmissionNote('')
    setSubmissionFile('')
    setAcceptanceNote('')
  }, [selected.id])
  /* oxlint-enable react/set-state-in-effect */

  const submitOutput = (event: FormEvent) => {
    event.preventDefault()
    if (
      run(
        () =>
          onSubmitAcceptance(selected.id, actorId, {
            actualQuantity: Number(actualQuantity),
            unit: actualUnit,
            note: submissionNote,
            filename: submissionFile,
          }),
        '外协成果已生成新版本并提交指定验收人。',
      )
    ) {
      setActualQuantity('')
      setSubmissionNote('')
      setSubmissionFile('')
    }
  }

  return (
    <>
      {['需求草稿', '需求退回'].includes(selected.status) && isLead && (
        <section className="space-y-2 rounded-xl bg-surface-secondary p-4">
          <h3 className="text-control font-semibold text-foreground">需求申请</h3>
          <p className="text-supporting leading-relaxed text-muted-foreground">
            采购、合同及供方结果由归口岗位确认后回填引用。
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onStartEdit(selected)}>
              {selected.status === '需求草稿' ? '编辑草稿' : '编辑退回需求'}
            </Button>
            <Button type="button" onClick={onSubmitRequest}>
              提交归口核对
            </Button>
          </div>
        </section>
      )}

      {selected.status === '归口核对中' && canReviewProcurement && (
        <section className="space-y-3 rounded-xl bg-surface-secondary p-4">
          <h3 className="text-control font-semibold text-foreground">采购与经营归口核对</h3>
          <div className={formGridClass}>
            <FormField label="供方引用" htmlFor="outsourcing-procurement-supplier">
              <Input
                id="outsourcing-procurement-supplier"
                value={procurement.supplierRef}
                onChange={(event) =>
                  setProcurement((current) => ({ ...current, supplierRef: event.target.value }))
                }
              />
            </FormField>
            <FormField label="合同引用" htmlFor="outsourcing-procurement-contract">
              <Input
                id="outsourcing-procurement-contract"
                value={procurement.contractRef}
                onChange={(event) =>
                  setProcurement((current) => ({ ...current, contractRef: event.target.value }))
                }
              />
            </FormField>
            <FormField label="采购结果编号" htmlFor="outsourcing-procurement-ref">
              <Input
                id="outsourcing-procurement-ref"
                value={procurement.procurementRef}
                onChange={(event) =>
                  setProcurement((current) => ({ ...current, procurementRef: event.target.value }))
                }
              />
            </FormField>
            <FormField label="归口来源" htmlFor="outsourcing-procurement-source">
              <Input
                id="outsourcing-procurement-source"
                value={procurement.source}
                onChange={(event) => setProcurement((current) => ({ ...current, source: event.target.value }))}
              />
            </FormField>
            <FormField label="核对意见" htmlFor="outsourcing-procurement-note" className="sm:col-span-2">
              <Textarea
                id="outsourcing-procurement-note"
                rows={2}
                value={procurement.note}
                onChange={(event) => setProcurement((current) => ({ ...current, note: event.target.value }))}
                className="text-control"
              />
            </FormField>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (
                  run(
                    () => onReviewProcurement(selected.id, actorId, '退回', procurement),
                    '需求已退回专业负责人补充。',
                  )
                ) {
                  setProcurement({
                    supplierRef: '',
                    contractRef: '',
                    procurementRef: '',
                    source: '采购归口登记',
                    note: '',
                  })
                }
              }}
            >
              退回补充
            </Button>
            <Button
              type="button"
              onClick={() => {
                if (
                  run(
                    () => onReviewProcurement(selected.id, actorId, '通过', procurement),
                    '归口采购结果已核对；现在可记录交底并下达执行。',
                  )
                ) {
                  setProcurement({
                    supplierRef: '',
                    contractRef: '',
                    procurementRef: '',
                    source: '采购归口登记',
                    note: '',
                  })
                }
              }}
            >
              <Check size={14} />
              核对通过
            </Button>
          </div>
        </section>
      )}

      {selected.status === '需求已批准' && isLead && (
        <section className="space-y-3 rounded-xl bg-surface-secondary p-4">
          <h3 className="text-control font-semibold text-foreground">技术交底与开工条件</h3>
          <div className={formGridClass}>
            <FormField label="技术交底" htmlFor="outsourcing-briefing" required className="sm:col-span-2">
              <Textarea
                id="outsourcing-briefing"
                rows={2}
                value={briefing}
                onChange={(event) => setBriefing(event.target.value)}
                placeholder="成果深度、坐标系统、质量安全与保密要求"
                className="text-control"
              />
            </FormField>
            <FormField
              label="开工条件"
              htmlFor="outsourcing-start-conditions"
              required
              className="sm:col-span-2"
            >
              <Textarea
                id="outsourcing-start-conditions"
                rows={2}
                value={startConditions}
                onChange={(event) => setStartConditions(event.target.value)}
                placeholder="进场、安全许可、输入资料和交付节点"
                className="text-control"
              />
            </FormField>
          </div>
          <div className="flex justify-end">
            <Button
              type="button"
              onClick={() => {
                if (
                  run(
                    () =>
                      onStartOutsourcing(selected.id, actorId, {
                        technicalBriefing: briefing,
                        startConditions,
                      }),
                    '外协已下达执行，进入履约跟踪。',
                  )
                ) {
                  setBriefing('')
                  setStartConditions('')
                }
              }}
            >
              记录交底并下达执行
            </Button>
          </div>
        </section>
      )}

      {selected.status === '执行中' && isLead && (
        <section className="space-y-3 rounded-xl bg-surface-secondary p-4">
          <h3 className="text-control font-semibold text-foreground">执行跟踪</h3>
          <div className={formGridClass}>
            <FormField label="执行进度 (%)" htmlFor="outsourcing-progress">
              <Input
                id="outsourcing-progress"
                type="number"
                min="0"
                max="100"
                step="1"
                value={progress}
                onChange={(event) => setProgress(event.target.value)}
              />
            </FormField>
            <FormField label="本次进展说明" htmlFor="outsourcing-progress-note">
              <Input
                id="outsourcing-progress-note"
                value={progressNote}
                onChange={(event) => setProgressNote(event.target.value)}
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
                    () => onUpdateProgress(selected.id, actorId, Number(progress), progressNote),
                    '外协进度及说明已留痕。',
                  )
                ) {
                  setProgress('')
                  setProgressNote('')
                }
              }}
            >
              更新执行进度
            </Button>
          </div>
          <form className="space-y-3 border-t border-border pt-3" onSubmit={submitOutput}>
            <h4 className="text-control font-semibold text-foreground">提交成果并申请验收</h4>
            <div className={formGridClass}>
              <FormField label="实际完成量" htmlFor="outsourcing-actual-quantity">
                <Input
                  id="outsourcing-actual-quantity"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={actualQuantity}
                  onChange={(event) => setActualQuantity(event.target.value)}
                  required
                />
              </FormField>
              <FormField label="计量单位" htmlFor="outsourcing-actual-unit">
                <Input
                  id="outsourcing-actual-unit"
                  value={actualUnit}
                  onChange={(event) => setActualUnit(event.target.value)}
                  required
                />
              </FormField>
              <FormField label="成果文件名 / 引用" htmlFor="outsourcing-submission-file">
                <Input
                  id="outsourcing-submission-file"
                  value={submissionFile}
                  onChange={(event) => setSubmissionFile(event.target.value)}
                  required
                />
              </FormField>
              <FormField label="提交说明" htmlFor="outsourcing-submission-note">
                <Input
                  id="outsourcing-submission-note"
                  value={submissionNote}
                  onChange={(event) => setSubmissionNote(event.target.value)}
                  required
                />
              </FormField>
            </div>
            <small className="block text-supporting leading-relaxed text-muted-foreground">
              每次提交都会生成新版本记录，验收通过后才可登记外部结算引用。
            </small>
            <div className="flex justify-end">
              <Button type="submit">提交验收</Button>
            </div>
          </form>
        </section>
      )}

      {selected.status === '整改中' && isLead && (
        <section className="space-y-3 rounded-lg border border-border bg-muted/20 p-3.5">
          <h3 className="text-control font-semibold text-foreground">按验收意见整改后重新提交</h3>
          <p className="rounded-lg border border-warning/20 bg-warning-soft/40 px-3 py-2 text-supporting leading-relaxed text-warning">
            验收意见：{selected.acceptanceNote}
          </p>
          <form className="space-y-3" onSubmit={submitOutput}>
            <div className={formGridClass}>
              <FormField label="本次实际完成量" htmlFor="outsourcing-rectify-quantity">
                <Input
                  id="outsourcing-rectify-quantity"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={actualQuantity}
                  onChange={(event) => setActualQuantity(event.target.value)}
                  required
                />
              </FormField>
              <FormField label="计量单位" htmlFor="outsourcing-rectify-unit">
                <Input
                  id="outsourcing-rectify-unit"
                  value={actualUnit}
                  onChange={(event) => setActualUnit(event.target.value)}
                  required
                />
              </FormField>
              <FormField label="整改成果文件引用" htmlFor="outsourcing-rectify-file">
                <Input
                  id="outsourcing-rectify-file"
                  value={submissionFile}
                  onChange={(event) => setSubmissionFile(event.target.value)}
                  required
                />
              </FormField>
              <FormField label="整改说明" htmlFor="outsourcing-rectify-note">
                <Input
                  id="outsourcing-rectify-note"
                  value={submissionNote}
                  onChange={(event) => setSubmissionNote(event.target.value)}
                  required
                />
              </FormField>
            </div>
            <div className="flex justify-end">
              <Button type="submit">提交新版本复验</Button>
            </div>
          </form>
        </section>
      )}

      {selected.status === '待验收' &&
        isAcceptanceOwner &&
        selected.submissions[0] &&
        selected.submissions[0].submittedBy !== actorId && (
          <section className="space-y-3 rounded-lg border border-border bg-muted/20 p-3.5">
            <h3 className="text-control font-semibold text-foreground">指定验收人核对</h3>
            <p className="text-supporting leading-relaxed text-muted-foreground">
              当前版本 {selected.submissions[0].versionNo} · {selected.submissions[0].actualQuantity}{' '}
              {selected.submissions[0].unit} · 上传人 {personName(people, selected.submissions[0].submittedBy)}
            </p>
            {selected.submissions[0].files.map((file) => (
              <small className="flex items-start gap-1.5 text-supporting text-muted-foreground" key={file.id}>
                <FileText size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
                {file.filename}
              </small>
            ))}
            <FormField label="范围、深度、完成量及验收意见" htmlFor="outsourcing-acceptance-note" required>
              <Textarea
                id="outsourcing-acceptance-note"
                rows={3}
                value={acceptanceNote}
                onChange={(event) => setAcceptanceNote(event.target.value)}
                className="text-control"
              />
            </FormField>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={!acceptanceNote.trim()}
                onClick={() => {
                  if (
                    run(
                      () => onDecideAcceptance(selected.id, actorId, '整改', acceptanceNote),
                      '成果已退回整改；重新提交会生成下一个版本。',
                    )
                  ) {
                    setAcceptanceNote('')
                  }
                }}
              >
                退回整改
              </Button>
              <Button
                type="button"
                disabled={!acceptanceNote.trim()}
                onClick={() => {
                  if (
                    run(
                      () => onDecideAcceptance(selected.id, actorId, '通过', acceptanceNote),
                      '验收已通过；结算与付款仍需从外部财务系统确认。',
                    )
                  ) {
                    setAcceptanceNote('')
                  }
                }}
              >
                验收通过
              </Button>
            </div>
          </section>
        )}
    </>
  )
}
