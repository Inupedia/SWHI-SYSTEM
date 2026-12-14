import { ScrollArea } from '@swhi/system-ui/ui/scroll-area'
import {
  WorkspaceSearch,
  WorkspaceSplit,
  WorkspaceTabs,
  WorkspaceToolbar,
} from '@swhi/system-ui/patterns/workspace'
import { SelectionList, SelectionListEmpty, SelectionRow } from '@swhi/system-ui/patterns/selection-list'
import { matchesWorkspaceSearch } from '@swhi/system-ui/lib/workspace-search'
import { useState, type FormEvent } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { Camera, Check, Compass, FileText, MapPin, NotebookPen, ShieldAlert } from '@swhi/system-ui/icons'
import { SurveyTabPanel } from './field-service/SurveyTabPanel'
import { listSurveyAssignments } from '@/services/v12-workflows'
import { useShallow } from 'zustand/react/shallow'
import {
  DetailPlaceholder,
  Empty,
  KeyValue,
  MetricCard,
  Notice,
  PageHeader,
  PageLayout,
  Panel,
  SectionHeading,
  Select,
  SelectControl,
  Status,
  ToneBadge,
} from '@swhi/system-ui/patterns/patterns'
import { useProduction } from '@/stores/production'
import { useWorkflow } from '@/stores/workflow'
import { isLeafTask } from '@/app/utils'
import type { DesignChangeRecord, FieldIssue } from '@/types/domain'
import type { NewWorkflowFile } from '@/services/task-workflow'
import { notify, messageOf } from '@swhi/system-ui/lib/feedback'
import { Button } from '@swhi/system-ui/ui/button'
import { FormField } from '@swhi/system-ui/patterns/form'
import { Checkbox } from '@swhi/system-ui/ui/checkbox'
import { DatePicker } from '@swhi/system-ui/ui/date-picker'
import { Input } from '@swhi/system-ui/ui/input'
import { FileInput } from '@swhi/system-ui/ui/file-input'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import { Tabs, TabsContent, TabsTrigger } from '@swhi/system-ui/ui/tabs'

export function FieldService() {
  const { projectId = '', stageId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const requestedTab = params.get('tab')
  const tab: 'issues' | 'survey' | 'logs' =
    requestedTab === 'logs' ? 'logs' : requestedTab === 'survey' ? 'survey' : 'issues'
  const search = params.get('q') ?? ''
  const setSearch = (value: string) => setParams((current) => {
    const next = new URLSearchParams(current)
    if (value) next.set('q', value)
    else next.delete('q')
    return next
  }, { replace: true })
  const [creating, setCreating] = useState(false)
  const data = useProduction((state) => state.data)
  const actorId = useProduction((state) => state.actorId)
  const project = data?.projects.find((item) => item.id === projectId)
  const stage = data?.stages.find((item) => item.id === stageId && item.projectId === projectId)
  const people = data?.people ?? []
  const disciplines = data?.disciplines ?? []
  const appointments = data?.teamAppointments.filter((item) => item.projectId === projectId && item.stageId === stageId && item.active) ?? []
  const workflow = useWorkflow((state) => state.data)
  const actions = useWorkflow(useShallow((state) => ({
    createFieldIssue: state.createFieldIssue, answerFieldIssue: state.answerFieldIssue,
    registerApprovedChange: state.registerApprovedChange, linkChangeToTask: state.linkChangeToTask,
    sendFieldFeedback: state.sendFieldFeedback, confirmFieldIssue: state.confirmFieldIssue,
    addFieldLog: state.addFieldLog, addDesignMemo: state.addDesignMemo,
  })))
  const issueId = params.get('issue')
  const issues = (workflow?.fieldIssues ?? []).filter((item) => item.projectId === projectId && item.stageId === stageId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const issue = issues.find((item) => item.id === issueId) ?? issues[0]
  const changes = (workflow?.designChanges ?? []).filter((item) => item.projectId === projectId && item.stageId === stageId)
  const logs = (workflow?.fieldServiceLogs ?? []).filter((item) => item.projectId === projectId && item.stageId === stageId).sort((a, b) => b.date.localeCompare(a.date))
  const memos = (workflow?.designMemos ?? []).filter((item) => item.projectId === projectId && item.stageId === stageId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const allWorkflowTasks = workflow?.tasks ?? []
  const tasks = allWorkflowTasks.filter((item) => item.projectId === projectId && item.stageId === stageId && isLeafTask(item, allWorkflowTasks))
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
  const setSelectedIssue = (id: string) => setParams((current) => { const copy = new URLSearchParams(current); copy.set('issue', id); return copy }, { replace: true })
  const issueChange = issue?.changeRecordId ? changes.find((item) => item.id === issue.changeRecordId) : undefined
  const isLead = issue ? appointments.some((item) => item.personId === actorId && item.role === '专业负责人' && item.disciplineId === issue.disciplineId) : false
  const isRepresentative = issue?.representativeId === actorId
  const changeReady = Boolean(issue?.needsDesignChange && issue?.response && !issueChange)
  const approvedClosedTasks = tasks.filter((task) => task.state === '已完成' && task.disciplineId === issue?.disciplineId)
  const defaultDisciplineId = disciplines[0]?.id ?? ''
  const [issueForm, setIssueForm] = useState({ title: '', category: '现场问题' as FieldIssue['category'], disciplineId: defaultDisciplineId, sourceTaskId: '', representativeId: '', location: '', description: '', dueDate: '' })
  const [issueFiles, setIssueFiles] = useState<NewWorkflowFile[]>([])
  const [answerForm, setAnswerForm] = useState({ response: '', needsChange: false })
  const [changeForm, setChangeForm] = useState({ type: '一般设计修改' as DesignChangeRecord['type'], reason: '', scope: '', approvalReference: '', approvedBy: '', approvedAt: '' })
  const [changeTaskId, setChangeTaskId] = useState('')
  const [feedbackNote, setFeedbackNote] = useState('')
  const [closeNote, setCloseNote] = useState('')
  function selectIssue(id: string) {
    if (id !== issue?.id) {
      setAnswerForm({ response: '', needsChange: false })
      setChangeForm({ type: '一般设计修改', reason: '', scope: '', approvalReference: '', approvedBy: '', approvedAt: '' })
      setChangeTaskId('')
      setFeedbackNote('')
      setCloseNote('')
    }
    setSelectedIssue(id)
  }
  const [logForm, setLogForm] = useState({ date: '', weather: '', content: '', issueId: '' })
  const [memoForm, setMemoForm] = useState({ issueId: '', recipient: '', content: '', checkedBy: '', issuedBy: '' })
  if (!project || !stage) return (
    <PageLayout>
      <Empty title="项目或阶段不存在" detail="请从项目列表重新打开现场服务。" />
    </PageLayout>
  )
  const submitIssue = (event: FormEvent) => {
    event.preventDefault()
    withError(() => {
      const created = actions.createFieldIssue(actorId, { ...issueForm, disciplineId: issueForm.disciplineId || defaultDisciplineId, projectId, stageId, files: issueFiles })
      selectIssue(created.id)
      setCreating(false)
      setIssueForm({ title: '', category: '现场问题', disciplineId: defaultDisciplineId, sourceTaskId: '', representativeId: '', location: '', description: '', dueDate: '' })
      setIssueFiles([])
    }, '现场问题已登记')
  }
  const saveLog = (event: FormEvent) => {
    event.preventDefault()
    withError(() => {
      actions.addFieldLog(actorId, { projectId, stageId, date: logForm.date, weather: logForm.weather, content: logForm.content, issueIds: logForm.issueId ? [logForm.issueId] : [] })
      setLogForm({ date: '', weather: '', content: '', issueId: '' })
    }, '设代日志已保存并关联问题')
  }
  const saveMemo = (event: FormEvent) => {
    event.preventDefault()
    withError(() => {
      actions.addDesignMemo(actorId, { projectId, stageId, issueId: memoForm.issueId, recipient: memoForm.recipient, content: memoForm.content, checkedBy: memoForm.checkedBy, issuedBy: memoForm.issuedBy })
      setMemoForm({ issueId: '', recipient: '', content: '', checkedBy: '', issuedBy: '' })
    }, '设计服务备忘录已保存；签字效力由后续正式流程确认')
  }
  const chooseTab = (next: 'issues' | 'survey' | 'logs') => {
    setCreating(false)
    setParams((current) => {
      const copy = new URLSearchParams(current)
      copy.set('tab', next)
      return copy
    }, { replace: true })
  }


  return (
    <PageLayout>
      <PageHeader
        title="现场问题与设计服务"
      >
        {tab === 'issues' ? (
              <Button
                type="button"
                size="sm"
                className="h-9"
                aria-expanded={creating}
                onClick={() => {
                  setCreating((value) => !value)
                }}
              >
                + 登记现场问题
              </Button>
            ) : null}
      </PageHeader>

      <div className="grid shrink-0 grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
        <MetricCard compact
          label="未关闭问题"
          value={issues.filter((item) => item.status !== '已关闭').length}
          hint="现场问题按独立状态流转"
          icon={ShieldAlert}
          tone="info"
        />
        <MetricCard compact
          label="涉及成果变更"
          value={issues.filter((item) => item.needsDesignChange).length}
          hint="变更须完成两级校审后反馈"
          icon={FileText}
          tone="warning"
        />
        <MetricCard compact
          label="设代日志"
          value={logs.length}
          hint="日志独立留存，可关联多个问题"
          icon={NotebookPen}
          tone="brand"
        />
      </div>

      <div className="flex shrink-0 items-center gap-2 px-0.5 text-supporting text-muted-foreground">
        <MapPin size={14} className="shrink-0" aria-hidden="true" />
        <span>问题可先无定位登记；定位、照片和任务引用都可后续补充。</span>
      </div>


        <Tabs
          value={tab}
          onValueChange={(value) => chooseTab(value as 'issues' | 'survey' | 'logs')}
          className="flex min-h-0 flex-1 flex-col gap-3"
        >
          <WorkspaceToolbar
            standalone
            compactViewsLabel={tab === 'issues' ? '现场问题' : tab === 'survey' ? '现场踏勘' : '日志与备忘录'}
            views={
              <WorkspaceTabs aria-label="现场服务内容">
                <TabsTrigger value="issues" className="h-8 gap-1.5 px-3 text-control">
                  <ShieldAlert size={14} aria-hidden="true" />
                  现场问题
                  <span className="tabular rounded-full bg-muted-foreground/10 px-1.5 text-supporting text-muted-foreground">
                    {issues.length}
                  </span>
                </TabsTrigger>
                <TabsTrigger value="survey" className="h-8 gap-1.5 px-3 text-control">
                  <Compass size={14} aria-hidden="true" />
                  现场踏勘
                  <span className="tabular rounded-full bg-muted-foreground/10 px-1.5 text-supporting text-muted-foreground">
                    {listSurveyAssignments(projectId, stageId).length}
                  </span>
                </TabsTrigger>
                <TabsTrigger value="logs" className="h-8 gap-1.5 px-3 text-control">
                  <NotebookPen size={14} aria-hidden="true" />
                  日志与备忘录
                  <span className="tabular rounded-full bg-muted-foreground/10 px-1.5 text-supporting text-muted-foreground">
                    {logs.length + memos.length}
                  </span>
                </TabsTrigger>
              </WorkspaceTabs>
            }
            search={
              <WorkspaceSearch
                id="field-service-search"
                label="搜索现场记录"
                placeholder={tab === 'issues' ? '标题、编号或地点' : tab === 'survey' ? '踏勘名称或专业' : '内容、日期或收件人'}
                value={search}
                onChange={setSearch}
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
            <WorkspaceSplit className="h-full">
              <SelectionList
                title="现场问题"
                count={`${visibleIssues.length} 项`}
                icon={<MapPin />}
                ariaLabel="现场问题列表"
                empty={
                  visibleIssues.length ? undefined : (
                    <SelectionListEmpty
                      title={search.trim() ? '没有匹配的现场问题' : '暂无现场问题'}
                      detail={search.trim() ? '调整搜索条件后再试。' : '登记现场问题后会显示在这里。'}
                    />
                  )
                }
              >
                {visibleIssues.map((item) => {
                  const active = issue?.id === item.id && !creating
                  return (
                    <SelectionRow
                      key={item.id}
                      selected={active}
                      onClick={() => {
                        setCreating(false)
                        selectIssue(item.id)
                      }}
                      overline={
                        <>
                          <span className="font-mono">{item.issueNo}</span>
                          <span className="ml-auto">
                            <Status value={item.status} />
                          </span>
                        </>
                      }
                      title={item.title}
                      meta={`${disciplineById.get(item.disciplineId)} · ${item.location || '尚未定位'}`}
                      footer={`${item.dueDate} · ${item.category}`}
                    />
                  )
                })}
              </SelectionList>

              <Panel className="flex min-h-0 min-w-0 flex-col overflow-hidden">
                <ScrollArea key={creating ? 'new-issue' : issue?.id ?? 'empty'} className="app-detail-view min-h-0 flex-1">
                {creating ? (
                  <form className="space-y-4 rounded-xl border border-border bg-card p-4" onSubmit={submitIssue}>
                    <SectionHeading
                      title="登记现场问题"
                      actions={<ToneBadge tone="brand">现场台账</ToneBadge>}
                    />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Select
                        label="问题类型"
                        size="standard"
                        value={issueForm.category}
                        onChange={(value) => setIssueForm((current) => ({ ...current, category: value as FieldIssue['category'] }))}
                        options={['现场问题', '设计服务', '外业记录'].map((value) => ({ value, label: value }))}
                      />
                      <Select
                        label="责任专业"
                        size="standard"
                        value={issueForm.disciplineId}
                        onChange={(value) => setIssueForm((current) => ({ ...current, disciplineId: value }))}
                        options={disciplines.map((item) => ({ value: item.id, label: item.name }))}
                      />
                    </div>
                    <FormField label="问题标题" htmlFor="field-issue-title" required>
                      <Input
                        id="field-issue-title"
                        value={issueForm.title}
                        onChange={(event) => setIssueForm((current) => ({ ...current, title: event.target.value }))}
                        required
                        className="h-10 text-control"
                      />
                    </FormField>
                    <FormField label="问题描述与现场情况" htmlFor="field-issue-description" required>
                      <Textarea
                        id="field-issue-description"
                        value={issueForm.description}
                        onChange={(event) => setIssueForm((current) => ({ ...current, description: event.target.value }))}
                        required
                        className="min-h-24 text-control"
                      />
                    </FormField>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Select
                        label="来源任务"
                        size="wide"
                        value={issueForm.sourceTaskId}
                        onChange={(value) => setIssueForm((current) => ({ ...current, sourceTaskId: value }))}
                        options={[{ value: '', label: '暂不关联' }, ...tasks.map((task) => ({ value: task.id, label: task.title }))]}
                      />
                      <Select
                        label="设计代表"
                        size="wide"
                        value={issueForm.representativeId}
                        onChange={(value) => setIssueForm((current) => ({ ...current, representativeId: value }))}
                        options={[
                          { value: '', label: '选择阶段成员' },
                          ...[...new Set(appointments.map((item) => item.personId))].map((personId) => ({
                            value: personId,
                            label: peopleById.get(personId) ?? personId,
                          })),
                        ]}
                      />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <FormField label="位置 / 桩号" htmlFor="field-issue-location">
                        <Input
                          id="field-issue-location"
                          value={issueForm.location}
                          onChange={(event) => setIssueForm((current) => ({ ...current, location: event.target.value }))}
                          placeholder="可后续补充"
                          className="h-10 text-control"
                        />
                      </FormField>
                      <FormField label="处理期限" htmlFor="field-issue-due" required>
                        <DatePicker
                          id="field-issue-due"
                          value={issueForm.dueDate}
                          onChange={(nextDate) => setIssueForm((current) => ({ ...current, dueDate: nextDate }))}
                          required
                          className="h-10 text-control"
                        />
                      </FormField>
                    </div>
                    <FormField label={<><Camera size={13} aria-hidden="true" /> 现场影像</>} htmlFor="field-issue-files">
                      <FileInput
                        id="field-issue-files"
                        multiple
                        accept="image/*"
                        onChange={(event) =>
                          setIssueFiles(
                            Array.from(event.target.files ?? []).map((file) => ({
                              filename: file.name,
                              size: file.size,
                              changeNote: '现场影像',
                            })),
                          )
                        }
                      />
                      <p className="text-supporting text-muted-foreground">本期记录文件名和大小，不上传生产文件服务。</p>
                    </FormField>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                      <span className="text-supporting text-muted-foreground">未经设计变更和校审，不直接修改批准成果。</span>
                      <Button type="submit" className="gap-1.5">
                        保存问题
                        <ShieldAlert size={14} />
                      </Button>
                    </div>
                  </form>
                ) : issue ? (
                  <div className="divide-y divide-border/80">
                    <div className="space-y-2 p-4">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-supporting text-muted-foreground">
                        <span className="font-mono">{issue.issueNo}</span>
                        <Status value={issue.status} />
                        <span>{disciplineById.get(issue.disciplineId)}</span>
                        <span className="tabular">期限 {issue.dueDate}</span>
                      </div>
                      <h2 className="text-section-title font-semibold leading-snug break-words text-foreground">{issue.title}</h2>
                      <p className="text-control leading-relaxed break-words whitespace-pre-wrap text-muted-foreground">{issue.description}</p>
                    </div>

                    <div className="grid gap-3 border-b border-border p-4 sm:grid-cols-2 xl:grid-cols-4">
                      <KeyValue label="位置 / 桩号">{issue.location || '尚未定位'}</KeyValue>
                      <KeyValue label="提出人">{peopleById.get(issue.raisedBy)}</KeyValue>
                      <KeyValue label="设计代表">{peopleById.get(issue.representativeId)}</KeyValue>
                      <KeyValue label="来源任务">
                        {tasks.find((task) => task.id === issue.sourceTaskId)?.title ?? '未关联任务'}
                      </KeyValue>
                    </div>

                    {issue.files.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-2 border-b border-border p-4">
                        <span className="inline-flex items-center gap-1.5 text-supporting text-muted-foreground">
                          <Camera size={13} aria-hidden="true" />
                          现场附件
                        </span>
                        {issue.files.map((file) => (
                          <ToneBadge key={file.id}>
                            {file.filename} · {Math.max(1, Math.round(file.size / 1024))} KB
                          </ToneBadge>
                        ))}
                      </div>
                    ) : null}

                    {issue.response ? (
                      <article className="border-b border-border p-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <strong className="block text-control font-semibold text-foreground">专业分析与处理意见</strong>
                            <small className="text-supporting text-muted-foreground">
                              {peopleById.get(issue.responseBy ?? '')} · {issue.responseAt?.slice(0, 16).replace('T', ' ')}
                            </small>
                          </div>
                          <ToneBadge tone={issue.needsDesignChange ? 'warning' : 'success'}>
                            {issue.needsDesignChange ? '需走成果变更' : '一般问题反馈'}
                          </ToneBadge>
                        </div>
                        <p className="mt-2 text-control leading-relaxed text-muted-foreground">{issue.response}</p>
                      </article>
                    ) : null}

                    {issueChange ? (
                      <article className="space-y-3 border-b border-border p-4">
                        <SectionHeading
                          level={3}
                          title="关联设计变更"
                          actions={
                            <Status value={issueChange.status} />
                          }
                        />
                        <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                          <KeyValue label="变更编号">{issueChange.changeNo}</KeyValue>
                          <KeyValue label="类别">{issueChange.type}</KeyValue>
                          <KeyValue label="批准结果">{issueChange.approvalReference ?? issueChange.changeNo}</KeyValue>
                          <KeyValue label="批准人 / 日期">
                            {issueChange.approvedBy} · {issueChange.approvedAt}
                          </KeyValue>
                          <KeyValue label="影响范围">{issueChange.scope}</KeyValue>
                          <KeyValue label="关联任务">
                            {tasks.find((task) => task.id === issueChange.sourceTaskId)?.title ?? '待关联'}
                          </KeyValue>
                        </dl>
                        {issueChange.reviewSubmissionId ? (
                          <p className="text-supporting text-muted-foreground">
                            校审通过批次：
                            {workflow?.submissions.find((item) => item.id === issueChange.reviewSubmissionId)?.versionNo ??
                              issueChange.reviewSubmissionId}
                          </p>
                        ) : null}
                      </article>
                    ) : null}

                    {['待处理', '专业处理中'].includes(issue.status) && isLead && !issue.response ? (
                      <div className="space-y-3 border-b border-border bg-muted/20 p-4">
                        <SectionHeading level={3} title="专业分析与答复" />
                        <FormField label="处理意见" htmlFor="field-issue-answer" required>
                          <Textarea
                            id="field-issue-answer"
                            value={answerForm.response}
                            onChange={(event) => setAnswerForm((current) => ({ ...current, response: event.target.value }))}
                            className="min-h-20 text-control"
                          />
                        </FormField>
                        <label className="flex items-start gap-2 text-control leading-relaxed text-foreground">
                          <Checkbox
                            className="mt-0.5"
                            checked={answerForm.needsChange}
                            onCheckedChange={(value) => setAnswerForm((current) => ({ ...current, needsChange: value === true }))}
                          />
                          <span>处理需要改变已批准成果，必须引用变更批准结果并完成两级校审</span>
                        </label>
                        <Button
                          type="button"
                          onClick={() =>
                            withError(
                              () => actions.answerFieldIssue(issue.id, actorId, answerForm.response, answerForm.needsChange),
                              '专业意见已保存；问题不会因此自动关闭。',
                            )
                          }
                        >
                          提交专业答复
                        </Button>
                      </div>
                    ) : null}

                    {changeReady && issue ? (
                      <form
                        className="space-y-3 border-b border-border bg-muted/20 p-4"
                        onSubmit={(event) => {
                          event.preventDefault()
                          withError(() => {
                            actions.registerApprovedChange(issue.id, actorId, changeForm)
                            setChangeForm((current) => ({ ...current, reason: '', scope: '' }))
                          }, '已登记外部批准结果；系统只引用批准凭据，不办理正式变更审批。')
                        }}
                      >
                        <SectionHeading
                          level={3}
                          title="登记已批准的设计变更结果"
                        />
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Select
                            label="变更类别"
                            size="standard"
                            value={changeForm.type}
                            onChange={(value) => setChangeForm((current) => ({ ...current, type: value as DesignChangeRecord['type'] }))}
                            options={['一般设计修改', '重大设计变更'].map((value) => ({ value, label: value }))}
                          />
                          <FormField label="批准编号" htmlFor="field-change-reference" required>
                            <Input
                              id="field-change-reference"
                              value={changeForm.approvalReference}
                              onChange={(event) => setChangeForm((current) => ({ ...current, approvalReference: event.target.value }))}
                              required
                              className="h-10 text-control"
                            />
                          </FormField>
                          <FormField label="批准人" htmlFor="field-change-approver" required>
                            <Input
                              id="field-change-approver"
                              value={changeForm.approvedBy}
                              onChange={(event) => setChangeForm((current) => ({ ...current, approvedBy: event.target.value }))}
                              required
                              className="h-10 text-control"
                            />
                          </FormField>
                          <FormField label="批准日期" htmlFor="field-change-approved-at" required>
                            <DatePicker
                              id="field-change-approved-at"
                              value={changeForm.approvedAt}
                              onChange={(nextDate) => setChangeForm((current) => ({ ...current, approvedAt: nextDate }))}
                              required
                              className="h-10 text-control"
                            />
                          </FormField>
                        </div>
                        <FormField label="变更原因" htmlFor="field-change-reason" required>
                          <Textarea
                            id="field-change-reason"
                            value={changeForm.reason}
                            onChange={(event) => setChangeForm((current) => ({ ...current, reason: event.target.value }))}
                            required
                            className="min-h-20 text-control"
                          />
                        </FormField>
                        <FormField label="影响范围" htmlFor="field-change-scope" required>
                          <Textarea
                            id="field-change-scope"
                            value={changeForm.scope}
                            onChange={(event) => setChangeForm((current) => ({ ...current, scope: event.target.value }))}
                            required
                            className="min-h-20 text-control"
                          />
                        </FormField>
                        <Button type="submit">关联批准结果</Button>
                      </form>
                    ) : null}

                    {issueChange?.status === '已批准' ? (
                      <div className="space-y-3 border-b border-border p-4">
                        <SectionHeading level={3} title="关联已完成成果并启动校审" />
                        <p className="text-supporting leading-relaxed text-muted-foreground">
                          系统只允许重开已完成质量审查的任务；新的成果提交将带上该变更编号，经两级校审。
                        </p>
                        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                          <Select
                            label="成果任务"
                            size="wide"
                            value={changeTaskId}
                            onChange={setChangeTaskId}
                            options={[
                              { value: '', label: '选择已完成质量审查的任务' },
                              ...approvedClosedTasks.map((task) => ({ value: task.id, label: task.title })),
                            ]}
                          />
                          <Button
                            type="button"
                            disabled={!changeTaskId}
                            onClick={() =>
                              withError(
                                () => actions.linkChangeToTask(issueChange.id, actorId, changeTaskId),
                                '任务已受控重开；需完成两级校审后才能现场反馈。',
                              )
                            }
                          >
                            关联任务并校审
                          </Button>
                        </div>
                      </div>
                    ) : null}

                    {(issue.status === '专业处理中' || issue.status === '待现场确认') && isRepresentative && issue.response && (!issue.needsDesignChange || issueChange?.status === '已通过校审') ? (
                      <div className="space-y-3 border-b border-border bg-muted/20 p-4">
                        <SectionHeading level={3} title="现场反馈与确认" />
                        <FormField label="反馈内容" htmlFor="field-issue-feedback" required>
                          <Textarea
                            id="field-issue-feedback"
                            value={feedbackNote}
                            onChange={(event) => setFeedbackNote(event.target.value)}
                            placeholder="记录已向现场反馈的处理结论"
                            className="min-h-20 text-control"
                          />
                        </FormField>
                        <div className="flex flex-wrap items-end gap-3">
                          <Button
                            variant="outline"
                            type="button"
                            onClick={() =>
                              withError(
                                () => actions.sendFieldFeedback(issue.id, actorId, feedbackNote),
                                '已发送反馈，待现场确认。',
                              )
                            }
                          >
                            发送反馈
                          </Button>
                          <FormField label="现场确认说明" htmlFor="field-issue-close" required className="min-w-[220px] flex-1">
                            <Input
                              id="field-issue-close"
                              value={closeNote}
                              onChange={(event) => setCloseNote(event.target.value)}
                              placeholder="记录现场复核结果"
                              className="h-10 text-control"
                            />
                          </FormField>
                          <Button
                            type="button"
                            onClick={() =>
                              withError(() => {
                                if (!issue.fieldFeedback) actions.sendFieldFeedback(issue.id, actorId, feedbackNote)
                                actions.confirmFieldIssue(issue.id, actorId, closeNote)
                                setFeedbackNote('')
                                setCloseNote('')
                              }, '现场问题已确认关闭。')
                            }
                            className="gap-1.5"
                          >
                            <Check size={14} />
                            确认并关闭
                          </Button>
                        </div>
                      </div>
                    ) : null}

                    {issue.status === '已关闭' ? (
                      <Notice
                        tone="success"
                        icon={Check}
                        title="现场问题已关闭"
                        className="rounded-none border-x-0 border-t-0 p-4 [&>svg]:size-4"
                      >
                        {issue.fieldConfirmedAt?.slice(0, 16).replace('T', ' ')} · {peopleById.get(issue.fieldConfirmedBy ?? '')}
                      </Notice>
                    ) : null}

                    {issue.status === '待变更校审' ? (
                      <Notice tone="warning" className="rounded-none border-x-0 border-t-0 p-4">
                        现场反馈和关闭被阻断，直到关联批准变更任务完成两级校审。
                      </Notice>
                    ) : null}
                  </div>
                ) : (
                  <div className="flex min-h-[360px] flex-col">
                    <DetailPlaceholder
                      icon={<MapPin size={22} strokeWidth={1.5} aria-hidden="true" />}
                      title="选择现场问题"
                      detail="从左侧选择一条现场问题，查看定位、专业处理意见和变更证据。"
                      items={[
                        {
                          icon: <NotebookPen size={15} aria-hidden="true" />,
                          title: '问题与定位',
                          detail: '核对问题描述、现场位置和提出人。',
                        },
                        {
                          icon: <ShieldAlert size={15} aria-hidden="true" />,
                          title: '处理与变更',
                          detail: '查看专业答复，以及需要关联的设计变更。',
                        },
                      ]}
                    />
                  </div>
                )}
                </ScrollArea>
              </Panel>
            </WorkspaceSplit>
          </TabsContent>

          <TabsContent value="logs" aria-label="日志与备忘录" className="m-0 min-h-0 flex-1 overflow-hidden">
            <ScrollArea className="h-full min-h-0" contentClassName="grid gap-5 p-4 lg:grid-cols-2 items-start">
              <section aria-label="工程设代日志" className="min-w-0 space-y-4">
                <SectionHeading
                  title="工程设代日志"
                  badge={<ToneBadge tone="brand">{logs.length} 条</ToneBadge>}
                />
                <form className="space-y-4 rounded-xl border border-border bg-card p-4" onSubmit={saveLog}>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <FormField label="记录日期" htmlFor="field-log-date" required>
                      <DatePicker
                        id="field-log-date"
                        value={logForm.date}
                        onChange={(nextDate) => setLogForm((current) => ({ ...current, date: nextDate }))}
                        required
                        className="h-10 w-full text-control"
                      />
                    </FormField>
                    <Select
                      label="天气"
                      size="standard"
                      className="w-full"
                      value={logForm.weather}
                      onChange={(value) => setLogForm((current) => ({ ...current, weather: value }))}
                      options={['晴', '阴', '雨', '雪', '雾', '风'].map((value) => ({ value, label: value }))}
                    />
                  </div>
                  <FormField label="工作日志正文" htmlFor="field-log-content" required>
                    <Textarea
                      id="field-log-content"
                      value={logForm.content}
                      onChange={(event) => setLogForm((current) => ({ ...current, content: event.target.value }))}
                      required
                      className="min-h-24 text-control"
                    />
                  </FormField>
                  <Select
                    label="关联问题"
                    className="w-full"
                    value={logForm.issueId}
                    onChange={(value) => setLogForm((current) => ({ ...current, issueId: value }))}
                    options={[
                      { value: '', label: '不关联具体问题' },
                      ...issues.map((item) => ({ value: item.id, label: `${item.issueNo} · ${item.title}` })),
                    ]}
                  />
                  <Button type="submit">保存设代日志</Button>
                </form>

                <div className="space-y-2.5">
                  {visibleLogs.map((log) => (
                    <article key={log.id} className="rounded-xl border border-border bg-card p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <strong className="text-control font-semibold text-foreground">
                          {log.date} · {log.weather}
                        </strong>
                        <small className="text-supporting text-muted-foreground">
                          {peopleById.get(log.authorId)} · {log.issueIds.length} 个关联问题
                        </small>
                      </div>
                      <p className="mt-1.5 text-control leading-relaxed break-words whitespace-pre-wrap text-muted-foreground">{log.content}</p>
                      <span className="mt-1.5 block text-supporting text-muted-foreground">
                        {log.issueIds.map((id) => issues.find((item) => item.id === id)?.issueNo).filter(Boolean).join('、') || '未关联问题'}
                      </span>
                    </article>
                  ))}
                  {!visibleLogs.length ? (
                    <Empty
                      title={search.trim() ? '没有匹配的设代日志' : '暂无设代日志'}
                      detail="记录日期、天气、工作内容和关联问题。"
                      className="min-h-[200px]"
                    />
                  ) : null}
                </div>
              </section>

              <aside aria-label="工程设代备忘录" className="min-w-0 space-y-4">
                <SectionHeading
                  title="工程设代备忘录"
                  badge={<ToneBadge tone="neutral">{memos.length} 份</ToneBadge>}
                  icon={FileText}
                />
                <form className="space-y-4 rounded-xl border border-border bg-card p-4" onSubmit={saveMemo}>
                  <FormField label="关联问题">
                    <SelectControl
                      label="备忘录关联问题"
                      value={memoForm.issueId}
                      onChange={(value) => setMemoForm((current) => ({ ...current, issueId: value }))}
                      options={[
                        { value: '', label: '选择问题记录' },
                        ...issues.map((item) => ({ value: item.id, label: `${item.issueNo} · ${item.title}` })),
                      ]}
                      className="w-full"
                    />
                  </FormField>
                  <FormField label="收件单位" htmlFor="field-memo-recipient" required>
                    <Input
                      id="field-memo-recipient"
                      value={memoForm.recipient}
                      onChange={(event) => setMemoForm((current) => ({ ...current, recipient: event.target.value }))}
                      required
                      className="h-10 text-control"
                    />
                  </FormField>
                  <FormField label="备忘录正文" htmlFor="field-memo-content" required>
                    <Textarea
                      id="field-memo-content"
                      value={memoForm.content}
                      onChange={(event) => setMemoForm((current) => ({ ...current, content: event.target.value }))}
                      required
                      className="min-h-24 text-control"
                    />
                  </FormField>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <FormField label="校核记录" htmlFor="field-memo-checked" required>
                      <Input
                        id="field-memo-checked"
                        value={memoForm.checkedBy}
                        onChange={(event) => setMemoForm((current) => ({ ...current, checkedBy: event.target.value }))}
                        required
                        className="h-10 text-control"
                      />
                    </FormField>
                    <FormField label="签发记录" htmlFor="field-memo-issued" required>
                      <Input
                        id="field-memo-issued"
                        value={memoForm.issuedBy}
                        onChange={(event) => setMemoForm((current) => ({ ...current, issuedBy: event.target.value }))}
                        required
                        className="h-10 text-control"
                      />
                    </FormField>
                  </div>
                  <Button variant="outline" type="submit">
                    保存备忘录
                  </Button>
                </form>

                <div className="space-y-2.5">
                  {visibleMemos.map((memo) => (
                    <article key={memo.id} className="rounded-xl border border-border bg-muted/30 p-3.5">
                      <strong className="block text-control font-semibold break-words text-foreground">{memo.recipient}</strong>
                      <p className="mt-1.5 text-control leading-relaxed break-words whitespace-pre-wrap text-muted-foreground">{memo.content}</p>
                      <small className="mt-1.5 block text-supporting text-muted-foreground">
                        拟稿 {peopleById.get(memo.preparedBy) ?? memo.preparedBy} · 校核 {memo.checkedBy} · 签发 {memo.issuedBy}
                      </small>
                    </article>
                  ))}
                  {!visibleMemos.length ? (
                    <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-supporting leading-relaxed text-muted-foreground">
                      备忘录需关联现场问题，固定保留拟稿、校核与签发信息。
                    </p>
                  ) : null}
                </div>
              </aside>
            </ScrollArea>
          </TabsContent>
        </Tabs>


    </PageLayout>
  )
}
