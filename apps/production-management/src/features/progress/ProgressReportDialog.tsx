import type { FormEvent } from 'react'
import { Send, ShieldCheck } from '@swhi/system-ui/icons'
import { FormField } from '@swhi/system-ui/patterns/form'
import { SelectControl, ToneBadge } from '@swhi/system-ui/patterns/patterns'
import { Button } from '@swhi/system-ui/ui/button'
import { DatePicker } from '@swhi/system-ui/ui/date-picker'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@swhi/system-ui/ui/dialog'
import { Input } from '@swhi/system-ui/ui/input'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import type { ProgressInput } from '@/services/progress'
import type { PlanVersion, ProgressReport } from '@/types/domain'

export interface ProgressReportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  actorName: string
  publishedPlan: PlanVersion | null
  canReportSelected: boolean
  busy: boolean
  activeSelectedNodeId: string
  reportOptions: Array<{ value: string; label: string }>
  reportFormValue: ProgressInput
  selectedCurrentReport?: ProgressReport
  onSelectReportNode: (value: string) => void
  onUpdateReportForm: (patch: Partial<ProgressInput>) => void
  onSubmit: (event: FormEvent) => void
}

export function ProgressReportDialog({
  open,
  onOpenChange,
  actorName,
  publishedPlan,
  canReportSelected,
  busy,
  activeSelectedNodeId,
  reportOptions,
  reportFormValue,
  selectedCurrentReport,
  onSelectReportNode,
  onUpdateReportForm,
  onSubmit,
}: ProgressReportDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90dvh] rounded-3xl border-border bg-card shadow-modal sm:max-w-2xl"
        footer={
          <DialogFooter className="flex-col-reverse items-stretch gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between sm:space-x-0">
            <p className="max-w-[68%] text-left text-supporting leading-relaxed text-muted-foreground">
              质量状态独立于进度百分比；当前 Mock 不代替正式校审签署。
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button type="button" variant="outline" className="h-10" onClick={() => onOpenChange(false)}>
                取消
              </Button>
              <Button
                type="submit"
                form="progress-report-form"
                disabled={busy || !canReportSelected || !publishedPlan}
                className="h-10 gap-1.5 px-4"
              >
                <Send size={14} aria-hidden="true" />
                提交核对
              </Button>
            </div>
          </DialogFooter>
        }
      >
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle className="text-detail-title">提交进度报告</DialogTitle>
            <ToneBadge tone={canReportSelected ? 'neutral' : 'warning'}>
              {canReportSelected ? '可提交' : '仅查看'}
            </ToneBadge>
          </div>
          <DialogDescription className="text-control">
            报告人：{actorName} · 基线 {publishedPlan?.versionNo ?? '—'}
          </DialogDescription>
        </DialogHeader>
        <form id="progress-report-form" className="grid gap-4" onSubmit={onSubmit}>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="报告范围" className="sm:col-span-2">
              <SelectControl
                label="进度报告范围"
                value={activeSelectedNodeId}
                onChange={onSelectReportNode}
                options={reportOptions}
                disabled={!reportOptions.length}
              />
            </FormField>
            <FormField label="实际进度（0–100%）" required>
              <Input
                type="number"
                min="0"
                max="100"
                step="1"
                required
                value={reportFormValue.reportedProgress}
                onChange={(event) => onUpdateReportForm({ reportedProgress: Number(event.target.value) })}
                className="h-10 text-control"
                aria-label="实际进度（0–100%）"
              />
            </FormField>
            <FormField label="成果或办理事实依据" required className="sm:col-span-2">
              <Textarea
                required
                maxLength={5000}
                value={reportFormValue.progressEvidence}
                onChange={(event) => onUpdateReportForm({ progressEvidence: event.target.value })}
                placeholder="写明已完成的成果、数量或办理事实；不可只填百分比。"
                className="min-h-20 text-control"
                aria-label="成果或办理事实依据"
              />
            </FormField>
            <FormField label="实际开始日期">
              <DatePicker
                value={reportFormValue.actualStart}
                onChange={(nextDate) => onUpdateReportForm({ actualStart: nextDate })}
                className="h-10 text-control"
                aria-label="实际开始日期"
              />
            </FormField>
            <FormField label="实际完成日期">
              <DatePicker
                value={reportFormValue.actualEnd}
                onChange={(nextDate) => onUpdateReportForm({ actualEnd: nextDate })}
                className="h-10 text-control"
                aria-label="实际完成日期"
              />
            </FormField>
            <FormField label="预计开始日期">
              <DatePicker
                value={reportFormValue.forecastStart}
                onChange={(nextDate) => onUpdateReportForm({ forecastStart: nextDate })}
                className="h-10 text-control"
                aria-label="预计开始日期"
              />
            </FormField>
            <FormField label="预计完成日期">
              <DatePicker
                value={reportFormValue.forecastEnd}
                onChange={(nextDate) => onUpdateReportForm({ forecastEnd: nextDate })}
                className="h-10 text-control"
                aria-label="预计完成日期"
              />
            </FormField>
            {selectedCurrentReport ? (
              <p className="flex items-start gap-1.5 rounded-lg border border-border bg-muted/40 px-3 py-2 text-supporting leading-relaxed text-muted-foreground sm:col-span-2">
                <ShieldCheck size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                最近报告：{selectedCurrentReport.reportedProgress}% · {selectedCurrentReport.qualityStatus} ·{' '}
                {selectedCurrentReport.status}。新报告会追加历史，不覆盖旧记录。
              </p>
            ) : null}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
