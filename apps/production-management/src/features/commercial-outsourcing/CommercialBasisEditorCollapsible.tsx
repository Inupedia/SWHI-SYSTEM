import type { FormEvent } from 'react'
import { ChevronDown, Plus } from '@swhi/system-ui/icons'
import {
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  DatePicker,
  Input,
  SelectControl,
  Textarea,
  cn,
} from '@swhi/system-ui'
import { FormField } from '@swhi/system-ui/patterns'
import type { Discipline, RevenueBasis, Task } from '@/types/domain'
import { formGridClass } from './shared'

export interface CommercialBasisEditorCollapsibleProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  basisEditId: string
  basisDisciplineOptions: Discipline[]
  resolvedBasisDiscipline: string
  onBasisDisciplineChange: (id: string) => void
  basisPeriod: string
  onBasisPeriodChange: (period: string) => void
  basisKind: RevenueBasis['kind']
  onBasisKindChange: (kind: RevenueBasis['kind']) => void
  basisTasks: Task[]
  basisTaskId: string
  onBasisTaskIdChange: (taskId: string) => void
  basisQuantity: string
  onBasisQuantityChange: (quantity: string) => void
  basisUnit: string
  onBasisUnitChange: (unit: string) => void
  basisNote: string
  onBasisNoteChange: (note: string) => void
  basisEvidence: string
  onBasisEvidenceChange: (evidence: string) => void
  onCancelEdit: () => void
  onSubmit: (event: FormEvent) => void
}

export function CommercialBasisEditorCollapsible({
  open,
  onOpenChange,
  basisEditId,
  basisDisciplineOptions,
  resolvedBasisDiscipline,
  onBasisDisciplineChange,
  basisPeriod,
  onBasisPeriodChange,
  basisKind,
  onBasisKindChange,
  basisTasks,
  basisTaskId,
  onBasisTaskIdChange,
  basisQuantity,
  onBasisQuantityChange,
  basisUnit,
  onBasisUnitChange,
  basisNote,
  onBasisNoteChange,
  basisEvidence,
  onBasisEvidenceChange,
  onCancelEdit,
  onSubmit,
}: CommercialBasisEditorCollapsibleProps) {
  return (
    <Collapsible open={open} onOpenChange={onOpenChange}>
      <CollapsibleTrigger asChild>
        <Button type="button" variant="outline" className="w-full justify-between gap-2 bg-card sm:w-auto">
          <span className="inline-flex items-center gap-2">
            <Plus size={14} />
            {basisEditId ? '编辑生产依据' : '填写生产依据'}
          </span>
          <ChevronDown
            size={15}
            className={cn('transition-transform', open && 'rotate-180')}
            aria-hidden="true"
          />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-3 rounded-xl border border-border bg-muted/20 p-3 sm:p-4">
        <form data-commercial-basis-form onSubmit={onSubmit} className="space-y-4">
          <div className={formGridClass}>
            <FormField label="责任专业" required>
              <SelectControl
                label="责任专业"
                value={resolvedBasisDiscipline}
                onChange={onBasisDisciplineChange}
                options={basisDisciplineOptions.map((item) => ({ value: item.id, label: item.name }))}
              />
            </FormField>
            <FormField label="核算周期" htmlFor="commercial-basis-period" required>
              <DatePicker
                id="commercial-basis-period"
                type="month"
                value={basisPeriod}
                onChange={onBasisPeriodChange}
                required
              />
            </FormField>
            <FormField label="依据类别" required>
              <SelectControl
                label="依据类别"
                value={basisKind}
                onChange={(value) => onBasisKindChange(value as RevenueBasis['kind'])}
                options={['产值', '生产工作量'].map((value) => ({ value, label: value }))}
              />
            </FormField>
            <FormField label="关联任务">
              <SelectControl
                label="关联任务"
                value={basisTaskId}
                onChange={onBasisTaskIdChange}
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
                onChange={(event) => onBasisQuantityChange(event.target.value)}
                required
              />
            </FormField>
            <FormField label="计量单位" htmlFor="commercial-basis-unit" required>
              <Input
                id="commercial-basis-unit"
                value={basisUnit}
                onChange={(event) => onBasisUnitChange(event.target.value)}
                placeholder="项、米、立方米等"
                required
              />
            </FormField>
            <FormField label="生产依据说明" htmlFor="commercial-basis-note" required className="sm:col-span-2">
              <Textarea
                id="commercial-basis-note"
                rows={2}
                value={basisNote}
                onChange={(event) => onBasisNoteChange(event.target.value)}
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
                onChange={(event) => onBasisEvidenceChange(event.target.value)}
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
                  className="text-muted-foreground"
                  onClick={onCancelEdit}
                >
                  取消编辑
                </Button>
              ) : null}
              <Button type="submit" className="shrink-0">
                {basisEditId ? '更新并提交依据' : '保存依据草稿'}
              </Button>
            </div>
          </div>
        </form>
      </CollapsibleContent>
    </Collapsible>
  )
}
