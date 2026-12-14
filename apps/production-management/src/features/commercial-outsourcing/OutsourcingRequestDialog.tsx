import type { FormEvent } from 'react'
import { FormField } from '@swhi/system-ui/patterns/form'
import { SelectControl } from '@swhi/system-ui/patterns/patterns'
import { Button } from '@swhi/system-ui/ui/button'
import { DatePicker } from '@swhi/system-ui/ui/date-picker'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@swhi/system-ui/ui/dialog'
import { Input } from '@swhi/system-ui/ui/input'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import type { OutsourcingDraftInput } from '@/services/outsourcing'
import type { Discipline, Person, Task, TeamAppointment } from '@/types/domain'
import { controlClass, formGridClass } from './shared'

export interface OutsourcingRequestDialogProps {
  open: boolean
  editingDraftId: string
  draft: OutsourcingDraftInput
  actorId: string
  disciplines: Discipline[]
  appointments: TeamAppointment[]
  people: Person[]
  taskOptions: Task[]
  onOpenChange: (open: boolean) => void
  onChangeDraft: (updater: (current: OutsourcingDraftInput) => OutsourcingDraftInput) => void
  onSubmit: (event: FormEvent) => void
}

export function OutsourcingRequestDialog({
  open,
  editingDraftId,
  draft,
  actorId,
  disciplines,
  appointments,
  people,
  taskOptions,
  onOpenChange,
  onChangeDraft,
  onSubmit,
}: OutsourcingRequestDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90vh] rounded-3xl sm:max-w-3xl"
        footer={
          <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-xl text-supporting leading-relaxed text-muted-foreground">
              正式供方、合同和采购结果由采购经营归口核对后引用。
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" className="h-10" onClick={() => onOpenChange(false)}>
                取消
              </Button>
              <Button type="submit" form="outsourcing-request-form" className="h-10">
                保存需求
              </Button>
            </div>
          </div>
        }
      >
        <DialogHeader>
          <DialogTitle className="text-detail-title">
            {editingDraftId ? '修订外协需求' : '新建外协需求'}
          </DialogTitle>
          <DialogDescription>填写生产外协范围、预算与验收责任人。</DialogDescription>
        </DialogHeader>
        <form id="outsourcing-request-form" className="space-y-4" onSubmit={onSubmit}>
          <div className={formGridClass}>
            <FormField label="外协名称" htmlFor="outsourcing-name" required>
              <Input
                id="outsourcing-name"
                value={draft.name}
                onChange={(event) => onChangeDraft((current) => ({ ...current, name: event.target.value }))}
                required
                className={controlClass}
              />
            </FormField>
            <FormField label="责任专业" required>
              <SelectControl
                label="责任专业"
                value={draft.disciplineId}
                onChange={(value) =>
                  onChangeDraft((current) => ({ ...current, disciplineId: value, qualityTaskId: undefined }))
                }
                options={disciplines
                  .filter((item) =>
                    appointments.some(
                      (appointment) =>
                        appointment.personId === actorId &&
                        appointment.role === '专业负责人' &&
                        appointment.disciplineId === item.id,
                    ),
                  )
                  .map((item) => ({ value: item.id, label: item.name }))}
              />
            </FormField>
            <FormField label="预算金额 (CNY)" htmlFor="outsourcing-budget" required>
              <Input
                id="outsourcing-budget"
                type="number"
                min="0.01"
                step="0.01"
                value={draft.budgetYuan || ''}
                onChange={(event) =>
                  onChangeDraft((current) => ({ ...current, budgetYuan: Number(event.target.value) }))
                }
                required
                className={controlClass}
              />
            </FormField>
            <FormField label="联系人" htmlFor="outsourcing-contact" required>
              <Input
                id="outsourcing-contact"
                value={draft.contact}
                onChange={(event) => onChangeDraft((current) => ({ ...current, contact: event.target.value }))}
                required
                className={controlClass}
              />
            </FormField>
            <FormField label="采购方式" required>
              <SelectControl
                label="采购方式"
                value={draft.method}
                onChange={(value) =>
                  onChangeDraft((current) => ({
                    ...current,
                    method: value as OutsourcingDraftInput['method'],
                  }))
                }
                options={['招标', '询价', '指定'].map((value) => ({ value, label: value }))}
              />
            </FormField>
            <FormField label="顾客同意外包" required>
              <SelectControl
                label="顾客同意外包"
                value={draft.customerConsent}
                onChange={(value) =>
                  onChangeDraft((current) => ({
                    ...current,
                    customerConsent: value as OutsourcingDraftInput['customerConsent'],
                  }))
                }
                options={['有', '无', '不适用'].map((value) => ({ value, label: value }))}
              />
            </FormField>
            <FormField label="指定验收责任人" required>
              <SelectControl
                label="指定验收责任人"
                value={draft.acceptanceOwnerId}
                onChange={(value) => onChangeDraft((current) => ({ ...current, acceptanceOwnerId: value }))}
                options={[
                  { value: '', label: '选择与提交人不同的人员' },
                  ...people
                    .filter((item) => item.id !== actorId)
                    .map((item) => ({ value: item.id, label: `${item.name} · ${item.department}` })),
                ]}
              />
            </FormField>
            <FormField label="成果期限" htmlFor="outsourcing-due-date-input" required>
              <DatePicker
                id="outsourcing-due-date-input"
                value={draft.dueDate}
                onChange={(nextDate) => onChangeDraft((current) => ({ ...current, dueDate: nextDate }))}
                required
                className={controlClass}
              />
            </FormField>
            <FormField label="关联质量任务">
              <SelectControl
                label="关联质量任务"
                value={draft.qualityTaskId ?? ''}
                onChange={(value) =>
                  onChangeDraft((current) => ({ ...current, qualityTaskId: value || undefined }))
                }
                options={[
                  { value: '', label: '不关联质量任务' },
                  ...taskOptions.map((task) => ({ value: task.id, label: task.title })),
                ]}
              />
            </FormField>
            <FormField label="顾客同意依据" htmlFor="outsourcing-consent-evidence">
              <Input
                id="outsourcing-consent-evidence"
                value={draft.customerConsentEvidence}
                onChange={(event) =>
                  onChangeDraft((current) => ({ ...current, customerConsentEvidence: event.target.value }))
                }
                placeholder="适用时需填写文件编号或证据"
                className={controlClass}
              />
            </FormField>
            <FormField label="外协范围 / 技术要求" htmlFor="outsourcing-scope" required className="sm:col-span-2">
              <Textarea
                id="outsourcing-scope"
                rows={2}
                value={draft.scope}
                onChange={(event) => onChangeDraft((current) => ({ ...current, scope: event.target.value }))}
                required
                className="text-control"
              />
            </FormField>
            <FormField label="外协原因" htmlFor="outsourcing-reason" required className="sm:col-span-2">
              <Textarea
                id="outsourcing-reason"
                rows={2}
                value={draft.reason}
                onChange={(event) => onChangeDraft((current) => ({ ...current, reason: event.target.value }))}
                required
                className="text-control"
              />
            </FormField>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
