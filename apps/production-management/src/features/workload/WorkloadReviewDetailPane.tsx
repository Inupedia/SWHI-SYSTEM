import { Link } from 'react-router-dom'
import {
  ArrowLeftRight,
  CalendarRange,
  CheckCheck,
  CircleAlert,
  Clock3,
  FileCheck2,
  Layers3,
  Users,
} from '@swhi/system-ui/icons'
import {
  Avatar,
  AvatarFallback,
  Button,
  Checkbox,
  DatePicker,
  Input,
  Progress,
  ScrollArea,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
  ToneBadge,
  cn,
} from '@swhi/system-ui'
import {
  Empty,
  FormField,
  Notice,
  SectionHeading,
  Status,
  TableViewport,
} from '@swhi/system-ui/patterns'
import { dateText } from '@/app/utils'
import type { WorkloadReviewDetail } from '@/services/dispatch-workload'
import type { PlanNode, Project, Stage, WorkloadPersonEvidence } from '@/types/domain'

const isoToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())

export function emptyEvidence(personId: string): WorkloadPersonEvidence {
  return {
    personId,
    availableDays: null,
    source: '',
    asOfDate: isoToday(),
    assignmentScopeComplete: false,
  }
}

export function WorkloadReviewDetailPane({
  detail,
  project,
  stage,
  packageNode,
  productionManager,
  canReview,
  busy,
  evidence,
  currentCoordinationNote,
  noteInvalid,
  onUpdateEvidence,
  onChangeNote,
  onSubmit,
}: {
  detail: WorkloadReviewDetail | null
  project: Project | null | undefined
  stage: Stage | null | undefined
  packageNode: PlanNode | null | undefined
  productionManager: boolean
  canReview: boolean
  busy: boolean
  evidence: Record<string, WorkloadPersonEvidence>
  currentCoordinationNote: string
  noteInvalid: boolean
  onUpdateEvidence: (personId: string, patch: Partial<WorkloadPersonEvidence>) => void
  onChangeNote: (note: string) => void
  onSubmit: (conclusion: '需协调' | '可安排') => void
}) {
  if (!detail || !project || !stage) {
    return (
      <div aria-label="负荷核对详情" className="flex min-h-0 min-w-0 flex-col bg-card p-4">
        <Empty
          fill
          title="选择一条安排批次"
          detail="从左侧列表选择工作包安排批次，核对人员时间窗、在办任务与协调记录。"
        />
      </div>
    )
  }

  const maxProposedDays = Math.max(
    0.01,
    ...detail.people.map((person) => person.proposedDays),
  )
  const commitmentRows = detail.people.flatMap((person) =>
    detail.commitments
      .filter((item) => item.personId === person.personId)
      .map((item) => ({ person, item })),
  )

  return (
    <div aria-label="负荷核对详情" className="flex min-h-0 min-w-0 flex-col bg-card">
      <div className="shrink-0 border-b border-border px-4 py-3">
        <SectionHeading
          title={`${packageNode?.name ?? '专业工作包'} · 跨项目安排`}
          description={`${project.code} · ${project.name} · ${stage.name} · ${detail.review.baselineVersionId}`}
          actions={<Status value={detail.review.status} />}
        />
      </div>

      <ScrollArea key={detail.review.id} className="app-detail-view min-h-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-border px-4 py-2 text-supporting text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Layers3 size={14} aria-hidden="true" />
            {detail.tasks.length} 项叶任务
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CalendarRange size={14} aria-hidden="true" />
            资源版本 <span className="tabular">{detail.review.resourceRevision}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Users size={14} aria-hidden="true" />
            {detail.people.length} 位人员
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock3 size={14} aria-hidden="true" />
            提交于 {dateText(detail.review.createdAt.slice(0, 10))}
          </span>
        </div>

        <div className="grid gap-2.5 border-b border-border/80 p-4 sm:grid-cols-2">
          {detail.tasks.map((task) => (
            <div key={task.id} className="rounded-md bg-surface-secondary/65 p-3">
              <strong className="block text-control font-medium text-foreground">
                {task.title}
              </strong>
              <span className="mt-1 block text-supporting leading-relaxed text-muted-foreground">
                {dateText(task.plannedStart ?? '')} – {dateText(task.plannedEnd ?? '')} ·{' '}
                <span className="tabular">{task.plannedDays.toFixed(2)}</span> 工日 ·{' '}
                {task.priority ?? '普通'}
              </span>
              <small className="mt-0.5 block text-supporting text-muted-foreground">
                {task.deliverable}
              </small>
            </div>
          ))}
        </div>

        <div className="space-y-3 border-b border-border/80 p-4">
          <SectionHeading level={3} icon={Users} title="按人员核对" />
          <div className="grid gap-3 md:grid-cols-2">
            {detail.people.map((person) => {
              const personEvidence =
                evidence[person.personId] ?? person.evidence ?? emptyEvidence(person.personId)
              const personCommitments = detail.commitments.filter(
                (item) => item.personId === person.personId,
              )
              const flaggedCount = personCommitments.filter(
                (item) =>
                  item.windowRelation === '时间重叠' ||
                  item.windowRelation === '截止日落入时间窗',
              ).length
              const relativeDays = Math.min(
                100,
                Math.round((person.proposedDays / maxProposedDays) * 100),
              )
              return (
                <article
                  key={person.personId}
                  className="space-y-3 rounded-md bg-surface-secondary/65 p-3.5"
                >
                  <div className="flex items-start gap-2.5">
                    <Avatar className="size-8">
                      <AvatarFallback className="bg-accent text-supporting font-medium text-accent-foreground">
                        {person.personName.slice(0, 1)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-control font-semibold text-foreground">
                        {person.personName}
                      </p>
                      <p className="tabular text-supporting text-muted-foreground">
                        本次拟派 {person.proposedDays.toFixed(2)} 工日
                      </p>
                    </div>
                    <ToneBadge tone={flaggedCount ? 'warning' : 'neutral'}>
                      {flaggedCount} 项同窗线索
                    </ToneBadge>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-supporting text-muted-foreground">
                      <span>同批拟派工日占比</span>
                      <span className="tabular text-foreground">{relativeDays}%</span>
                    </div>
                    <Progress
                      value={relativeDays}
                      className="h-1.5"
                      aria-label={`同批拟派工日对比：${person.proposedDays.toFixed(2)} 工日，同批最高 ${maxProposedDays.toFixed(2)} 工日`}
                    />
                  </div>

                  {personCommitments.length === 0 ? (
                    <p className="text-supporting text-muted-foreground">
                      未发现当前可见范围内的其他在办任务。
                    </p>
                  ) : null}

                  {canReview ? (
                    <div className="space-y-2.5 border-t border-border/80 pt-2.5">
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <FormField
                          label="核实后可用工日"
                          htmlFor={`workload-available-${person.personId}`}
                          required
                        >
                          <Input
                            id={`workload-available-${person.personId}`}
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={personEvidence.availableDays ?? ''}
                            onChange={(event) =>
                              onUpdateEvidence(person.personId, {
                                availableDays:
                                  event.target.value === ''
                                    ? null
                                    : Number(event.target.value),
                              })
                            }
                            placeholder="人工核对后填写"
                          />
                        </FormField>
                        <FormField
                          label="数据日期"
                          htmlFor={`workload-asof-${person.personId}`}
                          required
                        >
                          <DatePicker
                            id={`workload-asof-${person.personId}`}
                            value={personEvidence.asOfDate}
                            onChange={(nextDate) =>
                              onUpdateEvidence(person.personId, { asOfDate: nextDate })
                            }
                          />
                        </FormField>
                        <FormField
                          label="可用时间来源"
                          htmlFor={`workload-source-${person.personId}`}
                          required
                          className="sm:col-span-2"
                        >
                          <Input
                            id={`workload-source-${person.personId}`}
                            maxLength={500}
                            value={personEvidence.source}
                            onChange={(event) =>
                              onUpdateEvidence(person.personId, { source: event.target.value })
                            }
                            placeholder="例如：生产管理部核实的驻场计划"
                          />
                        </FormField>
                      </div>
                      <label className="flex items-start gap-2 text-control leading-relaxed text-foreground">
                        <Checkbox
                          className="mt-0.5"
                          checked={personEvidence.assignmentScopeComplete}
                          onCheckedChange={(value) =>
                            onUpdateEvidence(person.personId, {
                              assignmentScopeComplete: value === true,
                            })
                          }
                        />
                        <span>已核对可见范围内该人员的在办／拟派任务</span>
                      </label>
                    </div>
                  ) : null}
                </article>
              )
            })}
          </div>
        </div>

        <div className="space-y-2 border-b border-border p-4">
          <SectionHeading level={3} icon={Layers3} title="跨项目在办与拟派任务" />
          {commitmentRows.length ? (
            <TableViewport
              className="max-h-[420px]"
              aria-label="跨项目在办与拟派任务，可横向滚动查看全部列"
            >
              <Table containerProps={null} className="min-w-[960px] text-control">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-3">人员</TableHead>
                    <TableHead>项目</TableHead>
                    <TableHead>任务</TableHead>
                    <TableHead>阶段 / 岗位</TableHead>
                    <TableHead>截止</TableHead>
                    <TableHead>工日</TableHead>
                    <TableHead className="pr-3">同窗关系</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {commitmentRows.map(({ person, item }) => {
                    const flagged =
                      item.windowRelation === '时间重叠' ||
                      item.windowRelation === '截止日落入时间窗'
                    return (
                      <TableRow
                        key={`${item.personId}-${item.taskId}-${item.role}`}
                        className={cn(flagged && 'bg-warning-soft/40')}
                      >
                        <TableCell className="pl-3">
                          <span className="flex items-center gap-2">
                            <Avatar className="size-6">
                              <AvatarFallback className="bg-accent text-supporting font-medium text-accent-foreground">
                                {person.personName.slice(0, 1)}
                              </AvatarFallback>
                            </Avatar>
                            <span className="truncate text-control font-medium text-foreground">
                              {person.personName}
                            </span>
                          </span>
                        </TableCell>
                        <TableCell>
                          {item.projectCode}
                          <span className="mt-0.5 block text-supporting text-muted-foreground">
                            {item.projectName}
                          </span>
                        </TableCell>
                        <TableCell className="whitespace-normal">{item.title}</TableCell>
                        <TableCell>
                          {item.stageName}
                          <span className="mt-0.5 block text-supporting text-muted-foreground">
                            {item.role}
                          </span>
                        </TableCell>
                        <TableCell className="tabular">
                          {dateText(item.deadline.slice(0, 10))}
                        </TableCell>
                        <TableCell className="text-supporting text-muted-foreground">
                          {item.plannedDays ? (
                            <>
                              <span className="tabular">{item.plannedDays}</span> 工日（按岗位）
                            </>
                          ) : (
                            '未记录'
                          )}
                        </TableCell>
                        <TableCell className="pr-3">
                          <ToneBadge tone={flagged ? 'warning' : 'neutral'}>
                            {item.windowRelation}
                          </ToneBadge>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </TableViewport>
          ) : (
            <Empty
              fill
              title="未发现在办或拟派任务"
              detail="请核实当前可见数据范围的完整性，再提交核对结论。"
            />
          )}
        </div>

        <div className="border-b border-border p-4">
          <FormField label="核对意见与协调记录" htmlFor="workload-coordination" required>
            <Textarea
              id="workload-coordination"
              maxLength={5000}
              aria-invalid={noteInvalid || undefined}
              aria-describedby={noteInvalid ? 'workload-coordination-error' : undefined}
              value={currentCoordinationNote}
              onChange={(event) => onChangeNote(event.target.value)}
              disabled={!canReview}
              placeholder="说明来源完整性、同窗任务协调结果或需调整的人员／时间；信息不足时选择需协调。"
              className="min-h-24 text-control"
            />
            {noteInvalid && (
              <p
                id="workload-coordination-error"
                role="alert"
                className="app-view text-supporting text-danger"
              >
                请填写负荷核对意见或协调记录。
              </p>
            )}
          </FormField>
        </div>

        {!productionManager ? (
          <div className="flex items-start gap-2 border-b border-border bg-surface-secondary/45 px-4 py-2.5 text-supporting text-muted-foreground">
            <FileCheck2 size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>当前账号为只读权限，负荷结论由生产管理岗位核对确认。</span>
          </div>
        ) : null}

        {canReview ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
            <small className="max-w-md text-supporting text-muted-foreground">
              结论绑定当前人员安排修订和资源版本，后续变更将重新触发核对。
            </small>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                type="button"
                disabled={busy}
                onClick={() => onSubmit('需协调')}
              >
                <ArrowLeftRight size={14} />
                需协调并退回
              </Button>
              <Button type="button" disabled={busy} onClick={() => onSubmit('可安排')}>
                <CheckCheck size={14} />
                核对可安排
              </Button>
            </div>
          </div>
        ) : null}

        {detail.review.status === '可安排' ? (
          <Notice
            tone="success"
            icon={CheckCheck}
            className="rounded-none border-x-0 border-t-0 px-4 py-2.5"
          >
            已形成可安排结论，可返回对应工作包执行正式派工。
          </Notice>
        ) : null}

        {detail.review.status === '已失效' ? (
          <Notice
            tone="warning"
            icon={CircleAlert}
            className="rounded-none border-x-0 border-t-0 px-4 py-2.5"
          >
            人员安排或资源版本已变化，需重新提交负荷核对。
          </Notice>
        ) : null}

        <footer className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-supporting text-muted-foreground">
          <span className="tabular">
            修订快照{' '}
            {detail.review.arrangementSnapshot.map((item) => item.arrangementRevision).join(' · ')}
          </span>
          <Link
            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
            to={`/projects/${project.id}/stages/${stage.id}/tasks?packageId=${encodeURIComponent(detail.review.workPackageId)}`}
          >
            返回对应工作包 →
          </Link>
        </footer>
      </ScrollArea>
    </div>
  )
}
