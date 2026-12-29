import { useState, type FormEvent } from 'react'
import { FileButton } from '@swhi/system-ui/ui/file-input'
import { Check, Clock3, FileText, Paperclip } from '@swhi/system-ui/icons'
import { Button, Checkbox, Input, Label, SelectControl, Textarea, ToneBadge, messageOf, notify } from '@swhi/system-ui'
import { FormField, KeyValue, SectionHeading, useConfirm } from '@swhi/system-ui/patterns'
import { dateText } from '@/app/utils'
import { useWorkflow } from '@/stores/workflow'
import type { Role, Task, TaskDraftArtifact, TaskReviewOpinion } from '@/types/domain'
import { bytes, roleTitle } from './execution-helpers'

interface TaskWorkflowOverviewFormsProps {
  task: Task
  actorId: string
  peopleById: Map<string, string>
  unconfirmedPrimaryRoles: Role[]
  designerCanSubmit: boolean
  isDesigner: boolean
  isDesignPrimary: boolean
  isCheckPrimary: boolean
  isReviewPrimary: boolean
  reviewRole: '校核主办' | '审查主办' | undefined
  canSaveOpinion: boolean
  myRole: Role | undefined
  drafts: TaskDraftArtifact[]
  opinions: TaskReviewOpinion[]
  currentOpinionDrafts: TaskReviewOpinion[]
}

export function TaskWorkflowOverviewForms({
  task,
  actorId,
  peopleById,
  unconfirmedPrimaryRoles,
  designerCanSubmit,
  isDesigner,
  isDesignPrimary,
  isCheckPrimary,
  isReviewPrimary,
  reviewRole,
  canSaveOpinion,
  myRole,
  drafts,
  opinions,
  currentOpinionDrafts,
}: TaskWorkflowOverviewFormsProps) {
  const confirm = useConfirm()
  const [files, setFiles] = useState<Array<{ filename: string; size: number; changeNote: string }>>([])
  const [fileError, setFileError] = useState(false)
  const [draftFile, setDraftFile] = useState<{ filename: string; size: number; changeNote: string } | null>(null)
  const [summary, setSummary] = useState('')
  const [opinion, setOpinion] = useState({ severity: '一般' as '一般' | '重要' | '重大', location: '', content: '' })
  const [selectedDraftIds, setSelectedDraftIds] = useState<string[]>([])
  const [responseNotes, setResponseNotes] = useState<Record<string, string>>({})

  const addDraft = useWorkflow((s) => s.addDraft)
  const submitDesign = useWorkflow((s) => s.submitDesign)
  const saveOpinionDraft = useWorkflow((s) => s.saveOpinionDraft)
  const finishCheck = useWorkflow((s) => s.finishCheck)
  const respondToOpinion = useWorkflow((s) => s.respondToOpinion)
  const finishReview = useWorkflow((s) => s.finishReview)

  const withError = (callback: () => void, success?: string) => {
    try {
      callback()
      if (success) notify.success(success)
    } catch (cause) {
      notify.error(messageOf(cause, '办理失败，请重试。'))
    }
  }

  const saveDraft = () => {
    if (!draftFile) {
      notify.warning('请选择一个成果文件后再保存草稿。')
      return
    }
    withError(() => {
      addDraft(task.id, actorId, draftFile)
      setDraftFile(null)
    }, '成果已作为协作草稿保存，尚未正式提交。')
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const draftArtifactIds = drafts.filter((item) => selectedDraftIds.includes(item.id)).map((item) => item.id)
    if (!files.length && !draftArtifactIds.length) {
      setFileError(true)
      document.getElementById('task-new-files')?.focus()
      return
    }
    withError(() => {
      submitDesign(task.id, actorId, { summary, files, draftArtifactIds })
      setFiles([])
      setSummary('')
      setSelectedDraftIds([])
      setFileError(false)
    }, '成果批次已提交；旧版本和校审意见保留在办理记录中。')
  }

  const addOpinion = () =>
    withError(() => {
      saveOpinionDraft(task.id, actorId, myRole === '校核主办' ? '校核主办' : '审查主办', opinion)
      setOpinion({ severity: '一般', location: '', content: '' })
    }, '意见草稿已保存；由本岗位主办确认形成正式结论。')

  const saveResponse = (item: TaskReviewOpinion) =>
    withError(() => {
      respondToOpinion(item.id, actorId, responseNotes[item.id] ?? item.response)
    }, '逐条处理说明已保存；正式重提时会锁定到新成果批次。')

  const onAction = (label: string, fn: () => unknown) => withError(() => void fn(), label)

  return (
    <>
      <dl className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3 sm:grid-cols-2">
        <KeyValue label="任务来源">{task.sourceWorkPackageId ? '批准专业工作包' : '项目阶段任务'}</KeyValue>
        <KeyValue label="工作包基线">{task.baselineVersionId ? '已发布版本' : '历史任务'}</KeyValue>
        <KeyValue label="安排日期">
          <span className="whitespace-nowrap tabular">
            {task.plannedStart ?? '—'} 至 {task.plannedEnd ?? '—'}
          </span>
        </KeyValue>
        <KeyValue label="实际开始">{task.actualStart ? dateText(task.actualStart) : '未开始'}</KeyValue>
      </dl>

      {task.description && <p className="text-control leading-relaxed text-muted-foreground">{task.description}</p>}

      {unconfirmedPrimaryRoles.length > 0 && task.state === '待开始' && (
        <div className="flex items-start gap-2 rounded-lg border border-warning/20 bg-warning-soft px-3 py-2.5 text-supporting leading-relaxed text-warning">
          <Clock3 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            待确认岗位：{unconfirmedPrimaryRoles.map((role) => roleTitle[role]).join('、')}
            。所有主办确认后，设计主办才能开始。
          </span>
        </div>
      )}

      {designerCanSubmit && (
        <form className="space-y-3 rounded-lg border border-border bg-muted/20 p-3 sm:p-4" onSubmit={submit}>
          <SectionHeading
            level={3}
            title={task.state === '设计中' ? '提交成果' : '提交修订成果'}
            actions={<ToneBadge tone="info">{task.state === '设计中' ? '送校核' : '直送审查'}</ToneBadge>}
          />
          <FormField label="本次说明" htmlFor="task-submit-summary" required>
            <Textarea
              id="task-submit-summary"
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
              placeholder="说明成果范围、修改内容或意见处理摘要"
              required
            />
          </FormField>
          {drafts.length > 0 && (
            <fieldset className="space-y-1 rounded-md border border-border bg-card p-3">
              <legend className="px-1 text-supporting font-medium text-muted-foreground">选择协作草稿</legend>
              {drafts.map((item) => (
                <div key={item.id} className="flex items-start gap-2 py-1">
                  <Checkbox
                    id={`draft-${item.id}`}
                    className="mt-0.5"
                    checked={selectedDraftIds.includes(item.id)}
                    onCheckedChange={(value) => {
                      if (value === true) setFileError(false)
                      setSelectedDraftIds((current) =>
                        value === true ? [...current, item.id] : current.filter((id) => id !== item.id),
                      )
                    }}
                  />
                  <Label htmlFor={`draft-${item.id}`} className="min-w-0 text-control font-normal leading-normal">
                    <span className="block break-all">{item.filename}</span>
                    <small className="mt-0.5 block text-supporting text-muted-foreground">
                      {peopleById.get(item.ownerId) ?? '项目成员'} · {bytes(item.size)}
                    </small>
                  </Label>
                </div>
              ))}
            </fieldset>
          )}
          <FormField label="加入新文件" htmlFor="task-new-files" hint="记录受控成果文件及版本元数据。">
            <div className="flex flex-wrap items-center gap-2">
              <FileButton
                id="task-new-files"
                multiple
                size="sm"
                onSelect={(picked) => {
                  const next = picked.map((f) => ({ filename: f.name, size: f.size, changeNote: '' }))
                  setFiles(next)
                  if (next.length) setFileError(false)
                }}
              >
                <Paperclip size={14} />
                选择本地成果文件
              </FileButton>
              {files.length > 0 && (
                <span className="text-supporting text-muted-foreground">已选 {files.length} 份文件</span>
              )}
            </div>
            {fileError && (
              <p id="task-new-files-error" role="alert" className="app-view text-supporting text-danger">
                请添加至少一份成果文件，或选择已保存的协作草稿。
              </p>
            )}
          </FormField>
          {files.length > 0 && (
            <ul className="divide-y divide-border rounded-md border border-border bg-card text-control">
              {files.map((file, index) => (
                <li key={`${file.filename}-${index}`} className="flex items-center gap-2 px-3 py-2">
                  <FileText size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="min-w-0 flex-1 break-all">{file.filename}</span>
                  <span className="text-supporting tabular text-muted-foreground">{bytes(file.size)}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="sticky bottom-0 z-10 -mx-3 -mb-3 flex justify-end border-t border-border bg-card/95 px-3 py-3 backdrop-blur-sm sm:-mx-4 sm:-mb-4 sm:px-4 print:hidden">
            <Button type="submit" className="max-sm:w-full">
              <Paperclip size={14} />
              {task.state === '设计中' ? '提交校核' : '提交审查 / 复审'}
            </Button>
          </div>
        </form>
      )}

      {isDesigner && ['设计中', '校核修改中', '审查修改中'].includes(task.state) && (
        <section className="space-y-3 rounded-lg border border-dashed border-border p-3 sm:p-4">
          <SectionHeading level={3} title="保存协作草稿" />
          <FormField label="成果文件" htmlFor="task-draft-file">
            <FileButton
              id="task-draft-file"
              size="sm"
              onSelect={(picked) => {
                const first = picked[0]
                setDraftFile(first ? { filename: first.name, size: first.size, changeNote: '' } : null)
              }}
            >
              <Paperclip size={14} />
              选择草稿文件
            </FileButton>
          </FormField>
          {draftFile && (
            <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-control">
              <FileText size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="min-w-0 flex-1 basis-40 break-all">{draftFile.filename}</span>
              <span className="text-supporting tabular text-muted-foreground">{bytes(draftFile.size)}</span>
              <Button variant="outline" size="sm" type="button" onClick={saveDraft}>
                保存为草稿
              </Button>
            </div>
          )}
        </section>
      )}

      {reviewRole && canSaveOpinion && (
        <section className="space-y-3 rounded-lg border border-border p-3 sm:p-4">
          <SectionHeading
            level={3}
            title={reviewRole === '校核主办' ? '校核意见' : '审查结论'}
            actions={<ToneBadge tone="info">{reviewRole === '校核主办' ? '校核中' : '审查中'}</ToneBadge>}
          />
          <div className="grid gap-3 sm:grid-cols-[160px_minmax(0,1fr)]">
            <FormField label="意见级别">
              <SelectControl
                label="意见级别"
                value={opinion.severity}
                onChange={(value) =>
                  setOpinion((current) => ({ ...current, severity: value as typeof current.severity }))
                }
                options={['一般', '重要', '重大'].map((value) => ({ value, label: value }))}
                width="full"
              />
            </FormField>
            <FormField label="位置 / 条款" htmlFor="task-opinion-location">
              <Input
                id="task-opinion-location"
                value={opinion.location}
                onChange={(event) => setOpinion((current) => ({ ...current, location: event.target.value }))}
                placeholder="图号、页码或条款"
              />
            </FormField>
          </div>
          <FormField label="意见内容" htmlFor="task-opinion-content" required>
            <Textarea
              id="task-opinion-content"
              value={opinion.content}
              onChange={(event) => setOpinion((current) => ({ ...current, content: event.target.value }))}
              placeholder="描述问题、依据和建议"
            />
          </FormField>
          {currentOpinionDrafts.length > 0 && (
            <p className="text-supporting text-muted-foreground">
              当前有 {currentOpinionDrafts.length} 条本轮意见草稿，主办确认后才作为正式结论。
            </p>
          )}
          <div className="sticky bottom-0 z-10 -mx-3 -mb-3 mt-1 flex flex-wrap items-center gap-2 border-t border-border bg-card/95 px-3 py-3 backdrop-blur-sm sm:-mx-4 sm:-mb-4 sm:px-4">
            <Button variant="outline" size="sm" type="button" onClick={addOpinion}>
              保存意见草稿
            </Button>
            {reviewRole === '校核主办' && isCheckPrimary && (
              <>
                <Button
                  variant="outline"
                  type="button"
                  onClick={() => onAction('无意见，任务已直接送审查。', () => finishCheck(task.id, actorId, '无意见'))}
                >
                  完成校核 · 无意见
                </Button>
                <Button
                  type="button"
                  onClick={() =>
                    onAction('校核意见已送设计整改；修改后直接送审查。', () => finishCheck(task.id, actorId, '有意见'))
                  }
                >
                  完成校核 · 有意见
                </Button>
              </>
            )}
            {reviewRole === '审查主办' && isReviewPrimary && (
              <>
                <Button
                  variant="outline"
                  type="button"
                  onClick={() =>
                    onAction('审查意见已退回设计；修改后仍回本审查岗复审。', () =>
                      finishReview(task.id, actorId, '退回'),
                    )
                  }
                >
                  退回设计修改
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    void confirm({
                      title: '确认审查通过？',
                      description: `任务「${task.title}」审查通过后将标记为质量已完成并进入交付可用状态。`,
                      confirmLabel: '确认通过',
                    }).then((ok) => {
                      if (ok) onAction('审查通过；签署和交付待独立办理。', () => finishReview(task.id, actorId, '通过'))
                    })
                  }}
                >
                  <Check size={14} />
                  审查通过
                </Button>
              </>
            )}
          </div>
        </section>
      )}

      {['校核修改中', '审查修改中'].includes(task.state) && (
        <section className="space-y-3 rounded-lg border border-border p-3 sm:p-4">
          <SectionHeading level={3} title="逐条处理意见" actions={<ToneBadge tone="warning">设计整改</ToneBadge>} />
          {opinions
            .filter((item) => item.status === '待整改')
            .map((item) => (
              <div key={item.id} className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
                <div className="flex flex-wrap items-center gap-2 text-supporting text-muted-foreground">
                  <ToneBadge tone={item.severity === '重大' ? 'warning' : 'neutral'}>{item.severity}</ToneBadge>
                  <span>
                    {item.reviewerRole} · {peopleById.get(item.reviewerId) ?? '项目成员'}
                  </span>
                </div>
                <strong className="block text-control font-semibold leading-relaxed text-foreground">
                  {item.content}
                </strong>
                <small className="block text-supporting text-muted-foreground">
                  {item.location || '未标注具体位置'}
                </small>
                <FormField label="处理说明" htmlFor={`task-response-${item.id}`} required>
                  <Textarea
                    id={`task-response-${item.id}`}
                    value={responseNotes[item.id] ?? item.response}
                    onChange={(event) =>
                      setResponseNotes((current) => ({ ...current, [item.id]: event.target.value }))
                    }
                    placeholder="说明修改结果、依据或不采纳原因"
                  />
                </FormField>
                <Button variant="outline" size="sm" type="button" disabled={!isDesignPrimary} onClick={() => saveResponse(item)}>
                  保存处理说明
                </Button>
              </div>
            ))}
          {!isDesignPrimary && (
            <p className="text-supporting text-muted-foreground">
              当前身份可查看意见；仅设计主办可以提交处理说明和修订成果。
            </p>
          )}
        </section>
      )}

      {task.state === '已完成' && (
        <div className="flex items-start gap-3 rounded-lg border border-success/20 bg-success-soft p-3 text-success">
          <Check size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
          <div>
            <strong className="block text-control font-semibold">质量审查已通过</strong>
            <span className="mt-0.5 block text-supporting leading-relaxed">
              任务质量状态已完成；成果签署、移交和归档由独立流程办理。
            </span>
          </div>
        </div>
      )}
    </>
  )
}
