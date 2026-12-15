import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowRight,
  FileText,
  Flag,
  MapPin,
  Pencil,
  Plus,
  Save,
  Shield,
  UserRound,
} from '@swhi/system-ui/icons'
import {
  Alert,
  AlertDescription,
  AppPage,
  Button,
  Checkbox,
  DatePicker,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  PageHeader,
  PageToolbar,
  Panel,
  ScrollableTabsContent,
  SelectControl,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsList,
  TabsTrigger,
  Textarea,
  ToneBadge,
  cn,
  notify,
} from '@swhi/system-ui'
import {
  BackLink,
  Empty,
  FormField,
  KeyValue,
  PageCanvas,
  PanelBody,
  RecordTableRow,
  SectionHeading,
  Status,
  TableViewport,
  TaskProgress,
} from '@swhi/system-ui/patterns'
import { usePlanning } from '@/stores/planning'
import { useProduction } from '@/stores/production'
import { useProgress } from '@/stores/progress'
import { dateText, isOverdue, overdueText, stagePath, taskPath, taskSummary } from '@/app/utils'
import { currentPublishedPlan, planMilestones, planVersionNodes } from '@/app/planning-utils'
import { getLatestStageProgress } from '@/services/progress'
import { canAccessProjectStage, canManageProject } from '@/services/production'
import type { NewStageInput, ProjectBasicsInput } from '@/services/projects'
import { NumberTicker } from '@swhi/system-ui/magicui/number-ticker'
import { Timeline, TimelineContent, TimelineDate, TimelineHeader, TimelineIndicator, TimelineItem, TimelineSeparator, TimelineTitle } from '@swhi/system-ui/reui/timeline'
import {
  CONSTRUCTION_NATURES,
  ENGINEERING_GRADES,
  ENGINEERING_SCALES,
  ENGINEERING_SUB_TYPES,
  ENGINEERING_TYPES,
} from '@/types/dictionaries'
import { EnterpriseAttachmentField } from '@/components/EnterpriseAttachmentField'
import { ENTERPRISE_DICT_TYPES, parseOssIdList } from '@/services/enterprise-archiving'
import { useEnterpriseArchiving } from '@/stores/enterprise-archiving'

type OverviewView = 'overview' | 'basics' | 'team' | 'nodes' | 'tasks'


function useContext() {
  const { projectId, stageId, taskId } = useParams()
  const data = useProduction((s) => s.data)!
  const project = data.projects.find((p) => p.id === projectId)
  const stage = data.stages.find((s) => s.id === stageId && s.projectId === projectId)
  const task = data.tasks.find((t) => t.id === taskId && t.stageId === stage?.id)
  return { data, project, stage, task, taskId }
}

function InvalidContext({ forbidden = false }: { forbidden?: boolean }) {
  return (
    <AppPage layout="viewport">
      <PageCanvas>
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
      </PageCanvas>
    </AppPage>
  )
}

export function ProjectOverview() {
  const { data, project, stage } = useContext()
  const actorId = useProduction((state) => state.actorId)
  const updateProjectBasics = useProduction((state) => state.updateProjectBasics)
  const addProjectStage = useProduction((state) => state.addProjectStage)
  const renameProjectStage = useProduction((state) => state.renameProjectStage)
  const planning = usePlanning((state) => state.data)
  const progressData = useProgress((state) => state.data)
  const enterpriseDicts = useEnterpriseArchiving((state) => state.dictionaries)
  const visit = useProduction((s) => s.visit)
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const [editingBasics, setEditingBasics] = useState(false)
  const requestedViewParam = searchParams.get('view')
  const overviewView: OverviewView = (['overview', 'basics', 'team', 'nodes', 'tasks'] as const).includes(
    requestedViewParam as OverviewView,
  )
    ? (requestedViewParam as OverviewView)
    : 'overview'
  function chooseOverviewView(next: OverviewView) {
    setSearchParams((current) => {
      const params = new URLSearchParams(current)
      if (next === 'overview') params.delete('view')
      else params.set('view', next)
      return params
    }, { replace: true })
  }
  const basicsFormRef = useRef<HTMLFormElement>(null)
  const [stageEditor, setStageEditor] = useState<'add' | 'rename' | null>(null)
  const [basicsForm, setBasicsForm] = useState<ProjectBasicsInput>({
    name: '', type: '', subTypes: [], engineeringGrade: '待确定', engineeringScale: '待确定', constructionNature: '新建',
    region: '', basin: '', location: '', customerContactName: '',
    customerContactPhone: '', projectScope: '', managementGoals: '', engineeringTraits: '',
  })
  const [stageForm, setStageForm] = useState<NewStageInput>({ name: '', plannedStart: '', plannedEnd: '' })
  const [renameValue, setRenameValue] = useState('')
  const [actionError, setActionError] = useState('')
  const [actionBusy, setActionBusy] = useState(false)
  const stageDialogReturnFocusRef = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (project?.accessible && stage) visit(project.id)
  }, [project, stage, visit])
  useEffect(() => {
    if (editingBasics) basicsFormRef.current?.querySelector<HTMLInputElement>('input')?.focus()
  }, [editingBasics])
  if (!project || !stage) return <InvalidContext />
  if (!canAccessProjectStage(project.id, stage.id, actorId)) return <InvalidContext forbidden />
  const summary = taskSummary(data, stage.id)
  const publishedPlan = currentPublishedPlan(planning, project.id, stage.id)
  const stageProgress = getLatestStageProgress(project.id, stage.id, progressData?.reports ?? [])
  const planRoot = planVersionNodes(planning, publishedPlan).find((node) => node.parentId === null)
  const milestones = planMilestones(planning, publishedPlan)
  const nextMilestone = milestones.find((milestone) => !milestone.done)
  const upcomingTasks = summary.tasks
    .filter((task) => task.state !== '已完成')
    .sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'))
    .slice(0, 3)
  const from =
    typeof location.state?.from === 'string' &&
    location.state.from.startsWith('/') &&
    !location.state.from.startsWith('//')
      ? location.state.from
      : '/projects'
  const members = data.assignments.filter((a) => summary.tasks.some((t) => t.id === a.taskId))
  const people = data.people.filter((p) => members.some((a) => a.personId === p.id))
  const canEditProject = canManageProject(project.id, actorId) && project.status !== '已关闭'
  const fact = (value: string | undefined) => value?.trim() || '待补充'
  const closeStageEditor = () => {
    setStageEditor(null)
    setActionError('')
    if (stageEditor === 'add') setStageForm({ name: '', plannedStart: '', plannedEnd: '' })
    window.requestAnimationFrame(() => stageDialogReturnFocusRef.current?.focus())
  }
  function beginEditBasics() {
    if (!project) return
    setBasicsForm({
      name: project.name,
      type: project.type,
      subTypes: project.subTypes ?? [],
      engineeringGrade: project.engineeringGrade ?? '待确定',
      engineeringScale: project.engineeringScale ?? '待确定',
      constructionNature: project.constructionNature ?? '新建',
      region: project.region,
      basin: project.basin,
      location: project.location ?? '',
      customerContactName: project.customerContactName ?? '',
      customerContactPhone: project.customerContactPhone ?? '',
      projectScope: project.projectScope ?? '',
      managementGoals: project.managementGoals ?? '',
      engineeringTraits: project.engineeringTraits ?? '',
    })
    setActionError('')
    setEditingBasics(true)
  }
  async function saveBasics(event: FormEvent) {
    event.preventDefault()
    if (!project) return
    setActionBusy(true)
    setActionError('')
    try {
      await updateProjectBasics(project.id, basicsForm)
      setEditingBasics(false)
      notify.success('项目基础属性已保存')
    } catch (error) {
      setActionError(error instanceof Error ? error.message : '保存失败，请核对字段后重试。')
    } finally {
      setActionBusy(false)
    }
  }
  async function saveNewStage(event: FormEvent) {
    event.preventDefault()
    if (!project) return
    setActionBusy(true)
    setActionError('')
    try {
      const nextStage = await addProjectStage(project.id, stageForm)
      closeStageEditor()
      setStageForm({ name: '', plannedStart: '', plannedEnd: '' })
      notify.success(`已创建阶段「${nextStage.name}」`)
      navigate(stagePath(project.id, nextStage.id), { state: { from } })
    } catch (error) {
      setActionError(error instanceof Error ? error.message : '新增阶段失败，请检查信息后重试。')
    } finally {
      setActionBusy(false)
    }
  }
  const returnView = new URLSearchParams(from.split('?')[1]?.split('#')[0]).get('view')
  const projectTitleView = returnView === 'cards' || returnView === 'table' ? returnView : 'list'

  async function saveStageName(event: FormEvent) {
    event.preventDefault()
    if (!project || !stage) return
    setActionBusy(true)
    setActionError('')
    try {
      await renameProjectStage(project.id, stage.id, renameValue)
      closeStageEditor()
      notify.success('阶段名称已更新')
    } catch (error) {
      setActionError(error instanceof Error ? error.message : '阶段名称更新失败，请重试。')
    } finally {
      setActionBusy(false)
    }
  }
  return (
    <AppPage layout="viewport">
      <div className="shrink-0 space-y-2">
        {from.startsWith('/workbench') && <BackLink to={from} label="返回工作台" />}
        <PageHeader
          title={project.name}
          transitionName={`project-title-${project.id}-${projectTitleView}`}
          meta={
            <>
              <Status value={project.status} />
              <ToneBadge tone="neutral">{stage.name}</ToneBadge>
              {stage.status !== project.status && <Status value={stage.status} />}
            </>
          }
          description={`${project.type} · ${project.code} · ${project.basin} · ${publishedPlan ? `批准计划\u00A0${publishedPlan.versionNo}`.split('').join('\u2060') : '尚未发布批准基线'}`}
          actions={
            canEditProject ? (
              <Button
                variant="outline"
                type="button"
                onClick={(event) => {
                  stageDialogReturnFocusRef.current = event.currentTarget
                  setStageForm({ name: '', plannedStart: '', plannedEnd: '' })
                  setStageEditor('add')
                  setActionError('')
                }}
              >
                <Plus size={15} />
                新增阶段
              </Button>
            ) : undefined
          }
        />
      </div>

      <Tabs
        value={overviewView}
        onValueChange={(value) => chooseOverviewView(value as OverviewView)}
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
          end={
            canEditProject ? (
              <Button
                variant="outline"
                className="gap-1.5 text-muted-foreground"
                type="button"
                aria-label="修改当前建设阶段名称"
                onClick={(event) => {
                  stageDialogReturnFocusRef.current = event.currentTarget
                  setRenameValue(stage.name)
                  setStageEditor('rename')
                  setActionError('')
                }}
              >
                <Pencil size={14} />
                重命名阶段
              </Button>
            ) : undefined
          }
        />

        <ScrollableTabsContent value="overview" aria-label="阶段概览" className="m-0 min-h-0 flex-1" contentClassName="space-y-4">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <section aria-labelledby="stage-progress-title" key={stage.id} className="min-w-0">
              <Panel className="h-full p-4 sm:p-5">
                <div id="stage-progress-title">
                  <SectionHeading title="阶段进展" icon={Flag} />
                </div>
                <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-supporting font-medium tracking-wide text-muted-foreground">任务完成率</p>
                    <p className="mt-1 flex items-baseline gap-1 leading-none text-foreground">
                      {summary.rate === null ? (
                        <span className="text-metric font-semibold tracking-[-0.02em]">无任务</span>
                      ) : (
                        <>
                          <NumberTicker
                            value={summary.rate}
                            className="text-metric font-semibold tracking-[-0.02em] text-foreground"
                          />
                          <span className="text-detail-title font-medium text-muted-foreground">%</span>
                        </>
                      )}
                    </p>
                  </div>
                  <ToneBadge tone={summary.rate === null ? 'neutral' : summary.rate === 100 ? 'success' : 'info'}>
                    {summary.done} / {summary.total} 项已完成
                  </ToneBadge>
                </div>
                <TaskProgress
                  className="mt-3"
                  value={summary.rate}
                  header={false}
                  ariaLabel={summary.rate === null ? '当前阶段没有任务' : `当前阶段任务完成 ${summary.rate}%`}
                />
                <dl className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-3">
                  <KeyValue label="已完成 / 有效任务">
                    <span className="tabular">{summary.done} / {summary.total}</span>
                  </KeyValue>
                  <KeyValue label="已审批实际工时">
                    <span className="tabular">{stage.approvedHours.toLocaleString()}</span>{' '}
                    <small className="text-supporting text-muted-foreground">小时</small>
                  </KeyValue>
                  <KeyValue label="实际进度反馈">
                    <span className="tabular">{stageProgress ? `${stageProgress.reportedProgress}%` : '未填报'}</span>
                  </KeyValue>
                </dl>
                <p className="mt-4 text-supporting leading-relaxed text-muted-foreground">
                  {stageProgress
                    ? `${stageProgress.progressEvidence} · 基于 ${planning?.versions.find((item) => item.id === stageProgress.baselineVersionId)?.versionNo ?? '历史基线'} 人工核对`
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
                {nextMilestone ? (
                  <div className="mt-4 flex items-start gap-3 rounded-xl bg-surface-secondary p-3.5">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
                      <Flag size={17} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <strong className="block text-control font-semibold text-foreground">{nextMilestone.title}</strong>
                      <span className="mt-0.5 block text-supporting tabular text-muted-foreground">
                        {dateText(nextMilestone.date)} · 待完成
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="mt-4 text-control leading-relaxed text-muted-foreground">
                    {!publishedPlan ? '尚未发布批准计划' : milestones.length ? '已发布计划的节点均已完成' : '已发布计划暂无关键节点'}
                  </p>
                )}
              </Panel>
            </section>
          </div>

          <section aria-labelledby="overview-upcoming-title">
            <Panel className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
                <div id="overview-upcoming-title">
                  <SectionHeading title="阶段任务" />
                </div>
              </div>
              {upcomingTasks.length ? (
                <div className="divide-y divide-border">
                  {upcomingTasks.map((task) => (
                    <Link
                      className="flex flex-wrap items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50"
                      key={task.id}
                      to={taskPath(project.id, stage.id, task.id)}
                      state={{ from: location.pathname }}
                    >
                      <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-muted/60 text-muted-foreground">
                        <FileText size={16} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <strong className="block truncate text-control font-semibold text-foreground">{task.title}</strong>
                        <small className="mt-0.5 block truncate text-supporting text-muted-foreground">
                          {data.disciplines.find((discipline) => discipline.id === task.disciplineId)?.name ?? '专业待补充'}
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
          <Panel className="p-4 sm:p-5">
            <SectionHeading
              title="项目概况"
              actions={
                canEditProject ? (
                  <Button variant="outline" size="sm" type="button" onClick={beginEditBasics}>
                    <Pencil size={14} />
                    编辑基础属性
                  </Button>
                ) : undefined
              }
            />
            <p className="mt-3 text-control leading-relaxed text-muted-foreground">{project.description}</p>
            <dl className="mt-4 grid gap-x-6 gap-y-4 border-t border-border pt-4 sm:grid-cols-2 xl:grid-cols-3">
              <KeyValue label="工程类型">
                {project.type}
                {project.type === '多类型组合' && project.subTypes?.length ? `（${project.subTypes.join('、')}）` : ''}
              </KeyValue>
              <KeyValue label="建设阶段">{stage.name}</KeyValue>
              <KeyValue label="工程等别">{fact(project.engineeringGrade)}</KeyValue>
              <KeyValue label="工程规模">{fact(project.engineeringScale)}</KeyValue>
              <KeyValue label="建设性质">{fact(project.constructionNature)}</KeyValue>
              <KeyValue label="项目设总">{data.people.find((p) => p.id === project.leadId)?.name}</KeyValue>
              <KeyValue label="顾客名称">{project.owner}</KeyValue>
              <KeyValue label="顾客联系人">
                {fact(project.customerContactName)} · {fact(project.customerContactPhone)}
              </KeyValue>
              <KeyValue label="合同引用">
                {project.contract}
                <span className="text-supporting text-muted-foreground"> · 已核对摘要（演示）</span>
              </KeyValue>
              <KeyValue label="工程区域">
                {project.region} · {project.basin || '流域待核实'}
              </KeyValue>
              <KeyValue label="阶段计划起止">
                <span className="tabular">
                  {planRoot ? `${planRoot.startDate} 至 ${planRoot.endDate}` : `${stage.start} 至 ${stage.end}`}
                </span>
              </KeyValue>
              <KeyValue label="工程定位">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin size={14} aria-hidden="true" />
                  {project.location ?? '待补充定位'}
                </span>
              </KeyValue>
              <KeyValue label="工程及承接范围" className="sm:col-span-2 xl:col-span-3">
                {fact(project.projectScope)}
              </KeyValue>
              <KeyValue label="工程特征与设计依据" className="sm:col-span-2 xl:col-span-3">
                {fact(project.engineeringTraits)}
              </KeyValue>
              <KeyValue label="项目管理目标" className="sm:col-span-2 xl:col-span-3">
                {fact(project.managementGoals)}
              </KeyValue>
              <KeyValue label="立项与业务来源" className="sm:col-span-2 xl:col-span-3">
                {project.contract ? `合同 / 委托依据：${project.contract}` : '立项审批建档'}
                {project.owner ? ` · 委托单位：${project.owner}` : ''}
              </KeyValue>
            </dl>

            {parseOssIdList(project.ossId).length > 0 && (
              <div className="mt-4 border-t border-border pt-4">
                <EnterpriseAttachmentField ossIds={parseOssIdList(project.ossId)} readOnly />
              </div>
            )}

            {editingBasics && (
              <form
                className="mt-5 border-t border-border pt-5"
                ref={basicsFormRef}
                onSubmit={(event) => void saveBasics(event)}
              >
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  <FormField label="项目名称" htmlFor="project-basics-name" required>
                    <Input id="project-basics-name" required maxLength={200} value={basicsForm.name} onChange={(event) => setBasicsForm({ ...basicsForm, name: event.target.value })} />
                  </FormField>
                  <FormField label="工程类型">
                    <SelectControl
                      label="工程类型"
                      value={basicsForm.type}
                      onChange={(type) => setBasicsForm({ ...basicsForm, type, subTypes: type === '多类型组合' ? (basicsForm.subTypes ?? []) : [] })}
                      options={
                        (enterpriseDicts[ENTERPRISE_DICT_TYPES.engineeringType]?.length ?? 0) > 0
                          ? enterpriseDicts[ENTERPRISE_DICT_TYPES.engineeringType]!.map((item) => ({ value: item.value, label: item.label }))
                          : ENGINEERING_TYPES.map((item) => ({ value: item.label, label: `${item.code} ${item.label}` }))
                      }
                    />
                  </FormField>
                  <FormField label="工程等别">
                    <SelectControl
                      label="工程等别"
                      value={basicsForm.engineeringGrade ?? '待确定'}
                      onChange={(engineeringGrade) => setBasicsForm({ ...basicsForm, engineeringGrade })}
                      options={
                        (enterpriseDicts[ENTERPRISE_DICT_TYPES.engineeringGrade]?.length ?? 0) > 0
                          ? enterpriseDicts[ENTERPRISE_DICT_TYPES.engineeringGrade]!.map((item) => ({ value: item.value, label: item.label }))
                          : ENGINEERING_GRADES.map((value) => ({ value, label: value }))
                      }
                    />
                  </FormField>
                  <FormField label="工程规模">
                    <SelectControl
                      label="工程规模"
                      value={basicsForm.engineeringScale ?? '待确定'}
                      onChange={(engineeringScale) => setBasicsForm({ ...basicsForm, engineeringScale })}
                      options={
                        (enterpriseDicts[ENTERPRISE_DICT_TYPES.engineeringScale]?.length ?? 0) > 0
                          ? enterpriseDicts[ENTERPRISE_DICT_TYPES.engineeringScale]!.map((item) => ({ value: item.value, label: item.label }))
                          : ENGINEERING_SCALES.map((value) => ({ value, label: value }))
                      }
                    />
                  </FormField>
                  <FormField label="建设性质">
                    <SelectControl
                      label="建设性质"
                      value={basicsForm.constructionNature ?? '新建'}
                      onChange={(constructionNature) => setBasicsForm({ ...basicsForm, constructionNature })}
                      options={
                        (enterpriseDicts[ENTERPRISE_DICT_TYPES.constructionNature]?.length ?? 0) > 0
                          ? enterpriseDicts[ENTERPRISE_DICT_TYPES.constructionNature]!.map((item) => ({ value: item.value, label: item.label }))
                          : CONSTRUCTION_NATURES.map((value) => ({ value, label: value }))
                      }
                    />
                  </FormField>
                  <FormField label="建设阶段（只读）">
                    <Input value={stage.name} readOnly className="bg-muted/40" />
                  </FormField>
                  {basicsForm.type === '多类型组合' && (
                    <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3 sm:col-span-2 xl:col-span-3">
                      <span className="block text-control font-medium text-foreground">多类型组合 — 具体组成类型</span>
                      <div className="grid gap-2 sm:grid-cols-3">
                        {ENGINEERING_SUB_TYPES.map((item) => {
                          const checked = (basicsForm.subTypes ?? []).includes(item.label)
                          return (
                            <label key={item.code} className="flex items-center gap-2 text-supporting text-foreground">
                              <Checkbox
                                checked={checked}
                                onCheckedChange={(value) => {
                                  const list = basicsForm.subTypes ?? []
                                  setBasicsForm({
                                    ...basicsForm,
                                    subTypes: value === true ? [...new Set([...list, item.label])] : list.filter((e) => e !== item.label),
                                  })
                                }}
                              />
                              <span>{item.code} {item.label}</span>
                            </label>
                          )
                        })}
                      </div>
                    </div>
                  )}
                  <FormField label="行政区域" htmlFor="project-basics-region" required>
                    <Input id="project-basics-region" required maxLength={100} value={basicsForm.region} onChange={(event) => setBasicsForm({ ...basicsForm, region: event.target.value })} />
                  </FormField>
                  <FormField label="流域" htmlFor="project-basics-basin">
                    <Input id="project-basics-basin" maxLength={100} value={basicsForm.basin} onChange={(event) => setBasicsForm({ ...basicsForm, basin: event.target.value })} />
                  </FormField>
                  <FormField label="工程所在地" htmlFor="project-basics-location" required>
                    <Input id="project-basics-location" required maxLength={200} value={basicsForm.location} onChange={(event) => setBasicsForm({ ...basicsForm, location: event.target.value })} />
                  </FormField>
                  <FormField label="顾客联系人" htmlFor="project-basics-contact-name" required>
                    <Input id="project-basics-contact-name" required maxLength={100} value={basicsForm.customerContactName} onChange={(event) => setBasicsForm({ ...basicsForm, customerContactName: event.target.value })} />
                  </FormField>
                  <FormField label="联系电话" htmlFor="project-basics-contact-phone" required>
                    <Input id="project-basics-contact-phone" required maxLength={50} value={basicsForm.customerContactPhone} onChange={(event) => setBasicsForm({ ...basicsForm, customerContactPhone: event.target.value })} />
                  </FormField>
                  <FormField label="工程及承接范围" htmlFor="project-basics-scope" required>
                    <Textarea id="project-basics-scope" required maxLength={10000} value={basicsForm.projectScope} onChange={(event) => setBasicsForm({ ...basicsForm, projectScope: event.target.value })} />
                  </FormField>
                  <FormField label="工程特征与设计依据" htmlFor="project-basics-traits">
                    <Textarea id="project-basics-traits" maxLength={10000} value={basicsForm.engineeringTraits} onChange={(event) => setBasicsForm({ ...basicsForm, engineeringTraits: event.target.value })} />
                  </FormField>
                  <FormField label="项目管理目标" htmlFor="project-basics-goals" required className="sm:col-span-2 xl:col-span-3">
                    <Textarea id="project-basics-goals" required maxLength={10000} value={basicsForm.managementGoals} onChange={(event) => setBasicsForm({ ...basicsForm, managementGoals: event.target.value })} />
                  </FormField>
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <span className="max-w-xl text-supporting leading-relaxed text-muted-foreground">
                    合同、顾客名称及财务来源只读。修改范围属性需要作为新阶段的计划依据另行维护。
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="outline" type="button" onClick={() => setEditingBasics(false)}>
                      取消
                    </Button>
                    <Button type="submit" disabled={actionBusy}>
                      <Save size={15} />
                      {actionBusy ? '正在保存…' : '保存基础属性'}
                    </Button>
                  </div>
                </div>
                {actionError && (
                  <Alert variant="destructive" className="mt-3 border-danger/20 bg-danger-soft py-2">
                    <AlertDescription className="text-supporting text-danger">{actionError}</AlertDescription>
                  </Alert>
                )}
              </form>
            )}
          </Panel>
        </ScrollableTabsContent>

        <ScrollableTabsContent value="team" aria-label="参与团队" className="m-0 min-h-0 flex-1">
          <Panel className="p-4 sm:p-5">
            <SectionHeading title="参与团队" icon={UserRound} />
            {people.length ? (
              <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {people.map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center gap-3 rounded-xl bg-surface-secondary px-3.5 py-3"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-supporting font-semibold text-accent-foreground">
                      {p.name.slice(0, 1)}
                    </span>
                    <div className="min-w-0">
                      <strong className="block truncate text-control font-semibold text-foreground">{p.name}</strong>
                      <small className="mt-0.5 block truncate text-supporting text-muted-foreground">
                        {[...new Set(members.filter((a) => a.personId === p.id).map((a) => a.role))].join(' / ')}
                      </small>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="mt-4">
                <Empty
                  title="尚未配置任务任命"
                  detail="为当前阶段任务任命设计、校核或审查岗位后，参与人员会在这里汇集。"
                  className="min-h-[220px]"
                />
              </div>
            )}
          </Panel>
        </ScrollableTabsContent>

        <ScrollableTabsContent value="nodes" aria-label="关键节点" className="m-0 min-h-0 flex-1">
          <Panel className="p-4 sm:p-5">
            <SectionHeading
              title="关键节点"
              description={milestones.length ? `${milestones.length} 个节点` : undefined}
              icon={Flag}
            />
            {milestones.length ? (
              <Timeline role="list" aria-label="批准计划关键节点" value={0} className="mt-5">
                {milestones.map((milestone, index) => (
                  <TimelineItem key={milestone.id} step={index + 1} role="listitem">
                    <TimelineSeparator className="bg-border" />
                    <TimelineIndicator className={milestone.done ? 'border-success bg-success-soft' : 'border-input bg-card'} />
                    <TimelineHeader className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <TimelineTitle className="min-w-0 font-semibold wrap-anywhere text-foreground">{milestone.title}</TimelineTitle>
                      <TimelineDate dateTime={milestone.date} className="mb-0 tabular">{dateText(milestone.date)}</TimelineDate>
                    </TimelineHeader>
                    <TimelineContent>
                      <span className={cn('text-supporting font-medium', milestone.done ? 'text-success' : 'text-muted-foreground')}>
                        {milestone.done ? '已完成' : '待完成'}
                      </span>
                    </TimelineContent>
                  </TimelineItem>
                ))}
              </Timeline>
            ) : (
              <div className="mt-4">
                <Empty title="当前阶段尚未发布计划" detail="发布批准计划后，关键节点将在此显示。" />
              </div>
            )}
          </Panel>
        </ScrollableTabsContent>

        <ScrollableTabsContent value="tasks" aria-label="阶段任务" className="m-0 min-h-0 flex-1">
          <Panel className="flex h-full min-h-0 flex-col overflow-hidden">
            <div className="shrink-0 border-b border-border p-4">
              <SectionHeading title="阶段任务" description={`${summary.total} 项任务`} />
            </div>
            {summary.total ? (
              <TableViewport
                className="flex-1 rounded-none border-0"
                aria-label="当前阶段任务清单"
              >
                <Table containerProps={null} className="min-w-[820px]">
                  <TableCaption className="sr-only">当前阶段任务清单</TableCaption>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead scope="col" className="pl-4">任务名称</TableHead>
                      <TableHead scope="col">专业</TableHead>
                      <TableHead scope="col">设计主办</TableHead>
                      <TableHead scope="col">当前环节</TableHead>
                      <TableHead scope="col" className="pr-4">截止日期</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {summary.tasks.map((t) => (
                      <RecordTableRow key={t.id}>
                        <TableCell className="pl-4">
                          <Link data-row-action
                            className="text-control font-medium text-foreground transition-colors hover:text-primary"
                            to={taskPath(project.id, stage.id, t.id)}
                            state={{ from: location.pathname }}
                          >
                            {t.title}
                          </Link>
                        </TableCell>
                        <TableCell className="text-control">
                          {data.disciplines.find((d) => d.id === t.disciplineId)?.name}
                        </TableCell>
                        <TableCell className="text-control">
                          {
                            data.people.find(
                              (p) =>
                                p.id ===
                                data.assignments.find((a) => a.taskId === t.id && a.role === '设计主办')
                                  ?.personId,
                            )?.name
                          }
                        </TableCell>
                        <TableCell>
                          <Status value={t.state} />
                        </TableCell>
                        <TableCell className="pr-4 text-control tabular">{dateText(t.deadline)}</TableCell>
                      </RecordTableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableViewport>
            ) : (
              <PanelBody>
                <div className="p-4">
                  <Empty fill title="当前阶段尚无任务" detail="后续完成策划、分解和派工后，任务将在此汇集。" />
                </div>
              </PanelBody>
            )}
          </Panel>
        </ScrollableTabsContent>
      </Tabs>


      <Dialog
        open={stageEditor !== null}
        onOpenChange={(open) => {
          if (!open && !actionBusy) closeStageEditor()
        }}
      >
        <DialogContent
          className="rounded-3xl border-border bg-card shadow-modal sm:max-w-xl"
          hideCloseButton={actionBusy}
          footer={
            <DialogFooter>
              <Button type="submit" form="project-stage-editor-form" disabled={actionBusy}>
                <Save size={15} />
                {actionBusy ? '正在保存…' : stageEditor === 'add' ? '创建阶段' : '保存名称'}
              </Button>
            </DialogFooter>
          }
        >
          <DialogHeader>
            <DialogTitle className="text-section-title font-semibold">
              {stageEditor === 'add' ? '新增项目阶段' : '修改阶段名称'}
            </DialogTitle>
            <DialogDescription className="sr-only">
              {stageEditor === 'add' ? '输入新项目阶段名称。' : '输入更新后的阶段名称。'}
            </DialogDescription>
          </DialogHeader>
          <form
            id="project-stage-editor-form"
            className="grid gap-4"
            onSubmit={(event) => (stageEditor === 'add' ? void saveNewStage(event) : void saveStageName(event))}
          >
            <FormField label="阶段名称" htmlFor="project-stage-name" required>
              <Input
                id="project-stage-name"
                required
                maxLength={100}
                autoFocus
                value={stageEditor === 'add' ? stageForm.name : renameValue}
                onChange={(event) =>
                  stageEditor === 'add'
                    ? setStageForm({ ...stageForm, name: event.target.value })
                    : setRenameValue(event.target.value)
                }
                placeholder="例如：初步设计"
              />
            </FormField>
            {stageEditor === 'add' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="阶段计划开始" htmlFor="project-stage-start" required>
                  <DatePicker
                    id="project-stage-start"
                    required
                    value={stageForm.plannedStart}
                    onChange={(nextDate) => setStageForm({ ...stageForm, plannedStart: nextDate })}
                  />
                </FormField>
                <FormField label="阶段计划结束" htmlFor="project-stage-end" required>
                  <DatePicker
                    id="project-stage-end"
                    required
                    value={stageForm.plannedEnd}
                    onChange={(nextDate) => setStageForm({ ...stageForm, plannedEnd: nextDate })}
                  />
                </FormField>
              </div>
            )}
            {actionError && (
              <Alert variant="destructive" className="border-danger/20 bg-danger-soft py-2">
                <AlertDescription className="text-supporting text-danger">{actionError}</AlertDescription>
              </Alert>
            )}
          </form>
        </DialogContent>
      </Dialog>
    </AppPage>
  )
}

export function TaskPreview() {
  const { data, project, stage, task } = useContext()
  const planning = usePlanning((state) => state.data)
  const location = useLocation()
  if (!project || !stage || !task) return <InvalidContext />
  if (!project.accessible) return <InvalidContext forbidden />
  const publishedPlan = currentPublishedPlan(planning, project.id, stage.id)
  const from =
    typeof location.state?.from === 'string' &&
    location.state.from.startsWith('/') &&
    !location.state.from.startsWith('//')
      ? location.state.from
      : stagePath(project.id, stage.id)
  const assignments = data.assignments.filter(
    (a) => a.taskId === task.id && ['设计主办', '校核主办', '审查主办'].includes(a.role),
  )
  return (
    <AppPage layout="viewport">
      <div className="shrink-0 space-y-3">
        {from.startsWith('/workbench') && <BackLink to={from} label="返回工作台" />}
        <PageHeader
          title={task.title}
          description={`${project.name} · ${stage.name} · ${data.disciplines.find((d) => d.id === task.disciplineId)?.name}专业`}
          meta={<Status value={task.state} />}
        />
      </div>

      <div className="flex shrink-0 items-start gap-2.5 rounded-xl border border-dashed border-border bg-muted/30 px-4 py-2.5 text-supporting text-muted-foreground">
        <Shield size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        <span>
          <strong className="font-semibold text-foreground">任务只读预览</strong>
          <span className="mx-1.5" aria-hidden="true">·</span>
          完整设计、校核与审查办理将在 S6 实现。
        </span>
      </div>

      <PageCanvas className="space-y-4">
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel className="p-4 sm:p-5">
            <SectionHeading
              title="任务信息"
              actions={<ToneBadge tone="neutral">{task.id.split('-').slice(-2).join('-').toUpperCase()}</ToneBadge>}
            />
            <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
              <KeyValue label="所属阶段">{stage.name}</KeyValue>
              <KeyValue label="批准计划">{publishedPlan?.versionNo ?? '尚未发布'}</KeyValue>
              <KeyValue label="要求成果">{task.deliverable}</KeyValue>
              <KeyValue label="预计投入"><span className="tabular">{task.plannedDays}</span> 工日</KeyValue>
              <KeyValue label="截止时间">
                <div className={cn('flex flex-wrap items-center gap-2 tabular', isOverdue(task) && 'text-danger')}>
                  {task.deadline.slice(0, 10)} 18:00
                  {isOverdue(task) && <ToneBadge tone="danger">{overdueText(task)}</ToneBadge>}
                </div>
              </KeyValue>
              <KeyValue label="质量状态">{task.state === '已完成' ? '审查通过（演示）' : '尚未审查通过'}</KeyValue>
            </dl>
          </Panel>

          <Panel className="p-4 sm:p-5">
            <SectionHeading title="岗位任命" icon={UserRound} />
            {assignments.length ? (
              <div className="mt-4 space-y-2">
                {assignments.map((a) => (
                  <div
                    className="flex items-center gap-3 rounded-xl bg-surface-secondary px-3.5 py-2.5"
                    key={a.id}
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-supporting font-semibold text-accent-foreground">
                      {data.people.find((p) => p.id === a.personId)?.name.slice(0, 1)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <strong className="block truncate text-control font-semibold text-foreground">
                        {data.people.find((p) => p.id === a.personId)?.name}
                      </strong>
                      <small className="mt-0.5 block text-supporting text-muted-foreground">{a.role}</small>
                    </div>
                    <ToneBadge tone={a.confirmed ? 'success' : 'warning'}>{a.confirmed ? '已确认' : '待确认'}</ToneBadge>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-4">
                <Empty
                  title="尚未配置岗位任命"
                  detail="任务派工后，设计、校核与审查主办将在此显示。"
                  className="min-h-[180px]"
                />
              </div>
            )}
          </Panel>
        </div>

        <Panel className="p-4 sm:p-5">
          <SectionHeading title="成果与版本" />
          {task.state === '待开始' ? (
            <div className="mt-4">
              <Empty title="尚未提交成果" detail="任务开始并提交后，这里将展示指定成果版本。" />
            </div>
          ) : (
            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-muted/30 p-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-lg border border-border bg-card text-muted-foreground">
                <FileText size={23} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <strong className="block truncate text-control font-semibold text-foreground">{task.title}.pdf</strong>
                <small className="mt-0.5 block text-supporting text-muted-foreground">
                  文件版本 {task.version} · 当前仅展示版本信息，无真实附件
                </small>
              </div>
              <ToneBadge tone="info">{task.version}</ToneBadge>
            </div>
          )}
        </Panel>

      </PageCanvas>
    </AppPage>
  )
}
