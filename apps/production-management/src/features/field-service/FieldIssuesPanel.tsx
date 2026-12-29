import { Camera, MapPin, NotebookPen, ShieldAlert } from '@swhi/system-ui/icons'
import { Panel, ScrollArea, ToneBadge } from '@swhi/system-ui'
import {
  DetailPlaceholder,
  KeyValue,
  SectionHeading,
  SelectionList,
  SelectionListEmpty,
  SelectionRow,
  Status,
  WorkspaceSplit,
} from '@swhi/system-ui/patterns'
import type { NewWorkflowFile } from '@/services/task-workflow'
import type {
  DesignChangeRecord,
  Discipline,
  FieldIssue,
  Task,
  TaskSubmission,
  TeamAppointment,
} from '@/types/domain'
import { FieldIssueActionSections } from './FieldIssueActionSections'
import { FieldIssueCreateForm } from './FieldIssueCreateForm'

interface FieldIssuesPanelProps {
  projectId: string
  stageId: string
  search: string
  creating: boolean
  setCreating: (next: boolean) => void
  visibleIssues: FieldIssue[]
  issue: FieldIssue | undefined
  onSelectIssue: (id: string) => void
  changes: DesignChangeRecord[]
  tasks: Task[]
  submissions: TaskSubmission[]
  disciplines: Discipline[]
  appointments: TeamAppointment[]
  peopleById: Map<string, string>
  disciplineById: Map<string, string>
  actorId: string
  onCreateIssue: (input: {
    projectId: string
    stageId: string
    title: string
    category: FieldIssue['category']
    disciplineId: string
    sourceTaskId: string
    representativeId: string
    location: string
    description: string
    dueDate: string
    files: NewWorkflowFile[]
  }) => void
  onAnswerIssue: (issueId: string, response: string, needsChange: boolean) => void
  onRegisterChange: (
    issueId: string,
    form: {
      type: DesignChangeRecord['type']
      reason: string
      scope: string
      approvalReference: string
      approvedBy: string
      approvedAt: string
    },
  ) => void
  onLinkChangeTask: (changeId: string, taskId: string) => void
  onSendFeedback: (issueId: string, note: string) => void
  onConfirmClose: (issueId: string, feedbackAlreadySent: boolean, feedbackNote: string, closeNote: string) => void
}

export function FieldIssuesPanel({
  projectId,
  stageId,
  search,
  creating,
  setCreating,
  visibleIssues,
  issue,
  onSelectIssue,
  changes,
  tasks,
  submissions,
  disciplines,
  appointments,
  peopleById,
  disciplineById,
  actorId,
  onCreateIssue,
  onAnswerIssue,
  onRegisterChange,
  onLinkChangeTask,
  onSendFeedback,
  onConfirmClose,
}: FieldIssuesPanelProps) {
  const issueChange = issue?.changeRecordId ? changes.find((item) => item.id === issue.changeRecordId) : undefined
  const isLead = issue
    ? appointments.some(
        (item) => item.personId === actorId && item.role === '专业负责人' && item.disciplineId === issue.disciplineId,
      )
    : false
  const isRepresentative = issue?.representativeId === actorId
  const changeReady = Boolean(issue?.needsDesignChange && issue?.response && !issueChange)
  const approvedClosedTasks = tasks.filter((t) => t.state === '已完成' && t.disciplineId === issue?.disciplineId)

  return (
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
                onSelectIssue(item.id)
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
        <ScrollArea key={creating ? 'new-issue' : (issue?.id ?? 'empty')} className="app-detail-view min-h-0 flex-1">
          {creating ? (
            <FieldIssueCreateForm
              projectId={projectId}
              stageId={stageId}
              disciplines={disciplines}
              tasks={tasks}
              appointments={appointments}
              peopleById={peopleById}
              onCreateIssue={onCreateIssue}
            />
          ) : issue ? (
            <div className="divide-y divide-border/80">
              <div className="space-y-2 p-4">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-supporting text-muted-foreground">
                  <span className="font-mono">{issue.issueNo}</span>
                  <Status value={issue.status} />
                  <span>{disciplineById.get(issue.disciplineId)}</span>
                  <span className="tabular">期限 {issue.dueDate}</span>
                </div>
                <h2 className="text-section-title font-semibold leading-snug break-words text-foreground">
                  {issue.title}
                </h2>
                <p className="whitespace-pre-wrap break-words text-control leading-relaxed text-muted-foreground">
                  {issue.description}
                </p>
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
                  <SectionHeading level={3} title="关联设计变更" actions={<Status value={issueChange.status} />} />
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
                      {submissions.find((item) => item.id === issueChange.reviewSubmissionId)?.versionNo ??
                        issueChange.reviewSubmissionId}
                    </p>
                  ) : null}
                </article>
              ) : null}

              <FieldIssueActionSections
                key={issue.id}
                issue={issue}
                issueChange={issueChange}
                isLead={isLead}
                isRepresentative={isRepresentative}
                changeReady={changeReady}
                approvedClosedTasks={approvedClosedTasks}
                peopleById={peopleById}
                onAnswerIssue={onAnswerIssue}
                onRegisterChange={onRegisterChange}
                onLinkChangeTask={onLinkChangeTask}
                onSendFeedback={onSendFeedback}
                onConfirmClose={onConfirmClose}
              />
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
  )
}
