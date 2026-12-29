import { useEffect, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { useShallow } from 'zustand/react/shallow'
import {
  ArrowRight,
  CalendarClock,
  CalendarDays,
  Clock3,
  FileText,
  History,
  Paperclip,
  Workflow,
} from '@swhi/system-ui/icons'
import {
  AppPage,
  Button,
  PageHeader,
  PageToolbar,
  Panel,
  ScrollArea,
  ScrollableTabsContent,
  Tabs,
  TabsList,
  TabsTrigger,
  ToneBadge,
  cn,
  messageOf,
  notify,
} from '@swhi/system-ui'
import { BackLink, Empty, Status, TaskProgress } from '@swhi/system-ui/patterns'
import { dateText, isOverdue, overdueText } from '@/app/utils'
import { useProduction } from '@/stores/production'
import { useWorkflow } from '@/stores/workflow'
import type { Role } from '@/types/domain'
import { nextAction, primaryFor, roleTitle, roles, useExecutionContext, workflowStates } from './execution-helpers'
import { TimeAdjustmentDialog, TimeAdjustmentSuggestionsPanel } from './TaskPhasedGanttExtensions'
import { TaskRolesDrawerButton } from './TaskRolesDrawerButton'
import { TaskWorkflowOverviewForms } from './TaskWorkflowOverviewForms'
import { TaskWorkflowFilesTab, TaskWorkflowHistoryTab } from './TaskWorkflowRecordsTabs'

export function TaskWorkflowDetail() {
  const { taskId = '' } = useParams()
  return <TaskWorkflowDetailInner key={taskId} />
}

function taskWorkflowReviewedBefore(taskId: string, events: Array<{ taskId: string; action: string }>) {
  return events.some((event) => event.taskId === taskId && event.action === '审查通过')
}

function TaskWorkflowDetailInner() {
  const { projectId, stageId, task, project, stage, people, disciplines, actorId, workflow } = useExecutionContext()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedTabParam = searchParams.get('tab')
  const tab: 'overview' | 'files' | 'history' =
    requestedTabParam === 'files' || requestedTabParam === 'history' ? requestedTabParam : 'overview'

  function changeTab(next: 'overview' | 'files' | 'history') {
    setSearchParams(
      (current) => {
        const params = new URLSearchParams(current)
        if (next === 'overview') params.delete('tab')
        else params.set('tab', next)
        return params
      },
      { replace: true },
    )
  }

  const [adjustOpen, setAdjustOpen] = useState(false)
  const [adjustRev, setAdjustRev] = useState(0)
  void adjustRev

  const actions = useWorkflow(
    useShallow((state) => ({
      confirmAssignment: state.confirmAssignment,
      startDesign: state.startDesign,
      startReview: state.startReview,
    })),
  )

  useEffect(() => {
    if (location.state?.boardSubmit) document.getElementById('task-submit-summary')?.focus()
  }, [location.state])

  if (!project || !stage || !task) {
    return (
      <AppPage layout="viewport">
        <Empty
          fill
          title="任务不存在"
          detail="请返回项目任务办理列表重新选择。"
          action={
            <Button asChild variant="outline" size="sm">
              <Link to={`/projects/${projectId}/stages/${stageId}/execution`}>返回任务列表</Link>
            </Button>
          }
        />
      </AppPage>
    )
  }

  const assignments = workflow?.assignments.filter((item) => item.taskId === task.id) ?? []
  const next = nextAction(task, actorId, assignments)
  const nextIsActionable = !['质量已通过', '查看办理记录'].includes(next)
  const goToNextAction = () => {
    changeTab('overview')
    window.setTimeout(() => {
      const target =
        document.getElementById('task-action-confirm') ??
        document.getElementById('task-action-start') ??
        document.getElementById('task-action-start-check') ??
        document.getElementById('task-action-start-review') ??
        document.getElementById('task-opinion-content') ??
        document.getElementById('task-submit-summary') ??
        document.getElementById('task-overview')
      if (!target) return
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      target.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' })
      if (target instanceof HTMLElement) target.focus({ preventScroll: true })
    }, 80)
  }

  const myAssignments = assignments.filter((item) => item.personId === actorId)
  const collaborators = assignments.filter(
    (item) => ['设计主办', '校核主办', '审查主办'].includes(item.role) && !item.isPrimary,
  )
  const activeRole: Role | undefined =
    task.state === '待开始' || ['设计中', '校核修改中', '审查修改中'].includes(task.state)
      ? '设计主办'
      : ['待校核', '校核中'].includes(task.state)
        ? '校核主办'
        : ['待审查', '审查中'].includes(task.state)
          ? '审查主办'
          : undefined
  const myRole =
    (activeRole && myAssignments.some((item) => item.role === activeRole) ? activeRole : undefined) ??
    myAssignments.find((item) => item.isPrimary)?.role ??
    myAssignments[0]?.role
  const isDesigner = myAssignments.some((item) => item.role === '设计主办')
  const isDesignPrimary = primaryFor(task, '设计主办', assignments)?.personId === actorId
  const isCheckPrimary = primaryFor(task, '校核主办', assignments)?.personId === actorId
  const isReviewPrimary = primaryFor(task, '审查主办', assignments)?.personId === actorId
  const allConfirmed = roles.every((role) => primaryFor(task, role, assignments)?.confirmed)
  const submissions =
    workflow?.submissions.filter((item) => item.taskId === task.id).sort((a, b) => b.revisionNo - a.revisionNo) ?? []
  const opinions =
    workflow?.opinions.filter((item) => item.taskId === task.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)) ?? []
  const drafts = workflow?.drafts.filter((item) => item.taskId === task.id) ?? []
  const events =
    workflow?.events.filter((item) => item.taskId === task.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) ?? []
  const latest = submissions[0]
  const from =
    typeof location.state?.from === 'string'
      ? location.state.from
      : `/projects/${projectId}/stages/${stageId}/execution`
  const taskTitleView =
    new URLSearchParams(from.split('?')[1]?.split('#')[0]).get('view') === 'board' ? 'board' : 'list'
  const peopleById = new Map(people.map((person) => [person.id, person.name]))
  const activeRoleOwnerName = activeRole
    ? (peopleById.get(primaryFor(task, activeRole, assignments)?.personId ?? '') ?? roleTitle[activeRole])
    : ''
  const nonActionableReason =
    task.state === '已完成'
      ? '本任务已完成全部校审环节，可查看成果与流转记录。'
      : activeRole
        ? `当前处于「${task.state}」环节，由 ${activeRoleOwnerName}（${roleTitle[activeRole]}）办理。`
        : '当前环节无需您办理，可查看任务详情与流转记录。'

  const onAction = (label: string, fn: () => unknown) => {
    try {
      fn()
      notify.success(label)
    } catch (cause) {
      notify.error(messageOf(cause, '办理失败，请重试。'))
    }
  }

  const unconfirmedPrimaryRoles = roles.filter((role) => !primaryFor(task, role, assignments)?.confirmed)
  const designerCanSubmit = isDesignPrimary && ['设计中', '校核修改中', '审查修改中'].includes(task.state)
  const reviewRole = task.state === '校核中' ? '校核主办' : task.state === '审查中' ? '审查主办' : undefined
  const currentOpinionDrafts = opinions.filter((item) => item.status === '草稿' && item.reviewerRole === reviewRole)
  const canSaveOpinion = Boolean(reviewRole && myAssignments.some((item) => item.role === reviewRole))
  const taskStep =
    task.state === '已完成'
      ? 100
      : Math.max(8, Math.round((workflowStates.indexOf(task.state) / (workflowStates.length - 1)) * 100))

  return (
    <AppPage layout="viewport">
      <div className="shrink-0 space-y-3">
        <BackLink to={from} label="返回任务办理" />
        <PageHeader
          title={task.title}
          transitionName={`task-title-${task.id}-${taskTitleView}`}
          meta={
            <>
              <Status value={task.state} />
              <ToneBadge tone={task.priority === '紧急' ? 'warning' : 'neutral'}>{task.priority ?? '普通'}</ToneBadge>
              <span className="inline-flex items-center gap-1 text-supporting text-muted-foreground">
                <CalendarDays size={13} aria-hidden="true" />
                截止 {dateText(task.deadline)}
              </span>
              {isOverdue(task) && (
                <ToneBadge tone="danger">
                  <Clock3 size={12} aria-hidden="true" />
                  {overdueText(task)}
                </ToneBadge>
              )}
            </>
          }
          description={`${project.name} · ${stage.name} · ${disciplines.find((item) => item.id === task.disciplineId)?.name ?? task.disciplineId}专业`}
          actions={
            <>
              <Button type="button" variant="outline" className="gap-1.5" onClick={() => setAdjustOpen(true)}>
                <CalendarClock size={14} aria-hidden="true" />
                提出时间调整建议
              </Button>
              <TaskRolesDrawerButton
                task={task}
                assignments={assignments}
                collaborators={collaborators}
                peopleById={peopleById}
              />
            </>
          }
        />
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-accent/45 px-3.5 py-2.5">
          <div className="min-w-0 flex-1 space-y-0.5">
            <span className="block text-control text-accent-foreground">
              <span className="text-muted-foreground">办理状态：</span>
              <strong className="font-medium text-foreground">{next}</strong>
            </span>
            {!nextIsActionable && <span className="block text-supporting text-muted-foreground">{nonActionableReason}</span>}
          </div>
          {nextIsActionable ? (
            <Button type="button" variant="outline" size="xs" className="shrink-0" onClick={goToNextAction}>
              前往办理
              <ArrowRight size={14} aria-hidden="true" />
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="xs"
              className="shrink-0"
              onClick={() => changeTab(task.state === '已完成' ? 'files' : 'history')}
            >
              {task.state === '已完成' ? '查看成果与意见' : '查看流转记录'}
              <ArrowRight size={14} aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      <ScrollArea className="min-h-0 flex-1" contentClassName="flex min-h-full flex-col gap-4">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4">
          <Panel className="relative shrink-0 overflow-hidden p-4">
            <div className="relative space-y-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-supporting text-muted-foreground">
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <FileText size={14} className="shrink-0" aria-hidden="true" />
                  <span className="break-words">{task.deliverable}</span>
                </span>
                {task.activeChangeId && <ToneBadge tone="warning">关联设计变更校审中</ToneBadge>}
              </div>
              <TaskProgress value={taskStep} />
              <div className="grid gap-2.5 sm:grid-cols-3">
                {roles.map((role) => {
                  const assignment = primaryFor(task, role, assignments)
                  const isMine = assignment?.personId === actorId
                  return (
                    <div
                      key={role}
                      className={cn(
                        'rounded-xl px-3 py-2.5',
                        isMine ? 'bg-accent/70 ring-1 ring-inset ring-primary/20' : 'bg-surface-secondary',
                      )}
                    >
                      <span className="text-supporting text-muted-foreground">{role}</span>
                      <strong className="mt-0.5 block truncate text-control font-semibold text-foreground">
                        {peopleById.get(assignment?.personId ?? '') ?? '待任命'}
                      </strong>
                      <small className="mt-0.5 block text-supporting text-muted-foreground">
                        {assignment?.confirmed ? '已确认' : '待确认'}
                      </small>
                      {assignment && !assignment.confirmed && isMine && (
                        <Button
                          id="task-action-confirm"
                          variant="outline"
                          size="xs"
                          className="mt-2 px-2"
                          type="button"
                          onClick={() => onAction('任务安排已确认。', () => actions.confirmAssignment(task.id, actorId))}
                        >
                          确认安排
                        </Button>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          </Panel>

          {task.state === '待开始' && isDesignPrimary && (
            <Panel className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-primary/20 bg-accent/40 p-3 sm:p-4" as="div">
              <div className="min-w-0">
                <strong className="block text-control font-semibold text-foreground">开始设计</strong>
                <span className="mt-0.5 block text-supporting leading-relaxed text-muted-foreground">
                  确认任务安排不等于开始；开始后会记录实际日期。
                </span>
              </div>
              <Button
                id="task-action-start"
                type="button"
                disabled={!allConfirmed}
                onClick={() => onAction('任务已进入设计中。', () => actions.startDesign(task.id, actorId))}
              >
                <Workflow size={14} />
                开始设计
              </Button>
            </Panel>
          )}
          {task.state === '待校核' && isCheckPrimary && (
            <Panel className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-primary/20 bg-accent/40 p-3 sm:p-4" as="div">
              <div className="min-w-0">
                <strong className="block text-control font-semibold text-foreground">开始校核</strong>
                <span className="mt-0.5 block text-supporting leading-relaxed text-muted-foreground">
                  办理指定的最新成果批次 {latest?.versionNo ?? '—'}。
                </span>
              </div>
              <Button
                id="task-action-start-check"
                type="button"
                onClick={() => onAction('校核环节已开始。', () => actions.startReview(task.id, actorId, '校核主办'))}
              >
                开始校核
              </Button>
            </Panel>
          )}
          {task.state === '待审查' && isReviewPrimary && (
            <Panel className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-primary/20 bg-accent/40 p-3 sm:p-4" as="div">
              <div className="min-w-0">
                <strong className="block text-control font-semibold text-foreground">
                  {taskWorkflowReviewedBefore(task.id, events) ? '开始审查复审' : '开始审查'}
                </strong>
                <span className="mt-0.5 block text-supporting leading-relaxed text-muted-foreground">
                  审查人员可查看全部校核意见、回复和成果版本。
                </span>
              </div>
              <Button
                id="task-action-start-review"
                type="button"
                onClick={() => onAction('审查环节已开始。', () => actions.startReview(task.id, actorId, '审查主办'))}
              >
                开始审查
              </Button>
            </Panel>
          )}

          <Panel className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <Tabs
              value={tab}
              onValueChange={(value) => changeTab(value as 'overview' | 'files' | 'history')}
              className="flex min-h-0 flex-1 flex-col gap-0"
            >
              <PageToolbar
                variant="attached"
                start={
                  <TabsList aria-label="任务详情内容">
                    {(
                      [
                        ['overview', '办理', Workflow],
                        ['files', '成果与意见', Paperclip],
                        ['history', '流转记录', History],
                      ] as const
                    ).map(([key, label, Icon]) => (
                      <TabsTrigger key={key} value={key} className="gap-1.5">
                        <Icon size={14} aria-hidden="true" />
                        {label}
                        {key === 'files' && submissions.length > 0 && (
                          <span className="rounded-full bg-muted px-1.5 text-supporting tabular text-muted-foreground">
                            {submissions.length}
                          </span>
                        )}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                }
              />

              <ScrollableTabsContent id="task-overview" tabIndex={-1} value="overview" className="m-0 min-h-0 flex-1" contentClassName="space-y-4 p-4">
                <TaskWorkflowOverviewForms
                  task={task}
                  actorId={actorId}
                  peopleById={peopleById}
                  unconfirmedPrimaryRoles={unconfirmedPrimaryRoles}
                  designerCanSubmit={designerCanSubmit}
                  isDesigner={isDesigner}
                  isDesignPrimary={isDesignPrimary}
                  isCheckPrimary={isCheckPrimary}
                  isReviewPrimary={isReviewPrimary}
                  reviewRole={reviewRole}
                  canSaveOpinion={canSaveOpinion}
                  myRole={myRole}
                  drafts={drafts}
                  opinions={opinions}
                  currentOpinionDrafts={currentOpinionDrafts}
                />
              </ScrollableTabsContent>

              <ScrollableTabsContent value="files" className="m-0 min-h-0 flex-1" contentClassName="space-y-4 p-4">
                <TaskWorkflowFilesTab submissions={submissions} opinions={opinions} peopleById={peopleById} />
              </ScrollableTabsContent>

              <ScrollableTabsContent value="history" className="m-0 min-h-0 flex-1" contentClassName="space-y-4 p-4">
                <TaskWorkflowHistoryTab events={events} peopleById={peopleById} />
              </ScrollableTabsContent>
            </Tabs>
          </Panel>

          <TimeAdjustmentSuggestionsPanel
            projectId={projectId}
            stageId={stageId}
            tasks={[task]}
            people={people}
            actorId={actorId}
            taskIdFilter={task.id}
            onChanged={() => {
              setAdjustRev((v) => v + 1)
              void useWorkflow.getState().load()
              void useProduction.getState().load()
            }}
          />
          <TimeAdjustmentDialog
            open={adjustOpen}
            onOpenChange={setAdjustOpen}
            projectId={projectId}
            stageId={stageId}
            task={task}
            actorId={actorId}
            onSubmitted={() => {
              setAdjustRev((v) => v + 1)
              void useWorkflow.getState().load()
              void useProduction.getState().load()
            }}
          />
        </div>
      </ScrollArea>
    </AppPage>
  )
}
