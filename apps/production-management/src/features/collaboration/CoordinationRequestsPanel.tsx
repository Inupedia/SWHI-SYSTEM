import { useState, type FormEvent } from 'react'
import { Check, ChevronDown, FileText, MessageCircle, Send, UsersRound } from '@swhi/system-ui/icons'
import {
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  DatePicker,
  Input,
  Panel,
  ScrollArea,
  SelectControl,
  Textarea,
  ToneBadge,
} from '@swhi/system-ui'
import {
  DetailPlaceholder,
  FormField,
  KeyValue,
  Notice,
  SectionHeading,
  SelectionList,
  SelectionListEmpty,
  SelectionRow,
  Status,
  WorkspaceSplit,
} from '@swhi/system-ui/patterns'
import type { CoordinationRequest, Discipline, Task, TeamAppointment } from '@/types/domain'

interface CoordinationRequestsPanelProps {
  search: string
  creating: boolean
  setCreating: (next: boolean) => void
  visibleRequests: CoordinationRequest[]
  selectedRequest: CoordinationRequest | undefined
  onSelectRequest: (id: string) => void
  tasks: Task[]
  sourceTaskOptions: Array<{ value: string; label: string }>
  disciplines: Discipline[]
  appointments: TeamAppointment[]
  peopleById: Map<string, string>
  disciplineById: Map<string, string>
  actorId: string
  isProjectLead: boolean
  onCreateCoordination: (input: {
    sourceTaskId: string
    title: string
    description: string
    neededCondition: string
    dueDate: string
  }) => void
  onAssignCoordination: (requestId: string, disciplineId: string, personId: string, note: string) => void
  onReplyCoordination: (requestId: string, reply: string) => void
  onConfirmCoordination: (requestId: string, resolved: boolean, note: string) => void
  onEscalateCoordination: (requestId: string, note: string) => void
}

export function CoordinationRequestsPanel({
  search,
  creating,
  setCreating,
  visibleRequests,
  selectedRequest,
  onSelectRequest,
  tasks,
  sourceTaskOptions,
  disciplines,
  appointments,
  peopleById,
  disciplineById,
  actorId,
  isProjectLead,
  onCreateCoordination,
  onAssignCoordination,
  onReplyCoordination,
  onConfirmCoordination,
  onEscalateCoordination,
}: CoordinationRequestsPanelProps) {
  const [requestForm, setRequestForm] = useState({
    sourceTaskId: '',
    title: '',
    description: '',
    neededCondition: '',
    dueDate: '',
  })
  const [responseForm, setResponseForm] = useState({ disciplineId: '', personId: '', note: '' })
  const [reply, setReply] = useState('')
  const [confirmNote, setConfirmNote] = useState('')

  const selectedTask = tasks.find((item) => item.id === selectedRequest?.sourceTaskId)
  const taskDiscipline = selectedTask?.disciplineId
  const responseDisciplines = disciplines.filter((item) => item.id !== taskDiscipline)
  const responsePeople = appointments.filter((item) => item.disciplineId === responseForm.disciplineId)
  const isRequestLead = selectedRequest
    ? appointments.some(
        (item) =>
          item.personId === actorId &&
          item.role === '专业负责人' &&
          item.disciplineId === selectedTask?.disciplineId,
      )
    : false
  const isRequestRaisedBy = selectedRequest?.raisedBy === actorId
  const isResponsePerson = selectedRequest?.responsePersonId === actorId

  const submitRequest = (event: FormEvent) => {
    event.preventDefault()
    onCreateCoordination(requestForm)
    setRequestForm({ sourceTaskId: '', title: '', description: '', neededCondition: '', dueDate: '' })
  }

  return (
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
              onClick={() => {
                setCreating(false)
                if (request.id !== selectedRequest?.id) {
                  setResponseForm({ disciplineId: '', personId: '', note: '' })
                  setReply('')
                  setConfirmNote('')
                }
                onSelectRequest(request.id)
              }}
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
        <ScrollArea
          key={creating ? 'new-request' : (selectedRequest?.id ?? 'empty')}
          className="app-detail-view min-h-0 flex-1"
          contentClassName="flex flex-col p-4"
        >
          {creating ? (
            <form className="space-y-4" onSubmit={submitRequest}>
              <SectionHeading title="发起协同需求" actions={<ToneBadge tone="brand">新建</ToneBadge>} />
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
                  onChange={(event) =>
                    setRequestForm((current) => ({ ...current, neededCondition: event.target.value }))
                  }
                  className="min-h-20 text-control"
                  required
                />
              </FormField>
              <FormField label="要求日期" htmlFor="collaboration-request-due" required className="max-w-[240px]">
                <DatePicker
                  id="collaboration-request-due"
                  value={requestForm.dueDate}
                  onChange={(nextDate) => setRequestForm((current) => ({ ...current, dueDate: nextDate }))}
                  required
                />
              </FormField>
              {!sourceTaskOptions.length ? (
                <Notice tone="warning">
                  当前账号暂无已派工任务任命；获得设计或校审任务任命后即可发起协同需求。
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
                  <p className="mt-1 text-control leading-relaxed text-muted-foreground">
                    {selectedRequest.description}
                  </p>
                </div>
                <Status value={selectedRequest.status} />
              </div>

              <dl className="grid gap-3 rounded-xl bg-surface-secondary p-4 sm:grid-cols-2">
                <KeyValue label="提出人">{peopleById.get(selectedRequest.raisedBy)}</KeyValue>
                <KeyValue label="响应专业">
                  {disciplineById.get(selectedRequest.responseDisciplineId ?? '') ?? '待专业明确'}
                </KeyValue>
                <KeyValue label="响应责任人">
                  {peopleById.get(selectedRequest.responsePersonId ?? '') ?? '待分派'}
                </KeyValue>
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
                            {peopleById.get(entry.actorId) ?? '项目成员'}
                          </strong>
                          <ToneBadge tone="neutral">{entry.kind}</ToneBadge>
                          <time className="text-supporting text-muted-foreground" dateTime={entry.createdAt}>
                            {entry.createdAt.slice(0, 16).replace('T', ' ')}
                          </time>
                        </header>
                        <p className="whitespace-pre-wrap text-control leading-relaxed text-foreground">
                          {entry.content}
                        </p>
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
                        options={[
                          { value: '', label: '选择响应专业' },
                          ...responseDisciplines.map((item) => ({ value: item.id, label: item.name })),
                        ]}
                      />
                    </FormField>
                    <FormField label="响应人" required>
                      <SelectControl
                        label="响应人"
                        value={responseForm.personId}
                        onChange={(value) => setResponseForm((current) => ({ ...current, personId: value }))}
                        options={[
                          { value: '', label: '选择有效任命人员' },
                          ...responsePeople.map((item) => ({
                            value: item.personId,
                            label: `${peopleById.get(item.personId)} · ${item.responsibility}`,
                          })),
                        ]}
                        disabled={!responseForm.disciplineId}
                      />
                    </FormField>
                    <FormField label="分派说明" htmlFor="collaboration-assign-note" className="sm:col-span-2">
                      <Input
                        id="collaboration-assign-note"
                        value={responseForm.note}
                        onChange={(event) => setResponseForm((current) => ({ ...current, note: event.target.value }))}
                        placeholder="说明所需资料和答复范围"
                      />
                    </FormField>
                  </div>
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      disabled={!responseForm.disciplineId || !responseForm.personId}
                      onClick={() =>
                        onAssignCoordination(
                          selectedRequest.id,
                          responseForm.disciplineId,
                          responseForm.personId,
                          responseForm.note,
                        )
                      }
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
                      onClick={() => {
                        onReplyCoordination(selectedRequest.id, reply)
                        setReply('')
                      }}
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
                      onClick={() => {
                        onConfirmCoordination(selectedRequest.id, false, confirmNote)
                        setConfirmNote('')
                      }}
                    >
                      未解决 · 补充答复
                    </Button>
                    <Button
                      type="button"
                      onClick={() => {
                        onConfirmCoordination(selectedRequest.id, true, confirmNote)
                        setConfirmNote('')
                      }}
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
                    <Button variant="ghost" className="group w-full justify-between px-3">
                      设总升级协调
                      <ChevronDown
                        size={14}
                        aria-hidden="true"
                        className="transition-transform group-data-[state=open]:rotate-180"
                      />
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
                        type="button"
                        onClick={() => {
                          onEscalateCoordination(selectedRequest.id, confirmNote)
                          setConfirmNote('')
                        }}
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
  )
}
