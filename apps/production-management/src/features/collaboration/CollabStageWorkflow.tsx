import { Link } from 'react-router-dom'
import {
  AppPage,
  Button,
  PageHeader,
  PageToolbar,
  SearchInput,
  SegmentedControl,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  ToneBadge,
  cn,
} from '@swhi/system-ui'
import { BackLink, Empty, Loading, ProjectPhase } from '@swhi/system-ui/patterns'
import {
  Check,
  FolderOpen,
  MessageSquare,
  PackageCheck,
  Plus,
  RefreshCw,
} from '@swhi/system-ui/icons'
import { stagePath } from '@/app/utils'
import { openSystemApp } from '@/integration/collab-workflow-api'
import { CollabDeliveriesSection, CollabHandoffsSection } from './CollabHandoffDeliverySections'
import { CollabStageTasksSection } from './CollabStageTasksSection'
import {
  CreateCollabDeliveryDialog,
  CreateCollabHandoffDialog,
  CreateCollabTaskDialog,
} from './CollabWorkflowDialogs'
import { useCollabStageController } from './useCollabStageController'

export function CollabStageWorkflow({
  defaultTab,
}: {
  defaultTab?: 'tasks' | 'handoffs' | 'deliveries'
}) {
  const ctrl = useCollabStageController(defaultTab)
  const {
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
  } = ctrl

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
            <div className="flex items-center gap-2">
              <Button asChild size="sm" variant="outline">
                <Link to="/collab">返回协同设计流程</Link>
              </Button>
              {isEnterpriseHost ? (
                <Button size="sm" variant="outline" onClick={() => void loadWorkflow()}>
                  重试
                </Button>
              ) : null}
            </div>
          }
        />
      </AppPage>
    )
  }

  const completedTasks = snapshot.tasks.filter((t) => t.state === '已完成')
  const reviewingTasksCount = snapshot.tasks.filter(
    (t) => t.state === '校核中' || t.state === '审查中',
  ).length
  const acceptedHandoffs = snapshot.handoffs.filter((h) => h.status === 'accepted')
  const archivedDeliveries = snapshot.deliveries.filter((d) => d.status === 'archived')
  const hasWorkspace = Boolean(
    snapshot.project.conversationId || snapshot.project.fileSpaceRootId,
  )

  const pipelineSteps = [
    {
      index: 1,
      title: '立项建档',
      detail: snapshot.project.code,
      done: true,
      onClick: undefined,
    },
    {
      index: 2,
      title: '空间与协同群',
      detail: hasWorkspace ? '文件空间与群已就绪' : '点击初始化协同群',
      done: hasWorkspace,
      onClick: () => void handleEnsureAndOpenGroup(),
    },
    {
      index: 3,
      title: '派工设计',
      detail: snapshot.tasks.length > 0 ? `${snapshot.tasks.length} 项在册任务` : '待派发设计任务',
      done: snapshot.tasks.length > 0,
      onClick: () => setTab('tasks'),
    },
    {
      index: 4,
      title: '三审校审',
      detail: `${completedTasks.length}/${snapshot.tasks.length} 审查通过`,
      done: snapshot.tasks.length > 0 && completedTasks.length === snapshot.tasks.length,
      onClick: () => setTab('tasks'),
    },
    {
      index: 5,
      title: '跨专业提资',
      detail:
        snapshot.handoffs.length > 0
          ? `${acceptedHandoffs.length}/${snapshot.handoffs.length} 已签收`
          : '暂无提资往来',
      done: snapshot.handoffs.length > 0 && acceptedHandoffs.length === snapshot.handoffs.length,
      onClick: () => setTab('handoffs'),
    },
    {
      index: 6,
      title: '交付归档',
      detail:
        archivedDeliveries.length > 0
          ? `${archivedDeliveries.length} 批正式归档`
          : '待建立归档批次',
      done: archivedDeliveries.length > 0,
      onClick: () => setTab('deliveries'),
    },
  ]
  const frontierIndex = pipelineSteps.find((s) => !s.done)?.index ?? 6

  return (
    <AppPage layout="viewport">
      <PageHeader
        leading={<BackLink to="/collab" label="全部协同项目" />}
        title={snapshot.project.name}
        meta={
          <>
            <ProjectPhase name={snapshot.stage.name} current />
            <ToneBadge tone="neutral" className="font-mono tabular">
              {snapshot.project.code}
            </ToneBadge>
            <span className="text-supporting text-muted-foreground">
              设总 {snapshot.project.leadName} ·{' '}
              <span className="tabular">
                {snapshot.stage.startDate} — {snapshot.stage.endDate}
              </span>
            </span>
          </>
        }
        actions={
          <>
            {isEnterpriseHost ? (
              <>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => void handleEnsureAndOpenGroup()}
                >
                  <MessageSquare size={14} />
                  项目协同群
                </Button>
                <Button
                  variant="outline"
                  onClick={() => void openSystemApp('files.workspace', '/location/space.project')}
                >
                  <FolderOpen size={14} />
                  文件空间
                </Button>
                <Button variant="ghost" disabled={busy} onClick={() => void loadWorkflow()}>
                  <RefreshCw size={14} />
                  刷新
                </Button>
              </>
            ) : (
              <Button asChild variant="outline">
                <Link to={stagePath(snapshot.project.id, snapshot.stage.id)}>打开阶段管理空间</Link>
              </Button>
            )}
            {tab === 'tasks' ? (
              <Button onClick={() => setCreateTaskOpen(true)}>
                <Plus size={14} />
                派发设计任务
              </Button>
            ) : tab === 'handoffs' ? (
              <Button onClick={() => setCreateHandoffOpen(true)}>
                <Plus size={14} />
                发起跨专业提资
              </Button>
            ) : (
              <Button onClick={() => setCreateDeliveryOpen(true)}>
                <PackageCheck size={14} />
                新建交付归档
              </Button>
            )}
          </>
        }
      />

      <section
        aria-label="六步协同设计流程进度"
        className="grid shrink-0 grid-cols-2 divide-y divide-border/75 overflow-hidden rounded-lg border border-border/85 bg-card shadow-soft sm:grid-cols-3 sm:divide-x sm:divide-y-0 xl:grid-cols-6"
      >
        {pipelineSteps.map((step) => {
          const isFrontier = !step.done && step.index === frontierIndex
          const inner = (
            <>
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    'grid size-5 shrink-0 place-items-center rounded-full text-caption font-semibold tabular',
                    step.done
                      ? 'bg-success-soft text-success'
                      : isFrontier
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-surface-secondary text-muted-foreground',
                  )}
                >
                  {step.done ? <Check size={12} strokeWidth={2.5} /> : step.index}
                </span>
                <span
                  className={cn(
                    'truncate text-control font-semibold',
                    step.done || isFrontier ? 'text-foreground' : 'text-muted-foreground',
                  )}
                >
                  {step.title}
                </span>
              </div>
              <p className="mt-1 truncate pl-7 text-supporting tabular text-muted-foreground">
                {step.detail}
              </p>
            </>
          )
          return step.onClick ? (
            <button
              key={step.index}
              type="button"
              data-ui-surface="custom-trigger"
              onClick={step.onClick}
              className="px-3.5 py-2.5 text-left transition-colors hover:bg-surface-secondary/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              {inner}
            </button>
          ) : (
            <div key={step.index} className="px-3.5 py-2.5">
              {inner}
            </div>
          )
        })}
      </section>

      <Tabs
        value={tab}
        onValueChange={(v) => setTab(v as typeof tab)}
        className="flex min-h-0 flex-1 flex-col gap-3"
      >
        <PageToolbar
          variant="standalone"
          collapseBelow={880}
          aria-label="协同阶段筛选与操作"
          start={
            <TabsList aria-label="协同阶段模块">
              <TabsTrigger value="tasks" className="gap-1.5 px-3">
                设计任务与三审校审
                <span className="rounded-full bg-muted px-1.5 text-supporting font-medium tabular text-muted-foreground">
                  {snapshot.tasks.length}
                </span>
              </TabsTrigger>
              <TabsTrigger value="handoffs" className="gap-1.5 px-3">
                跨专业提资
                <span className="rounded-full bg-muted px-1.5 text-supporting font-medium tabular text-muted-foreground">
                  {snapshot.handoffs.length}
                </span>
              </TabsTrigger>
              <TabsTrigger value="deliveries" className="gap-1.5 px-3">
                成果交付与归档
                <span className="rounded-full bg-muted px-1.5 text-supporting font-medium tabular text-muted-foreground">
                  {snapshot.deliveries.length}
                </span>
              </TabsTrigger>
            </TabsList>
          }
          search={
            <SearchInput
              id="collab-stage-search"
              aria-label="搜索任务、提资或归档记录"
              placeholder="搜索标题、专业或责任人"
              value={search}
              onValueChange={setSearch}
            />
          }
          filters={({ isCompact }) =>
            !isCompact && tab === 'tasks' ? (
              <SegmentedControl
                ariaLabel="任务状态筛选"
                value={taskStateFilter}
                onValueChange={(v) => setTaskStateFilter(v as typeof taskStateFilter)}
                options={[
                  { value: 'all', label: '全部' },
                  { value: 'review', label: `待校审 ${reviewingTasksCount}` },
                  { value: 'design', label: '设计中' },
                  { value: 'done', label: '已完成' },
                ]}
              />
            ) : !isCompact && tab === 'handoffs' ? (
              <SegmentedControl
                ariaLabel="提资状态筛选"
                value={handoffFilter}
                onValueChange={(v) => setHandoffFilter(v as typeof handoffFilter)}
                options={[
                  { value: 'all', label: '全部' },
                  { value: 'sent', label: '待接收' },
                  { value: 'accepted', label: '已接收' },
                ]}
              />
            ) : null
          }
        />

        <TabsContent
          value="tasks"
          aria-label="设计任务与三审校审"
          tabIndex={0}
          className="m-0 min-h-0 flex-1 overflow-hidden focus-visible:outline-none"
        >
          <CollabStageTasksSection
            snapshot={snapshot}
            busy={busy}
            isEnterpriseHost={isEnterpriseHost}
            search={search}
            stateFilter={taskStateFilter}
            activeTaskId={activeTaskId}
            setActiveTaskId={handleSelectTask}
            submitFiles={submitFiles}
            setSubmitFiles={setSubmitFiles}
            onPickOrUploadTaskFile={(mode, file) => pickOrUploadFile('task', mode, file)}
            fileCtrl={fileCtrl}
            onOpenCreateTask={() => setCreateTaskOpen(true)}
            onSubmitReview={handleSubmitTaskReview}
            onDecideReview={handleReviewDecision}
          />
        </TabsContent>

        <TabsContent
          value="handoffs"
          aria-label="跨专业提资"
          tabIndex={0}
          className="m-0 min-h-0 flex-1 overflow-hidden focus-visible:outline-none"
        >
          <CollabHandoffsSection
            snapshot={snapshot}
            busy={busy}
            isEnterpriseHost={isEnterpriseHost}
            search={search}
            statusFilter={handoffFilter}
            onOpenCreateHandoff={() => setCreateHandoffOpen(true)}
            onDecideHandoff={handleDecideHandoff}
            onOpenGroupMessage={handleEnsureAndOpenGroup}
          />
        </TabsContent>

        <TabsContent
          value="deliveries"
          aria-label="成果交付与归档"
          tabIndex={0}
          className="m-0 min-h-0 flex-1 overflow-hidden focus-visible:outline-none"
        >
          <CollabDeliveriesSection
            snapshot={snapshot}
            isEnterpriseHost={isEnterpriseHost}
            search={search}
            onOpenCreateDelivery={() => setCreateDeliveryOpen(true)}
            onOpenGroupMessage={handleEnsureAndOpenGroup}
          />
        </TabsContent>
      </Tabs>

      <CreateCollabTaskDialog
        open={createTaskOpen}
        onOpenChange={setCreateTaskOpen}
        busy={busy}
        onSubmit={handleCreateTask}
      />
      <CreateCollabHandoffDialog
        open={createHandoffOpen}
        onOpenChange={setCreateHandoffOpen}
        busy={busy}
        isEnterpriseHost={isEnterpriseHost}
        handoffFiles={handoffFiles}
        setHandoffFiles={setHandoffFiles}
        onPickOrUpload={(mode, file) => pickOrUploadFile('handoff', mode, file)}
        onSubmit={handleCreateHandoff}
      />
      <CreateCollabDeliveryDialog
        open={createDeliveryOpen}
        onOpenChange={setCreateDeliveryOpen}
        busy={busy}
        stageName={snapshot.stage.name}
        completedTasks={completedTasks}
        onSubmit={handleCreateDelivery}
      />
    </AppPage>
  )
}
