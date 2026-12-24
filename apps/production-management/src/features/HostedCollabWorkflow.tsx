import { useCallback, useEffect, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import {
  AppPage,
  Button,
  Input,
  PageHeader,
  Panel,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  ToneBadge,
  notify,
} from '@swhi/system-ui'
import { BackLink, Empty, FormField, Loading, PageCanvas, PanelBody } from '@swhi/system-ui/patterns'
import {
  Check,
  Eye,
  FolderOpen,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Upload,
  X,
} from '@swhi/system-ui/icons'
import {
  createStageTask,
  decideTaskReview,
  ensureProjectWorkspace,
  fetchStageWorkflow,
  openSystemApp,
  submitTaskForReview,
  type CollabWorkflowAttachment,
  type StageWorkflowSnapshot,
} from '@/integration/collab-workflow-api'
import { usePmFileAttachmentController } from '@/integration/pm-files-controller'
import { HostedCollabHandoffDeliveryTabs } from './HostedCollabHandoffDeliveryTabs'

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

export function HostedCollabWorkflow({
  defaultTab,
}: {
  defaultTab?: 'tasks' | 'handoffs' | 'deliveries'
}) {
  const { projectId = '', stageId = '' } = useParams()
  const [searchParams] = useSearchParams()
  const initialTab =
    defaultTab ??
    (searchParams.get('handoff')
      ? 'handoffs'
      : searchParams.get('tab') === 'delivery'
        ? 'deliveries'
        : 'tasks')

  const [tab, setTab] = useState<'tasks' | 'handoffs' | 'deliveries'>(initialTab)
  const [snapshot, setSnapshot] = useState<StageWorkflowSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const [taskTitle, setTaskTitle] = useState('')
  const [taskDiscipline, setTaskDiscipline] = useState('水工')
  const [taskAssignee, setTaskAssignee] = useState('')
  const [activeTaskId, setActiveTaskId] = useState<string | null>(searchParams.get('task'))
  const [submitFiles, setSubmitFiles] = useState<CollabWorkflowAttachment[]>([])
  const [submitComment, setSubmitComment] = useState('')
  const [reviewComment, setReviewComment] = useState('')
  const [handoffFiles, setHandoffFiles] = useState<CollabWorkflowAttachment[]>([])

  const fileCtrl = usePmFileAttachmentController({
    businessType: 'pm.collab.workflow',
    businessId: projectId || undefined,
    syncEnterpriseOss: false,
  })

  const loadWorkflow = useCallback(async () => {
    if (!projectId || !stageId) return
    setLoading(true)
    setError(null)
    try {
      const data = await fetchStageWorkflow(projectId, stageId)
      setSnapshot(data)
      if (!activeTaskId && data.tasks[0]) setActiveTaskId(data.tasks[0].id)
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载项目协同流程失败')
    } finally {
      setLoading(false)
    }
  }, [activeTaskId, projectId, stageId])

  useEffect(() => {
    void loadWorkflow()
  }, [loadWorkflow])

  const pickOrUploadFile = async (
    target: 'task' | 'handoff',
    mode: 'pick' | 'upload',
    localFile?: File,
  ) => {
    if (!snapshot) return
    setBusy(true)
    try {
      const added: CollabWorkflowAttachment[] = []
      const category = target === 'handoff' ? 'submission' : 'design'
      if (mode === 'pick') {
        const items = (await fileCtrl.pickFromFiles?.({
          purpose: 'submission',
          projectId: snapshot.project.id,
          category,
          multiple: true,
        })) ?? []
        for (const item of items) {
          if (item.ref) added.push({ ref: item.ref, name: item.name, holdId: item.holdId })
        }
      } else if (localFile) {
        const item = await fileCtrl.uploadFile({
          file: localFile,
          fileName: localFile.name,
          projectId: snapshot.project.id,
          projectName: snapshot.project.name,
          projectCode: snapshot.project.code,
          category,
          purpose: 'submission',
          syncEnterpriseOss: false,
        })
        if (item.ref) added.push({ ref: item.ref, name: item.name, holdId: item.holdId })
      }
      if (added.length > 0) {
        if (target === 'task') setSubmitFiles((prev) => [...prev, ...added])
        else setHandoffFiles((prev) => [...prev, ...added])
        notify.success(`已添加 ${added.length} 份锁定版本文件`)
      }
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '文件选择或上传失败')
    } finally {
      setBusy(false)
    }
  }

  const handleEnsureAndOpenGroup = async (msgId?: string | null) => {
    if (!snapshot) return
    setBusy(true)
    try {
      let convId = snapshot.project.conversationId
      if (!convId) {
        const ensured = await ensureProjectWorkspace(snapshot.project.id)
        convId = ensured.conversationId
        await loadWorkflow()
      }
      if (!convId) {
        notify.warning('即时通讯服务未配置或未就绪')
        return
      }
      const route = `/conversations/${encodeURIComponent(convId)}${msgId ? `?msg=${encodeURIComponent(msgId)}` : ''}`
      const ok = await openSystemApp('system.message', route)
      if (!ok) notify.info('请在桌面宿主中打开以自动跳转即时通讯')
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '打开项目群失败')
    } finally {
      setBusy(false)
    }
  }

  const handleCreateTask = async () => {
    if (!snapshot || !taskTitle.trim()) return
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
      await loadWorkflow()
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
      await loadWorkflow()
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '提交校核失败')
    } finally {
      setBusy(false)
    }
  }

  const handleReviewDecision = async (
    taskId: string,
    stage: 'check' | 'review',
    decision: 'pass' | 'reject',
  ) => {
    setBusy(true)
    try {
      const res = await decideTaskReview(taskId, {
        stage,
        decision,
        comment: reviewComment.trim(),
      })
      setReviewComment('')
      notify.success(`校审已提交：当前状态「${res.state}」`)
      await loadWorkflow()
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '校审办理失败')
    } finally {
      setBusy(false)
    }
  }

  if (loading && !snapshot) {
    return (
      <AppPage layout="viewport">
        <PageCanvas>
          <Loading />
        </PageCanvas>
      </AppPage>
    )
  }

  if (error || !snapshot) {
    return (
      <AppPage layout="viewport">
        <PageCanvas>
          <Empty
            variant="empty"
            title="无法加载项目协同工作台"
            detail={error ?? '项目或阶段不存在'}
            action={
              <Button size="md" variant="outline" onClick={() => void loadWorkflow()}>
                重试
              </Button>
            }
          />
        </PageCanvas>
      </AppPage>
    )
  }

  const completedTasks = snapshot.tasks.filter((t) => t.state === '已完成')
  const acceptedHandoffs = snapshot.handoffs.filter((h) => h.status === 'accepted')
  const archivedDeliveries = snapshot.deliveries.filter((d) => d.status === 'archived')
  const steps = [
    { label: '1. 立项建档', done: true },
    { label: '2. 空间与群', done: Boolean(snapshot.project.conversationId || snapshot.project.fileSpaceRootId) },
    { label: '3. 派工设计', done: snapshot.tasks.length > 0 },
    { label: '4. 三审校审', done: completedTasks.length > 0 },
    { label: '5. 跨专业提资', done: acceptedHandoffs.length > 0 },
    { label: '6. 交付归档', done: archivedDeliveries.length > 0 },
  ]

  return (
    <AppPage layout="viewport">
      <PageCanvas>
        <div className="mb-2">
          <BackLink to="/collab" label="返回协同项目列表" />
        </div>
        <PageHeader
          title={`${snapshot.project.name} · ${snapshot.stage.name}`}
          description={`${snapshot.project.code} · 设总 ${snapshot.project.leadName} · 阶段周期 ${snapshot.stage.startDate} ~ ${snapshot.stage.endDate}`}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button size="md" variant="outline" disabled={busy} onClick={() => void handleEnsureAndOpenGroup()}>
                <MessageSquare size={14} />
                进入项目协同群
              </Button>
              <Button
                size="md"
                variant="outline"
                onClick={() => void openSystemApp('files.workspace', '/location/space.project')}
              >
                <FolderOpen size={14} />
                打开项目文件空间
              </Button>
              <Button size="md" variant="ghost" disabled={busy} onClick={() => void loadWorkflow()}>
                <RefreshCw size={14} />
                刷新
              </Button>
            </div>
          }
        />

        <Panel className="mb-4">
          <PanelBody className="flex flex-wrap items-center justify-between gap-2 py-3">
            {steps.map((step) => (
              <div key={step.label} className="flex items-center gap-1.5 text-caption">
                <ToneBadge tone={step.done ? 'success' : 'neutral'}>
                  {step.done ? '已完成' : '待推进'}
                </ToneBadge>
                <span className="font-medium text-foreground">{step.label}</span>
              </div>
            ))}
          </PanelBody>
        </Panel>

        <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
          <TabsList>
            <TabsTrigger value="tasks">设计任务与三审校审 ({snapshot.tasks.length})</TabsTrigger>
            <TabsTrigger value="handoffs">跨专业提资与群协同 ({snapshot.handoffs.length})</TabsTrigger>
            <TabsTrigger value="deliveries">成果交付与归档 ({snapshot.deliveries.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="tasks" className="mt-4 space-y-4">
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
                    <Input
                      value={taskAssignee}
                      onChange={(e) => setTaskAssignee(e.target.value)}
                      placeholder="可选"
                    />
                  </FormField>
                </div>
                <Button size="md" disabled={busy || !taskTitle.trim()} onClick={() => void handleCreateTask()}>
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
                          {task.discipline}专业 · 设计人：{task.assigneeName} · 校核：{task.checkerName ?? '—'} · 审查：{task.reviewerName ?? '—'}
                        </p>
                      </div>
                      <Button size="md" variant="ghost" onClick={() => setActiveTaskId(selected ? null : task.id)}>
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
                            <Button size="md" variant="ghost" onClick={() => void fileCtrl.previewItem?.(toAttachmentItem(att))}>
                              <Eye size={12} /> 预览
                            </Button>
                            <Button size="md" variant="ghost" onClick={() => void fileCtrl.revealItem?.(toAttachmentItem(att))}>
                              <FolderOpen size={12} /> 定位
                            </Button>
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {selected && (task.state === '设计中' || task.state === '整改中') ? (
                      <div className="space-y-2.5 rounded-xl border border-border/80 bg-muted/25 p-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <Button size="md" variant="outline" disabled={busy} onClick={() => void pickOrUploadFile('task', 'pick')}>
                            <FolderOpen size={13} /> 从文件中心选图（锁定提资版）
                          </Button>
                          <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1 text-caption font-medium hover:bg-accent">
                            <Upload size={13} /> 上传本地成果至项目空间
                            <input
                              type="file"
                              className="sr-only"
                              onChange={(e) => {
                                const f = e.target.files?.[0]
                                if (f) void pickOrUploadFile('task', 'upload', f)
                                e.target.value = ''
                              }}
                            />
                          </label>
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
                        <Button size="md" disabled={busy || submitFiles.length === 0} onClick={() => void handleSubmitReview(task.id)}>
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
                            size="md"
                            disabled={busy}
                            onClick={() => void handleReviewDecision(task.id, task.state === '校核中' ? 'check' : 'review', 'pass')}
                          >
                            <Check size={13} />
                            {task.state === '校核中' ? '校核通过 → 送审查' : '审查通过 → 办结任务'}
                          </Button>
                          <Button
                            size="md"
                            variant="outline"
                            disabled={busy}
                            onClick={() => void handleReviewDecision(task.id, task.state === '校核中' ? 'check' : 'review', 'reject')}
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
          </TabsContent>

          <HostedCollabHandoffDeliveryTabs
            snapshot={snapshot}
            busy={busy}
            setBusy={setBusy}
            handoffFiles={handoffFiles}
            setHandoffFiles={setHandoffFiles}
            onPickOrUploadHandoff={(mode, file) => pickOrUploadFile('handoff', mode, file)}
            onOpenGroupMessage={handleEnsureAndOpenGroup}
            onReload={loadWorkflow}
          />
        </Tabs>
      </PageCanvas>
    </AppPage>
  )
}
