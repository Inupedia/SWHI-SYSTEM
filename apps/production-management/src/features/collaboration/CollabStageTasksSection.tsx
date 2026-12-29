import { useEffect, useState } from 'react'
import { FileButton } from '@swhi/system-ui/ui/file-input'
import { Button, Input, Panel, ToneBadge, notify } from '@swhi/system-ui'
import { FormField, PanelBody } from '@swhi/system-ui/patterns'
import { Check, Eye, FolderOpen, Plus, Send, Upload, X } from '@swhi/system-ui/icons'
import {
  createStageTask,
  decideTaskReview,
  submitTaskForReview,
  type CollabWorkflowAttachment,
  type StageWorkflowSnapshot,
} from '@/integration/collab-workflow-api'
import type { usePmFileAttachmentController } from '@/integration/pm-files-controller'

function stateTone(state: string): 'neutral' | 'brand' | 'success' | 'warning' | 'danger' {
  if (state === '已完成') return 'success'
  if (state === '校核中' || state === '审查中') return 'brand'
  if (state === '整改中') return 'warning'
  return 'neutral'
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

interface CollabStageTasksSectionProps {
  snapshot: StageWorkflowSnapshot
  busy: boolean
  setBusy: (b: boolean) => void
  activeTaskId: string | null
  setActiveTaskId: (id: string | null) => void
  submitFiles: CollabWorkflowAttachment[]
  setSubmitFiles: (files: CollabWorkflowAttachment[]) => void
  onPickOrUploadTaskFile: (mode: 'pick' | 'upload', file?: File) => Promise<void>
  fileCtrl: ReturnType<typeof usePmFileAttachmentController>
  onReload: () => Promise<void>
}

export function CollabStageTasksSection({
  snapshot,
  busy,
  setBusy,
  activeTaskId,
  setActiveTaskId,
  submitFiles,
  setSubmitFiles,
  onPickOrUploadTaskFile,
  fileCtrl,
  onReload,
}: CollabStageTasksSectionProps) {
  const [taskTitle, setTaskTitle] = useState('')
  const [taskDiscipline, setTaskDiscipline] = useState('水工')
  const [taskAssignee, setTaskAssignee] = useState('')
  const [submitComment, setSubmitComment] = useState('')
  const [reviewComment, setReviewComment] = useState('')

  useEffect(() => {
    setSubmitComment('')
    setReviewComment('')
  }, [activeTaskId])

  const handleCreateTask = async () => {
    if (!taskTitle.trim()) return
    setBusy(true)
    try {
      const res = await createStageTask(snapshot.project.id, snapshot.stage.id, {
        title: taskTitle.trim(),
        discipline: taskDiscipline.trim() || '水工',
        assigneeName: taskAssignee.trim() || undefined,
      })
      setTaskTitle('')
      setActiveTaskId(res.id)
      notify.success('设计任务已派发并推送卡片至项目群')
      await onReload()
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '派发任务失败')
    } finally {
      setBusy(false)
    }
  }

  const handleSubmitReview = async (taskId: string) => {
    if (submitFiles.length === 0) {
      notify.warning('请先从文件中心选取或上传至少 1 份成果文件')
      return
    }
    setBusy(true)
    try {
      await submitTaskForReview(taskId, {
        comment: submitComment.trim(),
        attachments: submitFiles,
      })
      setSubmitFiles([])
      setSubmitComment('')
      notify.success('成果已锁定版本并提交校核，项目群卡片已同步更新')
      await onReload()
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '提交校核失败')
    } finally {
      setBusy(false)
    }
  }

  const handleReviewDecision = async (taskId: string, stage: 'check' | 'review', decision: 'pass' | 'reject') => {
    setBusy(true)
    try {
      const res = await decideTaskReview(taskId, {
        stage,
        decision,
        comment: reviewComment.trim(),
      })
      setReviewComment('')
      notify.success(`校审已提交：当前状态「${res.state}」`)
      await onReload()
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '校审办理失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <Panel>
        <PanelBody className="space-y-3">
          <h3 className="text-section-title font-semibold">派发新设计任务</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <FormField label="任务名称">
                <Input
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="如：大坝防渗墙结构设计计算书与图纸"
                />
              </FormField>
            </div>
            <FormField label="专业">
              <Input value={taskDiscipline} onChange={(e) => setTaskDiscipline(e.target.value)} />
            </FormField>
            <FormField label="设计人（留空默认本人）">
              <Input value={taskAssignee} onChange={(e) => setTaskAssignee(e.target.value)} placeholder="可选" />
            </FormField>
          </div>
          <Button size="sm" disabled={busy || !taskTitle.trim()} onClick={() => void handleCreateTask()}>
            <Plus size={14} />
            正式派工并推送项目群卡片
          </Button>
        </PanelBody>
      </Panel>

      {snapshot.tasks.map((task) => {
        const selected = activeTaskId === task.id
        return (
          <Panel key={task.id}>
            <PanelBody className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-control font-semibold text-foreground">{task.title}</h4>
                    <ToneBadge tone={stateTone(task.state)}>{task.state}</ToneBadge>
                  </div>
                  <p className="mt-0.5 text-caption text-muted-foreground">
                    {task.discipline}专业 · 设计人：{task.assigneeName} · 校核：{task.checkerName ?? '—'} · 审查：
                    {task.reviewerName ?? '—'}
                  </p>
                </div>
                <Button size="xs" variant="ghost" onClick={() => setActiveTaskId(selected ? null : task.id)}>
                  {selected ? '收起办理区' : '展开办理'}
                </Button>
              </div>

              {task.attachments.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {task.attachments.map((att, idx) => (
                    <div
                      key={`${att.ref.resourceId}-${idx}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-caption"
                    >
                      <span className="font-medium text-foreground">{att.name ?? att.ref.resourceId.slice(0, 8)}</span>
                      <Button size="xs" variant="ghost" onClick={() => void fileCtrl.previewItem?.(toAttachmentItem(att))}>
                        <Eye size={12} /> 预览
                      </Button>
                      <Button size="xs" variant="ghost" onClick={() => void fileCtrl.revealItem?.(toAttachmentItem(att))}>
                        <FolderOpen size={12} /> 定位
                      </Button>
                    </div>
                  ))}
                </div>
              ) : null}

              {selected && (task.state === '设计中' || task.state === '整改中') ? (
                <div className="space-y-2.5 rounded-xl border border-border/80 bg-muted/25 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="xs" variant="outline" disabled={busy} onClick={() => void onPickOrUploadTaskFile('pick')}>
                      <FolderOpen size={13} /> 从文件中心选图（锁定提资版）
                    </Button>
                    <FileButton
                      size="xs"
                      variant="outline"
                      disabled={busy}
                      onSelect={(files) => {
                        const f = files[0]
                        if (f) void onPickOrUploadTaskFile('upload', f)
                      }}
                    >
                      <Upload size={13} /> 上传本地成果至项目空间
                    </FileButton>
                  </div>
                  {submitFiles.length > 0 ? (
                    <p className="text-caption text-primary">
                      待提交成果：{submitFiles.map((f) => f.name ?? f.ref.resourceId.slice(0, 8)).join('、')}
                    </p>
                  ) : null}
                  <Input
                    value={submitComment}
                    onChange={(e) => setSubmitComment(e.target.value)}
                    placeholder="填写本次提交说明或整改答复"
                  />
                  <Button size="sm" disabled={busy || submitFiles.length === 0} onClick={() => void handleSubmitReview(task.id)}>
                    <Send size={13} /> 锁版并提交校核
                  </Button>
                </div>
              ) : null}

              {selected && (task.state === '校核中' || task.state === '审查中') ? (
                <div className="space-y-2.5 rounded-xl border border-border/80 bg-muted/25 p-3">
                  <Input
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder={task.state === '校核中' ? '填写校核意见…' : '填写审查意见…'}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        void handleReviewDecision(task.id, task.state === '校核中' ? 'check' : 'review', 'pass')
                      }
                    >
                      <Check size={13} />
                      {task.state === '校核中' ? '校核通过 → 送审查' : '审查通过 → 办结任务'}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        void handleReviewDecision(task.id, task.state === '校核中' ? 'check' : 'review', 'reject')
                      }
                    >
                      <X size={13} /> 退回整改
                    </Button>
                  </div>
                </div>
              ) : null}

              {task.reviews.length > 0 ? (
                <ul className="space-y-1 border-t border-border/70 pt-2 text-caption text-muted-foreground">
                  {task.reviews.slice(0, 4).map((r) => (
                    <li key={r.id}>
                      第 {r.round} 轮 · {r.actor_name}（{r.action}）{r.comment ? `：${r.comment}` : ''}
                    </li>
                  ))}
                </ul>
              ) : null}
            </PanelBody>
          </Panel>
        )
      })}
    </div>
  )
}
