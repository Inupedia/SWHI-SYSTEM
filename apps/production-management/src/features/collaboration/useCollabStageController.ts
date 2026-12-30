import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { notify } from '@swhi/system-ui'
import { usePmDataMode } from '@/adapters/data-mode'
import {
  createStageDelivery,
  createStageHandoff,
  createStageTask,
  decideStageHandoff,
  decideTaskReview,
  ensureProjectWorkspace,
  fetchStageWorkflow,
  openSystemApp,
  submitTaskForReview,
  type CollabWorkflowAttachment,
  type StageWorkflowSnapshot,
} from '@/integration/collab-workflow-api'
import { usePmFileAttachmentController } from '@/integration/pm-files-controller'
import { useCloseoutAdmin } from '@/stores/closeout-admin'
import { useProduction } from '@/stores/production'
import { useWorkflow } from '@/stores/workflow'
import {
  applyPreviewCreateDelivery,
  applyPreviewCreateHandoff,
  applyPreviewCreateTask,
  applyPreviewDecideHandoff,
  applyPreviewReviewDecision,
  applyPreviewSubmitReview,
  buildPreviewCollabSnapshot,
  EMPTY_PREVIEW_OVERLAY,
  type PreviewCollabOverlay,
} from './collab-preview-adapter'

export function useCollabStageController(defaultTab?: 'tasks' | 'handoffs' | 'deliveries') {
  const { projectId = '', stageId = '' } = useParams()
  const [searchParams] = useSearchParams()
  const { isEnterpriseHost } = usePmDataMode()

  const productionData = useProduction((s) => s.data)
  const actorId = useProduction((s) => s.actorId)
  const workflowData = useWorkflow((s) => s.data)
  const closeoutData = useCloseoutAdmin((s) => s.data)

  const initialTab =
    defaultTab ??
    (searchParams.get('handoff')
      ? 'handoffs'
      : searchParams.get('tab') === 'delivery'
        ? 'deliveries'
        : 'tasks')

  const [tab, setTab] = useState<'tasks' | 'handoffs' | 'deliveries'>(initialTab)
  const [serverSnapshot, setServerSnapshot] = useState<StageWorkflowSnapshot | null>(null)
  const [previewOverlay, setPreviewOverlay] = useState<PreviewCollabOverlay>(EMPTY_PREVIEW_OVERLAY)
  const [loading, setLoading] = useState(isEnterpriseHost)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const [search, setSearch] = useState('')
  const [taskStateFilter, setTaskStateFilter] = useState<'all' | 'review' | 'design' | 'done'>('all')
  const [handoffFilter, setHandoffFilter] = useState<'all' | 'sent' | 'accepted'>('all')

  const [createTaskOpen, setCreateTaskOpen] = useState(false)
  const [createHandoffOpen, setCreateHandoffOpen] = useState(false)
  const [createDeliveryOpen, setCreateDeliveryOpen] = useState(false)

  const initialTaskParam = searchParams.get('task')
  const [activeTaskId, setActiveTaskId] = useState<string | null>(initialTaskParam)
  const autoSelectedKeyRef = useRef<string | null>(
    initialTaskParam ? `${projectId}:${stageId}` : null,
  )
  const [submitFiles, setSubmitFiles] = useState<CollabWorkflowAttachment[]>([])
  const [handoffFiles, setHandoffFiles] = useState<CollabWorkflowAttachment[]>([])

  const handleSelectTask = useCallback(
    (nextTaskId: string | null) => {
      autoSelectedKeyRef.current = `${projectId}:${stageId}`
      setActiveTaskId(nextTaskId)
      setSubmitFiles([])
    },
    [projectId, stageId],
  )

  const fileCtrl = usePmFileAttachmentController({
    businessType: 'pm.collab.workflow',
    businessId: projectId || undefined,
    syncEnterpriseOss: false,
  })

  const loadWorkflow = useCallback(async () => {
    if (!isEnterpriseHost) {
      setLoading(false)
      setError(null)
      return
    }
    if (!projectId || !stageId) return
    setLoading(true)
    setError(null)
    try {
      const data = await fetchStageWorkflow(projectId, stageId)
      setServerSnapshot(data)
      const scopeKey = `${projectId}:${stageId}`
      if (autoSelectedKeyRef.current !== scopeKey) {
        autoSelectedKeyRef.current = scopeKey
        if (data.tasks[0]) setActiveTaskId((current) => current ?? data.tasks[0]!.id)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载项目协同流程失败')
    } finally {
      setLoading(false)
    }
  }, [isEnterpriseHost, projectId, stageId])

  useEffect(() => {
    void loadWorkflow()
  }, [loadWorkflow])

  const previewSnapshot = useMemo(
    () =>
      isEnterpriseHost
        ? null
        : buildPreviewCollabSnapshot(
            projectId,
            stageId,
            productionData,
            workflowData,
            closeoutData,
            previewOverlay,
          ),
    [closeoutData, isEnterpriseHost, previewOverlay, productionData, projectId, stageId, workflowData],
  )

  const snapshot = isEnterpriseHost ? serverSnapshot : previewSnapshot

  useEffect(() => {
    if (!snapshot) return
    const scopeKey = `${projectId}:${stageId}`
    if (autoSelectedKeyRef.current !== scopeKey) {
      autoSelectedKeyRef.current = scopeKey
      if (snapshot.tasks[0]) setActiveTaskId((current) => current ?? snapshot.tasks[0]!.id)
    }
  }, [projectId, snapshot, stageId])

  const currentActorName = useMemo(
    () => productionData?.people.find((p) => p.id === actorId)?.name ?? '当前经办人',
    [actorId, productionData?.people],
  )

  const pickOrUploadFile = async (
    target: 'task' | 'handoff',
    mode: 'pick' | 'upload',
    localFile?: File,
  ) => {
    if (!snapshot) return
    if (!isEnterpriseHost && localFile) {
      const added: CollabWorkflowAttachment = {
        name: localFile.name,
        ref: { v: 1, resourceId: `local-${Date.now()}` },
      }
      if (target === 'task') setSubmitFiles((prev) => [...prev, added])
      else setHandoffFiles((prev) => [...prev, added])
      notify.success(`已添加成果附件：${localFile.name}`)
      return
    }
    setBusy(true)
    try {
      const added: CollabWorkflowAttachment[] = []
      const category = target === 'handoff' ? 'submission' : 'design'
      if (mode === 'pick') {
        const items =
          (await fileCtrl.pickFromFiles?.({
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
    if (!isEnterpriseHost) {
      notify.info('请在桌面宿主环境中打开以联动即时通讯项目群')
      return
    }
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

  const handleCreateTask = async (input: {
    title: string
    discipline: string
    assigneeName?: string
    checkerName?: string
    reviewerName?: string
    description?: string
  }): Promise<boolean> => {
    if (!snapshot) return false
    if (!isEnterpriseHost) {
      const createdId = `preview-collab-task-${Date.now()}`
      setPreviewOverlay((prev) =>
        applyPreviewCreateTask(prev, {
          id: createdId,
          projectId,
          stageId,
          dueDate: snapshot.stage.endDate,
          actorName: currentActorName,
          input,
        }),
      )
      handleSelectTask(createdId)
      notify.success('设计任务已派发')
      return true
    }
    setBusy(true)
    try {
      const res = await createStageTask(snapshot.project.id, snapshot.stage.id, input)
      handleSelectTask(res.id)
      notify.success('设计任务已派发并推送卡片至项目群')
      await loadWorkflow()
      return true
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '派发任务失败')
      return false
    } finally {
      setBusy(false)
    }
  }

  const handleSubmitTaskReview = async (taskId: string, comment: string) => {
    if (submitFiles.length === 0) {
      notify.warning('请先选取或上传至少 1 份成果文件')
      return
    }
    if (!isEnterpriseHost) {
      const target = snapshot?.tasks.find((t) => t.id === taskId)
      setPreviewOverlay((prev) =>
        applyPreviewSubmitReview(prev, {
          taskId,
          target,
          actorId,
          actorName: currentActorName,
          comment,
          files: submitFiles,
        }),
      )
      setSubmitFiles([])
      notify.success('成果已锁定版本并提交校核')
      return
    }
    setBusy(true)
    try {
      await submitTaskForReview(taskId, { comment, attachments: submitFiles })
      setSubmitFiles([])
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
    comment: string,
  ) => {
    if (!isEnterpriseHost) {
      const target = snapshot?.tasks.find((t) => t.id === taskId)
      let label = ''
      setPreviewOverlay((prev) => {
        const res = applyPreviewReviewDecision(prev, {
          taskId,
          target,
          stage,
          decision,
          actorId,
          actorName: currentActorName,
          comment,
        })
        label = res.nextState
        return res.next
      })
      notify.success(`校审已提交：当前状态「${label}」`)
      return
    }
    setBusy(true)
    try {
      const res = await decideTaskReview(taskId, { stage, decision, comment })
      notify.success(`校审已提交：当前状态「${res.state}」`)
      await loadWorkflow()
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '校审办理失败')
    } finally {
      setBusy(false)
    }
  }

  const handleCreateHandoff = async (input: {
    title: string
    fromDiscipline: string
    toDiscipline: string
    receiverName: string
    description: string
  }): Promise<boolean> => {
    if (!snapshot) return false
    if (!isEnterpriseHost) {
      setPreviewOverlay((prev) =>
        applyPreviewCreateHandoff(prev, {
          projectId,
          stageId,
          senderName: currentActorName,
          attachments: handoffFiles,
          input,
        }),
      )
      setHandoffFiles([])
      setTab('handoffs')
      notify.success('跨专业提资单已发出')
      return true
    }
    setBusy(true)
    try {
      await createStageHandoff(snapshot.project.id, snapshot.stage.id, {
        ...input,
        attachments: handoffFiles,
      })
      setHandoffFiles([])
      setTab('handoffs')
      notify.success('跨专业提资单已发出并推送动态卡片至项目协同群')
      await loadWorkflow()
      return true
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '发起提资失败')
      return false
    } finally {
      setBusy(false)
    }
  }

  const handleDecideHandoff = async (
    handoffId: string,
    decision: 'accepted' | 'rejected',
    note: string,
  ) => {
    if (!isEnterpriseHost) {
      setPreviewOverlay((prev) =>
        applyPreviewDecideHandoff(prev, { handoffId, decision, note, actorName: currentActorName }),
      )
      notify.success(decision === 'accepted' ? '已确认接收提资' : '已退回提资单')
      return
    }
    setBusy(true)
    try {
      await decideStageHandoff(handoffId, { decision, note })
      notify.success(decision === 'accepted' ? '已确认接收提资，项目群卡片已同步更新' : '已退回提资单')
      await loadWorkflow()
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '提资签收失败')
    } finally {
      setBusy(false)
    }
  }

  const handleCreateDelivery = async (input: { title: string; summary: string }): Promise<boolean> => {
    if (!snapshot) return false
    const completed = snapshot.tasks.filter((t) => t.state === '已完成')
    if (!isEnterpriseHost) {
      setPreviewOverlay((prev) =>
        applyPreviewCreateDelivery(prev, {
          projectId,
          stageId,
          actorName: currentActorName,
          completedTasks: completed,
          input,
        }),
      )
      setTab('deliveries')
      notify.success('正式成果归档批次已建立')
      return true
    }
    setBusy(true)
    try {
      const res = await createStageDelivery(snapshot.project.id, snapshot.stage.id, {
        title: input.title,
        summary: input.summary,
        taskIds: completed.map((t) => t.id),
        attachments: [],
        archiveNow: true,
      })
      setTab('deliveries')
      notify.success(`交付归档完成（共 ${res.fileCount} 份正式成果），已通知项目协同群`)
      await loadWorkflow()
      return true
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '归档提交失败')
      return false
    } finally {
      setBusy(false)
    }
  }

  return {
    isEnterpriseHost,
    tab,
    setTab,
    snapshot,
    loading,
    error,
    busy,
    search,
    setSearch,
    taskStateFilter,
    setTaskStateFilter,
    handoffFilter,
    setHandoffFilter,
    createTaskOpen,
    setCreateTaskOpen,
    createHandoffOpen,
    setCreateHandoffOpen,
    createDeliveryOpen,
    setCreateDeliveryOpen,
    activeTaskId,
    handleSelectTask,
    submitFiles,
    setSubmitFiles,
    handoffFiles,
    setHandoffFiles,
    fileCtrl,
    loadWorkflow,
    pickOrUploadFile,
    handleEnsureAndOpenGroup,
    handleCreateTask,
    handleSubmitTaskReview,
    handleReviewDecision,
    handleCreateHandoff,
    handleDecideHandoff,
    handleCreateDelivery,
  }
}
