import { Link } from 'react-router-dom'
import { ArrowRight, FileText, Flag, Pencil, Plus } from '@swhi/system-ui/icons'
import {
  AppPage,
  Button,
  FeedbackModal,
  PageHeader,
  PageToolbar,
  Panel,
  ScrollableTabsContent,
  Tabs,
  TabsList,
  TabsTrigger,
  ToneBadge,
} from '@swhi/system-ui'
import {
  BackLink,
  Empty,
  KeyValue,
  SectionHeading,
  Status,
  TaskProgress,
} from '@swhi/system-ui/patterns'
import { NumberTicker } from '@swhi/system-ui/magicui/number-ticker'
import { dateText, taskPath } from '@/app/utils'
import { ProjectBasicsSection } from './project-space/ProjectBasicsSection'
import { ProjectSecondaryTabs } from './project-space/ProjectSecondaryTabs'
import { ProjectStageEditorDialog } from './project-space/ProjectStageEditorDialog'
import { useProjectOverviewState, type OverviewView } from './project-space/useProjectOverviewState'

function InvalidContext({ forbidden = false }: { forbidden?: boolean }) {
  return (
    <AppPage layout="viewport">
      <Empty
        fill
        variant={forbidden ? 'locked' : 'empty'}
        title={forbidden ? '没有该项目的访问权限' : '记录不存在或不属于当前项目阶段'}
        detail={
          forbidden
            ? '当前账号无法查看该项目，请联系项目授权负责人。'
            : '请从项目列表重新选择项目及阶段。'
        }
        action={
          <Button asChild variant="outline" size="sm">
            <Link to="/projects">返回全部项目</Link>
          </Button>
        }
      />
    </AppPage>
  )
}

export function ProjectOverview() {
  const vm = useProjectOverviewState()

  if (!vm.valid || !vm.data || !vm.project || !vm.stage || !vm.summary) {
    return <InvalidContext />
  }
  if (vm.forbidden) return <InvalidContext forbidden />

  const { data, project, stage, summary } = vm

  return (
    <AppPage layout="viewport">
      <div className="shrink-0 space-y-2">
        {vm.from.startsWith('/workbench') && <BackLink to={vm.from} label="返回工作台" />}
        <PageHeader
          title={project.name}
          transitionName={`project-title-${project.id}-${vm.projectTitleView}`}
          meta={
            <>
              <Status value={project.status} />
              <ToneBadge tone="neutral">{stage.name}</ToneBadge>
              {stage.status !== project.status && <Status value={stage.status} />}
            </>
          }
          description={`${project.type} · ${project.code} · ${project.basin || project.region} · ${vm.publishedPlan ? `批准基线 ${vm.publishedPlan.versionNo}` : '尚未发布批准基线'}`}
          actions={
            vm.canEditProject ? (
              <>
                <Button
                  variant="outline"
                  type="button"
                  aria-label="修改当前建设阶段名称"
                  onClick={(event) => {
                    vm.stageDialogReturnFocusRef.current = event.currentTarget
                    vm.setRenameValue(stage.name)
                    vm.setStageEditor('rename')
                    vm.setActionError('')
                  }}
                >
                  <Pencil size={14} />
                  重命名阶段
                </Button>
                <Button
                  variant="outline"
                  type="button"
                  onClick={(event) => {
                    vm.stageDialogReturnFocusRef.current = event.currentTarget
                    vm.setStageForm({ name: '', plannedStart: '', plannedEnd: '' })
                    vm.setStageEditor('add')
                    vm.setActionError('')
                  }}
                >
                  <Plus size={15} />
                  新增阶段
                </Button>
              </>
            ) : undefined
          }
        />
      </div>

      <Tabs
        value={vm.overviewView}
        onValueChange={(value) => vm.chooseOverviewView(value as OverviewView)}
        className="flex min-h-0 flex-1 flex-col gap-3"
      >
        <PageToolbar
          variant="standalone"
          start={
            <TabsList aria-label="项目概况内容" className="max-w-full flex-wrap">
              {(
                [
                  ['overview', '阶段概览'],
                  ['basics', '基础属性'],
                  ['team', '参与团队'],
                  ['nodes', '关键节点'],
                  ['tasks', '阶段任务'],
                ] as const
              ).map(([value, label]) => (
                <TabsTrigger key={value} value={value}>
                  {label}
                </TabsTrigger>
              ))}
            </TabsList>
          }
        />

        <ScrollableTabsContent
          value="overview"
          aria-label="阶段概览"
          className="m-0 min-h-0 flex-1"
          contentClassName="space-y-4"
        >
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <section aria-labelledby="stage-progress-title" key={stage.id} className="min-w-0">
              <Panel className="h-full p-4 sm:p-5">
                <div id="stage-progress-title">
                  <SectionHeading title="阶段进展" icon={Flag} />
                </div>
                <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-supporting font-medium tracking-wide text-muted-foreground">
                      任务完成率
                    </p>
                    <p className="mt-1 flex items-baseline gap-1 leading-none text-foreground">
                      {summary.rate === null ? (
                        <span className="text-metric font-semibold tracking-[-0.02em]">无任务</span>
                      ) : (
                        <>
                          <NumberTicker
                            value={summary.rate}
                            className="text-metric font-semibold tracking-[-0.02em] text-foreground"
                          />
                          <span className="text-detail-title font-medium text-muted-foreground">
                            %
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                  <ToneBadge
                    tone={
                      summary.rate === null ? 'neutral' : summary.rate === 100 ? 'success' : 'info'
                    }
                  >
                    {summary.done} / {summary.total} 项已完成
                  </ToneBadge>
                </div>
                <TaskProgress
                  className="mt-3"
                  value={summary.rate}
                  header={false}
                  ariaLabel={
                    summary.rate === null ? '当前阶段没有任务' : `当前阶段任务完成 ${summary.rate}%`
                  }
                />
                <dl className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-3">
                  <KeyValue label="已完成 / 有效任务">
                    <span className="tabular">
                      {summary.done} / {summary.total}
                    </span>
                  </KeyValue>
                  <KeyValue label="已审批实际工时">
                    <span className="tabular">{stage.approvedHours.toLocaleString()}</span>{' '}
                    <small className="text-supporting text-muted-foreground">小时</small>
                  </KeyValue>
                  <KeyValue label="实际进度反馈">
                    <span className="tabular">
                      {vm.stageProgress ? `${vm.stageProgress.reportedProgress}%` : '未填报'}
                    </span>
                  </KeyValue>
                </dl>
                <p className="mt-4 text-supporting leading-relaxed text-muted-foreground">
                  {vm.stageProgress
                    ? `${vm.stageProgress.progressEvidence} · 基于 ${vm.planning?.versions.find((item) => item.id === vm.stageProgress!.baselineVersionId)?.versionNo ?? '历史基线'} 人工核对`
                    : '当前阶段尚未提交并核对实际进度报告。'}{' '}
                  任务完成率不等于工程实物进度。
                </p>
              </Panel>
            </section>

            <section aria-labelledby="overview-next-node-title" className="min-w-0">
              <Panel className="flex h-full flex-col p-4 sm:p-5">
                <div id="overview-next-node-title">
                  <SectionHeading title="下一个计划节点" />
                </div>
                {vm.nextMilestone ? (
                  <div className="mt-4 flex items-start gap-3 rounded-xl bg-surface-secondary p-3.5">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
                      <Flag size={17} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <strong className="block text-control font-semibold text-foreground">
                        {vm.nextMilestone.title}
                      </strong>
                      <span className="mt-0.5 block text-supporting tabular text-muted-foreground">
                        {dateText(vm.nextMilestone.date)} · 待完成
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="mt-4 text-control leading-relaxed text-muted-foreground">
                    {!vm.publishedPlan
                      ? '尚未发布批准计划'
                      : vm.milestones.length
                        ? '已发布计划的节点均已完成'
                        : '已发布计划暂无关键节点'}
                  </p>
                )}
              </Panel>
            </section>
          </div>

          <section aria-labelledby="overview-upcoming-title">
            <Panel className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
                <div id="overview-upcoming-title">
                  <SectionHeading title="待完成任务" />
                </div>
              </div>
              {vm.upcomingTasks.length ? (
                <div className="divide-y divide-border">
                  {vm.upcomingTasks.map((task) => (
                    <Link
                      className="flex flex-wrap items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50"
                      key={task.id}
                      to={taskPath(project.id, stage.id, task.id)}
                      state={{ from: vm.location.pathname }}
                    >
                      <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-muted/60 text-muted-foreground">
                        <FileText size={16} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <strong className="block truncate text-control font-semibold text-foreground">
                          {task.title}
                        </strong>
                        <small className="mt-0.5 block truncate text-supporting text-muted-foreground">
                          {data.disciplines.find((discipline) => discipline.id === task.disciplineId)
                            ?.name ?? '专业待补充'}
                        </small>
                      </span>
                      <Status value={task.state} />
                      <time
                        className="w-16 text-right text-supporting tabular text-muted-foreground"
                        dateTime={task.deadline || undefined}
                      >
                        {task.deadline ? dateText(task.deadline) : '未设期限'}
                      </time>
                      <ArrowRight size={15} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="p-4">
                  <Empty
                    title={summary.total ? '当前阶段没有待完成任务' : '当前阶段尚无任务'}
                    detail={
                      summary.total
                        ? '当前阶段的待完成任务已全部办结。'
                        : '完成策划、分解和派工后，任务会在这里汇集。'
                    }
                    className="min-h-[200px]"
                  />
                </div>
              )}
            </Panel>
          </section>
        </ScrollableTabsContent>

        <ScrollableTabsContent value="basics" aria-label="基础属性" className="m-0 min-h-0 flex-1">
          <ProjectBasicsSection
            project={project}
            stage={stage}
            people={data.people}
            planRoot={vm.planRoot}
            canEditProject={vm.canEditProject}
            editingBasics={vm.editingBasics}
            setEditingBasics={vm.setEditingBasics}
            basicsForm={vm.basicsForm}
            setBasicsForm={vm.setBasicsForm}
            basicsFormRef={vm.basicsFormRef}
            enterpriseDicts={vm.enterpriseDicts}
            actionBusy={vm.actionBusy}
            onBeginEdit={vm.beginEditBasics}
            onSaveBasics={vm.saveBasics}
          />
        </ScrollableTabsContent>

        <ProjectSecondaryTabs
          project={project}
          stage={stage}
          people={vm.people}
          allPeople={data.people}
          members={vm.members}
          disciplines={data.disciplines}
          assignments={data.assignments}
          milestones={vm.milestones}
          tasks={summary.tasks}
          pathname={vm.location.pathname}
        />
      </Tabs>

      <ProjectStageEditorDialog
        stageEditor={vm.stageEditor}
        actionBusy={vm.actionBusy}
        stageForm={vm.stageForm}
        setStageForm={vm.setStageForm}
        renameValue={vm.renameValue}
        setRenameValue={vm.setRenameValue}
        onClose={vm.closeStageEditor}
        onSaveNewStage={vm.saveNewStage}
        onSaveStageName={vm.saveStageName}
      />

      <FeedbackModal
        open={Boolean(vm.actionError)}
        tone="error"
        title="保存失败"
        message={vm.actionError}
        onDismiss={() => vm.setActionError('')}
      />
    </AppPage>
  )
}
