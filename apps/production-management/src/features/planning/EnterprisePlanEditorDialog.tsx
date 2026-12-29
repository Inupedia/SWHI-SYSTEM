import type { FormEvent } from 'react'
import {
  Button,
  DatePicker,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  SelectControl,
  Textarea,
} from '@swhi/system-ui'
import { FormField } from '@swhi/system-ui/patterns'
import { PLAN_NODE_USAGES } from '@/services/enterprise-planning'

export type EnterprisePlanEditorKind = 'node' | 'package' | 'task' | 'edit'

export interface EnterprisePlanFormState {
  nodeName: string
  nodeUsage: string
  specialtyValues: string
  taskType: string
  plannedStartDate: string
  plannedEndDate: string
  workContent: string
  resultRequirement: string
}

export const EMPTY_ENTERPRISE_PLAN_FORM: EnterprisePlanFormState = {
  nodeName: '',
  nodeUsage: 'SUMMARY',
  specialtyValues: '',
  taskType: '设计',
  plannedStartDate: '',
  plannedEndDate: '',
  workContent: '',
  resultRequirement: '',
}

export function EnterprisePlanEditorDialog({
  editor,
  setEditor,
  form,
  setForm,
  specialtyOptions,
  busy,
  onSubmit,
}: {
  editor: EnterprisePlanEditorKind | null
  setEditor: (kind: EnterprisePlanEditorKind | null) => void
  form: EnterprisePlanFormState
  setForm: (updater: (current: EnterprisePlanFormState) => EnterprisePlanFormState) => void
  specialtyOptions: { value: string; label: string }[]
  busy: boolean
  onSubmit: (event: FormEvent) => Promise<void>
}) {
  return (
    <Dialog
      open={Boolean(editor)}
      onOpenChange={(open) => {
        if (!open) setEditor(null)
      }}
    >
      <DialogContent
        footer={
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditor(null)}>
              取消
            </Button>
            <Button type="submit" form="enterprise-planning-editor-form" disabled={busy}>
              保存
            </Button>
          </DialogFooter>
        }
      >
        <DialogHeader>
          <DialogTitle>
            {editor === 'package'
              ? '保存工作包'
              : editor === 'task'
                ? '保存设计子任务'
                : editor === 'edit'
                  ? '修改节点'
                  : '新增策划节点'}
          </DialogTitle>
          <DialogDescription>
            分组节点、工作包和设计子任务分别提交到对应接口。
          </DialogDescription>
        </DialogHeader>
        <form
          id="enterprise-planning-editor-form"
          className="space-y-3"
          onSubmit={(event) => void onSubmit(event)}
        >
          <FormField label="名称" required>
            <Input
              required
              value={form.nodeName}
              onChange={(event) =>
                setForm((current) => ({ ...current, nodeName: event.target.value }))
              }
            />
          </FormField>
          {editor === 'node' || editor === 'edit' ? (
            <FormField label="节点用途">
              <SelectControl
                label="节点用途"
                width="full"
                value={form.nodeUsage}
                options={PLAN_NODE_USAGES.map((item) => ({
                  value: item.value,
                  label: item.label,
                }))}
                onChange={(nodeUsage) => setForm((current) => ({ ...current, nodeUsage }))}
              />
            </FormField>
          ) : null}
          {editor === 'package' ? (
            <FormField label="所属专业" required>
              <SelectControl
                label="所属专业"
                width="full"
                value={form.specialtyValues}
                options={[{ value: '', label: '请选择专业' }, ...specialtyOptions]}
                onChange={(specialtyValues) =>
                  setForm((current) => ({ ...current, specialtyValues }))
                }
              />
            </FormField>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="计划开始">
              <DatePicker
                value={form.plannedStartDate}
                onChange={(plannedStartDate) =>
                  setForm((current) => ({ ...current, plannedStartDate }))
                }
              />
            </FormField>
            <FormField label="计划结束">
              <DatePicker
                value={form.plannedEndDate}
                onChange={(plannedEndDate) =>
                  setForm((current) => ({ ...current, plannedEndDate }))
                }
              />
            </FormField>
          </div>
          <FormField label="工作内容">
            <Textarea
              value={form.workContent}
              onChange={(event) =>
                setForm((current) => ({ ...current, workContent: event.target.value }))
              }
            />
          </FormField>
        </form>
      </DialogContent>
    </Dialog>
  )
}
