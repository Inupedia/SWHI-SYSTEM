import { useEffect, useMemo, useState } from 'react'
import { matchesWorkspaceSearch } from '@swhi/system-ui/lib/workspace-search'
import { FileButton } from '@swhi/system-ui/ui/file-input'
import { Button, IconButton, Input, Panel, ScrollArea, ToneBadge, cn } from '@swhi/system-ui'
import {
  DetailPlaceholder,
  FormField,
  SectionHeading,
  SelectionList,
  SelectionListEmpty,
  SelectionRow,
  WorkspaceSplit,
} from '@swhi/system-ui/patterns'
import {
  Check,
  ClipboardCheck,
  Eye,
  FileText,
  FolderOpen,
  ListChecks,
  Plus,
  Send,
  ShieldCheck,
  Upload,
  X,
} from '@swhi/system-ui/icons'
import type {
  CollabTaskReview,
  CollabWorkflowAttachment,
  CollabWorkflowTask,
  StageWorkflowSnapshot,
} from '@/integration/collab-workflow-api'
import type { usePmFileAttachmentController } from '@/integration/pm-files-controller'

function stateTone(state: string): 'neutral' | 'brand' | 'success' | 'warning' | 'danger' {
  if (state === '已完成') return 'success'
  if (state === '校核中' || state === '审查中') return 'brand'
  if (state === '整改中') return 'warning'
  return 'neutral'
}

const REVIEW_ACTION_META: Record<
  CollabTaskReview['action'],
  { label: string; tone: 'neutral' | 'brand' | 'success' | 'warning' | 'danger' }
> = {
  submit: { label: '提交成果校审', tone: 'brand' },
  check_pass: { label: '校核通过', tone: 'success' },
  check_reject: { label: '校核退回整改', tone: 'warning' },
  review_pass: { label: '审查通过办结', tone: 'success' },
  review_reject: { label: '审查退回整改', tone: 'danger' },
}

function toAttachmentItem(att: CollabWorkflowAttachment) {
  return {
    key: att.ref.resourceId,
    ref: att.ref,
    name: att.name ?? '成果文件',
    status: 'available' as const,
    actions: [] as [],
  }
}

function ThreeTierQualityStrip({ task }: { task: CollabWorkflowTask }) {
  const isDone = task.state === '已完成'
  const isReview = task.state === '审查中'
  const isCheck = task.state === '校核中'
  const tiers = [
    { role: '1. 设计编制', person: task.assigneeName || '待指定', done: isCheck || isReview || isDone, active: !isDone && !isReview && !isCheck },
    { role: '2. 专业校核', person: task.checkerName || '待指定校核人', done: isReview || isDone, active: isCheck },
    { role: '3. 质量审查', person: task.reviewerName || '待指定审查人', done: isDone, active: isReview },
  ]
  return (
    <div
      className="grid divide-y divide-border/75 rounded-lg bg-surface-secondary/55 sm:grid-cols-3 sm:divide-x sm:divide-y-0"
      aria-label="三审校审责任链"
    >
      {tiers.map((tier) => (
        <div key={tier.role} className="flex items-center justify-between gap-2 px-3.5 py-2.5">
          <div className="min-w-0">
            <span className="block text-supporting text-muted-foreground">{tier.role}</span>
            <strong className="mt-0.5 block truncate text-control font-semibold text-foreground">
              {tier.person}
            </strong>
          </div>
          <span
            className={cn(
              'shrink-0 rounded-full px-2 py-0.5 text-caption font-medium',
              tier.done
                ? 'bg-success-soft text-success'
                : tier.active
                  ? 'bg-primary/12 text-primary'
                  : 'bg-muted text-muted-foreground',
            )}
          >
            {tier.done ? '已通过' : tier.active ? '当前环节' : '待流转'}
          </span>
        </div>
      ))}
    </div>
  )
}

export interface CollabStageTasksSectionProps {
  snapshot: StageWorkflowSnapshot
  busy: boolean
  isEnterpriseHost: boolean
  search: string
  stateFilter: 'all' | 'review' | 'design' | 'done'
  activeTaskId: string | null
  setActiveTaskId: (id: string | null) => void
  submitFiles: CollabWorkflowAttachment[]
  setSubmitFiles: (files: CollabWorkflowAttachment[]) => void
  onPickOrUploadTaskFile: (mode: 'pick' | 'upload', file?: File) => Promise<void>
  fileCtrl: ReturnType<typeof usePmFileAttachmentController>
  onOpenCreateTask: () => void
  onSubmitReview: (taskId: string, comment: string) => Promise<void>
  onDecideReview: (
    taskId: string,
    stage: 'check' | 'review',
    decision: 'pass' | 'reject',
    comment: string,
  ) => Promise<void>
}

export function CollabStageTasksSection({
  snapshot,
  busy,
  isEnterpriseHost,
  search,
  stateFilter,
  activeTaskId,
  setActiveTaskId,
  submitFiles,
  setSubmitFiles,
  onPickOrUploadTaskFile,
  fileCtrl,
  onOpenCreateTask,
  onSubmitReview,
  onDecideReview,
}: CollabStageTasksSectionProps) {
  const [submitComment, setSubmitComment] = useState('')
  const [reviewComment, setReviewComment] = useState('')

  const filteredTasks = useMemo(
    () =>
      snapshot.tasks.filter((task) => {
        if (stateFilter === 'review' && task.state !== '校核中' && task.state !== '审查中') return false
        if (stateFilter === 'design' && task.state !== '设计中' && task.state !== '整改中') return false
        if (stateFilter === 'done' && task.state !== '已完成') return false
        return matchesWorkspaceSearch(
          search,
          task.title,
          task.discipline,
          task.assigneeName,
          task.checkerName ?? '',
          task.reviewerName ?? '',
          task.state,
        )
      }),
    [search, snapshot.tasks, stateFilter],
  )

  const selectedTask = filteredTasks.find((t) => t.id === activeTaskId) ?? filteredTasks[0]

  useEffect(() => {
    setSubmitComment('')
    setReviewComment('')
  }, [selectedTask?.id])

  return (
    <WorkspaceSplit className="h-full min-h-0 flex-1">
      <SelectionList
        title="设计任务"
        count={`${filteredTasks.length} 项`}
        icon={<ListChecks />}
        ariaLabel="阶段设计任务列表"
        empty={
          filteredTasks.length ? undefined : (
            <SelectionListEmpty
              title={search.trim() || stateFilter !== 'all' ? '没有匹配的设计任务' : '尚未派发设计任务'}
              detail={
                search.trim() || stateFilter !== 'all'
                  ? '调整搜索关键词或状态筛选条件。'
                  : '派发任务后可在此跟踪三审校审与锁定成果文件。'
              }
              action={
                !search.trim() && stateFilter === 'all' ? (
                  <Button size="sm" onClick={onOpenCreateTask}>
                    <Plus size={14} />
                    派发设计任务
                  </Button>
                ) : undefined
              }
            />
          )
        }
      >
        {filteredTasks.map((task) => (
          <SelectionRow
            key={task.id}
            selected={selectedTask?.id === task.id}
            onClick={() => setActiveTaskId(task.id)}
            overline={
              <>
                <ToneBadge tone="brand">{task.discipline}</ToneBadge>
                <ToneBadge tone={stateTone(task.state)}>{task.state}</ToneBadge>
              </>
            }
            title={task.title}
            meta={`设计 ${task.assigneeName} · 校核 ${task.checkerName ?? '待定'} · 审查 ${task.reviewerName ?? '待定'}`}
            footer={
              <>
                <span className="tabular">{task.attachments.length} 份成果</span>
                {task.dueDate ? <span className="tabular">截止 {task.dueDate}</span> : null}
              </>
            }
          />
        ))}
      </SelectionList>

      <Panel className="flex min-h-0 min-w-0 flex-col overflow-hidden">
        {!selectedTask ? (
          <DetailPlaceholder
            icon={<ClipboardCheck size={22} strokeWidth={1.6} aria-hidden="true" />}
            title="选择设计任务办理校审"
            detail="从左侧选择一条设计任务，查看三审责任链、锁定成果文件与校审意见流转记录。"
            items={[
              { icon: <FileText size={15} aria-hidden="true" />, title: '版本锁定送审', detail: '选取或上传成果，锁定版本提交校核。' },
              { icon: <ShieldCheck size={15} aria-hidden="true" />, title: '三审闭环留痕', detail: '按设计 → 校核 → 审查逐级核验留痕。' },
            ]}
          />
        ) : (
          <ScrollArea
            key={selectedTask.id}
            className="app-detail-view min-h-0 flex-1"
            contentClassName="space-y-4 p-4 pb-5"
          >
            <div className="border-b border-border/80 pb-3.5">
              <SectionHeading
                title={selectedTask.title}
                badge={
                  <>
                    <ToneBadge tone="brand">{selectedTask.discipline}专业</ToneBadge>
                    <ToneBadge tone={stateTone(selectedTask.state)}>{selectedTask.state}</ToneBadge>
                  </>
                }
                description={
                  selectedTask.description ||
                  (selectedTask.dueDate ? `计划完成日期：${selectedTask.dueDate}` : undefined)
                }
              />
            </div>

            <ThreeTierQualityStrip task={selectedTask} />

            <section className="space-y-2" aria-label="锁定成果文件">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-supporting font-semibold text-foreground">锁定成果文件</h3>
                <span className="tabular text-supporting text-muted-foreground">
                  {selectedTask.attachments.length} 份
                </span>
              </div>
              {selectedTask.attachments.length > 0 ? (
                <div className="divide-y divide-border/70 rounded-lg border border-border/80 bg-card">
                  {selectedTask.attachments.map((att, idx) => (
                    <div
                      key={`${att.ref.resourceId}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <FileText size={14} className="shrink-0 text-primary" aria-hidden="true" />
                        <span className="truncate text-control font-medium text-foreground">
                          {att.name ?? att.ref.resourceId.slice(0, 12)}
                        </span>
                      </div>
                      {isEnterpriseHost ? (
                        <div className="flex shrink-0 items-center gap-1">
                          <Button size="xs" variant="ghost" onClick={() => void fileCtrl.previewItem?.(toAttachmentItem(att))}>
                            <Eye size={13} /> 预览
                          </Button>
                          <Button size="xs" variant="ghost" onClick={() => void fileCtrl.revealItem?.(toAttachmentItem(att))}>
                            <FolderOpen size={13} /> 定位
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-lg bg-surface-secondary/50 px-3.5 py-2.5 text-supporting text-muted-foreground">
                  当前尚未挂载锁定版本的送审成果文件。
                </p>
              )}
            </section>

            {selectedTask.state === '设计中' || selectedTask.state === '整改中' ? (
              <section
                className="space-y-3 rounded-lg border border-border/85 bg-surface-secondary/45 p-3.5"
                aria-label="提交校核办理"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-control font-semibold text-foreground">
                    {selectedTask.state === '整改中' ? '整改复核送审' : '提交成果送校核'}
                  </strong>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isEnterpriseHost ? (
                      <Button size="xs" variant="outline" disabled={busy} onClick={() => void onPickOrUploadTaskFile('pick')}>
                        <FolderOpen size={13} /> 从文件中心选图
                      </Button>
                    ) : null}
                    <FileButton
                      size="xs"
                      variant="outline"
                      disabled={busy}
                      onSelect={(files) => {
                        const f = files[0]
                        if (f) void onPickOrUploadTaskFile('upload', f)
                      }}
                    >
                      <Upload size={13} /> 上传本地成果
                    </FileButton>
                  </div>
                </div>

                {submitFiles.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {submitFiles.map((file, idx) => (
                      <span
                        key={`${file.ref.resourceId}-${idx}`}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-card py-0.5 pl-2.5 pr-1 text-supporting text-foreground"
                      >
                        <FileText size={12} className="shrink-0 text-primary" aria-hidden="true" />
                        <span className="max-w-52 truncate">{file.name ?? file.ref.resourceId}</span>
                        <IconButton
                          variant="ghost"
                          size="xs"
                          aria-label={`移除 ${file.name ?? '附件'}`}
                          onClick={() => setSubmitFiles(submitFiles.filter((_, itemIdx) => itemIdx !== idx))}
                        >
                          <X size={12} />
                        </IconButton>
                      </span>
                    ))}
                  </div>
                ) : null}

                <FormField label="提交说明或整改答复">
                  <Input
                    value={submitComment}
                    onChange={(e) => setSubmitComment(e.target.value)}
                    placeholder="概述本次提交的计算书、图纸范围或意见修改情况"
                  />
                </FormField>

                <div className="flex justify-end">
                  <Button
                    size="sm"
                    disabled={busy || submitFiles.length === 0}
                    onClick={() =>
                      void onSubmitReview(selectedTask.id, submitComment.trim()).then(() => setSubmitComment(''))
                    }
                  >
                    <Send size={13} /> 锁版并提交校核
                  </Button>
                </div>
              </section>
            ) : null}

            {selectedTask.state === '校核中' || selectedTask.state === '审查中' ? (
              <section
                className="space-y-3 rounded-lg border border-border/85 bg-surface-secondary/45 p-3.5"
                aria-label="校审结论办理"
              >
                <FormField label={selectedTask.state === '校核中' ? '校核意见' : '审查意见'}>
                  <Input
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder={
                      selectedTask.state === '校核中'
                        ? '填写校核核验结论或需修改的条文图号…'
                        : '填写质量审查结论…'
                    }
                  />
                </FormField>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void onDecideReview(
                        selectedTask.id,
                        selectedTask.state === '校核中' ? 'check' : 'review',
                        'reject',
                        reviewComment.trim(),
                      ).then(() => setReviewComment(''))
                    }
                  >
                    <X size={13} /> 退回整改
                  </Button>
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void onDecideReview(
                        selectedTask.id,
                        selectedTask.state === '校核中' ? 'check' : 'review',
                        'pass',
                        reviewComment.trim(),
                      ).then(() => setReviewComment(''))
                    }
                  >
                    <Check size={13} />
                    {selectedTask.state === '校核中' ? '校核通过 → 送审查' : '审查通过 → 办结任务'}
                  </Button>
                </div>
              </section>
            ) : null}

            <section className="space-y-2" aria-label="校审流转记录">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-supporting font-semibold text-foreground">校审流转记录</h3>
                <span className="tabular text-supporting text-muted-foreground">
                  {selectedTask.reviews.length} 条记录
                </span>
              </div>
              {selectedTask.reviews.length > 0 ? (
                <div className="divide-y divide-border/70 rounded-lg bg-surface-secondary/45">
                  {selectedTask.reviews.map((r) => {
                    const meta = REVIEW_ACTION_META[r.action]
                    return (
                      <div key={r.id} className="space-y-1 px-3.5 py-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="tabular text-supporting font-medium text-muted-foreground">
                              第 {r.round} 轮
                            </span>
                            <strong className="text-control font-medium text-foreground">{r.actor_name}</strong>
                            <ToneBadge tone={meta.tone}>{meta.label}</ToneBadge>
                          </div>
                          <time className="tabular text-supporting text-muted-foreground">
                            {r.created_at.slice(0, 16).replace('T', ' ')}
                          </time>
                        </div>
                        {r.comment ? (
                          <p className="text-supporting leading-relaxed text-muted-foreground">{r.comment}</p>
                        ) : null}
                      </div>
                    )
                  })}
                </div>
              ) : (
                <p className="rounded-lg bg-surface-secondary/45 px-3.5 py-2.5 text-supporting text-muted-foreground">
                  尚无提交或校审流转记录。
                </p>
              )}
            </section>
          </ScrollArea>
        )}
      </Panel>
    </WorkspaceSplit>
  )
}
