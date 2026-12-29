import { useState, type FormEvent } from 'react'
import { FileButton } from '@swhi/system-ui/ui/file-input'
import { Camera, ShieldAlert } from '@swhi/system-ui/icons'
import { Button, DatePicker, Input, Textarea, ToneBadge } from '@swhi/system-ui'
import { FormField, SectionHeading, Select } from '@swhi/system-ui/patterns'
import type { NewWorkflowFile } from '@/services/task-workflow'
import type { Discipline, FieldIssue, Task, TeamAppointment } from '@/types/domain'

export function FieldIssueCreateForm({
  projectId,
  stageId,
  disciplines,
  tasks,
  appointments,
  peopleById,
  onCreateIssue,
}: {
  projectId: string
  stageId: string
  disciplines: Discipline[]
  tasks: Task[]
  appointments: TeamAppointment[]
  peopleById: Map<string, string>
  onCreateIssue: (input: {
    projectId: string
    stageId: string
    title: string
    category: FieldIssue['category']
    disciplineId: string
    sourceTaskId: string
    representativeId: string
    location: string
    description: string
    dueDate: string
    files: NewWorkflowFile[]
  }) => void
}) {
  const defaultDisciplineId = disciplines[0]?.id ?? ''
  const [issueForm, setIssueForm] = useState({
    title: '',
    category: '现场问题' as FieldIssue['category'],
    disciplineId: defaultDisciplineId,
    sourceTaskId: '',
    representativeId: '',
    location: '',
    description: '',
    dueDate: '',
  })
  const [issueFiles, setIssueFiles] = useState<NewWorkflowFile[]>([])

  const submitIssue = (event: FormEvent) => {
    event.preventDefault()
    onCreateIssue({
      ...issueForm,
      disciplineId: issueForm.disciplineId || defaultDisciplineId,
      projectId,
      stageId,
      files: issueFiles,
    })
    setIssueForm({
      title: '',
      category: '现场问题',
      disciplineId: defaultDisciplineId,
      sourceTaskId: '',
      representativeId: '',
      location: '',
      description: '',
      dueDate: '',
    })
    setIssueFiles([])
  }

  return (
    <form className="space-y-4 p-4" onSubmit={submitIssue}>
      <SectionHeading title="登记现场问题" actions={<ToneBadge tone="brand">现场台账</ToneBadge>} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Select
          label="问题类型"
          value={issueForm.category}
          onChange={(value) => setIssueForm((current) => ({ ...current, category: value as FieldIssue['category'] }))}
          options={['现场问题', '设计服务', '外业记录'].map((value) => ({ value, label: value }))}
        />
        <Select
          label="责任专业"
          value={issueForm.disciplineId}
          onChange={(value) => setIssueForm((current) => ({ ...current, disciplineId: value }))}
          options={disciplines.map((item) => ({ value: item.id, label: item.name }))}
        />
      </div>
      <FormField label="问题标题" htmlFor="field-issue-title" required>
        <Input
          id="field-issue-title"
          value={issueForm.title}
          onChange={(event) => setIssueForm((current) => ({ ...current, title: event.target.value }))}
          required
        />
      </FormField>
      <FormField label="问题描述与现场情况" htmlFor="field-issue-description" required>
        <Textarea
          id="field-issue-description"
          value={issueForm.description}
          onChange={(event) => setIssueForm((current) => ({ ...current, description: event.target.value }))}
          required
          className="min-h-24 text-control"
        />
      </FormField>
      <div className="grid gap-3 sm:grid-cols-2">
        <Select
          label="来源任务"
          value={issueForm.sourceTaskId}
          onChange={(value) => setIssueForm((current) => ({ ...current, sourceTaskId: value }))}
          options={[{ value: '', label: '暂不关联' }, ...tasks.map((task) => ({ value: task.id, label: task.title }))]}
        />
        <Select
          label="设计代表"
          value={issueForm.representativeId}
          onChange={(value) => setIssueForm((current) => ({ ...current, representativeId: value }))}
          options={[
            { value: '', label: '选择阶段成员' },
            ...[...new Set(appointments.map((item) => item.personId))].map((personId) => ({
              value: personId,
              label: peopleById.get(personId) ?? personId,
            })),
          ]}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="位置 / 桩号" htmlFor="field-issue-location">
          <Input
            id="field-issue-location"
            value={issueForm.location}
            onChange={(event) => setIssueForm((current) => ({ ...current, location: event.target.value }))}
            placeholder="可后续补充"
          />
        </FormField>
        <FormField label="处理期限" htmlFor="field-issue-due" required>
          <DatePicker
            id="field-issue-due"
            value={issueForm.dueDate}
            onChange={(nextDate) => setIssueForm((current) => ({ ...current, dueDate: nextDate }))}
            required
          />
        </FormField>
      </div>
      <FormField label="现场影像" htmlFor="field-issue-files">
        <div className="flex flex-wrap items-center gap-2">
          <FileButton
            id="field-issue-files"
            multiple
            accept="image/*"
            size="sm"
            onSelect={(picked) =>
              setIssueFiles(
                picked.map((file) => ({
                  filename: file.name,
                  size: file.size,
                  changeNote: '现场影像',
                })),
              )
            }
          >
            <Camera size={14} />
            选择现场影像
          </FileButton>
          {issueFiles.length > 0 && (
            <span className="text-supporting text-muted-foreground">已选 {issueFiles.length} 张影像</span>
          )}
        </div>
      </FormField>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <span className="text-supporting text-muted-foreground">未经设计变更和校审，不直接修改批准成果。</span>
        <Button type="submit" className="gap-1.5">
          保存问题
          <ShieldAlert size={14} />
        </Button>
      </div>
    </form>
  )
}
