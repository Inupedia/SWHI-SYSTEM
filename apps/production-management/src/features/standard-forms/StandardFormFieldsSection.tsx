import { ChevronDown } from '@swhi/system-ui/icons'
import {
  Button,
  Checkbox,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Input,
  Label,
  Textarea,
  cn,
} from '@swhi/system-ui'
import type { StandardFormDefinition } from '@swhi/production-domain/standard-forms'
import { StandardFormRepeatedRowsSection } from './StandardFormRepeatedRowsSection'

export interface StandardFormFieldsSectionProps {
  formNo: string
  definition: StandardFormDefinition
  draftId: string
  isReadOnly: boolean
  editableFields: StandardFormDefinition['fields']
  values: Record<string, string>
  notApplicableReasons: Record<string, string>
  rows: string[][]
  repeatedRowsLocked: boolean
  isFixedField: (field: StandardFormDefinition['fields'][number]) => boolean
  onChangeField: (id: string, value: string) => void
  onSetNotApplicable: (id: string, enabled: boolean) => void
  onChangeNotApplicableReason: (id: string, reason: string) => void
  onAddRow: () => void
  onRemoveRow: (rowIndex: number) => void
  onChangeCell: (rowIndex: number, columnIndex: number, value: string) => void
}

export function StandardFormFieldsSection({
  formNo,
  definition,
  draftId,
  isReadOnly,
  editableFields,
  values,
  notApplicableReasons,
  rows,
  repeatedRowsLocked,
  isFixedField,
  onChangeField,
  onSetNotApplicable,
  onChangeNotApplicableReason,
  onAddRow,
  onRemoveRow,
  onChangeCell,
}: StandardFormFieldsSectionProps) {
  return (
    <>
      {!isReadOnly ? (
        <div className="grid gap-4 p-4 sm:grid-cols-2">
          {editableFields.map((field) => {
            const fieldValue =
              field.id === 'FM020-12'
                ? definition.notes
                    .filter((note) => /^(注[:：]|\d+[.．、])/.test(note))
                    .join('\n')
                : (values[field.id] ?? '')
            const disabled = isFixedField(field)
            const notApplicable = Object.hasOwn(notApplicableReasons, field.id)
            const reasonId = `${field.id}-not-applicable-reason`
            const longText = field.valueType.includes('长文本')
            return (
              <div className={cn('grid gap-1.5', longText && 'sm:col-span-2')} key={field.id}>
                <Label
                  htmlFor={field.id}
                  className="text-control font-medium leading-snug text-foreground"
                >
                  {field.label}
                  {field.required.startsWith('适用该表') && (
                    <span className="text-danger" aria-hidden="true">
                      {' '}
                      *
                    </span>
                  )}
                </Label>
                <p className="text-supporting text-muted-foreground">
                  {field.id} · 来源 {field.source}
                </p>
                {longText ? (
                  <Textarea
                    id={field.id}
                    rows={disabled ? 1 : 2}
                    className={cn(
                      'text-control',
                      disabled ? 'min-h-10 bg-muted/40' : 'min-h-16',
                      notApplicable && !disabled && 'bg-muted/40',
                    )}
                    disabled={!disabled && notApplicable}
                    readOnly={disabled}
                    value={fieldValue}
                    onChange={(event) => onChangeField(field.id, event.target.value)}
                  />
                ) : (
                  <Input
                    id={field.id}
                    className={cn((disabled || notApplicable) && 'bg-muted/40')}
                    disabled={!disabled && notApplicable}
                    readOnly={disabled}
                    value={fieldValue}
                    onChange={(event) => onChangeField(field.id, event.target.value)}
                  />
                )}
                <div className="flex items-center gap-2">
                  <Checkbox
                    id={`${field.id}-not-applicable`}
                    disabled={disabled}
                    checked={notApplicable}
                    onCheckedChange={(value) => onSetNotApplicable(field.id, value === true)}
                  />
                  <Label
                    htmlFor={`${field.id}-not-applicable`}
                    className="text-control font-normal text-foreground"
                  >
                    本区域不适用
                  </Label>
                </div>
                {notApplicable && (
                  <div className="grid gap-1.5">
                    <Label htmlFor={reasonId} className="text-control font-medium text-foreground">
                      不适用原因（必填）
                    </Label>
                    <Textarea
                      id={reasonId}
                      rows={2}
                      required
                      aria-invalid={!notApplicableReasons[field.id]?.trim()}
                      className="min-h-16 text-control"
                      value={notApplicableReasons[field.id] ?? ''}
                      onChange={(event) => onChangeNotApplicableReason(field.id, event.target.value)}
                    />
                  </div>
                )}
              </div>
            )
          })}
        </div>
      ) : null}

      {(formNo === '020' || formNo === '025') && (
        <StandardFormRepeatedRowsSection
          formNo={formNo}
          draftId={draftId}
          rows={rows}
          repeatedRowsLocked={repeatedRowsLocked}
          onAddRow={onAddRow}
          onRemoveRow={onRemoveRow}
          onChangeCell={onChangeCell}
        />
      )}

      <Collapsible className="border-t border-border">
        <CollapsibleTrigger asChild>
          <Button
            variant="ghost"
            className="group flex w-full items-center justify-between rounded-none px-4 font-medium text-muted-foreground hover:bg-muted/50 hover:text-foreground"
          >
            查看导出与填写规则
            <ChevronDown
              size={15}
              className="transition-transform group-data-[state=open]:rotate-180"
              aria-hidden="true"
            />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <ul className="space-y-2 px-4 pb-4">
            {definition.fields.map((field) => (
              <li key={field.id} className="text-supporting leading-relaxed text-muted-foreground">
                <strong className="font-medium text-foreground">
                  {field.id} · {field.label}
                </strong>
                <span className="ml-1">
                  {field.writingMethod} {field.exportRule}
                </span>
              </li>
            ))}
          </ul>
        </CollapsibleContent>
      </Collapsible>
    </>
  )
}
