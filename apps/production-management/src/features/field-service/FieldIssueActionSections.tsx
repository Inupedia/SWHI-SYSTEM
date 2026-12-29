import { useState } from 'react'
import { Check } from '@swhi/system-ui/icons'
import { Button, Checkbox, DatePicker, Input, Textarea } from '@swhi/system-ui'
import { FormField, Notice, SectionHeading, Select } from '@swhi/system-ui/patterns'
import type { DesignChangeRecord, FieldIssue, Task } from '@/types/domain'

export function FieldIssueActionSections({
  issue,
  issueChange,
  isLead,
  isRepresentative,
  changeReady,
  approvedClosedTasks,
  peopleById,
  onAnswerIssue,
  onRegisterChange,
  onLinkChangeTask,
  onSendFeedback,
  onConfirmClose,
}: {
  issue: FieldIssue
  issueChange: DesignChangeRecord | undefined
  isLead: boolean
  isRepresentative: boolean
  changeReady: boolean
  approvedClosedTasks: Task[]
  peopleById: Map<string, string>
  onAnswerIssue: (issueId: string, response: string, needsChange: boolean) => void
  onRegisterChange: (
    issueId: string,
    form: {
      type: DesignChangeRecord['type']
      reason: string
      scope: string
      approvalReference: string
      approvedBy: string
      approvedAt: string
    },
  ) => void
  onLinkChangeTask: (changeId: string, taskId: string) => void
  onSendFeedback: (issueId: string, note: string) => void
  onConfirmClose: (issueId: string, feedbackAlreadySent: boolean, feedbackNote: string, closeNote: string) => void
}) {
  const [answerForm, setAnswerForm] = useState({ response: '', needsChange: false })
  const [changeForm, setChangeForm] = useState({
    type: '一般设计修改' as DesignChangeRecord['type'],
    reason: '',
    scope: '',
    approvalReference: '',
    approvedBy: '',
    approvedAt: '',
  })
  const [changeTaskId, setChangeTaskId] = useState('')
  const [feedbackNote, setFeedbackNote] = useState('')
  const [closeNote, setCloseNote] = useState('')

  return (
    <>
      {['待处理', '专业处理中'].includes(issue.status) && isLead && !issue.response ? (
        <div className="space-y-3 border-b border-border bg-muted/20 p-4">
          <SectionHeading level={3} title="专业分析与答复" />
          <FormField label="处理意见" htmlFor="field-issue-answer" required>
            <Textarea
              id="field-issue-answer"
              value={answerForm.response}
              onChange={(event) => setAnswerForm((current) => ({ ...current, response: event.target.value }))}
              className="min-h-20 text-control"
            />
          </FormField>
          <label className="flex items-start gap-2 text-control leading-relaxed text-foreground">
            <Checkbox
              className="mt-0.5"
              checked={answerForm.needsChange}
              onCheckedChange={(value) => setAnswerForm((current) => ({ ...current, needsChange: value === true }))}
            />
            <span>处理需要改变已批准成果，必须引用变更批准结果并完成两级校审</span>
          </label>
          <Button type="button" onClick={() => onAnswerIssue(issue.id, answerForm.response, answerForm.needsChange)}>
            提交专业答复
          </Button>
        </div>
      ) : null}

      {changeReady ? (
        <form
          className="space-y-3 border-b border-border bg-muted/20 p-4"
          onSubmit={(event) => {
            event.preventDefault()
            onRegisterChange(issue.id, changeForm)
            setChangeForm((current) => ({ ...current, reason: '', scope: '' }))
          }}
        >
          <SectionHeading level={3} title="登记已批准的设计变更结果" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="变更类别"
              value={changeForm.type}
              onChange={(value) =>
                setChangeForm((current) => ({ ...current, type: value as DesignChangeRecord['type'] }))
              }
              options={['一般设计修改', '重大设计变更'].map((value) => ({ value, label: value }))}
            />
            <FormField label="批准编号" htmlFor="field-change-reference" required>
              <Input
                id="field-change-reference"
                value={changeForm.approvalReference}
                onChange={(event) =>
                  setChangeForm((current) => ({ ...current, approvalReference: event.target.value }))
                }
                required
              />
            </FormField>
            <FormField label="批准人" htmlFor="field-change-approver" required>
              <Input
                id="field-change-approver"
                value={changeForm.approvedBy}
                onChange={(event) => setChangeForm((current) => ({ ...current, approvedBy: event.target.value }))}
                required
              />
            </FormField>
            <FormField label="批准日期" htmlFor="field-change-approved-at" required>
              <DatePicker
                id="field-change-approved-at"
                value={changeForm.approvedAt}
                onChange={(nextDate) => setChangeForm((current) => ({ ...current, approvedAt: nextDate }))}
                required
              />
            </FormField>
          </div>
          <FormField label="变更原因" htmlFor="field-change-reason" required>
            <Textarea
              id="field-change-reason"
              value={changeForm.reason}
              onChange={(event) => setChangeForm((current) => ({ ...current, reason: event.target.value }))}
              required
              className="min-h-20 text-control"
            />
          </FormField>
          <FormField label="影响范围" htmlFor="field-change-scope" required>
            <Textarea
              id="field-change-scope"
              value={changeForm.scope}
              onChange={(event) => setChangeForm((current) => ({ ...current, scope: event.target.value }))}
              required
              className="min-h-20 text-control"
            />
          </FormField>
          <Button type="submit">关联批准结果</Button>
        </form>
      ) : null}

      {issueChange?.status === '已批准' ? (
        <div className="space-y-3 border-b border-border p-4">
          <SectionHeading level={3} title="关联已完成成果并启动校审" />
          <p className="text-supporting leading-relaxed text-muted-foreground">
            系统只允许重开已完成质量审查的任务；新的成果提交将带上该变更编号，经两级校审。
          </p>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <Select
              label="成果任务"
              value={changeTaskId}
              onChange={setChangeTaskId}
              options={[
                { value: '', label: '选择已完成质量审查的任务' },
                ...approvedClosedTasks.map((task) => ({ value: task.id, label: task.title })),
              ]}
            />
            <Button type="button" disabled={!changeTaskId} onClick={() => onLinkChangeTask(issueChange.id, changeTaskId)}>
              关联任务并校审
            </Button>
          </div>
        </div>
      ) : null}

      {(issue.status === '专业处理中' || issue.status === '待现场确认') &&
      isRepresentative &&
      issue.response &&
      (!issue.needsDesignChange || issueChange?.status === '已通过校审') ? (
        <div className="space-y-3 border-b border-border bg-muted/20 p-4">
          <SectionHeading level={3} title="现场反馈与确认" />
          <FormField label="反馈内容" htmlFor="field-issue-feedback" required>
            <Textarea
              id="field-issue-feedback"
              value={feedbackNote}
              onChange={(event) => setFeedbackNote(event.target.value)}
              placeholder="记录已向现场反馈的处理结论"
              className="min-h-20 text-control"
            />
          </FormField>
          <div className="flex flex-wrap items-end gap-3">
            <Button variant="outline" type="button" onClick={() => onSendFeedback(issue.id, feedbackNote)}>
              发送反馈
            </Button>
            <FormField label="现场确认说明" htmlFor="field-issue-close" required className="min-w-[220px] flex-1">
              <Input
                id="field-issue-close"
                value={closeNote}
                onChange={(event) => setCloseNote(event.target.value)}
                placeholder="记录现场复核结果"
              />
            </FormField>
            <Button
              type="button"
              onClick={() => {
                onConfirmClose(issue.id, Boolean(issue.fieldFeedback), feedbackNote, closeNote)
                setFeedbackNote('')
                setCloseNote('')
              }}
              className="gap-1.5"
            >
              <Check size={14} />
              确认并关闭
            </Button>
          </div>
        </div>
      ) : null}

      {issue.status === '已关闭' ? (
        <Notice
          tone="success"
          icon={Check}
          title="现场问题已关闭"
          className="rounded-none border-x-0 border-t-0 p-4 [&>svg]:size-4"
        >
          {issue.fieldConfirmedAt?.slice(0, 16).replace('T', ' ')} · {peopleById.get(issue.fieldConfirmedBy ?? '')}
        </Notice>
      ) : null}

      {issue.status === '待变更校审' ? (
        <Notice tone="warning" className="rounded-none border-x-0 border-t-0 p-4">
          现场反馈和关闭被阻断，直到关联批准变更任务完成两级校审。
        </Notice>
      ) : null}
    </>
  )
}
