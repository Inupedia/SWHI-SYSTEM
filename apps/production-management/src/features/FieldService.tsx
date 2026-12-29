import { useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { Compass, NotebookPen, ShieldAlert } from '@swhi/system-ui/icons'
import { useShallow } from 'zustand/react/shallow'
import {
  AppPage,
  Button,
  PageHeader,
  PageToolbar,
  SearchInput,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  ToneBadge,
  messageOf,
  notify,
} from '@swhi/system-ui'
import { Empty } from '@swhi/system-ui/patterns'
import { matchesWorkspaceSearch } from '@swhi/system-ui/lib/workspace-search'
import { EnterpriseSessionGate } from '@/adapters/EnterpriseSessionGate'
import { usePmDataMode } from '@/adapters/data-mode'
import { DomainGate } from '@/app/DataGate'
import type { DomainStoreKey } from '@/app/domain-stores'
import { isLeafTask } from '@/app/utils'
import { listSurveyAssignments } from '@/services/survey-workflows'
import { useProduction } from '@/stores/production'
import { useWorkflow } from '@/stores/workflow'
import { EnterpriseSurveyWorkspace } from './field-service/EnterpriseSurveyWorkspace'
import { FieldIssuesPanel } from './field-service/FieldIssuesPanel'
import { FieldLogsAndMemosPanel } from './field-service/FieldLogsAndMemosPanel'
import { SurveyTabPanel } from './field-service/SurveyTabPanel'

const WORKFLOW_ONLY: readonly DomainStoreKey[] = ['workflow']

export function FieldService() {
  const { mode } = usePmDataMode()
  if (mode === 'enterprise') {
    return (
      <EnterpriseSessionGate>
        <EnterpriseSurveyWorkspace />
      </EnterpriseSessionGate>
    )
  }
  return (
    <DomainGate domains={WORKFLOW_ONLY}>
      <PreviewFieldServiceWorkspace />
    </DomainGate>
  )
}

function PreviewFieldServiceWorkspace() {
  const { projectId = '', stageId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const requestedTab = params.get('tab')
  const tab: 'issues' | 'survey' | 'logs' =
    requestedTab === 'logs' ? 'logs' : requestedTab === 'survey' ? 'survey' : 'issues'
  const search = params.get('q') ?? ''
  const setSearch = (value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set('q', value)
        else next.delete('q')
        return next
      },
      { replace: true },
    )
  const [creating, setCreating] = useState(false)
  const data = useProduction((state) => state.data)
  const actorId = useProduction((state) => state.actorId)
  const project = data?.projects.find((item) => item.id === projectId)
  const stage = data?.stages.find((item) => item.id === stageId && item.projectId === projectId)
  const people = data?.people ?? []
  const disciplines = data?.disciplines ?? []
  const appointments =
    data?.teamAppointments.filter((item) => item.projectId === projectId && item.stageId === stageId && item.active) ??
    []
  const workflow = useWorkflow((state) => state.data)
  const actions = useWorkflow(
    useShallow((state) => ({
      createFieldIssue: state.createFieldIssue,
      answerFieldIssue: state.answerFieldIssue,
      registerApprovedChange: state.registerApprovedChange,
      linkChangeToTask: state.linkChangeToTask,
      sendFieldFeedback: state.sendFieldFeedback,
      confirmFieldIssue: state.confirmFieldIssue,
      addFieldLog: state.addFieldLog,
      addDesignMemo: state.addDesignMemo,
    })),
  )

  const issueId = params.get('issue')
  const issues = (workflow?.fieldIssues ?? [])
    .filter((item) => item.projectId === projectId && item.stageId === stageId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const issue = issues.find((item) => item.id === issueId) ?? issues[0]
  const changes = (workflow?.designChanges ?? []).filter(
    (item) => item.projectId === projectId && item.stageId === stageId,
  )
  const logs = (workflow?.fieldServiceLogs ?? [])
    .filter((item) => item.projectId === projectId && item.stageId === stageId)
    .sort((a, b) => b.date.localeCompare(a.date))
  const memos = (workflow?.designMemos ?? [])
    .filter((item) => item.projectId === projectId && item.stageId === stageId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const allWorkflowTasks = workflow?.tasks ?? []
  const tasks = allWorkflowTasks.filter(
    (item) => item.projectId === projectId && item.stageId === stageId && isLeafTask(item, allWorkflowTasks),
  )
  const peopleById = new Map(people.map((person) => [person.id, person.name]))
  const visibleIssues = issues.filter((item) => matchesWorkspaceSearch(search, item.title, item.issueNo, item.location))
  const visibleLogs = logs.filter((item) => matchesWorkspaceSearch(search, item.date, item.content))
  const visibleMemos = memos.filter((item) => matchesWorkspaceSearch(search, item.recipient, item.content))
  const disciplineById = new Map(disciplines.map((discipline) => [discipline.id, discipline.name]))

  const withError = (fn: () => void, success?: string) => {
    try {
      fn()
      if (success) notify.success(success)
    } catch (cause) {
      notify.error(messageOf(cause, '操作失败，请稍后重试。'))
    }
  }

  const setSelectedIssue = (id: string) =>
    setParams(
      (current) => {
        const copy = new URLSearchParams(current)
        copy.set('issue', id)
        return copy
      },
      { replace: true },
    )

  if (!project || !stage) {
    return (
      <AppPage layout="viewport">
        <Empty fill title="项目或阶段不存在" detail="请从项目列表重新打开现场服务。" />
      </AppPage>
    )
  }

  const chooseTab = (next: 'issues' | 'survey' | 'logs') => {
    setCreating(false)
    setParams(
      (current) => {
        const copy = new URLSearchParams(current)
        copy.set('tab', next)
        return copy
      },
      { replace: true },
    )
  }

  const openIssueCount = issues.filter((item) => item.status !== '已关闭').length
  const changeIssueCount = issues.filter((item) => item.needsDesignChange).length

  return (
    <AppPage layout="viewport">
      <PageHeader
        title="现场问题与设计服务"
        description="问题可先无定位登记；涉及已批准成果修改时，须关联设计变更并完成两级校审后反馈。"
        meta={
          <>
            <ToneBadge tone="info">未关闭问题 {openIssueCount}</ToneBadge>
            <ToneBadge tone="warning">涉及成果变更 {changeIssueCount}</ToneBadge>
            <ToneBadge tone="brand">设代日志 {logs.length}</ToneBadge>
          </>
        }
        actions={
          tab === 'issues' ? (
            <Button type="button" aria-expanded={creating} onClick={() => setCreating((value) => !value)}>
              + 登记现场问题
            </Button>
          ) : undefined
        }
      />

      <Tabs
        value={tab}
        onValueChange={(value) => chooseTab(value as 'issues' | 'survey' | 'logs')}
        className="flex min-h-0 flex-1 flex-col gap-3"
      >
        <PageToolbar
          variant="standalone"
          start={
            <TabsList aria-label="现场服务内容">
              <TabsTrigger value="issues" className="gap-1.5 px-3">
                <ShieldAlert size={14} aria-hidden="true" />
                现场问题
                <span className="tabular rounded-full bg-muted-foreground/10 px-1.5 text-supporting text-muted-foreground">
                  {issues.length}
                </span>
              </TabsTrigger>
              <TabsTrigger value="survey" className="gap-1.5 px-3">
                <Compass size={14} aria-hidden="true" />
                现场踏勘
                <span className="tabular rounded-full bg-muted-foreground/10 px-1.5 text-supporting text-muted-foreground">
                  {listSurveyAssignments(projectId, stageId).length}
                </span>
              </TabsTrigger>
              <TabsTrigger value="logs" className="gap-1.5 px-3">
                <NotebookPen size={14} aria-hidden="true" />
                日志与备忘录
                <span className="tabular rounded-full bg-muted-foreground/10 px-1.5 text-supporting text-muted-foreground">
                  {logs.length + memos.length}
                </span>
              </TabsTrigger>
            </TabsList>
          }
          search={
            <SearchInput
              id="field-service-search"
              aria-label="搜索现场记录"
              placeholder={
                tab === 'issues' ? '标题、编号或地点' : tab === 'survey' ? '踏勘名称或专业' : '内容、日期或收件人'
              }
              value={search}
              onValueChange={setSearch}
            />
          }
        />

        <TabsContent value="survey" aria-label="现场踏勘" className="m-0 min-h-0 flex-1 overflow-hidden">
          <SurveyTabPanel
            projectId={projectId}
            stageId={stageId}
            projectLeadId={project.leadId}
            actorId={actorId}
            people={people}
            disciplines={disciplines}
            search={search}
          />
        </TabsContent>

        <TabsContent value="issues" aria-label="现场问题" className="m-0 min-h-0 flex-1 overflow-hidden">
          <FieldIssuesPanel
            projectId={projectId}
            stageId={stageId}
            search={search}
            creating={creating}
            setCreating={setCreating}
            visibleIssues={visibleIssues}
            issue={issue}
            onSelectIssue={setSelectedIssue}
            changes={changes}
            tasks={tasks}
            submissions={workflow?.submissions ?? []}
            disciplines={disciplines}
            appointments={appointments}
            peopleById={peopleById}
            disciplineById={disciplineById}
            actorId={actorId}
            onCreateIssue={(input) =>
              withError(() => {
                const created = actions.createFieldIssue(actorId, input)
                setSelectedIssue(created.id)
                setCreating(false)
              }, '现场问题已登记')
            }
            onAnswerIssue={(id, response, needsChange) =>
              withError(
                () => actions.answerFieldIssue(id, actorId, response, needsChange),
                '专业意见已保存；问题不会因此自动关闭。',
              )
            }
            onRegisterChange={(id, form) =>
              withError(
                () => actions.registerApprovedChange(id, actorId, form),
                '已登记外部批准结果；系统只引用批准凭据，不办理正式变更审批。',
              )
            }
            onLinkChangeTask={(changeId, taskIdValue) =>
              withError(
                () => actions.linkChangeToTask(changeId, actorId, taskIdValue),
                '任务已受控重开；需完成两级校审后才能现场反馈。',
              )
            }
            onSendFeedback={(id, note) =>
              withError(() => actions.sendFieldFeedback(id, actorId, note), '已发送反馈，待现场确认。')
            }
            onConfirmClose={(id, feedbackAlreadySent, feedbackNote, closeNote) =>
              withError(() => {
                if (!feedbackAlreadySent) actions.sendFieldFeedback(id, actorId, feedbackNote)
                actions.confirmFieldIssue(id, actorId, closeNote)
              }, '现场问题已确认关闭。')
            }
          />
        </TabsContent>

        <TabsContent value="logs" aria-label="日志与备忘录" className="m-0 min-h-0 flex-1 overflow-hidden">
          <FieldLogsAndMemosPanel
            search={search}
            issues={issues}
            logs={logs}
            visibleLogs={visibleLogs}
            memos={memos}
            visibleMemos={visibleMemos}
            peopleById={peopleById}
            onAddLog={(form) =>
              withError(
                () =>
                  actions.addFieldLog(actorId, {
                    projectId,
                    stageId,
                    date: form.date,
                    weather: form.weather,
                    content: form.content,
                    issueIds: form.issueId ? [form.issueId] : [],
                  }),
                '设代日志已保存并关联问题',
              )
            }
            onAddMemo={(form) =>
              withError(
                () =>
                  actions.addDesignMemo(actorId, {
                    projectId,
                    stageId,
                    issueId: form.issueId,
                    recipient: form.recipient,
                    content: form.content,
                    checkedBy: form.checkedBy,
                    issuedBy: form.issuedBy,
                  }),
                '设计服务备忘录已保存；签字效力由后续正式流程确认',
              )
            }
          />
        </TabsContent>
      </Tabs>
    </AppPage>
  )
}
