import type { FormEvent } from 'react'
import { Save } from '@swhi/system-ui/icons'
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
} from '@swhi/system-ui'
import { FormField } from '@swhi/system-ui/patterns'
import type { NewStageInput } from '@/services/projects'

export function ProjectStageEditorDialog({
  stageEditor,
  actionBusy,
  stageForm,
  setStageForm,
  renameValue,
  setRenameValue,
  onClose,
  onSaveNewStage,
  onSaveStageName,
}: {
  stageEditor: 'add' | 'rename' | null
  actionBusy: boolean
  stageForm: NewStageInput
  setStageForm: (next: NewStageInput) => void
  renameValue: string
  setRenameValue: (next: string) => void
  onClose: () => void
  onSaveNewStage: (event: FormEvent) => Promise<void>
  onSaveStageName: (event: FormEvent) => Promise<void>
}) {
  return (
    <Dialog
      open={stageEditor !== null}
      onOpenChange={(open) => {
        if (!open && !actionBusy) onClose()
      }}
    >
      <DialogContent
        className="border-border bg-card shadow-modal sm:max-w-xl"
        hideCloseButton={actionBusy}
        footer={
          <DialogFooter>
            <Button variant="outline" type="button" disabled={actionBusy} onClick={onClose}>
              取消
            </Button>
            <Button type="submit" form="project-stage-editor-form" disabled={actionBusy}>
              <Save size={15} />
              {actionBusy ? '正在保存…' : stageEditor === 'add' ? '创建阶段' : '保存名称'}
            </Button>
          </DialogFooter>
        }
      >
        <DialogHeader>
          <DialogTitle className="text-section-title font-semibold">
            {stageEditor === 'add' ? '新增项目阶段' : '修改阶段名称'}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {stageEditor === 'add' ? '输入新项目阶段名称与起止日期。' : '输入更新后的阶段名称。'}
          </DialogDescription>
        </DialogHeader>
        <form
          id="project-stage-editor-form"
          className="grid gap-4"
          onSubmit={(event) =>
            stageEditor === 'add' ? void onSaveNewStage(event) : void onSaveStageName(event)
          }
        >
          <FormField label="阶段名称" htmlFor="project-stage-name" required>
            <Input
              id="project-stage-name"
              required
              maxLength={100}
              autoFocus
              value={stageEditor === 'add' ? stageForm.name : renameValue}
              onChange={(event) =>
                stageEditor === 'add'
                  ? setStageForm({ ...stageForm, name: event.target.value })
                  : setRenameValue(event.target.value)
              }
              placeholder="例如：初步设计"
            />
          </FormField>
          {stageEditor === 'add' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="阶段计划开始" htmlFor="project-stage-start" required>
                <DatePicker
                  id="project-stage-start"
                  required
                  value={stageForm.plannedStart}
                  onChange={(nextDate) => setStageForm({ ...stageForm, plannedStart: nextDate })}
                />
              </FormField>
              <FormField label="阶段计划结束" htmlFor="project-stage-end" required>
                <DatePicker
                  id="project-stage-end"
                  required
                  value={stageForm.plannedEnd}
                  onChange={(nextDate) => setStageForm({ ...stageForm, plannedEnd: nextDate })}
                />
              </FormField>
            </div>
          )}
        </form>
      </DialogContent>
    </Dialog>
  )
}
