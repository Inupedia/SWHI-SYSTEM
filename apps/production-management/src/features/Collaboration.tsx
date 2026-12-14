import { ScrollArea } from '@swhi/system-ui/ui/scroll-area'
import {
  WorkspaceSearch,
  WorkspaceSplit,
  WorkspaceTabs,
  WorkspaceToolbar,
} from '@swhi/system-ui/patterns/workspace'
import { SelectionList, SelectionListEmpty, SelectionRow } from '@swhi/system-ui/patterns/selection-list'
import { matchesWorkspaceSearch } from '@swhi/system-ui/lib/workspace-search'
import { useId, useState, type FormEvent } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowRight,
  Check,
  ChevronDown,
  FilePlus2,
  FileText,
  MessageCircle,
  Send,
  UsersRound,
  X,
} from '@swhi/system-ui/icons'
import { useShallow } from 'zustand/react/shallow'
import { notify, messageOf } from '@swhi/system-ui/lib/feedback'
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
  SegmentedControl,
  SelectControl,
  Status,
  ToneBadge,
} from '@swhi/system-ui/patterns/patterns'
import { Button } from '@swhi/system-ui/ui/button'
import { FormField } from '@swhi/system-ui/patterns/form'
import { Tabs, TabsContent, TabsTrigger } from '@swhi/system-ui/ui/tabs'
import { DatePicker } from '@swhi/system-ui/ui/date-picker'
import { Input } from '@swhi/system-ui/ui/input'
import { FileInput } from '@swhi/system-ui/ui/file-input'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@swhi/system-ui/ui/collapsible'
import { useProduction } from '@/stores/production'
import { useWorkflow } from '@/stores/workflow'
import { isLeafTask } from '@/app/utils'
import type { HandoffBatch } from '@/types/domain'
import type { NewWorkflowFile } from '@/services/task-workflow'
import type { HandoffDraftInput } from '@/services/collaboration'

const bytes = (size: number) => size < 1024 * 1024 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`

export function Collaboration() {
  const { projectId = '', stageId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const handoffParam = params.get('handoff')
  const requestedTab = params.get('tab')
  const tab: 'requests' | 'handoffs' =
    requestedTab === 'handoffs' || (requestedTab !== 'requests' && Boolean(handoffParam))
      ? 'handoffs'
      : 'requests'
  const search = params.get('q') ?? ''
  const setSearch = (value: string) => setParams((current) => {
    const next = new URLSearchParams(current)
    if (value) next.set('q', value)
    else next.delete('q')
    return next
  }, { replace: true })
  const [creating, setCreating] = useState(false)
  const [handoffDirection, setHandoffDirection] = useState<'all' | 'send' | 'receive'>('all')
  const data = useProduction((state) => state.data)
  const actorId = useProduction((state) => state.actorId)
  const project = data?.projects.find((item) => item.id === projectId)
  const stage = data?.stages.find((item) => item.id === stageId && item.projectId === projectId)
  const appointments = data?.teamAppointments.filter((item) => item.projectId === projectId && item.stageId === stageId && item.active) ?? []
  const disciplines = data?.disciplines ?? []
  const people = data?.people ?? []
  const workflow = useWorkflow((state) => state.data)
  const actions = useWorkflow(useShallow((state) => ({
    createCoordination: state.createCoordination, assignCoordination: state.assignCoordination,
    replyCoordination: state.replyCoordination, confirmCoordination: state.confirmCoordination,
    escalateCoordination: state.escalateCoordination, createHandoff: state.createHandoff,
    sendHandoff: state.sendHandoff, decideHandoffReceipt: state.decideHandoffReceipt,
  })))
  const [requestForm, setRequestForm] = useState({ sourceTaskId: '', title: '', description: '', neededCondition: '', dueDate: '' })
  const [responseForm, setResponseForm] = useState({ disciplineId: '', personId: '', note: '' })
  const [reply, setReply] = useState('')
  const [confirmNote, setConfirmNote] = useState('')
  const [handoffDraft, setHandoffDraft] = useState<Partial<HandoffDraftInput>>({})
  const [handoffFile, setHandoffFile] = useState<NewWorkflowFile | null>(null)
  const [recipientRows, setRecipientRows] = useState<Array<{ disciplineId: string; personId: string }>>([{ disciplineId: '', personId: '' }])
  const requests = (workflow?.coordinationRequests ?? []).filter((item) => item.projectId === projectId && item.stageId === stageId)
  const batches = (workflow?.handoffBatches ?? []).filter((item) => item.projectId === projectId && item.stageId === stageId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const allWorkflowTasks = workflow?.tasks ?? []
  const tasks = allWorkflowTasks.filter((task) => task.projectId === projectId && task.stageId === stageId && task.dispatchState === '已派工' && isLeafTask(task, allWorkflowTasks))
  const requestId = params.get('request')
  const selectedRequest = requests.find((item) => item.id === requestId) ?? requests[0]
  const batchId = params.get('batch') ?? handoffParam
  const selectedBatch = batches.find((item) => item.id === batchId) ?? batches[0]
  const selectedTask = tasks.find((item) => item.id === selectedRequest?.sourceTaskId)
  const assignments = workflow?.assignments ?? []
  const peopleById = new Map(people.map((person) => [person.id, person.name]))
  const visibleRequests = requests.filter((item) => matchesWorkspaceSearch(search, item.title))
  const visibleBatches = batches.filter((item) => matchesWorkspaceSearch(search, item.title, item.versionNo, item.file.filename))
  const disciplineById = new Map(disciplines.map((discipline) => [discipline.id, discipline.name]))
  const requestTodoCount = requests.filter((item) => item.status !== '已解决').length
  const handoffTodoCount = batches.flatMap((batch) => batch.receipts).filter((receipt) => receipt.recipientId === actorId && receipt.status === '待接收').length
  const sourceTaskOptions = tasks.filter((task) => assignments.some((assignment) => assignment.taskId === task.id && assignment.personId === actorId) || appointments.some((appointment) => appointment.personId === actorId && appointment.disciplineId === task.disciplineId && appointment.role === '专业负责人')).map((task) => ({ value: task.id, label: task.title }))
  const withError = (fn: () => void, success?: string) => {
    try {
      fn()
      if (success) notify.success(success)
    } catch (cause) {
      notify.error(messageOf(cause, '操作失败，请稍后重试。'))
    }
  }
  const chooseTab = (next: 'requests' | 'handoffs') => {
    setCreating(false)
    setParams((current) => { const copy = new URLSearchParams(current); copy.set('tab', next); return copy }, { replace: true })
  }
  const setSelectedRequest = (id: string) => {
    if (id !== selectedRequest?.id) {
      setResponseForm({ disciplineId: '', personId: '', note: '' })
      setReply('')
      setConfirmNote('')
    }
    setParams((current) => { const copy = new URLSearchParams(current); copy.set('tab', 'requests'); copy.set('request', id); copy.delete('batch'); return copy }, { replace: true })
  }
  const setSelectedBatch = (id: string) => {
    if (id !== selectedBatch?.id) {
      setReply('')
      setConfirmNote('')
    }
    setParams((current) => { const copy = new URLSearchParams(current); copy.set('tab', 'handoffs'); copy.set('batch', id); copy.delete('request'); return copy }, { replace: true })
  }
  const submitRequest = (event: FormEvent) => {
    event.preventDefault()
    withError(() => {
      const created = actions.createCoordination(actorId, requestForm)
      setSelectedRequest(created.id)
      setCreating(false)
      setRequestForm({ sourceTaskId: '', title: '', description: '', neededCondition: '', dueDate: '' })
    }, '协同需求已提交至提出专业负责人，尚未产生正式提资单。')
  }
  const onCreateHandoff = (event: FormEvent) => {
    event.preventDefault()
    withError(() => {
      const sourceTaskId = handoffDraft.sourceTaskId ?? ''
      const task = tasks.find((item) => item.id === sourceTaskId)
      if (!task || !handoffFile) throw new Error('请先选择来源任务和成果文件。')
      const created = actions.createHandoff(actorId, {
        sourceTaskId, title: handoffDraft.title ?? '', contentDepth: handoffDraft.contentDepth ?? '',
        effectiveObject: handoffDraft.effectiveObject ?? '', requiredDate: handoffDraft.requiredDate ?? '',
        impactNote: handoffDraft.impactNote ?? '', file: handoffFile,
        recipients: recipientRows.filter((item) => item.disciplineId && item.personId),
        basedOnBatchId: handoffDraft.basedOnBatchId,
      })
      setSelectedBatch(created.id)
      setCreating(false)
      setHandoffDraft({})
      setHandoffFile(null)
      setRecipientRows([{ disciplineId: '', personId: '' }])
      return created
    }, '提资批次已保存为草稿，检查齐套后再发送。')
  }
  const startNewHandoff = (parent?: HandoffBatch) => {
    setParams((current) => { const copy = new URLSearchParams(current); copy.set('tab', 'handoffs'); return copy }, { replace: true })
    setCreating(true)
    setHandoffDraft(parent ? {
      sourceTaskId: parent.sourceTaskId, title: parent.title, contentDepth: parent.contentDepth,
      effectiveObject: parent.effectiveObject, requiredDate: parent.requiredDate,
      impactNote: '', basedOnBatchId: parent.id,
    } : { sourceTaskId: sourceTaskOptions[0]?.value ?? '' })
    setRecipientRows(parent?.receipts.map((receipt) => ({ disciplineId: receipt.recipientDisciplineId, personId: receipt.recipientId })) ?? [{ disciplineId: '', personId: '' }])
    setHandoffFile(null)
  }
  if (!project || !stage) return (
    <PageLayout>
      <Panel>
        <div className="p-4">
          <Empty title="项目或阶段不存在" detail="请从项目列表重新打开跨专业协同。" />
        </div>
      </Panel>
    </PageLayout>
  )
  const taskDiscipline = selectedTask?.disciplineId
  const responseDisciplines = disciplines.filter((item) => item.id !== taskDiscipline)
  const responsePeople = appointments.filter((item) => item.disciplineId === responseForm.disciplineId)
  const isRequestLead = selectedRequest ? appointments.some((item) => item.personId === actorId && item.role === '专业负责人' && item.disciplineId === selectedTask?.disciplineId) : false
  const isRequestRaisedBy = selectedRequest?.raisedBy === actorId
  const isResponsePerson = selectedRequest?.responsePersonId === actorId
  const isProjectLead = project.leadId === actorId

  return (
    <PageLayout>
      <PageHeader
        title="跨专业协同"
      >
        <Button
              type="button"
              size="sm"
              className="h-9"
              onClick={() => {
                setCreating((value) => !value)
              }}
            >
              {tab === 'requests' ? '+ 发起协同需求' : '+ 编制提资'}
            </Button>
      </PageHeader>

      <div className="grid shrink-0 grid-cols-3 gap-2 sm:gap-3">
        <MetricCard compact label="未解决需求" value={requestTodoCount} icon={MessageCircle} tone={requestTodoCount ? 'warning' : 'neutral'} />
        <MetricCard compact label="提资批次" value={batches.length} icon={FileText} tone="info" />
        <MetricCard compact label="待我签收" value={handoffTodoCount} icon={UsersRound} tone={handoffTodoCount ? 'danger' : 'neutral'} />
      </div>

      <div className="flex shrink-0 items-center gap-2 px-0.5 text-supporting text-muted-foreground">
        <UsersRound size={14} className="shrink-0" aria-hidden="true" />
        <span>答复不等于正式交接；提资接收授权只覆盖指定版本。</span>
      </div>


        <Tabs
          value={tab}
          onValueChange={(value) => chooseTab(value as 'requests' | 'handoffs')}
          className="flex min-h-0 flex-1 flex-col gap-3"
        >
          <WorkspaceToolbar
            standalone
            compactViewsLabel={tab === 'requests' ? '协同需求' : '提资收发'}
            views={
              <WorkspaceTabs aria-label="协同内容">
                <TabsTrigger value="requests" className="h-8 gap-1.5 px-3 text-control">
                  <MessageCircle size={14} aria-hidden="true" />
                  协同需求
                  <span className="rounded-full bg-muted px-1.5 text-supporting font-medium tabular text-muted-foreground">
                    {requestTodoCount}
                  </span>
                </TabsTrigger>
                <TabsTrigger value="handoffs" className="h-8 gap-1.5 px-3 text-control">
                  <FileText size={14} aria-hidden="true" />
                  提资收发
                  <span className="rounded-full bg-muted px-1.5 text-supporting font-medium tabular text-muted-foreground">
                    {batches.length}
                  </span>
                </TabsTrigger>
              </WorkspaceTabs>
            }
            search={
              <WorkspaceSearch
                id="collaboration-search"
                label="搜索协同记录"
                placeholder="标题或提资编号"
                value={search}
                onChange={setSearch}
              />
            }
          />

          <TabsContent value="requests" aria-label="协同需求" tabIndex={0} className="m-0 min-h-0 flex-1 overflow-hidden focus-visible:outline-none">
            <WorkspaceSplit className="h-full">
              <SelectionList
                title="协同需求"
                count={`${visibleRequests.length} 项`}
                icon={<MessageCircle />}
                ariaLabel="协同需求列表"
                empty={
                  visibleRequests.length ? undefined : (
                    <SelectionListEmpty
                      title={search.trim() ? '没有匹配的协同需求' : '暂无协同需求'}
                      detail={search.trim() ? '调整搜索条件后再试。' : '发起协同需求后会显示在这里。'}
                    />
                  )
                }
              >
                {visibleRequests.map((request) => {
                  const active = selectedRequest?.id === request.id && !creating
                  return (
                    <SelectionRow
                      key={request.id}
                      selected={active}
                      onClick={() => { setCreating(false); setSelectedRequest(request.id) }}
                      overline={<Status value={request.status} />}
                      title={request.title}
                      status={<span className="tabular">{request.dueDate}</span>}
                      meta={tasks.find((task) => task.id === request.sourceTaskId)?.title ?? '来源任务'}
                      footer={`${request.entries.length} 条往返记录`}
                    />
                  )
                })}
              </SelectionList>

              <Panel className="flex min-h-0 min-w-0 flex-col overflow-hidden">
                <ScrollArea key={creating ? 'new-request' : selectedRequest?.id ?? 'empty'} className="app-detail-view min-h-0 flex-1" contentClassName="flex flex-col p-4">
                {creating ? (
                  <form className="space-y-4" onSubmit={submitRequest}>
                    <SectionHeading
                      title="发起协同需求"
                      actions={<ToneBadge tone="brand">新建</ToneBadge>}
                    />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <FormField label="来源任务" required>
                        <SelectControl
                          label="来源任务"
                          value={requestForm.sourceTaskId}
                          onChange={(value) => setRequestForm((current) => ({ ...current, sourceTaskId: value }))}
                          options={[{ value: '', label: '选择本人任命任务' }, ...sourceTaskOptions]}
                        />
                      </FormField>
                      <FormField label="需求主题" htmlFor="collaboration-request-title" required>
                        <Input
                          id="collaboration-request-title"
                          value={requestForm.title}
                          onChange={(event) => setRequestForm((current) => ({ ...current, title: event.target.value }))}
                          className="h-10 text-control"
                          required
                        />
                      </FormField>
                    </div>
                    <FormField label="问题与背景" htmlFor="collaboration-request-description" required>
                      <Textarea
                        id="collaboration-request-description"
                        value={requestForm.description}
                        onChange={(event) => setRequestForm((current) => ({ ...current, description: event.target.value }))}
                        className="min-h-20 text-control"
                        required
                      />
                    </FormField>
                    <FormField label="所需条件 / 回答要求" htmlFor="collaboration-request-condition" required>
                      <Textarea
                        id="collaboration-request-condition"
                        value={requestForm.neededCondition}
                        onChange={(event) => setRequestForm((current) => ({ ...current, neededCondition: event.target.value }))}
                        className="min-h-20 text-control"
                        required
                      />
                    </FormField>
                    <FormField label="要求日期" htmlFor="collaboration-request-due" required className="max-w-[240px]">
                      <DatePicker
                        id="collaboration-request-due"
                        value={requestForm.dueDate}
                        onChange={(nextDate) => setRequestForm((current) => ({ ...current, dueDate: nextDate }))}
                        className="h-10 text-control"
                        required
                      />
                    </FormField>
                    {!sourceTaskOptions.length ? (
                      <Notice tone="warning">
                        当前演示身份没有已派工任务任命；切换到本人任命的设计／校审身份后可发起。
                      </Notice>
                    ) : null}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                      <span className="text-supporting leading-relaxed text-muted-foreground">
                        需求提交后由提出专业负责人明确响应专业和责任人。
                      </span>
                      <Button type="submit" disabled={!sourceTaskOptions.length}>
                        提交需求
                        <Send size={14} aria-hidden="true" />
                      </Button>
                    </div>
                  </form>
                ) : selectedRequest ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-supporting text-muted-foreground">
                          {selectedTask?.title ?? '来源任务'} · <span className="tabular">{selectedRequest.dueDate}</span>
                        </p>
                        <h2 className="mt-1 text-detail-title font-semibold wrap-anywhere text-foreground">
                          {selectedRequest.title}
                        </h2>
                        <p className="mt-1 text-control leading-relaxed text-muted-foreground">{selectedRequest.description}</p>
                      </div>
                      <Status value={selectedRequest.status} />
                    </div>

                    <dl className="grid gap-3 rounded-xl bg-surface-secondary p-4 sm:grid-cols-2">
                      <KeyValue label="提出人">{peopleById.get(selectedRequest.raisedBy)}</KeyValue>
                      <KeyValue label="响应专业">{disciplineById.get(selectedRequest.responseDisciplineId ?? '') ?? '待专业明确'}</KeyValue>
                      <KeyValue label="响应责任人">{peopleById.get(selectedRequest.responsePersonId ?? '') ?? '待分派'}</KeyValue>
                      <KeyValue label="所需条件">{selectedRequest.neededCondition}</KeyValue>
                    </dl>

                    <div>
                      <SectionHeading level={3} title="沟通往返" description={`${selectedRequest.entries.length} 条记录`} />
                      <div className="mt-2.5 divide-y divide-border/80 rounded-xl bg-surface-secondary/75">
                        {selectedRequest.entries.map((entry) => (
                          <article key={entry.id} className="flex gap-3 p-3">
                            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-supporting font-semibold text-accent-foreground">
                              {peopleById.get(entry.actorId)?.slice(0, 1) ?? '人'}
                            </span>
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <header className="flex flex-wrap items-center gap-2">
                                <strong className="text-control font-semibold text-foreground">
                                  {peopleById.get(entry.actorId) ?? '演示身份'}
                                </strong>
                                <ToneBadge tone="neutral">{entry.kind}</ToneBadge>
                                <time className="text-supporting text-muted-foreground" dateTime={entry.createdAt}>
                                  {entry.createdAt.slice(0, 16).replace('T', ' ')}
                                </time>
                              </header>
                              <p className="whitespace-pre-wrap text-control leading-relaxed text-foreground">{entry.content}</p>
                              {entry.files.map((file) => (
                                <span
                                  key={file.id}
                                  className="inline-flex items-center gap-1 rounded-md border border-border bg-muted px-2 py-0.5 text-supporting text-muted-foreground"
                                >
                                  <FileText size={12} aria-hidden="true" />
                                  {file.filename} · {file.versionNo}
                                </span>
                              ))}
                            </div>
                          </article>
                        ))}
                      </div>
                    </div>

                    {selectedRequest.status === '待专业明确' && isRequestLead ? (
                      <section className="space-y-3 border-t border-border/80 pt-4">
                        <SectionHeading level={3} title="明确响应专业与责任人" />
                        <div className="grid gap-3 sm:grid-cols-2">
                          <FormField label="响应专业" required>
                            <SelectControl
                              label="响应专业"
                              value={responseForm.disciplineId}
                              onChange={(value) => setResponseForm({ disciplineId: value, personId: '', note: responseForm.note })}
                              options={[{ value: '', label: '选择响应专业' }, ...responseDisciplines.map((item) => ({ value: item.id, label: item.name }))]}
                            />
                          </FormField>
                          <FormField label="响应人" required>
                            <SelectControl
                              label="响应人"
                              value={responseForm.personId}
                              onChange={(value) => setResponseForm((current) => ({ ...current, personId: value }))}
                              options={[{ value: '', label: '选择有效任命人员' }, ...responsePeople.map((item) => ({ value: item.personId, label: `${peopleById.get(item.personId)} · ${item.responsibility}` }))]}
                              disabled={!responseForm.disciplineId}
                            />
                          </FormField>
                          <FormField label="分派说明" htmlFor="collaboration-assign-note" className="sm:col-span-2">
                            <Input
                              id="collaboration-assign-note"
                              value={responseForm.note}
                              onChange={(event) => setResponseForm((current) => ({ ...current, note: event.target.value }))}
                              placeholder="说明所需资料和答复范围"
                              className="h-10 text-control"
                            />
                          </FormField>
                        </div>
                        <div className="flex justify-end">
                          <Button
                            type="button"
                            disabled={!responseForm.disciplineId || !responseForm.personId}
                            onClick={() => withError(() => { actions.assignCoordination(selectedRequest.id, actorId, responseForm.disciplineId, responseForm.personId, responseForm.note) }, '已指定响应人并生成待答复事项。')}
                          >
                            分派答复
                          </Button>
                        </div>
                      </section>
                    ) : null}

                    {selectedRequest.status === '待答复' && isResponsePerson ? (
                      <section className="space-y-3 border-t border-border/80 pt-4">
                        <SectionHeading level={3} title="答复协同需求" />
                        <FormField label="答复与依据" htmlFor="collaboration-reply" required>
                          <Textarea
                            id="collaboration-reply"
                            value={reply}
                            onChange={(event) => setReply(event.target.value)}
                            placeholder="可记录适用条件、依据及仍需确认的问题"
                            className="min-h-20 text-control"
                          />
                        </FormField>
                        <div className="flex justify-end">
                          <Button
                            type="button"
                            onClick={() => withError(() => { actions.replyCoordination(selectedRequest.id, actorId, reply); setReply('') }, '答复已送提出方核验；尚未生成提资签收。')}
                          >
                            提交答复
                          </Button>
                        </div>
                      </section>
                    ) : null}

                    {selectedRequest.status === '待确认' && isRequestRaisedBy ? (
                      <section className="space-y-3 border-t border-border/80 pt-4">
                        <SectionHeading level={3} title="核验答复" />
                        <FormField label="确认说明" htmlFor="collaboration-confirm-note" required>
                          <Textarea
                            id="collaboration-confirm-note"
                            value={confirmNote}
                            onChange={(event) => setConfirmNote(event.target.value)}
                            placeholder="说明是否解决；未解决时写清补充条件"
                            className="min-h-20 text-control"
                          />
                        </FormField>
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button
                            variant="outline"
                            type="button"
                            onClick={() => withError(() => { actions.confirmCoordination(selectedRequest.id, actorId, false, confirmNote); setConfirmNote('') }, '需求已退回补充，往返记录保留。')}
                          >
                            未解决 · 补充答复
                          </Button>
                          <Button
                            type="button"
                            onClick={() => withError(() => { actions.confirmCoordination(selectedRequest.id, actorId, true, confirmNote); setConfirmNote('') }, '需求已确认解决并回到原任务。')}
                          >
                            <Check size={14} aria-hidden="true" />
                            确认解决
                          </Button>
                        </div>
                      </section>
                    ) : null}

                    {isProjectLead && ['待答复', '待确认'].includes(selectedRequest.status) ? (
                      <Collapsible className="rounded-xl border border-border">
                        <CollapsibleTrigger asChild>
                          <Button variant="ghost" className="group h-10 w-full justify-between px-3 text-control">
                            设总升级协调
                            <ChevronDown size={14} aria-hidden="true" className="transition-transform group-data-[state=open]:rotate-180" />
                          </Button>
                        </CollapsibleTrigger>
                        <CollapsibleContent className="space-y-3 border-t border-border p-3">
                          <FormField label="协调意见" htmlFor="collaboration-escalation-note" required>
                            <Textarea
                              id="collaboration-escalation-note"
                              value={confirmNote}
                              onChange={(event) => setConfirmNote(event.target.value)}
                              className="min-h-20 text-control"
                            />
                          </FormField>
                          <div className="flex justify-end">
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-9"
                              type="button"
                              onClick={() => withError(() => { actions.escalateCoordination(selectedRequest.id, actorId, confirmNote); setConfirmNote('') }, '升级协调记录已保存。')}
                            >
                              记录协调
                            </Button>
                          </div>
                        </CollapsibleContent>
                      </Collapsible>
                    ) : null}

                    <p className="text-supporting leading-relaxed text-muted-foreground">
                      协同确认只关闭需求往返；不自动生成提资批次，也不改变原任务或批准成果。
                    </p>
                  </div>
                ) : (
                  <DetailPlaceholder
                    icon={<MessageCircle size={22} strokeWidth={1.5} aria-hidden="true" />}
                    title="选择一项协同需求"
                    detail="从左侧选择协同需求，查看问题来源、答复责任和完整沟通历史。"
                    items={[
                      {
                        icon: <MessageCircle size={15} aria-hidden="true" />,
                        title: '问题与背景',
                        detail: '确认来源任务、所需条件和要求日期。',
                      },
                      {
                        icon: <UsersRound size={15} aria-hidden="true" />,
                        title: '答复责任',
                        detail: '查看响应专业、责任人和逐条往返记录。',
                      },
                      {
                        icon: <Check size={15} aria-hidden="true" />,
                        title: '协同确认',
                        detail: '关闭往返不等于正式交接，不改变批准成果。',
                      },
                    ]}
                  />
                )}
                </ScrollArea>
              </Panel>
            </WorkspaceSplit>
          </TabsContent>

          <TabsContent value="handoffs" aria-label="提资收发" tabIndex={0} className="m-0 min-h-0 flex-1 overflow-hidden focus-visible:outline-none">
            {(() => {
              const myDisciplines = new Set(
                appointments.filter((a) => a.personId === actorId).map((a) => a.disciplineId),
              )
              const directionalBatches = visibleBatches.filter((batch) => {
                if (handoffDirection === 'send') {
                  return batch.providerId === actorId || myDisciplines.has(batch.providerDisciplineId)
                }
                if (handoffDirection === 'receive') {
                  return batch.receipts.some(
                    (r) => r.recipientId === actorId || myDisciplines.has(r.recipientDisciplineId),
                  )
                }
                return true
              })
              return (
            <div className="flex h-full min-h-0 flex-col gap-3">
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-card px-3 py-2">
                <SegmentedControl
                  label="收资与提资视角"
                  value={handoffDirection}
                  onChange={(value) => setHandoffDirection(value)}
                  options={[
                    ['all', `全部交接（${visibleBatches.length}）`, UsersRound],
                    ['send', '提资（本专业提供）', Send],
                    ['receive', '收资（本专业接收）', FileText],
                  ]}
                />
                <span className="text-supporting text-muted-foreground">
                  同一次交接在提资与收资两侧共享同一记录、版本与签收／退回历史；文字答复不替代正式发送与签收。
                </span>
              </div>
            <WorkspaceSplit className="min-h-0 flex-1">
              <SelectionList
                title={handoffDirection === 'send' ? '提资清单' : handoffDirection === 'receive' ? '收资清单' : '提资收发批次'}
                count={`${directionalBatches.length} 批`}
                icon={<UsersRound />}
                ariaLabel="提资批次列表"
                empty={
                  directionalBatches.length ? undefined : (
                    <SelectionListEmpty
                      title={handoffDirection === 'receive' ? '暂无待接收资料' : '尚无提资批次'}
                      detail="策划发布收资／提资工作包或手动编制提资单后会显示在这里。"
                    />
                  )
                }
              >
                {directionalBatches.map((batch) => {
                  const active = selectedBatch?.id === batch.id && !creating
                  const providerDisc = disciplines.find((d) => d.id === batch.providerDisciplineId)?.name ?? batch.providerDisciplineId
                  const recvDiscs = batch.receipts.map((r) => disciplines.find((d) => d.id === r.recipientDisciplineId)?.name ?? r.recipientDisciplineId).join('、')
                  return (
                    <SelectionRow
                      key={batch.id}
                      selected={active}
                      onClick={() => { setCreating(false); setSelectedBatch(batch.id) }}
                      overline={<span className="font-mono">{batch.versionNo} · {providerDisc} → {recvDiscs}</span>}
                      title={batch.title}
                      status={<Status value={batch.status} />}
                      meta={batch.file.filename || '草稿（发送前需附附件或样例文件）'}
                      footer={`${batch.receipts.filter((item) => item.status === '已接收').length}/${batch.receipts.length} 人已签收`}
                    />
                  )
                })}
              </SelectionList>

              <Panel className="flex min-h-0 min-w-0 flex-col overflow-hidden">
                <ScrollArea key={creating ? 'new-handoff' : selectedBatch?.id ?? 'empty'} className="app-detail-view min-h-0 flex-1" contentClassName="flex flex-col p-4">
                {creating ? (
                  <form className="space-y-4" onSubmit={onCreateHandoff}>
                    <SectionHeading
                      title={handoffDraft.basedOnBatchId ? '换版补发' : '编制提资单'}
                      actions={
                        <ToneBadge tone="brand">
                          {handoffDraft.basedOnBatchId ? `基于 ${(batches.find((item) => item.id === handoffDraft.basedOnBatchId)?.versionNo ?? '')}` : '提资草稿'}
                        </ToneBadge>
                      }
                    />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <FormField label="成果来源任务" required>
                        <SelectControl
                          label="成果来源任务"
                          value={handoffDraft.sourceTaskId ?? ''}
                          onChange={(value) => setHandoffDraft((current) => ({ ...current, sourceTaskId: value }))}
                          options={[{ value: '', label: '选择本人任命任务' }, ...sourceTaskOptions]}
                        />
                      </FormField>
                      <FormField label="提资主题" htmlFor="handoff-title" required>
                        <Input
                          id="handoff-title"
                          value={handoffDraft.title ?? ''}
                          onChange={(event) => setHandoffDraft((current) => ({ ...current, title: event.target.value }))}
                          className="h-10 text-control"
                          required
                        />
                      </FormField>
                      <FormField label="内容深度" htmlFor="handoff-depth" required>
                        <Input
                          id="handoff-depth"
                          value={handoffDraft.contentDepth ?? ''}
                          onChange={(event) => setHandoffDraft((current) => ({ ...current, contentDepth: event.target.value }))}
                          className="h-10 text-control"
                          required
                        />
                      </FormField>
                      <FormField label="要求日期" htmlFor="handoff-required-date" required>
                        <DatePicker
                          id="handoff-required-date"
                          value={handoffDraft.requiredDate ?? ''}
                          onChange={(nextDate) => setHandoffDraft((current) => ({ ...current, requiredDate: nextDate }))}
                          className="h-10 text-control"
                          required
                        />
                      </FormField>
                    </div>
                    <FormField label="适用对象" htmlFor="handoff-effective-object" required>
                      <Input
                        id="handoff-effective-object"
                        value={handoffDraft.effectiveObject ?? ''}
                        onChange={(event) => setHandoffDraft((current) => ({ ...current, effectiveObject: event.target.value }))}
                        className="h-10 text-control"
                        required
                      />
                    </FormField>
                    {handoffDraft.basedOnBatchId ? (
                      <FormField label="换版影响说明" htmlFor="handoff-impact-note" required>
                        <Textarea
                          id="handoff-impact-note"
                          value={handoffDraft.impactNote ?? ''}
                          onChange={(event) => setHandoffDraft((current) => ({ ...current, impactNote: event.target.value }))}
                          className="min-h-20 text-control"
                          required
                        />
                      </FormField>
                    ) : null}

                    <div className="space-y-2">
                      <SectionHeading
                        level={3}
                        title="指定接收人"
                        actions={
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8"
                            type="button"
                            onClick={() => setRecipientRows((current) => [...current, { disciplineId: '', personId: '' }])}
                          >
                            + 增加接收专业
                          </Button>
                        }
                      />
                      {recipientRows.map((recipient, index) => (
                        <div
                          key={index}
                          className="grid gap-2 rounded-lg border border-border p-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
                        >
                          <FormField label={`接收专业 ${index + 1}`}>
                            <SelectControl
                              label={`接收专业 ${index + 1}`}
                              value={recipient.disciplineId}
                              onChange={(value) => setRecipientRows((current) => current.map((item, i) => i === index ? { disciplineId: value, personId: '' } : item))}
                              options={[
                                { value: '', label: '选择专业' },
                                ...disciplines
                                  .filter((item) => item.id !== (tasks.find((task) => task.id === handoffDraft.sourceTaskId)?.disciplineId ?? ''))
                                  .map((item) => ({ value: item.id, label: item.name })),
                              ]}
                            />
                          </FormField>
                          <FormField label={`接收主办 ${index + 1}`}>
                            <SelectControl
                              label={`接收主办 ${index + 1}`}
                              value={recipient.personId}
                              onChange={(value) => setRecipientRows((current) => current.map((item, i) => i === index ? { ...item, personId: value } : item))}
                              options={[
                                { value: '', label: '选择有效任命' },
                                ...appointments
                                  .filter((item) => item.disciplineId === recipient.disciplineId && item.role !== '专业负责人')
                                  .map((item) => ({ value: item.personId, label: `${peopleById.get(item.personId)} · ${item.responsibility}` })),
                              ]}
                              disabled={!recipient.disciplineId}
                            />
                          </FormField>
                          {recipientRows.length > 1 ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="size-10"
                              aria-label="移除接收人"
                              onClick={() => setRecipientRows((current) => current.filter((_, i) => i !== index))}
                            >
                              <X size={14} aria-hidden="true" />
                            </Button>
                          ) : null}
                        </div>
                      ))}
                    </div>

                    <FormField label="受控成果文件（本地文件或预置样例）" htmlFor="handoff-file" required>
                      <div className="space-y-2">
                        <FileInput
                          id="handoff-file"
                          onChange={(event) => {
                            const file = event.target.files?.[0]
                            setHandoffFile(file ? { filename: file.name, size: file.size, changeNote: '' } : null)
                          }}
                        />
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-supporting text-muted-foreground">预置样例附件：</span>
                          {[
                            { filename: '跨专业提资条件单_水工至地质_样例.pdf', size: 1_280_000 },
                            { filename: '坝址地质剖面提资图_样例.dwg', size: 4_560_000 },
                          ].map((sample) => (
                            <Button
                              key={sample.filename}
                              type="button"
                              variant="outline"
                              size="xs"
                              onClick={() => setHandoffFile({ filename: sample.filename, size: sample.size, changeNote: '预置样例附件' })}
                            >
                              + {sample.filename}
                            </Button>
                          ))}
                        </div>
                        {handoffFile ? (
                          <p className="text-supporting text-foreground">
                            已选附件：{handoffFile.filename}（{Math.max(1, Math.round(handoffFile.size / 1024))} KB）
                          </p>
                        ) : (
                          <p className="text-supporting text-muted-foreground">
                            发送前必须选择本地文件或预置样例附件；收资侧将直接展示此附件版本，无需重复选择。
                          </p>
                        )}
                      </div>
                    </FormField>
                    <p className="text-supporting leading-relaxed text-muted-foreground">
                      此处只保存元数据和版本引用；正式文件权限、下载控制和撤权仍由后续服务端实现。
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                      <span className="text-supporting leading-relaxed text-muted-foreground">
                        保存后可检查接收对象，再发送并生成逐人待办。
                      </span>
                      <Button type="submit" disabled={!sourceTaskOptions.length || !handoffFile}>
                        保存提资单
                        <FilePlus2 size={14} aria-hidden="true" />
                      </Button>
                    </div>
                  </form>
                ) : selectedBatch ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-supporting text-muted-foreground">
                          批次 {selectedBatch.batchNo} · {selectedBatch.versionNo} ·{' '}
                          <span className="tabular">
                            {selectedBatch.sentAt ? `发送 ${selectedBatch.sentAt.slice(0, 16).replace('T', ' ')}` : '未发送'}
                          </span>
                        </p>
                        <h2 className="mt-1 text-detail-title font-semibold wrap-anywhere text-foreground">
                          {selectedBatch.title}
                        </h2>
                        <p className="mt-1 text-control leading-relaxed text-muted-foreground">
                          来源任务：{tasks.find((task) => task.id === selectedBatch.sourceTaskId)?.title ?? '已归档任务'} · 提供人：
                          {peopleById.get(selectedBatch.providerId)}
                        </p>
                      </div>
                      <Status value={selectedBatch.status} />
                    </div>

                    <div className="relative flex flex-wrap items-start gap-x-3 gap-y-2 overflow-hidden rounded-xl border border-border bg-card p-3.5">
                      <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-muted/60 text-muted-foreground">
                        <FileText size={17} aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1 basis-[12rem]">
                        <strong className="block break-all text-control font-semibold text-foreground">{selectedBatch.file.filename}</strong>
                        <small className="mt-0.5 block text-supporting text-muted-foreground">
                          {selectedBatch.versionNo} · {bytes(selectedBatch.file.size)} · {selectedBatch.file.changeNote || '无版本说明'}
                        </small>
                      </div>
                      <span className="basis-full text-supporting text-muted-foreground sm:basis-auto">适用：{selectedBatch.effectiveObject}</span>
                    </div>

                    <dl className="grid gap-3 rounded-xl border border-border bg-muted/30 p-3 sm:grid-cols-2">
                      <KeyValue label="内容深度">{selectedBatch.contentDepth}</KeyValue>
                      <KeyValue label="要求日期">
                        <span className="tabular">{selectedBatch.requiredDate}</span>
                      </KeyValue>
                      <KeyValue label="接收专业">
                        {[...new Set(selectedBatch.receipts.map((item) => disciplineById.get(item.recipientDisciplineId)))].join('、')}
                      </KeyValue>
                      <KeyValue label="换版影响">{selectedBatch.impactNote || '首次发送'}</KeyValue>
                    </dl>

                    <div>
                      <SectionHeading
                        level={3}
                        title="接收签收记录"
                        description={`${selectedBatch.receipts.length} 人`}
                      />
                      <div className="mt-2 divide-y divide-border rounded-xl border border-border">
                        {selectedBatch.receipts.map((receipt) => (
                          <article key={receipt.id} className="space-y-2 p-3">
                            <div className="flex flex-wrap items-center gap-3">
                              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-supporting font-semibold text-accent-foreground">
                                {peopleById.get(receipt.recipientId)?.slice(0, 1) ?? '人'}
                              </span>
                              <div className="min-w-0 flex-1">
                                <strong className="block truncate text-control font-medium text-foreground">
                                  {disciplineById.get(receipt.recipientDisciplineId)} · {peopleById.get(receipt.recipientId)}
                                </strong>
                                <small className="mt-0.5 block text-supporting text-muted-foreground">
                                  {receipt.processedAt ? receipt.processedAt.slice(0, 16).replace('T', ' ') : '等待接收主办办理'}
                                </small>
                              </div>
                              <Status value={receipt.status} />
                            </div>
                            {receipt.note ? (
                              <p className="text-control leading-relaxed text-muted-foreground">{receipt.note}</p>
                            ) : null}
                            {receipt.recipientId === actorId && receipt.status === '待接收' ? (
                              <ReceiptActions
                                onDecide={(decision, note) => withError(
                                  () => actions.decideHandoffReceipt(selectedBatch.id, receipt.id, actorId, decision, note),
                                  decision === '已接收' ? '该接收人已签收指定版本。' : '已退回该批次并通知提供人补充。',
                                )}
                              />
                            ) : null}
                          </article>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {selectedBatch.providerId === actorId && selectedBatch.status === '草稿' ? (
                        <Button
                          type="button"
                          onClick={() => withError(() => { actions.sendHandoff(selectedBatch.id, actorId) }, '提资已发送，接收人获得各自独立的签收待办。')}
                        >
                          <Send size={14} aria-hidden="true" />
                          发送提资
                        </Button>
                      ) : null}
                      {selectedBatch.providerId === actorId && selectedBatch.status !== '草稿' ? (
                        <Button variant="outline" type="button" onClick={() => startNewHandoff(selectedBatch)}>
                          换版补发新批次
                          <ArrowRight size={14} aria-hidden="true" />
                        </Button>
                      ) : null}
                    </div>
                    {selectedBatch.basedOnBatchId ? (
                      <p className="text-supporting leading-relaxed text-muted-foreground">
                        本批次基于 {batches.find((item) => item.id === selectedBatch.basedOnBatchId)?.versionNo ?? '旧版本'}；旧批次的签收及退回证据不会修改。
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <DetailPlaceholder
                    icon={<FileText size={22} strokeWidth={1.5} aria-hidden="true" />}
                    title="选择或编制一份提资单"
                    detail="发送后每位指定接收主办分别签收或退回；提资结果会保留版本和回执。"
                    items={[
                      {
                        icon: <FileText size={15} aria-hidden="true" />,
                        title: '提资文件',
                        detail: '核对版本号、文件名和适用专业。',
                      },
                      {
                        icon: <UsersRound size={15} aria-hidden="true" />,
                        title: '接收对象',
                        detail: '查看每位接收主办的签收或退回状态。',
                      },
                    ]}
                  />
                )}
                </ScrollArea>
              </Panel>
            </WorkspaceSplit>
            </div>
              )
            })()}
          </TabsContent>
        </Tabs>


    </PageLayout>
  )
}

function ReceiptActions({ onDecide }: { onDecide: (decision: '已接收' | '已退回', note: string) => void }) {
  const [note, setNote] = useState('')
  const noteId = useId()
  return (
    <div className="rounded-lg border border-border bg-muted/30 p-3">
      <FormField label="核验说明" htmlFor={noteId}>
        <Input
          id={noteId}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="退回时写明缺项或矛盾"
          className="h-10 text-control"
        />
      </FormField>
      <div className="mt-2 flex flex-wrap justify-end gap-2">
        <Button variant="outline" size="sm" className="h-9" type="button" onClick={() => onDecide('已退回', note)}>
          退回补充
        </Button>
        <Button size="sm" className="h-9" type="button" onClick={() => onDecide('已接收', note)}>
          <Check size={13} aria-hidden="true" />
          签收
        </Button>
      </div>
    </div>
  )
}
