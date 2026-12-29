import type { FormEvent } from 'react'
import { FileButton } from '@swhi/system-ui/ui/file-input'
import { FilePlus2, Paperclip, X } from '@swhi/system-ui/icons'
import { Button, DatePicker, IconButton, Input, SelectControl, Textarea, ToneBadge } from '@swhi/system-ui'
import { FormField, SectionHeading } from '@swhi/system-ui/patterns'
import type { HandoffDraftInput } from '@/services/collaboration'
import type { NewWorkflowFile } from '@/services/task-workflow'
import type { Discipline, HandoffBatch, Task, TeamAppointment } from '@/types/domain'

export function HandoffComposerForm({
  batches,
  tasks,
  sourceTaskOptions,
  disciplines,
  appointments,
  peopleById,
  handoffDraft,
  setHandoffDraft,
  handoffFile,
  setHandoffFile,
  recipientRows,
  setRecipientRows,
  onSubmitHandoff,
}: {
  batches: HandoffBatch[]
  tasks: Task[]
  sourceTaskOptions: Array<{ value: string; label: string }>
  disciplines: Discipline[]
  appointments: TeamAppointment[]
  peopleById: Map<string, string>
  handoffDraft: Partial<HandoffDraftInput>
  setHandoffDraft: (
    next: Partial<HandoffDraftInput> | ((prev: Partial<HandoffDraftInput>) => Partial<HandoffDraftInput>),
  ) => void
  handoffFile: NewWorkflowFile | null
  setHandoffFile: (next: NewWorkflowFile | null) => void
  recipientRows: Array<{ disciplineId: string; personId: string }>
  setRecipientRows: (
    next:
      | Array<{ disciplineId: string; personId: string }>
      | ((prev: Array<{ disciplineId: string; personId: string }>) => Array<{ disciplineId: string; personId: string }>),
  ) => void
  onSubmitHandoff: (event: FormEvent) => void
}) {
  return (
    <form className="space-y-4" onSubmit={onSubmitHandoff}>
      <SectionHeading
        title={handoffDraft.basedOnBatchId ? '换版补发' : '编制提资单'}
        actions={
          <ToneBadge tone="brand">
            {handoffDraft.basedOnBatchId
              ? `基于 ${batches.find((item) => item.id === handoffDraft.basedOnBatchId)?.versionNo ?? ''}`
              : '提资草稿'}
          </ToneBadge>
        }
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="成果来源任务" required>
          <SelectControl
            label="成果来源任务"
            value={handoffDraft.sourceTaskId ?? ''}
            onChange={(value) => setHandoffDraft((current) => ({ ...current, sourceTaskId: value }))}
            options={[{ value: '', label: '选择本人任命任务' }, ...sourceTaskOptions]}
          />
        </FormField>
        <FormField label="提资主题" htmlFor="handoff-title" required>
          <Input
            id="handoff-title"
            value={handoffDraft.title ?? ''}
            onChange={(event) => setHandoffDraft((current) => ({ ...current, title: event.target.value }))}
            required
          />
        </FormField>
        <FormField label="内容深度" htmlFor="handoff-depth" required>
          <Input
            id="handoff-depth"
            value={handoffDraft.contentDepth ?? ''}
            onChange={(event) => setHandoffDraft((current) => ({ ...current, contentDepth: event.target.value }))}
            required
          />
        </FormField>
        <FormField label="要求日期" htmlFor="handoff-required-date" required>
          <DatePicker
            id="handoff-required-date"
            value={handoffDraft.requiredDate ?? ''}
            onChange={(nextDate) => setHandoffDraft((current) => ({ ...current, requiredDate: nextDate }))}
            required
          />
        </FormField>
      </div>
      <FormField label="适用对象" htmlFor="handoff-effective-object" required>
        <Input
          id="handoff-effective-object"
          value={handoffDraft.effectiveObject ?? ''}
          onChange={(event) => setHandoffDraft((current) => ({ ...current, effectiveObject: event.target.value }))}
          required
        />
      </FormField>
      {handoffDraft.basedOnBatchId ? (
        <FormField label="换版影响说明" htmlFor="handoff-impact-note" required>
          <Textarea
            id="handoff-impact-note"
            value={handoffDraft.impactNote ?? ''}
            onChange={(event) => setHandoffDraft((current) => ({ ...current, impactNote: event.target.value }))}
            className="min-h-20 text-control"
            required
          />
        </FormField>
      ) : null}

      <div className="space-y-2">
        <SectionHeading
          level={3}
          title="指定接收人"
          actions={
            <Button
              variant="ghost"
              size="xs"
              type="button"
              onClick={() => setRecipientRows((current) => [...current, { disciplineId: '', personId: '' }])}
            >
              + 增加接收专业
            </Button>
          }
        />
        {recipientRows.map((recipient, index) => (
          <div
            key={index}
            className="grid gap-2 rounded-lg border border-border p-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
          >
            <FormField label={`接收专业 ${index + 1}`}>
              <SelectControl
                label={`接收专业 ${index + 1}`}
                value={recipient.disciplineId}
                onChange={(value) =>
                  setRecipientRows((current) =>
                    current.map((item, i) => (i === index ? { disciplineId: value, personId: '' } : item)),
                  )
                }
                options={[
                  { value: '', label: '选择专业' },
                  ...disciplines
                    .filter(
                      (item) =>
                        item.id !==
                        (tasks.find((task) => task.id === handoffDraft.sourceTaskId)?.disciplineId ?? ''),
                    )
                    .map((item) => ({ value: item.id, label: item.name })),
                ]}
              />
            </FormField>
            <FormField label={`接收主办 ${index + 1}`}>
              <SelectControl
                label={`接收主办 ${index + 1}`}
                value={recipient.personId}
                onChange={(value) =>
                  setRecipientRows((current) =>
                    current.map((item, i) => (i === index ? { ...item, personId: value } : item)),
                  )
                }
                options={[
                  { value: '', label: '选择有效任命' },
                  ...appointments
                    .filter((item) => item.disciplineId === recipient.disciplineId && item.role !== '专业负责人')
                    .map((item) => ({
                      value: item.personId,
                      label: `${peopleById.get(item.personId)} · ${item.responsibility}`,
                    })),
                ]}
                disabled={!recipient.disciplineId}
              />
            </FormField>
            {recipientRows.length > 1 ? (
              <IconButton
                type="button"
                variant="outline"
                aria-label="移除接收人"
                onClick={() => setRecipientRows((current) => current.filter((_, i) => i !== index))}
              >
                <X size={14} aria-hidden="true" />
              </IconButton>
            ) : null}
          </div>
        ))}
      </div>

      <FormField label="受控成果文件" htmlFor="handoff-file" required>
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <FileButton
              id="handoff-file"
              size="xs"
              onSelect={(picked) => {
                const file = picked[0]
                setHandoffFile(file ? { filename: file.name, size: file.size, changeNote: '' } : null)
              }}
            >
              <Paperclip size={13} />
              选择本地文件
            </FileButton>
            {[
              { filename: '跨专业提资条件单_水工至地质_样例.pdf', size: 1_280_000 },
              { filename: '坝址地质剖面提资图_样例.dwg', size: 4_560_000 },
            ].map((sample) => (
              <Button
                key={sample.filename}
                type="button"
                variant="outline"
                size="xs"
                onClick={() =>
                  setHandoffFile({
                    filename: sample.filename,
                    size: sample.size,
                    changeNote: '预置样例附件',
                  })
                }
              >
                + {sample.filename}
              </Button>
            ))}
          </div>
          {handoffFile ? (
            <p className="text-supporting text-foreground">
              已选附件：{handoffFile.filename}（{Math.max(1, Math.round(handoffFile.size / 1024))} KB）
            </p>
          ) : (
            <p className="text-supporting text-muted-foreground">
              发送前请选择本地文件或预置样例附件；收资侧直接展示此受控版本。
            </p>
          )}
        </div>
      </FormField>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
        <span className="text-supporting leading-relaxed text-muted-foreground">
          保存后可检查接收对象，再发送并生成逐人待办。
        </span>
        <Button type="submit" disabled={!sourceTaskOptions.length || !handoffFile}>
          保存提资单
          <FilePlus2 size={14} aria-hidden="true" />
        </Button>
      </div>
    </form>
  )
}
