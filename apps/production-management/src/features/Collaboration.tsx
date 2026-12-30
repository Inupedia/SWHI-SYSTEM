import { useState, type FormEvent } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { FileText, MessageCircle, Send, UsersRound } from '@swhi/system-ui/icons'
import { useShallow } from 'zustand/react/shallow'
import {
  AppPage,
  Button,
  PageHeader,
  PageToolbar,
  Panel,
  SearchInput,
  SegmentedControl,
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
import { isLeafTask } from '@/app/utils'
import type { HandoffDraftInput } from '@/services/collaboration'
import type { NewWorkflowFile } from '@/services/task-workflow'
import { useProduction } from '@/stores/production'
import { useWorkflow } from '@/stores/workflow'
import type { HandoffBatch } from '@/types/domain'
import { CoordinationRequestsPanel } from './collaboration/CoordinationRequestsPanel'
import { HandoffBatchesPanel } from './collaboration/HandoffBatchesPanel'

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
  const [handoffDirection, setHandoffDirection] = useState<'all' | 'send' | 'receive'>('all')
  const data = useProduction((state) => state.data)
  const actorId = useProduction((state) => state.actorId)
  const project = data?.projects.find((item) => item.id === projectId)
  const stage = data?.stages.find((item) => item.id === stageId && item.projectId === projectId)
  const appointments =
    data?.teamAppointments.filter((item) => item.projectId === projectId && item.stageId === stageId && item.active) ??
    []
  const disciplines = data?.disciplines ?? []
  const people = data?.people ?? []
  const workflow = useWorkflow((state) => state.data)
  const actions = useWorkflow(
    useShallow((state) => ({
      createCoordination: state.createCoordination,
      assignCoordination: state.assignCoordination,
      replyCoordination: state.replyCoordination,
      confirmCoordination: state.confirmCoordination,
      escalateCoordination: state.escalateCoordination,
      createHandoff: state.createHandoff,
      sendHandoff: state.sendHandoff,
      decideHandoffReceipt: state.decideHandoffReceipt,
    })),
  )

  const [handoffDraft, setHandoffDraft] = useState<Partial<HandoffDraftInput>>({})
  const [handoffFile, setHandoffFile] = useState<NewWorkflowFile | null>(null)
  const [recipientRows, setRecipientRows] = useState<Array<{ disciplineId: string; personId: string }>>([
    { disciplineId: '', personId: '' },
  ])

  const requests = (workflow?.coordinationRequests ?? []).filter(
    (item) => item.projectId === projectId && item.stageId === stageId,
  )
  const batches = (workflow?.handoffBatches ?? [])
    .filter((item) => item.projectId === projectId && item.stageId === stageId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const allWorkflowTasks = workflow?.tasks ?? []
  const tasks = allWorkflowTasks.filter(
    (task) =>
      task.projectId === projectId &&
      task.stageId === stageId &&
      task.dispatchState === '已派工' &&
      isLeafTask(task, allWorkflowTasks),
  )
  const requestId = params.get('request')
  const selectedRequest = requests.find((item) => item.id === requestId) ?? requests[0]
  const batchId = params.get('batch') ?? handoffParam
  const selectedBatch = batches.find((item) => item.id === batchId) ?? batches[0]
  const assignments = workflow?.assignments ?? []
  const peopleById = new Map(people.map((person) => [person.id, person.name]))
  const visibleRequests = requests.filter((item) => matchesWorkspaceSearch(search, item.title))
  const visibleBatches = batches.filter((item) =>
    matchesWorkspaceSearch(search, item.title, item.versionNo, item.file.filename),
  )
  const disciplineById = new Map(disciplines.map((discipline) => [discipline.id, discipline.name]))
  const requestTodoCount = requests.filter((item) => item.status !== '已解决').length
  const handoffTodoCount = batches
    .flatMap((batch) => batch.receipts)
    .filter((receipt) => receipt.recipientId === actorId && receipt.status === '待接收').length
  const sourceTaskOptions = tasks
    .filter(
      (task) =>
        assignments.some((assignment) => assignment.taskId === task.id && assignment.personId === actorId) ||
        appointments.some(
          (appointment) =>
            appointment.personId === actorId &&
            appointment.disciplineId === task.disciplineId &&
            appointment.role === '专业负责人',
        ),
    )
    .map((task) => ({ value: task.id, label: task.title }))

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
    setParams(
      (current) => {
        const copy = new URLSearchParams(current)
        copy.set('tab', next)
        return copy
      },
      { replace: true },
    )
  }

  const setSelectedRequest = (id: string) => {
    setParams(
      (current) => {
        const copy = new URLSearchParams(current)
        copy.set('tab', 'requests')
        copy.set('request', id)
        copy.delete('batch')
        return copy
      },
      { replace: true },
    )
  }

  const setSelectedBatch = (id: string) => {
    setParams(
      (current) => {
        const copy = new URLSearchParams(current)
        copy.set('tab', 'handoffs')
        copy.set('batch', id)
        copy.delete('request')
        return copy
      },
      { replace: true },
    )
  }

  const onCreateHandoff = (event: FormEvent) => {
    event.preventDefault()
    withError(() => {
      const sourceTaskId = handoffDraft.sourceTaskId ?? ''
      const task = tasks.find((item) => item.id === sourceTaskId)
      if (!task || !handoffFile) throw new Error('请先选择来源任务和成果文件。')
      const created = actions.createHandoff(actorId, {
        sourceTaskId,
        title: handoffDraft.title ?? '',
        contentDepth: handoffDraft.contentDepth ?? '',
        effectiveObject: handoffDraft.effectiveObject ?? '',
        requiredDate: handoffDraft.requiredDate ?? '',
        impactNote: handoffDraft.impactNote ?? '',
        file: handoffFile,
        recipients: recipientRows.filter((item) => item.disciplineId && item.personId),
        basedOnBatchId: handoffDraft.basedOnBatchId,
      })
      setSelectedBatch(created.id)
      setCreating(false)
      setHandoffDraft({})
      setHandoffFile(null)
      setRecipientRows([{ disciplineId: '', personId: '' }])
    }, '提资批次已保存为草稿，检查齐套后再发送。')
  }

  const startNewHandoff = (parent?: HandoffBatch) => {
    setParams(
      (current) => {
        const copy = new URLSearchParams(current)
        copy.set('tab', 'handoffs')
        return copy
      },
      { replace: true },
    )
    setCreating(true)
    setHandoffDraft(
      parent
        ? {
            sourceTaskId: parent.sourceTaskId,
            title: parent.title,
            contentDepth: parent.contentDepth,
            effectiveObject: parent.effectiveObject,
            requiredDate: parent.requiredDate,
            impactNote: '',
            basedOnBatchId: parent.id,
          }
        : { sourceTaskId: sourceTaskOptions[0]?.value ?? '' },
    )
    setRecipientRows(
      parent?.receipts.map((receipt) => ({
        disciplineId: receipt.recipientDisciplineId,
        personId: receipt.recipientId,
      })) ?? [{ disciplineId: '', personId: '' }],
    )
    setHandoffFile(null)
  }

  if (!project || !stage) {
    return (
      <AppPage layout="viewport">
        <Panel className="p-4">
          <Empty title="项目或阶段不存在" detail="请从项目列表重新打开跨专业协同。" />
        </Panel>
      </AppPage>
    )
  }

  return (
    <AppPage layout="viewport">
      <PageHeader
        title="跨专业协同"
        meta={
          <>
            <ToneBadge tone={requestTodoCount ? 'warning' : 'neutral'}>未解决需求 {requestTodoCount}</ToneBadge>
            <ToneBadge tone="info">提资 {batches.length} 批</ToneBadge>
            {handoffTodoCount > 0 ? <ToneBadge tone="danger">待我签收 {handoffTodoCount}</ToneBadge> : null}
          </>
        }
        actions={
          <Button type="button" onClick={() => setCreating((value) => !value)}>
            {tab === 'requests' ? '+ 发起协同需求' : '+ 编制提资'}
          </Button>
        }
      />

      <Tabs
        value={tab}
        onValueChange={(value) => chooseTab(value as 'requests' | 'handoffs')}
        className="flex min-h-0 flex-1 flex-col gap-3"
      >
        <PageToolbar
          variant="standalone"
          start={
            <TabsList aria-label="协同内容">
              <TabsTrigger value="requests" className="gap-1.5 px-3">
                <MessageCircle size={14} aria-hidden="true" />
                协同需求
                <span className="rounded-full bg-muted px-1.5 text-supporting font-medium tabular text-muted-foreground">
                  {requestTodoCount}
                </span>
              </TabsTrigger>
              <TabsTrigger value="handoffs" className="gap-1.5 px-3">
                <FileText size={14} aria-hidden="true" />
                提资收发
                <span className="rounded-full bg-muted px-1.5 text-supporting font-medium tabular text-muted-foreground">
                  {batches.length}
                </span>
              </TabsTrigger>
            </TabsList>
          }
          search={
            <SearchInput
              id="collaboration-search"
              aria-label="搜索协同记录"
              placeholder="标题或提资编号"
              value={search}
              onValueChange={setSearch}
            />
          }
          filters={({ isCompact }) =>
            !isCompact && tab === 'handoffs' ? (
              <SegmentedControl
                ariaLabel="收资与提资视角"
                value={handoffDirection}
                onValueChange={(value) => {
                  if (value === 'all' || value === 'send' || value === 'receive') {
                    setHandoffDirection(value)
                  }
                }}
                options={[
                  {
                    value: 'all',
                    label: `全部 ${visibleBatches.length}`,
                    icon: <UsersRound size={14} aria-hidden="true" />,
                  },
                  { value: 'send', label: '提资', icon: <Send size={14} aria-hidden="true" /> },
                  { value: 'receive', label: '收资', icon: <FileText size={14} aria-hidden="true" /> },
                ]}
              />
            ) : null
          }
        />

        <TabsContent
          value="requests"
          aria-label="协同需求"
          tabIndex={0}
          className="m-0 min-h-0 flex-1 overflow-hidden focus-visible:outline-none"
        >
          <CoordinationRequestsPanel
            search={search}
            creating={creating}
            setCreating={setCreating}
            visibleRequests={visibleRequests}
            selectedRequest={selectedRequest}
            onSelectRequest={setSelectedRequest}
            tasks={tasks}
            sourceTaskOptions={sourceTaskOptions}
            disciplines={disciplines}
            appointments={appointments}
            peopleById={peopleById}
            disciplineById={disciplineById}
            actorId={actorId}
            isProjectLead={project.leadId === actorId}
            onCreateCoordination={(form) =>
              withError(() => {
                const created = actions.createCoordination(actorId, form)
                setSelectedRequest(created.id)
                setCreating(false)
              }, '协同需求已提交至提出专业负责人，尚未产生正式提资单。')
            }
            onAssignCoordination={(requestIdValue, disciplineId, personId, note) =>
              withError(
                () => actions.assignCoordination(requestIdValue, actorId, disciplineId, personId, note),
                '已指定响应人并生成待答复事项。',
              )
            }
            onReplyCoordination={(requestIdValue, replyText) =>
              withError(
                () => actions.replyCoordination(requestIdValue, actorId, replyText),
                '答复已送提出方核验；尚未生成提资签收。',
              )
            }
            onConfirmCoordination={(requestIdValue, resolved, note) =>
              withError(
                () => actions.confirmCoordination(requestIdValue, actorId, resolved, note),
                resolved ? '需求已确认解决并回到原任务。' : '需求已退回补充，往返记录保留。',
              )
            }
            onEscalateCoordination={(requestIdValue, note) =>
              withError(() => actions.escalateCoordination(requestIdValue, actorId, note), '升级协调记录已保存。')
            }
          />
        </TabsContent>

        <TabsContent
          value="handoffs"
          aria-label="提资收发"
          tabIndex={0}
          className="m-0 min-h-0 flex-1 overflow-hidden focus-visible:outline-none"
        >
          <HandoffBatchesPanel
            creating={creating}
            setCreating={setCreating}
            handoffDirection={handoffDirection}
            batches={batches}
            visibleBatches={visibleBatches}
            selectedBatch={selectedBatch}
            onSelectBatch={setSelectedBatch}
            tasks={tasks}
            sourceTaskOptions={sourceTaskOptions}
            disciplines={disciplines}
            appointments={appointments}
            peopleById={peopleById}
            disciplineById={disciplineById}
            actorId={actorId}
            handoffDraft={handoffDraft}
            setHandoffDraft={setHandoffDraft}
            handoffFile={handoffFile}
            setHandoffFile={setHandoffFile}
            recipientRows={recipientRows}
            setRecipientRows={setRecipientRows}
            onSubmitHandoff={onCreateHandoff}
            onStartNewHandoff={startNewHandoff}
            onSendHandoff={(id) =>
              withError(() => actions.sendHandoff(id, actorId), '提资已发送，接收人获得各自独立的签收待办。')
            }
            onDecideReceipt={(batchIdValue, receiptId, decision, note) =>
              withError(
                () => actions.decideHandoffReceipt(batchIdValue, receiptId, actorId, decision, note),
                decision === '已接收' ? '该接收人已签收指定版本。' : '已退回该批次并通知提供人补充。',
              )
            }
          />
        </TabsContent>
      </Tabs>
    </AppPage>
  )
}
