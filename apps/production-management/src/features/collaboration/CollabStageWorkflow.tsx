import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import {
  AppPage,
  Button,
  PageHeader,
  Panel,
  ScrollableTabsContent,
  Tabs,
  TabsList,
  TabsTrigger,
  ToneBadge,
  notify,
} from '@swhi/system-ui'
import { BackLink, Empty, Loading, PanelBody } from '@swhi/system-ui/patterns'
import { FolderOpen, MessageSquare, RefreshCw } from '@swhi/system-ui/icons'
import {
  ensureProjectWorkspace,
  fetchStageWorkflow,
  openSystemApp,
  type CollabWorkflowAttachment,
  type StageWorkflowSnapshot,
} from '@/integration/collab-workflow-api'
import { usePmFileAttachmentController } from '@/integration/pm-files-controller'
import { CollabDeliveriesSection, CollabHandoffsSection } from './CollabHandoffDeliverySections'
import { CollabStageTasksSection } from './CollabStageTasksSection'

export function CollabStageWorkflow({
  defaultTab,
}: {
  defaultTab?: 'tasks' | 'handoffs' | 'deliveries'
}) {
  const { projectId = '', stageId = '' } = useParams()
  const [searchParams] = useSearchParams()
  const initialTab =
    defaultTab ??
    (searchParams.get('handoff') ? 'handoffs' : searchParams.get('tab') === 'delivery' ? 'deliveries' : 'tasks')

  const [tab, setTab] = useState<'tasks' | 'handoffs' | 'deliveries'>(initialTab)
  const [snapshot, setSnapshot] = useState<StageWorkflowSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const initialTaskParam = searchParams.get('task')
  const [activeTaskId, setActiveTaskId] = useState<string | null>(initialTaskParam)
  const autoSelectedKeyRef = useRef<string | null>(initialTaskParam ? `${projectId}:${stageId}` : null)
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
    if (!projectId || !stageId) return
    setLoading(true)
    setError(null)
    try {
      const data = await fetchStageWorkflow(projectId, stageId)
      setSnapshot(data)
      const scopeKey = `${projectId}:${stageId}`
      if (autoSelectedKeyRef.current !== scopeKey) {
        autoSelectedKeyRef.current = scopeKey
        if (data.tasks[0]) {
          setActiveTaskId((current) => current ?? data.tasks[0]!.id)
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载项目协同流程失败')
    } finally {
      setLoading(false)
    }
  }, [projectId, stageId])

  useEffect(() => {
    void loadWorkflow()
  }, [loadWorkflow])

  const pickOrUploadFile = async (target: 'task' | 'handoff', mode: 'pick' | 'upload', localFile?: File) => {
    if (!snapshot) return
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

  if (loading && !snapshot) {
    return (
      <AppPage layout="viewport">
        <Loading />
      </AppPage>
    )
  }

  if (error || !snapshot) {
    return (
      <AppPage layout="viewport">
        <Empty
          fill
          variant="empty"
          title="无法加载项目协同工作台"
          detail={error ?? '项目或阶段不存在'}
          action={
            <Button size="sm" variant="outline" onClick={() => void loadWorkflow()}>
              重试
            </Button>
          }
        />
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
      <div className="shrink-0 space-y-2">
        <BackLink to="/collab" label="返回协同项目列表" />
        <PageHeader
          title={`${snapshot.project.name} · ${snapshot.stage.name}`}
          description={`${snapshot.project.code} · 设总 ${snapshot.project.leadName} · 阶段周期 ${snapshot.stage.startDate} ~ ${snapshot.stage.endDate}`}
          actions={
            <>
              <Button variant="outline" disabled={busy} onClick={() => void handleEnsureAndOpenGroup()}>
                <MessageSquare size={14} />
                进入项目协同群
              </Button>
              <Button variant="outline" onClick={() => void openSystemApp('files.workspace', '/location/space.project')}>
                <FolderOpen size={14} />
                打开项目文件空间
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => void loadWorkflow()}>
                <RefreshCw size={14} />
                刷新
              </Button>
            </>
          }
        />
      </div>

      <Panel className="shrink-0">
        <PanelBody className="flex flex-wrap items-center justify-between gap-2 py-2.5">
          {steps.map((step) => (
            <div key={step.label} className="flex items-center gap-1.5 text-caption">
              <ToneBadge tone={step.done ? 'success' : 'neutral'}>{step.done ? '已完成' : '待推进'}</ToneBadge>
              <span className="font-medium text-foreground">{step.label}</span>
            </div>
          ))}
        </PanelBody>
      </Panel>

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)} className="flex min-h-0 flex-1 flex-col gap-3">
        <TabsList>
          <TabsTrigger value="tasks">设计任务与三审校审 ({snapshot.tasks.length})</TabsTrigger>
          <TabsTrigger value="handoffs">跨专业提资与群协同 ({snapshot.handoffs.length})</TabsTrigger>
          <TabsTrigger value="deliveries">成果交付与归档 ({snapshot.deliveries.length})</TabsTrigger>
        </TabsList>

        <ScrollableTabsContent value="tasks" className="m-0 min-h-0 flex-1" contentClassName="pb-4">
          <CollabStageTasksSection
            snapshot={snapshot}
            busy={busy}
            setBusy={setBusy}
            activeTaskId={activeTaskId}
            setActiveTaskId={handleSelectTask}
            submitFiles={submitFiles}
            setSubmitFiles={setSubmitFiles}
            onPickOrUploadTaskFile={(mode, file) => pickOrUploadFile('task', mode, file)}
            fileCtrl={fileCtrl}
            onReload={loadWorkflow}
          />
        </ScrollableTabsContent>

        <ScrollableTabsContent value="handoffs" className="m-0 min-h-0 flex-1" contentClassName="pb-4">
          <CollabHandoffsSection
            snapshot={snapshot}
            busy={busy}
            setBusy={setBusy}
            handoffFiles={handoffFiles}
            setHandoffFiles={setHandoffFiles}
            onPickOrUploadHandoff={(mode, file) => pickOrUploadFile('handoff', mode, file)}
            onOpenGroupMessage={handleEnsureAndOpenGroup}
            onReload={loadWorkflow}
          />
        </ScrollableTabsContent>

        <ScrollableTabsContent value="deliveries" className="m-0 min-h-0 flex-1" contentClassName="pb-4">
          <CollabDeliveriesSection
            snapshot={snapshot}
            busy={busy}
            setBusy={setBusy}
            onOpenGroupMessage={handleEnsureAndOpenGroup}
            onReload={loadWorkflow}
          />
        </ScrollableTabsContent>
      </Tabs>
    </AppPage>
  )
}
